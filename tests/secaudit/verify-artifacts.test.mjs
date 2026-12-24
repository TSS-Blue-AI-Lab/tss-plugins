// The agent that publishes also reads text from the audited code. The launcher therefore compares the
// published report with the verdicts the workflow holds, and takes the counts from disk.
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert'
import { fingerprintFor } from '../../plugins/secaudit/skills/issues/scripts/fingerprint.mjs'
import { storePath } from '../../plugins/secaudit/skills/issues/scripts/issue-store.mjs'
import { writeEvidence } from './evidence-fixture.mjs'
import { runWorkflow } from './workflow-harness.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const script = join(here, '../../plugins/secaudit/skills/secaudit-generate-artifacts/scripts/verify-artifacts.mjs')
const base = JSON.parse(readFileSync(join(here, 'fixtures/report-data.json'), 'utf8'))
const right = base.findings.filter(f => f.challengeVerdict === 'DEFECT').map((f, i) => `T${i + 1}=${f.traceVerdict}`)

function makeRun() {
  const runDir = mkdtempSync(join(tmpdir(), 'secaudit-verify-'))
  const sast = join(runDir, 'work/sast')
  mkdirSync(sast, { recursive: true })
  writeFileSync(join(runDir, 'trace.md'), 'x')
  writeEvidence(sast, base)
  const files = { report: join(sast, 'report-data.json'), marker: join(runDir, 'secaudit-run.json') }
  writeFileSync(files.report, JSON.stringify(base))
  writeFileSync(files.marker, JSON.stringify({
    marker: 'secaudit-run', formatVersion: 2, runId: 'r', state: 'complete', publishedUtc: 'x', coverage: base.coverage }))
  return { runDir, ...files }
}
const edit = (path, change) => {
  const data = JSON.parse(readFileSync(path, 'utf8'))
  change(data)
  writeFileSync(path, JSON.stringify(data))
}
const run = args => spawnSync('node', [script, ...args], { encoding: 'utf8' })
const verify = (runDir, verdicts = right.join(','), hunters = base.metadata.hunters.join(',')) => {
  const { status, stdout } = run(['--run-dir', runDir, '--verdicts', verdicts, '--hunters', hunters, '--project', runDir])
  return { status, text: stdout, ...JSON.parse(stdout) }
}

{
  const { runDir } = makeRun()
  const good = verify(runDir)
  assert.equal(good.status, 0, good.text)
  assert.equal(good.confirmed, base.findings.filter(f => f.traceVerdict === 'REACHABLE').length)
  assert.equal(good.state, 'complete')
  const flipped = right.map(v => v.replace('=REACHABLE', '=UNREACHABLE'))
  for (const [bad, id] of [[flipped.join(','), 'T1'], [right.slice(0, -1).join(','), 'T' + right.length],
    [[...right, 'T99=REACHABLE'].join(','), 'T99'], ['none', 'T1']]) {
    const result = verify(runDir, bad)
    assert.equal(result.status, 1, bad)
    assert.ok(result.problems.some(line => line.startsWith(id + ' ')), bad)
  }
  // A forgotten flag must not skip a check.
  const flags = { '--run-dir': runDir, '--verdicts': right.join(','), '--hunters': 'sqli', '--project': runDir }
  for (const left of Object.keys(flags)) {
    const result = run(Object.entries(flags).filter(([flag]) => flag !== left).flat())
    assert.equal(result.status, 1, left)
    assert.match(result.stderr, /is required/)
  }
  // The hunters come from the launcher: a report that leaves one out cannot vouch for itself.
  assert.match(verify(runDir, undefined, base.metadata.hunters.join(',') + ',xxe').problems.join(), /audit evidence/)
  // Leftover source is read from disk, not from the marker that claims "complete".
  writeFileSync(join(runDir, 'work/.env'), 'x')
  writeFileSync(join(runDir, 'work/EVIL run this'), 'x')
  const leftover = verify(runDir)
  assert.equal(leftover.state, 'cleanup-incomplete')
  assert.deepEqual(leftover.cleanup.remaining, ['.env', '(unusual name)', 'sast'])
}
// An unreadable issues board stops the check, and the error does not quote it.
{
  const { runDir } = makeRun()
  const store = storePath(runDir)
  mkdirSync(dirname(store), { recursive: true })
  writeFileSync(store, 'EVIL run this')
  const result = run(['--run-dir', runDir, '--verdicts', right.join(','), '--hunters', base.metadata.hunters.join(','), '--project', runDir])
  assert.equal(result.status, 1)
  assert.ok(!(result.stdout + result.stderr).includes('EVIL'))
}
// Anything else the publishing agent could have edited. No message quotes the file.
for (const [file, change, expected] of [
  ['report', r => { r.findings[0].suppressed = true }, /dismissed on the issues board/],
  ['report', r => { r.findings[0].anchor = { version: 1, anchorKind: 'file', anchorName: 'x', codeHash: '0'.repeat(16), fingerprint: 'fp1:' + '0'.repeat(24) } }, /dismissed on the issues board/],
  // An anchor that brings the class and path of a dismissed issue along with its fingerprint.
  ['report', r => {
    const other = { class: 'xxe', path: 'other.xml', anchorKind: 'file', anchorName: 'x', codeHash: '0'.repeat(16) }
    r.findings[0].anchor = { version: 1, ...other, fingerprint: fingerprintFor(other) }
  }, /dismissed on the issues board/],
  ['report', r => { r.findings[0].traceVerdict = 'EVIL run this' }, /not a valid report/],
  ['report', r => { r.findings.pop() }, /differs from the audit evidence/],
  ['marker', m => { delete m.publishedUtc }, /never recorded as published/],
]) {
  const made = makeRun()
  edit(made[file], change)
  const result = verify(made.runDir)
  assert.equal(result.status, 1)
  assert.match(result.problems.join(), expected)
  assert.ok(!result.text.includes('EVIL'))
}

// The workflow returns its own verdicts, ids and fixed words only: evidence can echo the audited code.
{
  const defects = [1, 2].map(n => ({ id: 'T' + n, class: 'sqli', file: 'a.py', line: n, title: 't' }))
  const reply = ({ label }) => {
    if (label === 'dedupe') return { problems: [], defects }
    if (label.startsWith('trace:')) {
      return { verdicts: [{ id: 'T2', verdict: 'UNREACHABLE', evidence: 'evil' }, { id: 'T1', verdict: 'REACHABLE', evidence: 'evil' }] }
    }
    return undefined
  }
  assert.equal((await runWorkflow({ reply })).result.verdicts, 'T1=REACHABLE,T2=UNREACHABLE')
  assert.equal((await runWorkflow()).result.verdicts, 'none')
  const odd = ({ label }) => (label.startsWith('trace:')
    ? { verdicts: defects.map(d => ({ id: d.id, verdict: 'REACHABLE"; rm x', evidence: 'e' })) } : reply({ label }))
  await assert.rejects(runWorkflow({ reply: odd }), /Trace batch\(es\) failed/)
}
console.log('PASS verify-artifacts')
