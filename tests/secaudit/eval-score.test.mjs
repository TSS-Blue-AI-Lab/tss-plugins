import assert from 'node:assert/strict'
import test from 'node:test'
import { cases } from '../../evals/secaudit/prepare.mjs'
import { classesFor, parseUsage } from '../../evals/secaudit/run.mjs'
import { score, tokens } from '../../evals/secaudit/score.mjs'

const item = { class: 'ssrf', places: [{ file: 'src/a.js' }], also: [{ class: 'rce', file: 'src/a.js' }] }
const finding = (over = {}) => ({ class: 'ssrf', path: 'src/a.js', line: 1, challengeVerdict: 'DEFECT', traceVerdict: 'REACHABLE', ...over })
const outcome = (...findings) => score(item, { findings }).outcome

test('names the stage that lost a labelled flaw', () => {
  assert.equal(outcome(finding()), 'reported')
  assert.equal(outcome(finding({ challengeVerdict: 'UNSURE', traceVerdict: null })), 'needs a check')
  assert.equal(outcome(finding({ traceVerdict: 'NEEDS-PROOF' })), 'needs a check')
  assert.equal(outcome(finding({ traceVerdict: 'UNREACHABLE' })), 'dropped by Trace')
  assert.equal(outcome(finding({ challengeVerdict: 'NOT-A-DEFECT', traceVerdict: null })), 'dropped by Challenge')
  assert.equal(outcome(finding({ path: 'src/b.js' })), 'not found')
  assert.equal(outcome(finding({ class: 'xss' })), 'not found')
  assert.equal(outcome({ class: 'ssrf', path: './src/a.js', line: 1 }), 'reported')
  assert.equal(outcome({ class: 'ssrf', path: 'src/a.js', line: 1, uncertain: true }), 'needs a check')
  assert.equal(outcome(finding({ challengeVerdict: 'NOT-A-DEFECT', traceVerdict: null }), finding()), 'reported')
})

test('known extra flaws and dropped findings do not count as other findings', () => {
  const { others } = score(item, { findings: [
    finding(), finding({ class: 'rce' }), finding({ path: 'src/b.js' }), finding({ path: 'src/c.js', traceVerdict: 'UNREACHABLE' }),
  ] })
  assert.deepEqual(others.map(({ path }) => path), ['src/b.js'])
})

test('every case audits its own class and one other, in a scope that holds its labels', () => {
  for (const entry of cases) {
    assert.equal(new Set(classesFor(entry)).size, 2)
    assert.ok(classesFor(entry).includes(entry.class))
    if (entry.kind !== 'real') continue
    for (const { file } of entry.places) {
      assert.ok(entry.scope.some(path => file === path || file.startsWith(`${path}/`)), `${entry.id}: ${file}`)
    }
  }
})

test('adds up tokens over all models', () => {
  const use = { inputTokens: 1, cacheCreationInputTokens: 2, outputTokens: 3, cacheReadInputTokens: 10, costUSD: 1 }
  assert.deepEqual(tokens({ one: use, two: use }), { fresh: 12, cached: 20, dollars: 2 })
})

test('reads plan usage and refuses to guess', () => {
  const text = 'Current session: 26% used · resets\nCurrent week (all models): 5% used\nCurrent week (Fable): 90% used'
  assert.deepEqual(parseUsage(text), { session: 26, week: 5 })
  assert.throws(() => parseUsage('no numbers here'), /cannot read/)
})
