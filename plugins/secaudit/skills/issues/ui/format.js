// Page logic without page code, so plain Node tests cover it.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December']
export const NOT_RECORDED = 'Not recorded'

function withDate(utc, format) {
  const date = new Date(utc ?? NaN)
  return Number.isNaN(date.getTime()) ? NOT_RECORDED : format(date)
}
const dayMonthYear = nameOf => date => `${date.getUTCDate()} ${nameOf(MONTHS[date.getUTCMonth()])} ${date.getUTCFullYear()}`
export const formatDate = utc => withDate(utc, dayMonthYear(name => name.slice(0, 3)))
export const formatLongDate = utc => withDate(utc, dayMonthYear(name => name))
export const formatTime = utc => withDate(utc, date => date.toISOString().slice(11, 16) + ' UTC')

export function formatDuration(ms) {
  if (ms == null) return NOT_RECORDED
  if (ms < 60000) return 'Under 1 min'
  const minutes = Math.round(ms / 60000)
  const parts = [[Math.floor(minutes / 60), 'h'], [minutes % 60, 'min']]
  return parts.filter(([count]) => count > 0).map(part => part.join(' ')).join(' ')
}

// A class this version does not know keeps its short name.
export const weaknessName = (hunters, id) => hunters.find(h => h.id === id)?.name ?? id

// Names in the reading order of the hunters page; unknown ones last.
export function hunterNames(ids, hunters) {
  const known = hunters.filter(h => ids.includes(h.id))
  return [...known.map(h => h.name), ...ids.filter(id => !known.some(h => h.id === id))]
}

export function hunterSummary(ids, hunters) {
  if (!ids) return null
  const names = hunterNames(ids, hunters)
  return {
    title: ids.length === hunters.length ? `All ${ids.length} hunters` : `${ids.length} of ${hunters.length} hunters`,
    first: names.slice(0, 2),
    more: Math.max(0, names.length - 2),
  }
}

// Audits from before the attack path had its own field wrote it as text with arrows.
export function pathSteps({ attackPath, condition, traceEvidence }) {
  if (attackPath?.length > 0) return { steps: attackPath, condition: condition ?? null, text: null }
  const parts = (traceEvidence ?? '').split(/→|->/).map(part => part.trim()).filter(Boolean)
  if (parts.length > 1) {
    return { steps: parts.map(step => ({ step, at: null })), condition: condition ?? null, text: null }
  }
  return { steps: null, condition: condition ?? null, text: parts[0] ?? null }
}

export function statusLabel({ humanState, suppressedBy }) {
  if (humanState === 'suppressed') return suppressedBy === 'audit' ? 'Refuted by the audit' : 'Dismissed by a reviewer'
  return { inbox: 'Awaiting review', confirmed: 'Confirmed', done: 'Done' }[humanState] ?? humanState
}

export function queuePosition(queue, id) {
  const at = queue?.indexOf(id) ?? -1
  if (at < 0) return null
  return { index: at + 1, total: queue.length, previous: queue[at - 1] ?? null, next: queue[at + 1] ?? null }
}

// Each call to begin() makes earlier answers stale, so a slow one never replaces a newer page.
export function latestOnly() {
  let current = 0
  return () => {
    const mine = ++current
    return () => mine === current
  }
}

// `code` in backticks, as the audit writes it. An unpaired backtick stays as it is.
export const codeParts = text => text.split(/(`[^`]+`)/).filter(Boolean).map(part =>
  (/^`[^`]+`$/.test(part) ? { text: part.slice(1, -1), code: true } : { text: part, code: false }))

export function matchesSearch(card, query, hunters) {
  const text = [card.id, card.title, card.path, weaknessName(hunters, card.class)].join(' ')
  return text.toLowerCase().includes(query.trim().toLowerCase())
}

export const filterClosed = (cards, { query, closedBy }, hunters) => cards.filter(card =>
  (closedBy === 'all' || card.suppressedBy === closedBy) && matchesSearch(card, query, hunters))

export const groupHunters = hunters => [...new Set(hunters.map(h => h.group))]
  .map(group => ({ group, hunters: hunters.filter(h => h.group === group) }))

// --- The finding page ---
const isRefuted = o => o.challengeVerdict === 'NOT-A-DEFECT' || o.traceVerdict === 'UNREACHABLE'
const paragraphs = (...texts) => texts.filter(text => text?.trim()).join('\n\n')

// Observations stored by older versions have neither list.
const otherPlaces = ({ alsoAt, alsoFoundAs }) =>
  [...(alsoAt ?? []), ...(alsoFoundAs ?? []).map(other => other.class + ' at ' + other.at)].join('\n')

// Sections with text, in reading order. The page draws 'path' from pathSteps instead of its text.
export function findingSections(issue) {
  const o = issue.latestObservation
  const needsProof = o.traceVerdict === 'NEEDS-PROOF'
  const { steps, text } = pathSteps(o)
  const sections = isRefuted(o)
    ? [['why', 'Why the audit ruled it out',
      o.traceVerdict === 'UNREACHABLE' ? o.traceReason ?? o.traceEvidence : o.challengeReason]]
    : [
      ['path', 'How it is reached', steps ? steps.map(s => s.step).join('\n') : text],
      ['open', 'What is still open', issue.unsure ? o.challengeReason : null],
      ['places', 'Other places', otherPlaces(o)],
      ['proof', 'Prove it first', needsProof ? paragraphs(o.traceReason, o.dynamicTest) : null],
      ['fix', 'How to fix it', o.remediation],
      ['why', 'Why the audit flagged it',
        issue.unsure ? null : paragraphs(o.challengeReason, needsProof ? null : o.traceReason)],
      ['test', 'How to test the fix', needsProof ? null : o.dynamicTest],
    ]
  // An empty section would read as a finding the audit never made.
  return sections.filter(([, , body]) => body?.trim()).map(([key, title, body]) => ({ key, title, text: body }))
}

export function findingLead(issue) {
  if (isRefuted(issue.latestObservation)) return 'The audit ruled this out. It needs no review.'
  if (issue.unsure) {
    return 'The audit could not decide whether this is a real defect.'
      + (issue.humanState === 'inbox' ? ' It needs your answer.' : '')
  }
  return issue.latestObservation.impact ?? null
}

export function evidenceLabel(observation) {
  if (observation.traceVerdict === 'UNREACHABLE') return 'Not reachable'
  if (isRefuted(observation)) return 'Refuted by the audit'
  if (observation.challengeVerdict === 'UNSURE') return 'Audit could not decide'
  return { REACHABLE: 'Reachable', 'NEEDS-PROOF': 'Needs runtime proof' }[observation.traceVerdict] ?? NOT_RECORDED
}

const falsePositive = ['false-positive', 'False positive', 'outline']
const PANELS = {
  inbox: ['Is this a real problem?', [['confirm', 'Confirm finding', 'primary'], falsePositive]],
  confirmed: ['Confirmed', [['done', 'Mark done', 'primary'], falsePositive, ['reopen', 'Undo', 'link']]],
  done: ['Done', [['reopen', 'Reopen', 'outline'], falsePositive]],
  dismissed: ['Marked as false positive', [['restore', 'Undo', 'outline']]],
  refuted: ['Refuted by the audit', [['restore', 'Restore to inbox', 'outline']]],
}

export function decisionPanel({ humanState, suppressedBy }, allowedActions) {
  const closedKey = suppressedBy === 'audit' ? 'refuted' : 'dismissed'
  const [title, actions] = PANELS[humanState === 'suppressed' ? closedKey : humanState]
  return {
    title,
    actions: actions.filter(([action]) => allowedActions.includes(action))
      .map(([action, label, kind]) => ({ action, label, kind })),
    note: humanState === 'inbox' ? 'A false positive stays out of every future audit until you restore it.' : null,
  }
}
