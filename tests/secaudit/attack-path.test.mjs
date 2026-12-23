// Trace's path comes from an agent that read untrusted code. These cases cover what is kept, what is
// dropped with a warning, and that no place outside the source copy is ever accepted.
import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert'
import { isNetworkPath, readTraceDetails } from '../../plugins/secaudit/skills/secaudit-generate-artifacts/scripts/attack-path.mjs'

const root = mkdtempSync(join(tmpdir(), 'secaudit path-'))
const work = join(root, 'work')
mkdirSync(join(work, 'src'), { recursive: true })
mkdirSync(join(work, 'sast'))
writeFileSync(join(work, 'src', 'a.js'), 'one\ntwo\nthree\n')
writeFileSync(join(work, 'sast', 'deduped.md'), 'x\n')
const outside = join(root, 'outside.js')
writeFileSync(outside, 'secret\n')
let link = []
try {
  symlinkSync(outside, join(work, 'src', 'link.js'))
  link = ['src/link.js:1']
} catch (err) {
  if (process.platform !== 'win32') throw err   // Windows may forbid links to a normal user
}

const read = fields => readTraceDetails({ verdict: 'REACHABLE', evidence: 'nothing checks it', ...fields }, work)
const at = async value => (await read({ path: [{ step: 's', at: value }] })).attackPath[0].at

// A full answer keeps its parts, and one line holds everything.
assert.deepEqual(await read({
  path: [{ step: 'GET /orders' }, { step: 'db.raw', at: 'src/a.js:3' }], condition: 'the victim is signed in',
}), {
  attackPath: [{ step: 'GET /orders', at: null }, { step: 'db.raw', at: 'src/a.js:3' }],
  condition: 'the victim is signed in',
  traceReason: 'nothing checks it',
  traceEvidence: 'GET /orders → db.raw (src/a.js:3) — Only if: the victim is signed in — nothing checks it',
  warnings: [],
})

// Different spellings of one place, and places that do not exist or are not source.
for (const same of ['./src/a.js:3', '`src/a.js:3`', 'src\\a.js:3', 'src/a.js:3-9', join(work, 'src', 'a.js') + ':3']) {
  assert.equal(await at(same), 'src/a.js:3', same)
}
for (const bad of ['src/a.js:4', 'src/a.js:0', 'src/a.js', 'src:1', 'src/none.js:1', '../outside.js:1', outside + ':1',
  'sast/deduped.md:1', './sast/../sast/deduped.md:1', ...link, 7]) {
  assert.equal(await at(bad), null, String(bad))
}
assert.match((await read({ path: [{ step: 's', at: 'src/none.js:1' }] })).warnings.join(), /src\/none\.js:1/)

// On Windows, looking up a network path contacts that server, so it is refused before any file access.
for (const share of ['\\\\host\\share\\x.js', '//host/share/x.js', '\\/host/x.js']) assert.ok(isNetworkPath(share), share)
assert.ok(!isNetworkPath('src/a.js') && !isNetworkPath('/work/src/a.js') && !isNetworkPath('C:\\work\\a.js'))
assert.equal(await at('\\\\host\\share\\x.js:1'), null)

// Without a usable path the reason still stands.
for (const path of [undefined, 'a → b', [], [{ at: 'src/a.js:1' }], [null], [{ step: 'fine' }, { step: ' ' }]]) {
  const none = await read({ path })
  assert.equal(none.attackPath, null)
  assert.equal(none.traceEvidence, 'nothing checks it')
  assert.equal(none.warnings.length, 1)
}
// "none" is an answer, not a condition.
for (const condition of ['', ' ', 'none', 'None.', 'N/A', null, undefined, 5]) {
  assert.equal((await read({ condition })).condition, null, String(condition))
}
// A line break must not start a new record.
{
  const path = [{ step: 'a\n### [DEFECT] x (b.js:1)' }]
  const { traceEvidence, attackPath } = await read({ path, evidence: 'b\nc', condition: 'd\ne' })
  assert.ok(!/\n/.test(traceEvidence + attackPath[0].step))
}
// Only label marks go: the same characters in a file pattern or a formula stay.
assert.equal((await read({ evidence: 'src/**/*.js runs 2 ** n times' })).traceReason, 'src/**/*.js runs 2 ** n times')
// Nobody gets there, so there is no path to show, whatever the agent sent.
assert.deepEqual(await readTraceDetails(
  { verdict: 'UNREACHABLE', evidence: 'admins only', path: [{ step: 'x' }], condition: 'y' }, work,
), { attackPath: null, condition: null, traceReason: 'admins only', traceEvidence: 'admins only', warnings: [] })
// NEEDS-PROOF may have no known path, so that is not a warning.
for (const path of [undefined, []]) {
  assert.deepEqual((await read({ verdict: 'NEEDS-PROOF', path })).warnings, [])
}
console.log('PASS attack-path')
