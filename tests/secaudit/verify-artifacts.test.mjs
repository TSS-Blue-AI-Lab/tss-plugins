// The agent that publishes also reads text from the audited code. The launcher therefore compares the
// published report with the verdicts the workflow holds, and takes the counts from disk.
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert'
import { runWorkflow } from './workflow-harness.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const script = join(here, '../../plugins/secaudit/skills/secaudit-generate-artifacts/scripts/verify-artifacts.mjs')
const base = JSON.parse(readFileSync(join(here, 'fixtures/report-data.json'), 'utf8'))
const right = base.findings.filter(f => f.challengeVerdict === 'DEFECT').map((f, i) => `T${i + 1}=${f.traceVerdict}`)

const runDir = mkdtempSync(join(tmpdir(), 'secaudit-verify-'))
mkdirSync(join(runDir, 'work/sast'), { recursive: true })
writeFileSync(join(runDir, 'trace.md'), 'x')
writeFileSync(join(runDir, 'work/sast/report-data.json'), JSON.stringify(base))
writeFileSync(join(runDir, 'secaudit-run.json'), JSON.stringify({
  marker: 'secaudit-run', formatVersion: 2, runId: 'r', state: 'complete', publishedUtc: 'x', cleanup: { remaining: ['sast'] } }))
const verify = verdicts => {
  const { status, stdout } = spawnSync('node', [script, '--run-dir', runDir, '--verdicts', verdicts], { encoding: 'utf8' })
  return { status, ...JSON.parse(stdout) }
}

const good = verify(right.join(','))
assert.equal(good.status, 0)
assert.deepEqual(good.changed, [])
assert.equal(good.confirmed, base.findings.filter(f => f.traceVerdict === 'REACHABLE').length)
assert.equal(good.state, 'complete')
assert.deepEqual(good.cleanup, { remaining: ['sast'] })

const flipped = right.map(v => v.replace('=REACHABLE', '=UNREACHABLE'))
for (const [bad, id] of [[flipped.join(','), 'T1'], [right.slice(0, -1).join(','), 'T' + right.length],
  [[...right, 'T99=REACHABLE'].join(','), 'T99'], ['none', 'T1']]) {
  const result = verify(bad)
  assert.equal(result.status, 1, bad)
  assert.ok(result.changed.some(line => line.startsWith(id + ' ')), bad)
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
