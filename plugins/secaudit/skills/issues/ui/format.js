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
