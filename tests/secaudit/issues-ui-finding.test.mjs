// What the finding page says and offers, without a browser.
import assert from 'node:assert'
import { findingSections, findingLead, decisionPanel, evidenceLabel } from '../../plugins/secaudit/skills/issues/ui/format.js'

const finding = (observation, rest = {}) => ({
  humanState: 'inbox', suppressedBy: null, unsure: false,
  latestObservation: { challengeVerdict: 'DEFECT', ...observation }, ...rest,
})
const base = {
  challengeReason: 'no allowlist', traceReason: 'nothing checks the id', impact: 'reads all data', remediation: 'add one',
  traceVerdict: 'REACHABLE', attackPath: [{ step: 'GET /x', at: null }, { step: 'db.raw', at: 'a.js:5' }], condition: null,
}
const reachable = finding({ ...base, alsoAt: ['b.js:7'], alsoFoundAs: [{ class: 'xss', at: 'c.js:9' }] })
const reachableWithTest = finding({ ...base, dynamicTest: 'expect a 400' })
const needsProof = finding({ ...base, traceVerdict: 'NEEDS-PROOF', traceReason: 'depends on the proxy', dynamicTest: 'Send a request through it' })
const unsure = finding({ challengeVerdict: 'UNSURE', challengeReason: 'depends on the CDN' }, { unsure: true })
const refuted = finding({ challengeVerdict: 'NOT-A-DEFECT', challengeReason: 'a public key' }, { humanState: 'suppressed', suppressedBy: 'audit' })
const unreachable = finding({ ...base, traceVerdict: 'UNREACHABLE', traceReason: 'only a constant arrives' }, { humanState: 'suppressed', suppressedBy: 'audit' })
const oldReachable = finding({ traceVerdict: 'REACHABLE', traceEvidence: 'One sentence.', challengeReason: 'no allowlist' })

// Two audits disagree: an earlier one reported it, the latest one did not. The issue stays open.
const overruled = finding(refuted.latestObservation, { earlierReport: reachable.latestObservation })
const nowUnsure = finding(unsure.latestObservation, { unsure: false, earlierReport: reachable.latestObservation })
const noPath = finding({ ...base, traceVerdict: 'NEEDS-PROOF', attackPath: null, condition: 'the proxy is off',
  traceReason: 'Unknown whether the proxy filters it.', traceEvidence: 'Only if: the proxy is off — Unknown whether the proxy filters it.' })

const titles = issue => findingSections(issue).map(s => s.title)
const section = (issue, key) => findingSections(issue).find(s => s.key === key)

assert.deepEqual(titles(reachable), ['How it is reached', 'Other places', 'How to fix it', 'Why the audit flagged it'])
assert.equal(section(reachable, 'places').text, 'b.js:7\nxss at c.js:9')
assert.deepEqual(titles(reachableWithTest).at(-1), 'How to test the fix')
assert.deepEqual(titles(needsProof), ['How it is reached', 'Prove it first', 'How to fix it', 'Why the audit flagged it'])
assert.equal(section(needsProof, 'proof').text, 'depends on the proxy\n\nSend a request through it')
assert.equal(section(needsProof, 'why').text, 'no allowlist')
assert.deepEqual(titles(unsure), ['What is still open'])
assert.deepEqual(titles(refuted), ['Why the audit ruled it out'])
assert.equal(section(unreachable, 'why').text, 'only a constant arrives')
assert.equal(section(reachable, 'why').text, 'no allowlist\n\nnothing checks the id')
// An old finding shows its trace text once, not twice.
assert.equal(findingSections(oldReachable).filter(s => (s.text ?? s.path.text) === 'One sentence.').length, 1)
assert.deepEqual(findingSections(finding({})), [], 'an empty field gives no section')

assert.deepEqual(titles(overruled), ['Why the audit ruled it out', ...titles(reachable)])
assert.deepEqual(titles(nowUnsure), ['What is still open', ...titles(reachable)])
assert.deepEqual(section(overruled, 'path').path.steps, base.attackPath)
// The reason is never shown as the way in, and the condition stays without steps.
assert.deepEqual(section(noPath, 'path').path, { steps: null, condition: 'the proxy is off', text: null })
assert.equal(section(noPath, 'proof').text, 'Unknown whether the proxy filters it.')

assert.equal(findingLead(overruled), 'The latest audit ruled this out, but an earlier one reported it. It still needs your answer.\n\nThe earlier audit said: reads all data')
assert.equal(findingLead(nowUnsure), 'The latest audit could not decide whether this is a real defect, but an earlier one reported it. It still needs your answer.\n\nThe earlier audit said: reads all data')
assert.equal(findingLead({ ...refuted, humanState: 'inbox', suppressedBy: null }), 'The audit ruled this out. It still needs your answer.')
assert.equal(findingLead({ ...refuted, humanState: 'confirmed', suppressedBy: null }), 'The audit ruled this out.')
assert.equal(findingLead(reachable), 'reads all data')
assert.equal(findingLead(finding({})), null)
assert.equal(findingLead(unsure), 'The audit could not decide whether this is a real defect. It needs your answer.')
assert.equal(findingLead({ ...unsure, humanState: 'confirmed' }), 'The audit could not decide whether this is a real defect.')
assert.equal(findingLead(refuted), 'The audit ruled this out. It needs no review.')

const panel = (humanState, allowed, suppressedBy = null) => {
  const { title, actions, note } = decisionPanel({ humanState, suppressedBy }, allowed)
  return [title, actions.map(a => [a.action, a.label, a.kind].join('|')), note]
}
assert.deepEqual(decisionPanel(reachable, ['confirm', 'false-positive']), {
  title: 'Is this a real problem?',
  actions: [
    { action: 'confirm', label: 'Confirm finding', kind: 'primary' },
    { action: 'false-positive', label: 'False positive', kind: 'outline' },
  ],
  note: 'A false positive stays out of every future audit until you restore it.',
})
assert.deepEqual(panel('confirmed', ['done', 'false-positive', 'reopen']),
  ['Confirmed', ['done|Mark done|primary', 'false-positive|False positive|outline', 'reopen|Undo|link'], null])
assert.deepEqual(panel('done', ['reopen', 'false-positive']),
  ['Done', ['reopen|Reopen|outline', 'false-positive|False positive|outline'], null])
assert.deepEqual(panel('suppressed', ['restore'], 'human'), ['Marked as false positive', ['restore|Undo|outline'], null])
assert.deepEqual(panel('suppressed', ['restore'], 'audit'), ['Refuted by the audit', ['restore|Restore to inbox|outline'], null])
assert.deepEqual(panel('inbox', ['confirm'])[1], ['confirm|Confirm finding|primary'], 'only what the server allows')

assert.deepEqual([reachable, needsProof, unsure, refuted, unreachable, finding({})].map(i => evidenceLabel(i.latestObservation)),
  ['Reachable', 'Needs runtime proof', 'Audit could not decide', 'Refuted by the audit', 'Not reachable', 'Not recorded'])

console.log('issues-ui-finding: ok')
