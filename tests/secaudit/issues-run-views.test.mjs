// The answers behind "Audit runs", one audit and "Hunters".
import assert from 'node:assert'
import { emptyStore, ingestRun, applyTransition } from '../../plugins/secaudit/skills/issues/scripts/issue-store.mjs'
import { boardView, detailView, archiveView } from '../../plugins/secaudit/skills/issues/scripts/view-model.mjs'
import { runsView, runDetailView, huntersView } from '../../plugins/secaudit/skills/issues/scripts/run-views.mjs'
import { readHunters } from '../../plugins/secaudit/skills/issues/scripts/hunter-catalog.mjs'
import { classifyFinding, ALL_HUNTERS } from '../../plugins/secaudit/skills/secaudit-generate-artifacts/scripts/report-contract.mjs'

const RUN1 = '20260101T000000Z-aaaa'
const RUN2 = '20260201T000000Z-bbbb'
const RUN3 = '20260301T000000Z-cccc'
const finding = (key, over = {}) => ({
  key, class: 'sqli', path: key + '.js', line: 1, title: 'Title ' + key, severity: 'High',
  challengeVerdict: 'DEFECT', challengeReason: 'challenge says ' + key, traceVerdict: 'REACHABLE',
  traceEvidence: 'route → sink', traceReason: null, ...over,
})
const refuted = { severity: null, challengeVerdict: 'NOT-A-DEFECT', traceVerdict: null, traceEvidence: null }
const unsure = { ...refuted, challengeVerdict: 'UNSURE' }
const observe = (runId, { key, ...record }) => ({
  ...record, runId, observationId: key + runId, bucket: classifyFinding(record).bucket,
  fingerprint: 'fp1:' + key.padEnd(24, '0'), fingerprintKind: 'anchor',
})
const addRun = (store, runId, createdUtc, findings, facts = {}) => ingestRun(store, {
  status: 'ok', runId, runDir: '/x/' + runId, createdUtc, observations: findings.map(f => observe(runId, f)), ...facts,
}).store

// Run 1 was imported by a version that kept no facts; run 2 has them all.
let store = addRun(emptyStore(), RUN1, '2026-01-01T00:00:00.000Z', [finding('a')])
store = { ...store, importedRuns: store.importedRuns.map(({ scope, hunters, publishedUtc, ...rest }) => rest) }
store = addRun(store, RUN2, '2026-02-01T00:00:00.000Z', [
  finding('a', { title: 'New title', severity: 'Critical' }), finding('b'), finding('c'),
  finding('u', { ...unsure, class: 'xss' }), finding('r', refuted), finding('s', refuted),
  finding('t', { severity: null, traceVerdict: 'UNREACHABLE', traceEvidence: 'no route — only tests call it', traceReason: 'only tests call it' }),
], { scope: ['src'], hunters: ALL_HUNTERS, publishedUtc: '2026-02-01T00:42:00.000Z' })
const issueOf = key => store.issues.find(i => i.path === key + '.js')
const sum = list => list.reduce((total, { count }) => total + count, 0)

{
  const { runs } = runsView(store, [
    { runId: RUN1, runDir: '/x/1', createdUtc: '2026-01-01T00:00:00.000Z', hasReport: true },
    { runId: RUN3, runDir: '/x/3', createdUtc: '2026-03-01T00:00:00.000Z', hasReport: false },
    { runId: RUN2, runDir: '/x/2', createdUtc: '2026-02-01T00:00:00.000Z', hasReport: true },
  ])
  assert.deepEqual(runs.map(r => r.runId), [RUN3, RUN2, RUN1], 'newest first')
  assert.deepEqual([runs[0].status, runs[0].hasReport, runs[0].severities, runs[0].createdUtc],
    ['not-imported', false, [], '2026-03-01T00:00:00.000Z'])
  assert.deepEqual(runs[1].severities,
    [{ level: 'Critical', count: 1 }, { level: 'High', count: 2 }, { level: 'Unsure', count: 1 }])
  assert.deepEqual([runs[1].status, runs[1].refuted, runs[1].durationMs], ['imported', 3, 42 * 60000])
  assert.deepEqual(runs[1].hunters, ALL_HUNTERS)
  assert.deepEqual([runs[2].hunters, runs[2].durationMs], [null, null])
}

// A clock that ran backwards or a broken date gives no duration instead of a wrong one.
for (const publishedUtc of ['2025-01-01T00:00:00Z', 'soon']) {
  const odd = addRun(emptyStore(), RUN1, '2026-01-01T00:00:00Z', [finding('a')], { publishedUtc })
  assert.equal(runDetailView(odd, RUN1).durationMs, null, publishedUtc)
}

{
  // The table shows what that audit said, not what a later one said.
  const first = runDetailView(store, RUN1)
  assert.deepEqual([first.cards[0].severity, first.cards[0].title], ['High', 'Title a'])
  assert.equal(boardView(store).columns.inbox[0].severity, 'Critical')
  assert.deepEqual([first.scope, first.hunters], [null, null])

  // Chips count the rows of the table, worst first; refuted rows come last.
  const detail = runDetailView(store, RUN2)
  assert.equal(sum(detail.severities) + detail.refuted, detail.cards.length)
  assert.deepEqual(detail.cards.map(c => c.path), ['a.js', 'b.js', 'c.js', 'u.js', 'r.js', 's.js', 't.js'])
  assert.deepEqual(detail.cards.map(c => c.unsure), [false, false, false, true, false, false, false])
  assert.deepEqual([detail.createdUtc, detail.scope, detail.durationMs],
    ['2026-02-01T00:00:00.000Z', ['src'], 42 * 60000])
  assert.equal(runDetailView(store, 'nope'), null)
}

store = applyTransition({ ...store, revision: 0 },
  { issueId: issueOf('b').id, action: 'confirm', revision: 0, utc: '2026-02-02T00:00:00Z' }).store
store = applyTransition(store,
  { issueId: issueOf('c').id, action: 'false-positive', revision: 0, utc: '2026-02-02T00:00:00Z' }).store

{
  // Today's state stands next to that audit's words.
  const states = Object.fromEntries(runDetailView(store, RUN2).cards.map(c => [c.path, [c.humanState, c.suppressedBy]]))
  assert.deepEqual(states['b.js'], ['confirmed', null])
  assert.deepEqual(states['c.js'], ['suppressed', 'human'])
  assert.deepEqual(states['r.js'], ['suppressed', 'audit'])
}

{
  const { hunters } = huntersView(store, await readHunters())
  assert.equal(hunters.length, ALL_HUNTERS.length)
  const sqli = hunters.find(h => h.id === 'sqli')
  // Only runs that recorded their hunters count. False positives are not listed; open means inbox or confirmed.
  assert.deepEqual([sqli.usedIn, sqli.recordedRuns], [1, 1])
  assert.deepEqual(sqli.lastRun, { runId: RUN2, createdUtc: '2026-02-01T00:00:00.000Z' })
  assert.deepEqual(sqli.cards.map(c => [c.path, c.humanState]), [['a.js', 'inbox'], ['b.js', 'confirmed']])
  assert.deepEqual(sqli.openSeverities, [{ level: 'Critical', count: 1 }, { level: 'High', count: 1 }])
  const idor = hunters.find(h => h.id === 'idor')
  assert.deepEqual([idor.name, idor.cards, idor.openSeverities], ['Broken object access', [], []])
}

{
  const detail = detailView(store, issueOf('a').id)
  assert.deepEqual(detail.facts, { firstSeenUtc: '2026-01-01T00:00:00.000Z', seenIn: 2, runCount: 2 })
  assert.deepEqual(detailView(store, issueOf('b').id).allowedActions, ['done', 'false-positive', 'reopen'])
}

{
  // The reason column says why the audit closed it; a person gives none.
  const reasons = Object.fromEntries(archiveView(store).cards.map(c => [c.path, c.reason]))
  assert.deepEqual(reasons, { 'c.js': null, 'r.js': 'challenge says r', 's.js': 'challenge says s', 't.js': 'only tests call it' })
}

console.log('issues-run-views: ok')

// The same title on the same line gets the same finding id in two audits. Each audit keeps its own record.
{
  const finding = { observationId: 'sqli@a.js:1#x', class: 'sqli', path: 'a.js', line: 1, title: 'T', fingerprint: 'anchor1:same', challengeVerdict: 'DEFECT', traceVerdict: 'REACHABLE' }
  const audit = (runId, over) => ({ status: 'ok', runId, createdUtc: '2026-01-01T00:00:00Z', observations: [{ ...finding, runId, ...over }] })
  const first = audit('r1', { severity: 'Critical', bucket: 'confirmed' })
  const second = audit('r2', { severity: 'Low', bucket: 'confirmed' })
  const both = ingestRun(ingestRun(emptyStore(), first).store, second).store
  const levels = (store, runId) => runDetailView(store, runId).severities
  assert.deepEqual(levels(both, 'r1'), [{ level: 'Critical', count: 1 }])
  assert.deepEqual(levels(both, 'r2'), [{ level: 'Low', count: 1 }])

  // A store of an older version kept only the later record, under the finding id alone.
  const [issue] = both.issues
  const old = { ...both, issues: [{ ...issue, evidence: { [finding.observationId]: second.observations[0] } }] }
  assert.deepEqual(levels(old, 'r2'), [{ level: 'Low', count: 1 }])
  assert.deepEqual(levels(old, 'r1'), [], "another audit's rating is never shown")
  assert.equal(runDetailView(old, 'r1').cards[0].recorded, false)
  // A run that is still on disk brings its record back; a sync without news changes nothing.
  const healed = ingestRun(old, first).store
  assert.deepEqual(levels(healed, 'r1'), [{ level: 'Critical', count: 1 }])
  assert.equal(healed.issues[0].severity, 'Low', 'the issue keeps its latest rating')
  assert.equal(ingestRun(healed, first).store, healed)
}
console.log('issues-run-views own record per audit: ok')
