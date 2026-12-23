// tests/secaudit/issues-sync-summary.test.mjs
// The sentences a user reads after an audit. Each outcome must say what happened and where the
// issue is now, in the words the board itself uses.
import assert from 'node:assert'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describeChanges, EMPTY_SUMMARY } from '../../plugins/secaudit/skills/issues/scripts/sync.mjs'

const only = (key, n) => describeChanges({ ...EMPTY_SUMMARY(), [key]: n })

assert.deepEqual(describeChanges(EMPTY_SUMMARY()), ['Nothing changed on the board.'])
assert.deepEqual(only('new', 1), ['1 new issue, waiting in "Audit inbox".'])
assert.deepEqual(only('new', 2), ['2 new issues, waiting in "Audit inbox".'])
for (const key of Object.keys(EMPTY_SUMMARY())) {
  const lines = only(key, 3)
  assert.equal(lines.length, 1, key + ' has its own sentence')
  assert.match(lines[0], /^3 /, key)
}
// An issue the audit archived can match again too, so this must not claim a person dismissed it.
assert.match(only('suppressed', 1)[0], /dismissed by a person or ruled out by the audit/)
// The board has no merge action; do not send anyone looking for one.
assert.match(only('ambiguous', 1)[0], /no merge button/)

// Quoted labels must exist on the board, or the sentence points nowhere.
const ui = ['app.js', 'board.js'].map(name => readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..',
  'plugins/secaudit/skills/issues/ui', name), 'utf8')).join('\n')
for (const key of Object.keys(EMPTY_SUMMARY())) {
  for (const [, label] of only(key, 1)[0].matchAll(/"([^"]+)"/g)) {
    assert.ok(ui.includes("'" + label + "'"), 'the board has no label "' + label + '"')
  }
}
console.log('PASS issues-sync-summary')
