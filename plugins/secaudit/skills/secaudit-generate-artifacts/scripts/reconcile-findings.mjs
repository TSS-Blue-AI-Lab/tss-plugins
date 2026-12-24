#!/usr/bin/env node
// Checks that no finding was lost, invented or re-judged between stages. Agents write each stage's
// file, and a dropped finding still leaves a perfectly valid report behind it — so the files are
// compared with each other. The stage's own agent runs this to repair its output; publish runs it
// again and refuses a report that fails.
//
//   hunt:      one results file is readable; counts the findings to challenge
//   challenge: every finding in one results file has a verdict and a reason
//   dedupe: every challenged finding is in deduped.md, as a record or a listed variant
//   trace:  + every DEFECT record has exactly one Trace verdict
//   report: + report-data.json holds exactly those findings, for the hunters and source measured
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readMarker } from '../../run/scripts/run-paths.mjs'

const FILE_STAGES = ['hunt', 'challenge']
const STAGES = [...FILE_STAGES, 'dedupe', 'trace', 'report']
const RESULTS_SUFFIX = '-results.md'
const VERDICTS = ['DEFECT', 'NOT-A-DEFECT', 'UNSURE']
// Tags a Hunter writes. One that survives Challenge was never judged.
const UNCHALLENGED = [
  'FINDING', 'VULNERABLE', 'LIKELY VULNERABLE', 'NEEDS MANUAL REVIEW', 'NOT VULNERABLE',
  'EXPLOITABLE', 'LIKELY EXPLOITABLE', 'NOT EXPLOITABLE',
]
const HEADING = new RegExp('^#{2,4}\\s*\\[(' + [...VERDICTS, ...UNCHALLENGED].join('|') + ')\\]\\s*(.*)$')
const KNOWN_TAG = new RegExp('\\[\\s*(?:' + [...VERDICTS, ...UNCHALLENGED].join('|') + ')\\s*\\]', 'i')
export const TRACE_LINE = /^[\s*-]*\*\*Trace:\*\*[\s*`]*(REACHABLE|UNREACHABLE|NEEDS-PROOF)\b/gm

const where = f => f.path + ':' + f.line
const describe = f => '[' + f.verdict + '] ' + (f.class ? f.class + ' ' : '') + where(f)

// The title and the heading's last (...) group, matched backwards because a path may hold parentheses itself:
// "Title (note) (app/(auth)/page.tsx:7-9)".
function headingLocation(text) {
  const trimmed = text.replace(/[\s`*]+$/, '')
  if (!trimmed.endsWith(')')) return null
  let depth = 0
  for (let i = trimmed.length - 1; i >= 0; i -= 1) {
    if (trimmed[i] === ')') depth += 1
    else if (trimmed[i] === '(' && (depth -= 1) === 0) {
      const match = trimmed.slice(i + 1, -1).replaceAll('`', '').trim().match(/^(.+?):(\d+)/)
      return match
        ? { title: trimmed.slice(0, i).trim(), path: match[1].replace(/^\.\//, ''), line: Number(match[2]) }
        : null
    }
  }
  return null
}

// A heading that is meant as a finding but does not match HEADING. Reading it as prose would lose
// the finding silently. Level 4+ needs an explicit tag: records use those levels for sub-sections.
function looksLikeFinding(line) {
  const [, hashes, text] = line.match(/^\s*(#{1,6})\s*(.*)$/) ?? []
  if (!hashes) return false
  if (KNOWN_TAG.test(text)) return true
  return hashes.length === 3
    && (/^[^\w[]*(?:\[[A-Z][A-Z -]+\]|(?:DEFECT|NOT-A-DEFECT|UNSURE)\b)/.test(text) || headingLocation(text) != null)
}

// Returns the text with relative paths too, because `start` and `end` are line numbers in it.
export function parseStageFile(markdown, { file, work, cls = null, unchallenged = null }, problems) {
  // Agents sometimes cite the absolute path of the isolated copy; the report uses relative paths.
  const root = work.replaceAll('\\', '/').replace(/\/$/, '') + '/'
  const text = markdown.replaceAll('\\', '/').replaceAll(root, '')
  const records = []
  const lines = text.split(/\r?\n/)
  let current = null
  for (const [index, line] of lines.entries()) {
    const match = line.match(HEADING)
    if (!match && looksLikeFinding(line)) {
      current = null
      problems.push(file + ': unrecognized finding heading: ' + line.trim())
      continue
    }
    if (!match) {
      if (/^#{1,2}\s/.test(line)) current = null
      if (current) { current.body += line + '\n'; current.end = index }
      continue
    }
    current = null
    const [, verdict, rest] = match
    const open = !VERDICTS.includes(verdict)
    if (open && !unchallenged) {
      problems.push(file + ': finding was not challenged: ' + line.trim())
      continue
    }
    const location = headingLocation(rest)
    if (!location) {
      problems.push(file + ': heading has no (path:line) at its end: ' + line.trim())
      continue
    }
    if (open) { unchallenged.push(location); continue }
    current = { verdict, class: cls, ...location, body: '', start: index, end: index }
    records.push(current)
  }
  return {
    lines,
    records: cls ? records : records.map(r => ({
      ...r, class: r.body.match(/\*\*Class:\*\*[\s`]*([a-z]+)/)?.[1] ?? null,
    })),
  }
}

// Trace answers by these ids: file:line is not unique, because two classes can flag one line.
export const numberedDefects = records => records.filter(r => r.verdict === 'DEFECT')
  .map((record, i) => ({ id: 'T' + (i + 1), record }))

const sameFinding = (a, b) => a.verdict === b.verdict && a.path === b.path && a.line === b.line
  && a.class === b.class

function listsVariant(record, finding) {
  if (record.verdict !== 'DEFECT' || finding.verdict !== 'DEFECT') return false
  // A place found by another hunter needs its class in front, so it never hides a finding by accident.
  const wanted = (record.class === finding.class ? '' : finding.class + '@') + where(finding)
  const variants = record.body.split('**Variants:**')[1]?.split(/\*\*(?:Challenge|Trace):/)[0] ?? ''
  // Whole tokens only: a.js:5 is neither a.js:55 nor lib/a.js:5.
  // Split on separators first, so a path with a space stays whole; then on spaces, for "a.js:5 note".
  const items = variants.split(/[,;\n]/).map(item => item.replaceAll('`', '').replace(/^\s*[-*]\s+/, '').trim())
  return [...items, ...items.flatMap(item => item.split(/\s+/))]
    .some(item => item.replace(/^\.\//, '').replace(/[.)]+$/, '').replace(/(:\d+)[-–]\d+$/, '$1') === wanted)
}

export async function readResults(sast, work, problems) {
  const findings = []
  for (const name of (await readdir(sast)).filter(n => n.endsWith(RESULTS_SUFFIX)).sort()) {
    const cls = name.slice(0, -RESULTS_SUFFIX.length)
    findings.push(...parseStageFile(await readFile(join(sast, name), 'utf8'), { file: name, work, cls }, problems).records)
  }
  return findings
}

// ponytail: two findings of one class on one line count as one here, because Dedupe may merge
// exact duplicates and titles get reworded. Give findings stable ids at Hunt to tell them apart.
function checkDedupe(results, deduped, problems) {
  for (const finding of results.filter(f => f.verdict !== 'NOT-A-DEFECT')) {
    if (!deduped.some(r => sameFinding(r, finding) || listsVariant(r, finding))) {
      problems.push(describe(finding) + ' is missing from deduped.md')
    }
  }
  for (const record of deduped) {
    if (!record.class) {
      problems.push('deduped.md: ' + describe(record) + ' has no **Class:** value')
    }
    if (!results.some(f => sameFinding(f, record))) {
      problems.push('deduped.md: ' + describe(record) + ' has no matching record in any results file')
    }
  }
}

const traceVerdicts = record => [...record.body.matchAll(TRACE_LINE)].map(m => m[1])

function checkTrace(deduped, problems) {
  for (const record of deduped.filter(r => r.verdict === 'DEFECT')) {
    const count = traceVerdicts(record).length
    if (count !== 1) {
      problems.push('deduped.md: ' + describe(record) + ' has ' + count + ' Trace verdicts, expected 1')
    }
  }
}

function checkReportFindings(findings, results, deduped, problems) {
  const reported = findings.map(f => ({ ...f, verdict: f.challengeVerdict }))
  const unmatched = new Set(reported)
  for (const record of deduped) {
    const candidates = [...unmatched].filter(f => sameFinding(record, f))
    const [traced] = traceVerdicts(record)
    // Prefer the entry with the same Trace verdict: one line can hold two records.
    const match = candidates.find(f => (f.traceVerdict ?? undefined) === traced) ?? candidates[0]
    if (!match) {
      problems.push(describe(record) + ' is missing from report-data.json')
      continue
    }
    unmatched.delete(match)
    if ((match.traceVerdict ?? undefined) !== traced) {
      problems.push(describe(record) + ': report-data.json says ' + match.traceVerdict
        + ' but deduped.md says ' + traced)
    }
  }
  const rejected = results.filter(f => f.verdict === 'NOT-A-DEFECT')
  for (const finding of rejected) {
    if (!reported.some(f => sameFinding(finding, f))) {
      problems.push(describe(finding) + ' is missing from report-data.json')
    }
  }
  for (const finding of unmatched) {
    if (!rejected.some(f => sameFinding(f, finding))) {
      problems.push('report-data.json: ' + describe(finding) + ' has no matching record in the evidence')
    }
  }
}

async function checkReportFacts({ metadata, coverage }, { hunters, marker, sast }, problems) {
  const expected = [...hunters].sort().join(', ')
  const actual = [...metadata.hunters].sort().join(', ')
  if (actual !== expected) {
    problems.push('metadata.hunters is [' + actual + '] but the run used [' + expected + ']')
  }
  const present = new Set(await readdir(sast))
  for (const hunter of hunters) {
    if (!present.has(hunter + RESULTS_SUFFIX)) problems.push(hunter + RESULTS_SUFFIX + ' is missing')
  }
  // Runs prepared before the marker recorded coverage have nothing to compare with.
  for (const [key, value] of Object.entries(marker?.coverage ?? {})) {
    if (coverage[key] !== value) {
      problems.push('coverage.' + key + ' is ' + coverage[key] + ' but the run measured ' + value)
    }
  }
}

async function checkResultsFile({ work, stage, cls }) {
  if (!/^[a-z]+$/.test(cls ?? '')) throw new Error('reconcile-findings: the ' + stage + ' stage needs one --class')
  const file = cls + RESULTS_SUFFIX
  const markdown = await readFile(join(work, 'sast', file), 'utf8').catch(() => null)
  if (markdown == null) return { stage, problems: [file + ' is missing'] }
  const problems = []
  const unchallenged = stage === 'hunt' ? [] : null
  const { records } = parseStageFile(markdown, { file, work, cls, unchallenged }, problems)
  if (stage === 'hunt') return { stage, problems, toChallenge: unchallenged.length }
  for (const record of records.filter(r => !/\*\*Challenge:\*\*[ \t]*\S/.test(r.body))) {
    problems.push(file + ': ' + describe(record) + ' has no **Challenge:** reason')
  }
  return { stage, problems }
}

export async function reconcileFindings({ runDir, stage, hunters, cls }) {
  if (!runDir) throw new Error('reconcile-findings: runDir is required')
  if (!STAGES.includes(stage)) throw new Error('reconcile-findings: stage must be one of ' + STAGES.join(', '))
  if (stage === 'report' && !(Array.isArray(hunters) && hunters.length > 0)) {
    throw new Error('reconcile-findings: the report stage needs the list of hunters that ran')
  }
  const work = join(runDir, 'work')
  if (FILE_STAGES.includes(stage)) return checkResultsFile({ work, stage, cls })
  const sast = join(work, 'sast')
  const problems = []
  const results = await readResults(sast, work, problems)
  const dedupedText = await readFile(join(sast, 'deduped.md'), 'utf8').catch(() => null)
  if (dedupedText == null) return { stage, problems: [...problems, 'deduped.md is missing'] }
  const { records: deduped } = parseStageFile(dedupedText, { file: 'deduped.md', work }, problems)

  checkDedupe(results, deduped, problems)
  if (stage === 'dedupe') {
    const defects = numberedDefects(deduped).map(({ id, record }) => (
      { id, class: record.class, file: record.path, line: record.line, title: record.title }))
    return { stage, problems, defects }
  }
  checkTrace(deduped, problems)
  if (stage === 'report') {
    const report = JSON.parse(await readFile(join(sast, 'report-data.json'), 'utf8'))
    await checkReportFacts(report, { hunters, marker: await readMarker(runDir), sast }, problems)
    checkReportFindings(report.findings, results, deduped, problems)
  }
  return { stage, problems }
}

function parseArgs(argv) {
  const flags = { '--run-dir': 'runDir', '--stage': 'stage', '--hunters': 'hunters', '--class': 'cls' }
  const options = {}
  for (let i = 0; i < argv.length; i += 1) {
    const key = flags[argv[i]]
    if (!key) throw new Error('reconcile-findings: unknown argument ' + argv[i])
    options[key] = argv[++i]
  }
  return { ...options, hunters: options.hunters?.split(',').map(h => h.trim()).filter(Boolean) }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (isMain) {
  try {
    const result = await reconcileFindings(parseArgs(process.argv.slice(2)))
    console.log(JSON.stringify(result))
    if (result.problems.length > 0) process.exitCode = 1
  } catch (err) {
    console.error(err.message)
    process.exitCode = 1
  }
}
