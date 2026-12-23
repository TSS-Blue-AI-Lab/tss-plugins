#!/usr/bin/env node
// Builds report-data.json from the audit evidence, so no agent has to copy findings by hand.
//   node assemble-report.mjs --run-dir <dir> --hunters <classes that ran>
// Reads work/sast/verdicts.json, one answer per DEFECT in deduped.md, ids in file order (T1, T2, …):
//   [{ id, verdict, evidence, severity, impact, remediation, dynamicTest }]
// Prints {problems}. Until problems is empty nothing is usable: correct verdicts.json and run again.
import { readFile, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { readMarker } from '../../run/scripts/run-paths.mjs'
import {
  TRACE_LINE, numberedDefects, parseStageFile, readResults, reconcileFindings,
} from './reconcile-findings.mjs'
import { findingId, validateReportData } from './report-contract.mjs'

const NEEDED = {
  REACHABLE: ['evidence', 'severity', 'impact', 'remediation'],
  'NEEDS-PROOF': ['evidence', 'severity', 'impact', 'remediation', 'dynamicTest'],
  UNREACHABLE: ['evidence'],
}
const filled = value => typeof value === 'string' && value.trim() !== ''

function checkAnswers(answers, defects) {
  if (!Array.isArray(answers)) return ['verdicts.json must be a JSON array']
  const ids = new Set(defects.map(d => d.id))
  const unknown = answers.filter(a => !ids.has(a?.id)).map(a => a?.id + ' has no such record in deduped.md')
  return [...unknown, ...defects.flatMap(({ id, record }) => {
    const own = answers.filter(a => a?.id === id)
    const name = `${id} (${record.path}:${record.line})`
    if (own.length !== 1) return [name + (own.length ? ` is answered ${own.length} times` : ' has no answer')]
    const needed = NEEDED[own[0].verdict]
    if (!needed) return [name + ' needs a verdict: ' + Object.keys(NEEDED).join(', ')]
    return needed.filter(key => !filled(own[0][key])).map(key => `${name} is ${own[0].verdict} and needs ${key}`)
  })]
}

function withTraceLines(lines, answered) {
  const isTrace = line => line.search(TRACE_LINE) !== -1
  const owner = index => answered.find(({ record }) => index >= record.start && index <= record.end)
  return lines.flatMap((line, index) => {
    const own = owner(index)
    if (own && index === own.record.start) return [line, `**Trace:** ${own.verdict} — ${own.evidence}`]
    return own && isTrace(line) ? [] : [line]
  }).join('\n')
}

// Dedupe may add a note or list other places of the same flaw. The reader needs both.
function dedupedReason(body) {
  const [before, after = ''] = body.replace(TRACE_LINE, '\0').replace(/^\0.*\n?/gm, '').split('**Variants:**')
  const end = after.search(/\n\s*\*\*|\*\*Challenge:/)
  const variants = (end < 0 ? after : after.slice(0, end)).split(/[,\n]/)
    .map(item => item.replace(/^\s*[-*]\s+/, '').trim()).filter(item => item && !/^none\.?$/i.test(item))
  const reason = (before + (end < 0 ? '' : after.slice(end)))
    .replace(/\*\*Class:\*\*[\s`]*[a-z]+`?/, '').replace('**Challenge:**', '').trim()
  // "idor@src/a.js:5" is the same flaw as another hunter saw it; the rest are more places of this class.
  const others = variants.filter(item => /^`?[a-z]+@/.test(item))
  const places = variants.filter(item => !others.includes(item))
  return [
    reason,
    ...(reason && places.length ? ['Also at: ' + places.join(', ')] : []),
    ...(reason && others.length ? ['Also found as: ' + others.map(item => item.replace('@', ' at ')).join(', ')] : []),
  ].join('\n\n')
}
// Up to the blank line or the next label: the Hunter's own text follows it.
const rejectedReason = body =>
  (body.match(/\*\*Challenge:\*\*\s*([\s\S]*?)(?=\n\s*\n|\n\s*\*\*[A-Z][^*\n]*:\*\*|\n#|$)/)?.[1] ?? '').trim()

function toFinding(record, challengeReason, answer) {
  const judged = answer && answer.verdict !== 'UNREACHABLE'
  return {
    title: record.title, class: record.class, path: record.path, line: record.line,
    challengeVerdict: record.verdict, challengeReason,
    traceVerdict: answer?.verdict ?? null, traceEvidence: answer?.evidence ?? null,
    severity: judged ? answer.severity : null,
    impact: judged ? answer.impact.trim() : null,
    remediation: judged ? answer.remediation.trim() : null,
    dynamicTest: answer?.verdict === 'NEEDS-PROOF' ? answer.dynamicTest.trim() : null,
  }
}

function withIds(findings) {
  const seen = new Set()
  return findings.map(finding => {
    let own = finding
    for (let n = 2; seen.has(findingId(own)); n += 1) own = { ...finding, title: `${finding.title} (${n})` }
    seen.add(findingId(own))
    return { id: findingId(own), ...own }
  })
}

export async function assembleReport({ runDir, hunters }) {
  if (!runDir || !hunters?.length) throw new Error('assemble-report: --run-dir and --hunters are required')
  const marker = await readMarker(runDir)
  if (!marker) throw new Error('assemble-report: not a secaudit run directory: ' + runDir)
  // Publishing adds links that need the source copy, which is gone afterwards. Keep what is there.
  if (marker.publishedUtc) return { problems: [] }

  const work = join(runDir, 'work')
  const sast = join(work, 'sast')
  const problems = []
  const results = await readResults(sast, work, problems)
  const { lines, records } = parseStageFile(
    await readFile(join(sast, 'deduped.md'), 'utf8'), { file: 'deduped.md', work }, problems)
  const defects = numberedDefects(records)
  let answers
  try {
    answers = JSON.parse(await readFile(join(sast, 'verdicts.json'), 'utf8'))
  } catch (err) {
    return { problems: ['verdicts.json: ' + err.message] }
  }
  problems.push(...checkAnswers(answers, defects))
  if (problems.length) return { problems }

  const answered = defects.map(({ id, record }) => {
    const answer = answers.find(a => a.id === id)
    // One line: a line break could start a new record in deduped.md.
    return { ...answer, record, evidence: answer.evidence.replace(/\s+/g, ' ').trim() }
  })
  const findings = [
    ...records.map(r => toFinding(r, dedupedReason(r.body), answered.find(a => a.record === r))),
    ...results.filter(r => r.verdict === 'NOT-A-DEFECT').map(r => toFinding(r, rejectedReason(r.body))),
  ]
  const report = {
    schemaVersion: 1,
    metadata: {
      project: basename(marker.projectRoot ?? marker.target), generatedDate: marker.createdUtc.slice(0, 10), hunters,
    },
    coverage: marker.coverage,
    findings: withIds(findings),
  }
  try {
    validateReportData(report)
  } catch (err) {
    return { problems: [err.message] }
  }
  await writeFile(join(sast, 'deduped.md'), withTraceLines(lines, answered))
  await writeFile(join(sast, 'report-data.json'), JSON.stringify(report, null, 2) + '\n')
  return { problems: (await reconcileFindings({ runDir, stage: 'report', hunters })).problems }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { values } = parseArgs({ options: { 'run-dir': { type: 'string' }, hunters: { type: 'string' } } })
    const hunters = values.hunters?.split(',').map(h => h.trim()).filter(Boolean)
    const result = await assembleReport({ runDir: values['run-dir'], hunters })
    console.log(JSON.stringify(result))
    if (result.problems.length) process.exitCode = 1
  } catch (err) {
    console.error(err.message)
    process.exitCode = 1
  }
}
