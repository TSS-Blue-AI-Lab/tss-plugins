// Page logic that needs no browser.
import assert from 'node:assert'
import { readHunters } from '../../plugins/secaudit/skills/issues/scripts/hunter-catalog.mjs'
import {
  formatDate, formatLongDate, formatTime, formatDuration, weaknessName, hunterSummary, pathSteps,
  statusLabel, queuePosition, latestOnly, codeParts,
  matchesSearch, filterClosed, groupHunters,
} from '../../plugins/secaudit/skills/issues/ui/format.js'

const hunters = await readHunters()
const allIds = hunters.map(h => h.id)

assert.equal(formatDate('2026-12-21T09:17:30Z'), '21 Dec 2026')
assert.equal(formatLongDate('2026-12-21T09:17:30Z'), '21 December 2026')
assert.equal(formatTime('2026-12-21T09:17:30Z'), '09:17 UTC')
for (const missing of [null, undefined, 'soon']) {
  assert.deepEqual([formatDate, formatLongDate, formatTime].map(f => f(missing)), Array(3).fill('Not recorded'))
}
assert.deepEqual([20e3, 42 * 60e3, 72 * 60e3, 120 * 60e3, null].map(formatDuration),
  ['Under 1 min', '42 min', '1 h 12 min', '2 h', 'Not recorded'])
assert.equal(formatDuration(59.8 * 60e3), '1 h', 'rounding never gives 60 min')

assert.equal(weaknessName(hunters, 'xss'), 'Cross-site scripting')
assert.equal(weaknessName(hunters, 'retired'), 'retired')
assert.deepEqual(hunterSummary(allIds, hunters),
  { title: 'All 18 hunters', first: ['Broken object access', 'Missing authorisation'], more: 16 })
// The order does not depend on how a run listed them.
assert.deepEqual(hunterSummary(['xss', 'retired', 'idor'], hunters).first, ['Broken object access', 'Cross-site scripting'])
assert.equal(hunterSummary(['idor', 'xss'], hunters).title, '2 of 18 hunters')
assert.equal(hunterSummary(null, hunters), null)

const steps = [{ step: 'GET /x', at: null }, { step: 'db.raw', at: 'a.js:5' }]
assert.deepEqual(pathSteps({ attackPath: steps, condition: 'signed in' }), { steps, condition: 'signed in', text: null })
// Audits from before the attack path had its own field: split at the arrows, else one paragraph.
assert.deepEqual(pathSteps({ traceEvidence: 'GET /x\n  → db.raw a.js:5' }).steps,
  [{ step: 'GET /x', at: null }, { step: 'db.raw a.js:5', at: null }])
assert.equal(pathSteps({ traceEvidence: 'It calls $this->db->query($sql).' }).steps, null, 'code is not cut into steps')
assert.deepEqual(pathSteps({ traceEvidence: 'Only if: x — why', traceReason: 'why', condition: 'x' }),
  { steps: null, condition: 'x', text: null })
assert.deepEqual(pathSteps({ traceEvidence: 'One plain sentence.' }), { steps: null, condition: null, text: 'One plain sentence.' })
assert.deepEqual(pathSteps({}), { steps: null, condition: null, text: null })

assert.deepEqual(queuePosition(['a', 'b'], 'b'), { index: 2, total: 2, previous: 'a', next: null })
assert.deepEqual(queuePosition(['a'], 'a'), { index: 1, total: 1, previous: null, next: null })
assert.equal(queuePosition(undefined, 'a'), null)
assert.equal(queuePosition(['b'], 'a'), null)

const begin = latestOnly()
const first = begin()
const second = begin()
assert.deepEqual([first(), second()], [false, true])

assert.deepEqual(codeParts('use `a<b>` now'),
  [{ text: 'use ', code: false }, { text: 'a<b>', code: true }, { text: ' now', code: false }])
assert.deepEqual(codeParts('one ` only'), [{ text: 'one ` only', code: false }])

const label = (humanState, suppressedBy = null) => statusLabel({ humanState, suppressedBy })
assert.deepEqual([label('inbox'), label('confirmed'), label('done'), label('suppressed', 'human'), label('suppressed', 'audit')],
  ['Awaiting review', 'Confirmed', 'Done', 'Dismissed by a reviewer', 'Refuted by the audit'])

const card = (id, weakness, suppressedBy) => ({ id, class: weakness, title: 'T ' + id, path: 'src/' + id + '.js', suppressedBy })
const closed = [card('a', 'xss', 'human'), card('b', 'ssti', 'audit')]
const closedIds = filter => filterClosed(closed, filter, hunters).map(c => c.id)
assert.deepEqual(closedIds({ query: '', closedBy: 'audit' }), ['b'])
assert.deepEqual(closedIds({ query: 'cross-site scr', closedBy: 'all' }), ['a'])
assert.deepEqual(closedIds({ query: ' SRC/B ', closedBy: 'human' }), [])
assert.deepEqual(['T A', 'src/a', 'a', '', 'zzz'].map(query => matchesSearch(closed[0], query, hunters)), [true, true, true, true, false])

assert.deepEqual(groupHunters(hunters).map(g => g.group), ['Access and identity', 'Injection', 'Files and network', 'Data and logic'])
assert.equal(groupHunters(hunters).flatMap(g => g.hunters).length, 18)

console.log('issues-ui-format: ok')
