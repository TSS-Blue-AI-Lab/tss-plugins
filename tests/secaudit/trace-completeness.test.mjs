// Trace must return exactly one verdict per DEFECT. A batch that answers with fewer used to count
// as done, and the untraced findings had no reachability verdict by the time the report was built.
import assert from 'node:assert'
import { runWorkflow } from './workflow-harness.mjs'

// Two findings on ONE line: file:line cannot tell them apart, so the id must.
const findings = [
  { id: 'T1', class: 'sqli', file: 'a.py', line: 1, title: 'first' },
  { id: 'T2', class: 'xss', file: 'a.py', line: 1, title: 'second' },
  { id: 'T3', class: 'sqli', file: 'b.py', line: 2, title: 'third' },
]
const idsIn = prompt => [...prompt.matchAll(/id=(\S+)/g)].map(m => m[1]).filter(id => /^T\d+$/.test(id))
const verdict = id => ({ id, verdict: 'REACHABLE', evidence: 'path for ' + id })
const run = trace => runWorkflow({
  reply: call => {
    if (call.label === 'dedupe') return { problems: [], defects: findings }
    if (call.label.startsWith('trace:batch')) return trace(idsIn(call.prompt))
    return undefined
  },
})
const traceCalls = calls => calls.filter(c => c.label.startsWith('trace:batch'))

// All answered: one call, and every verdict reaches the agent that writes the report.
{
  const { calls } = await run(ids => ({ verdicts: ids.map(verdict) }))
  assert.equal(traceCalls(calls).length, 1)
  assert.equal(new Set(idsIn(traceCalls(calls)[0].prompt)).size, 3, 'every finding gets its own id')
  const report = calls.find(c => c.label === 'artifacts:publish').prompt
  for (const f of findings) assert.ok(report.includes(f.title) && report.includes('path for ' + f.id))
}
// Every part Trace returned reaches the agent that writes verdicts.json.
{
  const parts = { path: [{ step: 'GET /x', at: 'a.py:1' }], condition: 'signed in', verdict: 'NEEDS-PROOF', dynamicTest: 'send it' }
  const { calls } = await run(ids => ({ verdicts: ids.map(id => ({ ...verdict(id), ...parts })) }))
  assert.equal(traceCalls(calls).length, 1)
  // The path stands before the verdict, so the agent traces first and judges after.
  const item = traceCalls(calls)[0].schema.properties.verdicts.items
  assert.deepEqual(Object.keys(item.properties), ['id', 'path', 'condition', 'verdict', 'evidence', 'dynamicTest'])
  assert.deepEqual(item.required, ['id', 'verdict', 'evidence'])
  const report = calls.find(c => c.label === 'artifacts:publish').prompt
  for (const part of [JSON.stringify(parts.path), '"condition":"signed in"', '"dynamicTest":"send it"']) {
    assert.ok(report.includes(part), part)
  }
}
// Partial answer: only the missing findings are traced again.
{
  let attempt = 0
  const { calls, notes } = await run(ids => ({ verdicts: (++attempt === 1 ? ids.slice(0, 1) : ids).map(verdict) }))
  assert.deepEqual(traceCalls(calls).map(c => idsIn(c.prompt).length), [3, 2])
  assert.ok(notes.some(n => /Trace: 3 DEFECT/.test(n)))
}
// Missing, contradictory, unknown or evidence-free answers never count as traced.
for (const [name, reply] of Object.entries({
  none: () => ({ verdicts: [] }),
  dead: () => null,
  duplicate: ids => ({ verdicts: [...ids.map(verdict), { ...verdict(ids[0]), verdict: 'UNREACHABLE' }] }),
  unknown: ids => ({ verdicts: ids.map(id => verdict('X' + id)) }),
  noTest: ids => ({ verdicts: ids.map(id => ({ ...verdict(id), verdict: 'NEEDS-PROOF' })) }),
  blank: ids => ({ verdicts: ids.map(id => ({ ...verdict(id), evidence: ' ' })) }),
})) {
  const err = await run(reply).then(() => null, e => e)
  assert.ok(err, name + ' must abort the run')
  assert.match(err.message, /Trace batch\(es\) failed after retry/)
  assert.equal(traceCalls(err.calls).length, 2, name + ': one retry')
  assert.ok(!err.calls.some(c => c.label === 'artifacts:publish'), name + ': nothing published')
}
console.log('PASS trace-completeness')
