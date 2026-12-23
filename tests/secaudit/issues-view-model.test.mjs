import { join, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import assert from 'node:assert'

const scripts = join(dirname(fileURLToPath(import.meta.url)), '..', '..',
  'plugins', 'secaudit', 'skills', 'issues', 'scripts')
// Windows: an absolute path is not a valid ESM specifier, so dynamic import takes a URL.
const script = name => import(pathToFileURL(join(scripts, name)).href)
const { emptyStore, ingestRun, applyTransition } = await script('issue-store.mjs')
const { boardView, archiveView, detailView } = await script('view-model.mjs')
const { runDetailView } = await script('run-views.mjs')

const observation = (over = {}) => ({
  observationId: 'o1', runId: 'r1', class: 'sqli', path: 'a.py', line: 4,
  title: 'SQL injection in get_order', severity: 'High', challengeVerdict: 'DEFECT',
  challengeReason: 'String concatenation reaches the driver.', traceVerdict: 'REACHABLE',
  traceEvidence: 'POST /orders to handler', impact: 'Full table read.',
  remediation: 'Use a parameterized query.', dynamicTest: null,
  fingerprint: 'fp1:' + '1'.repeat(24), fingerprintKind: 'anchor', ...over,
})

let store = ingestRun(emptyStore(), {
  runId: 'r1', runDir: '/x/r1', createdUtc: '2026-01-01T00:00:00Z', target: '/p', scope: [],
  status: 'ok', observations: [observation()],
}).store

const board = boardView(store)
assert.equal(board.columns.inbox.length, 1)
assert.equal(board.columns.confirmed.length, 0)
assert.equal(board.columns.done.length, 0)
assert.equal(board.revision, store.revision)
// Only the moves the store will accept are offered.
assert.deepEqual(board.columns.inbox[0].allowedActions.sort(), ['confirm', 'false-positive'])

const id = store.issues[0].id
const detail = detailView(store, id)
// The page builds its sections from the observation, so the view carries it whole and only once.
assert.equal('sections' in detail, false)
assert.equal(detail.issue.latestObservation.remediation, 'Use a parameterized query.')
// The audit verdict stays visible and separate from human state.
assert.equal(detail.issue.humanState, 'inbox')
assert.equal(detail.issue.latestObservation.challengeVerdict, 'DEFECT')

// Suppressed issues leave the board for the archive and keep their evidence.
store = applyTransition(store, { issueId: id, action: 'false-positive',
  revision: store.revision, utc: '2026-01-02T00:00:00Z' }).store
assert.equal(boardView(store).columns.inbox.length, 0)
assert.equal(boardView(store).archivedCount, 1)
const archived = archiveView(store)
assert.equal(archived.cards.length, 1)
assert.deepEqual(archived.cards[0].allowedActions, ['restore'])

console.log('issues-view-model: ok')

// A run's record leads with the worst thing that run found. Unrated findings — refuted, or
// awaiting a defect determination — sort last: the audit did not rate them, which is not the
// same as rating them harmless.
{
  const at = (over) => observation({ ...over, fingerprint: 'fp1:' + over.observationId.padEnd(24, '0') })
  const runStore = ingestRun(emptyStore(), {
    runId: 'r5', runDir: '/x/r5', createdUtc: '2026-01-01T00:00:00Z', target: '/p', scope: [],
    status: 'ok',
    observations: [
      at({ observationId: 'med', runId: 'r5', severity: 'Medium', path: 'm.py', line: 1 }),
      at({ observationId: 'none', runId: 'r5', severity: null, path: 'n.py', line: 1,
        challengeVerdict: 'UNSURE', traceVerdict: null }),
      at({ observationId: 'crit', runId: 'r5', severity: 'Critical', path: 'c.py', line: 1 }),
      at({ observationId: 'high2', runId: 'r5', severity: 'High', path: 'b.py', line: 9 }),
      at({ observationId: 'high1', runId: 'r5', severity: 'High', path: 'b.py', line: 2 }),
    ],
  }).store
  const detail = runDetailView(runStore, 'r5')
  assert.deepEqual(detail.cards.map(c => c.severity), ['Critical', 'High', 'High', 'Medium', null])
  // Ties break on path then line, so two reads of the same run never disagree.
  assert.deepEqual(detail.cards.filter(c => c.severity === 'High').map(c => c.line), [2, 9])
  console.log('issues-view-model run ordering: ok')
}

// The board lanes read worst-first too, and a finding the audit could not decide (UNSURE) is
// its own group: rated below Low, above the refuted ones it would otherwise blend into.
{
  const at = (over) => observation({ ...over, runId: 'r6',
    fingerprint: 'fp1:' + over.observationId.padEnd(24, '0') })
  const sixStore = ingestRun(emptyStore(), {
    runId: 'r6', runDir: '/x/r6', createdUtc: '2026-01-01T00:00:00Z', target: '/p', scope: [],
    status: 'ok',
    observations: [
      at({ observationId: 'low', severity: 'Low', path: 'l.py' }),
      at({ observationId: 'refuted', severity: null, path: 'r.py', bucket: 'refuted',
        challengeVerdict: 'NOT-A-DEFECT', traceVerdict: null }),
      at({ observationId: 'unsure', severity: null, path: 'u.py', bucket: 'manual-review',
        challengeVerdict: 'UNSURE', traceVerdict: null }),
      at({ observationId: 'med', severity: 'Medium', path: 'm.py' }),
      at({ observationId: 'crit', severity: 'Critical', path: 'c.py' }),
      at({ observationId: 'high', severity: 'High', path: 'h.py' }),
    ],
  }).store
  const inbox = boardView(sixStore).columns.inbox
  assert.deepEqual(inbox.map(c => c.path), ['c.py', 'h.py', 'm.py', 'l.py', 'u.py'])
  assert.deepEqual(inbox.map(c => c.unsure), [false, false, false, false, true])
  const run = runDetailView(sixStore, 'r6').cards
  assert.deepEqual(run.map(c => c.path), ['c.py', 'h.py', 'm.py', 'l.py', 'u.py', 'r.py'])
  assert.equal(run.find(c => c.path === 'r.py').unsure, false)
  console.log('issues-view-model board ordering and unsure: ok')
}

// A person's own decisions lead the false positives, or many refuted findings bury them. Newest first in each group.
{
  const closed = (id, suppressedBy, lastHumanUtc = null) => ({
    ...store.issues[0], id, humanState: 'suppressed', suppressedBy, lastHumanUtc,
  })
  const mixed = { ...store, issues: [closed('a1', 'audit'), closed('h1', 'human', '2026-01-03T00:00:00Z'), closed('a2', 'audit'), closed('h2', 'human', '2026-01-02T00:00:00Z')] }
  assert.deepEqual(archiveView(mixed).cards.map(c => c.id), ['h1', 'h2', 'a2', 'a1'])
}
console.log('issues-view-model false positive order: ok')

// Two audits that disagree: the page gets the latest record and the last one that reported a flaw.
{
  const at = (runId, over) => ({ runId, createdUtc: '2026-01-0' + runId.slice(1) + 'T00:00:00Z', status: 'ok', observations: [observation({ runId, ...over })] })
  const refutedNow = { severity: null, challengeVerdict: 'NOT-A-DEFECT', bucket: 'refuted' }
  const reported = ingestRun(emptyStore(), at('r1', {})).store
  const both = ingestRun(reported, at('r2', refutedNow)).store
  const { issue } = detailView(both, both.issues[0].id)
  assert.equal(issue.latestObservation.challengeVerdict, 'NOT-A-DEFECT')
  assert.equal(issue.earlierReport.runId, 'r1')
  assert.equal(detailView(reported, issue.id).issue.earlierReport, null, 'nothing disagrees with a single report')
}
console.log('issues-view-model disagreeing audits: ok')
