#!/usr/bin/env node
// secaudit-generate-artifacts verifier: a fail-loud post-condition on the published
// deliverables. publish-artifacts.mjs runs inside an LLM agent, which can return a
// plausible {confirmed,refuted,manualReview} even when the publish threw and wrote
// nothing. This deterministic checker re-reads the run directory from disk, reports each
// artifact's byte size, and exits non-zero listing any that are missing or empty — an
// independent gate with no stake in publish having succeeded.
import { readFile, readdir, stat } from 'node:fs/promises'
import { join, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readMarker } from '../../run/scripts/run-paths.mjs'
import { fingerprintFor } from '../../issues/scripts/fingerprint.mjs'
import { markSuppressed, suppressedIndex } from '../../issues/scripts/known-issues.mjs'
import { reconcileFindings } from './reconcile-findings.mjs'
import { summaryFor, validateReportData } from './report-contract.mjs'

// The deliverables a completed run must leave behind: provenance in the run directory, and the
// structured findings the issues board reads. Checked by a process with no stake in publish having
// succeeded.
export const ARTIFACT_FILES = {
  traceMd: 'trace.md',
  reportData: join('work', 'sast', 'report-data.json'),
}

// A published artifact is valid only if it exists with >0 bytes. -1 (missing), 0 (empty),
// or any non-positive / non-integer size counts as missing — the whole point is to catch a
// publish step that reported success but produced no deliverable. Returns the filenames.
export function missingArtifacts(sizes) {
  return Object.entries(ARTIFACT_FILES)
    .filter(([key]) => !(Number.isInteger(sizes?.[key]) && sizes[key] > 0))
    .map(([, filename]) => filename)
}

// `verdicts` is what Trace answered, as "T1=REACHABLE,T2=UNREACHABLE" or "none".
// assemble-report.mjs keeps the DEFECT records in id order.
function changedVerdicts(verdicts, findings) {
  const expected = new Map(verdicts === 'none' ? [] : verdicts.split(',').map(pair => pair.split('=')))
  const actual = new Map(findings.filter(f => f.challengeVerdict === 'DEFECT').map((f, i) => ['T' + (i + 1), f.traceVerdict]))
  return [...new Set([...expected.keys(), ...actual.keys()])].filter(id => expected.get(id) !== actual.get(id))
    .map(id => `${id} was traced as ${expected.get(id) ?? 'nothing'} but published as ${actual.get(id) ?? 'nothing'}`)
}

async function readReport(runDir) {
  try {
    return validateReportData(JSON.parse(await readFile(join(runDir, ARTIFACT_FILES.reportData), 'utf8')))
  } catch {
    return null
  }
}

async function countFalseDismissals(report, projectRoot) {
  const expected = markSuppressed(report, await suppressedIndex(projectRoot)).findings
  // A fingerprint copied from a dismissed issue would match it, so it has to belong to this finding.
  // ponytail: a flaw of the same class in the same file could still borrow one. Recompute the anchor
  // from the audited source to close that.
  const borrowed = f => Boolean(f.anchor) && f.anchor.fingerprint !== fingerprintFor({ ...f.anchor, class: f.class, path: f.path })
  return report.findings.filter((f, i) => borrowed(f) || Boolean(f.suppressed) !== expected[i].suppressed
    || (f.suppressedIssueId ?? null) !== expected[i].suppressedIssueId).length
}

// The agent that published also read text from the audited code, so a planted instruction could have
// changed what it wrote. Recompute what can be recomputed, and print fixed words only: this output
// goes to the user's own session, and quoting a file would carry the instruction there.
// ponytail: an agent with a shell could still edit the evidence and the report consistently. Closing
// that needs publish to run outside any agent.
export async function verifyArtifacts(options) {
  const { runDir, verdicts, hunters, projectRoot } = options ?? {}
  // Required, so that a forgotten flag cannot skip a check.
  for (const [name, value] of Object.entries({ runDir, verdicts, hunters, projectRoot })) {
    if (typeof value !== 'string' || value.length === 0) throw new Error('verify-artifacts: ' + name + ' is required')
  }
  const sizes = {}
  for (const [key, filename] of Object.entries(ARTIFACT_FILES)) {
    const st = await stat(join(runDir, ...filename.split(sep))).catch(() => null)
    sizes[key] = st && st.isFile() ? st.size : -1
  }
  const missing = missingArtifacts(sizes)
  if (missing.length) return { sizes, missing, problems: [] }
  const report = await readReport(runDir)
  if (!report) return { sizes, missing, problems: ['report-data.json is not a valid report'] }

  const problems = changedVerdicts(verdicts, report.findings)
  const lost = (await reconcileFindings({ runDir, stage: 'report', hunters: hunters.split(',') })).problems.length
  if (lost) problems.push(`the report differs from the audit evidence in ${lost} place(s)`)
  const dismissed = await countFalseDismissals(report, projectRoot)
  if (dismissed) problems.push(`${dismissed} finding(s) do not match what people dismissed on the issues board`)
  if (!(await readMarker(runDir))?.publishedUtc) problems.push('the run was never recorded as published')

  // These names come from the audited project, so only plain ones are repeated.
  const entries = (await readdir(join(runDir, 'work'))).sort()
  const remaining = entries.map(name => (/^[\w.-]{1,64}$/.test(name) ? name : '(unusual name)'))
  const state = entries.every(name => name === 'sast') ? 'complete' : 'cleanup-incomplete'
  return { sizes, missing, problems, ...summaryFor(report.findings), state, cleanup: { remaining } }
}

function parseArgs(argv) {
  const flags = { '--run-dir': 'runDir', '--verdicts': 'verdicts', '--hunters': 'hunters', '--project': 'projectRoot' }
  const options = {}
  for (let i = 0; i < argv.length; i++) {
    const key = flags[argv[i]]
    if (!key) throw new Error('verify-artifacts: unknown argument ' + argv[i])
    options[key] = argv[++i]
  }
  return options
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (isMain) {
  verifyArtifacts(parseArgs(process.argv.slice(2)))
    .then(result => {
      process.stdout.write(JSON.stringify(result) + '\n')
      if (result.missing.length || result.problems.length) process.exitCode = 1
    })
    .catch(err => {
      // Any other error can quote a file, such as a JSON parse error.
      console.error(err.message.startsWith('verify-artifacts: ') ? err.message
        : 'verify-artifacts: a file of the run or the issues board could not be read')
      process.exitCode = 1
    })
}
