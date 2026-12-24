// tests/secaudit/issues-repeat-audits.test.mjs
// What a second audit may do to an issue somebody already decided about.
import assert from 'node:assert'
import { emptyStore, ingestRun, applyTransition } from '../../plugins/secaudit/skills/issues/scripts/issue-store.mjs'
import { boardView, detailView } from '../../plugins/secaudit/skills/issues/scripts/view-model.mjs'

const VERDICTS = {
  confirmed: { challengeVerdict: 'DEFECT', traceVerdict: 'REACHABLE', bucket: 'confirmed', severity: 'High' },
  proof: { challengeVerdict: 'DEFECT', traceVerdict: 'NEEDS-PROOF', bucket: 'manual-review', severity: 'High' },
  unsure: { challengeVerdict: 'UNSURE', traceVerdict: null, bucket: 'manual-review', severity: null },
  refuted: { challengeVerdict: 'NOT-A-DEFECT', traceVerdict: null, bucket: 'refuted', severity: null },
  unreachable: { challengeVerdict: 'DEFECT', traceVerdict: 'UNREACHABLE', bucket: 'refuted', severity: null },
}
const obs = (print, over = {}) => ({
  observationId: 'id-' + print, class: 'sqli', path: 'a.js', line: 4, title: 'Finding ' + print,
  declaration: 'show', ...VERDICTS.confirmed, fingerprint: 'fp1:' + print.repeat(24), ...over,
})
const audit = (store, day, ...observations) => {
  const runId = 'r' + day
  return ingestRun(store, { status: 'ok', runId, createdUtc: `2026-01-${day}T00:00:00Z`,
    observations: observations.map(o => ({ ...o, runId })) })
}
const decide = (store, ...actions) => actions.reduce((s, action) => applyTransition(s, {
  issueId: s.issues[0].id, action, revision: s.revision, utc: '2026-01-15T00:00:00Z' }).store, store)

const first = audit(emptyStore(), '10', obs('1')).store
const done = decide(first, 'confirm', 'done')
const dismissed = decide(first, 'false-positive')

// A Done issue: the verdict of the later audit decides where it goes.
for (const [verdict, state, outcome] of [
  ['confirmed', 'confirmed', 'reopened'],
  ['proof', 'confirmed', 'reopened'],
  ['unsure', 'inbox', 'recheck'],
  ['refuted', 'done', 'repeat'],
  ['unreachable', 'done', 'repeat'],
]) {
  const { store, outcomes } = audit(done, '20', obs('1', VERDICTS[verdict]))
  assert.equal(store.issues.length, 1)
  assert.equal(store.issues[0].humanState, state, 'done, then ' + verdict)
  assert.equal(outcomes[0].outcome, outcome, 'done, then ' + verdict)
  assert.equal(store.issues[0].observations.length, 2, 'the evidence is kept')
}
// An audit older than the decision still moves nothing.
assert.equal(audit(done, '12', obs('1', VERDICTS.unsure)).store.issues[0].humanState, 'done')

// A dismissed issue stays dismissed whatever a later audit says.
for (const verdict of Object.keys(VERDICTS)) {
  assert.equal(audit(dismissed, '20', obs('1', VERDICTS[verdict])).store.issues[0].humanState, 'suppressed', verdict)
}

// A new finding close to a dismissed one stays in the inbox and names the dismissed one.
const repeatOf = (store, observation, day = '20') => {
  const next = audit(store, day, observation).store
  const [card] = boardView(next).columns.inbox
  const shown = detailView(next, card.id).issue.mayRepeat
  assert.deepEqual(shown, card.mayRepeat, 'card and page agree')
  return shown
}
const known = { id: dismissed.issues[0].id, title: 'Finding 1' }
assert.deepEqual(repeatOf(dismissed, obs('2', { line: 3 })), known, 'another line of the function')
assert.deepEqual(repeatOf(dismissed, obs('2', { class: 'idor' })), known, 'another hunter, same function')
assert.equal(repeatOf(dismissed, obs('2', { declaration: 'list', line: 40 })), null, 'another function')
// A decorator or route line above a function counts as the function before it, so a few lines matter more.
assert.deepEqual(repeatOf(dismissed, obs('2', { declaration: 'list', line: 5 })), known, 'the line next to it')
assert.equal(repeatOf(dismissed, obs('2', { declaration: 'list', line: 5, class: 'idor' })), null)
assert.equal(repeatOf(dismissed, obs('2', { path: 'b.js' })), null, 'another file')
// Without a function on both sides, only the same kind of flaw in the same file is close enough.
assert.deepEqual(repeatOf(dismissed, obs('2', { declaration: null })), known)
assert.equal(repeatOf(dismissed, obs('2', { declaration: null, class: 'idor' })), null)

// Only a person's dismissal counts, and restoring it takes the label away.
assert.equal(repeatOf(done, obs('2')), null)
assert.equal(repeatOf(audit(emptyStore(), '10', obs('1', VERDICTS.refuted)).store, obs('2')), null)
const restored = decide(audit(dismissed, '20', obs('2')).store, 'restore')
assert.ok(boardView(restored).columns.inbox.every(card => card.mayRepeat === null))

// One audit that reported both saw two flaws, so neither repeats the other.
const both = decide(audit(emptyStore(), '10', obs('1'), obs('2')).store, 'false-positive')
assert.equal(boardView(both).columns.inbox[0].mayRepeat, null)

// Once a person confirmed the new one, the question is settled.
const twin = audit(dismissed, '20', obs('2')).store
const settled = applyTransition(twin, { issueId: twin.issues[1].id, action: 'confirm',
  revision: twin.revision, utc: '2026-01-21T00:00:00Z' }).store
assert.equal(boardView(settled).columns.confirmed[0].mayRepeat, null)

console.log('issues-repeat-audits: ok')
