// plugins/secaudit/skills/issues/scripts/view-model.mjs
// A pure projection of the store into what the board shows. No I/O, no dates, no randomness:
// every view is a deterministic function of the store, which is what makes the UI testable
// without a browser.

import { recordOf } from './issue-store.mjs'

// Mirrors issue-store.mjs' transition table, which in turn follows the mockup's detail
// actions: the primary action per state, plus False positive
// everywhere except the archive itself. Deriving the buttons from the same rules the store
// enforces is what stops the UI from offering a move that will be rejected on click.
const ALLOWED = {
  inbox: ['confirm', 'false-positive'],
  confirmed: ['done', 'false-positive', 'reopen'],
  done: ['reopen', 'false-positive'],
  suppressed: ['restore'],
}

// A run's record is read by a human deciding what to look at first, so it leads with the worst
// thing the run found. Severity order is the report contract's own (Critical, High, Medium,
// Low). A finding awaiting a defect determination (Challenge said UNSURE) comes next as its own
// group, and a refuted one sorts last — both because the audit did not rate them, not because
// they are harmless. Path and line break ties so the order is stable between reads.
const SEVERITY_RANK = new Map([['Critical', 0], ['High', 1], ['Medium', 2], ['Low', 3]])
const UNSURE_RANK = 4
const severityRank = card => SEVERITY_RANK.get(card.severity) ?? (card.unsure ? UNSURE_RANK : 99)

export function bySeverity(a, b) {
  const rank = severityRank(a) - severityRank(b)
  if (rank !== 0) return rank
  const path = a.path.toLowerCase().localeCompare(b.path.toLowerCase())
  if (path !== 0) return path
  return (a.line ?? 0) - (b.line ?? 0)
}

function latestObservationRecord(issue) {
  const last = issue.observations[issue.observations.length - 1]
  return { ...last, ...recordOf(issue, last) }
}

// The last audit that reported a real defect, when the latest one refuted it or could not decide.
// The issue stays open then, so the reviewer needs both.
const isReport = o => o.challengeVerdict === 'DEFECT' && o.traceVerdict !== 'UNREACHABLE'
function earlierReport(issue) {
  if (isReport(latestObservationRecord(issue))) return null
  return issue.observations.map(o => recordOf(issue, o)).findLast(o => o && isReport(o)) ?? null
}

// Unrated because Challenge could not decide — not refuted. Read from the latest evidence, which
// every stored observation keeps, so older stores without a bucket still qualify.
const isUnsure = issue =>
  issue.severity == null && latestObservationRecord(issue).challengeVerdict === 'UNSURE'

const NEARBY_LINES = 3

// An agent can name another line, or another kind of flaw, for something a person already dismissed,
// and then it arrives as a new issue. It may also be a different flaw, so this only points at the
// dismissed one and never hides anything. One audit that reported both saw two flaws.
function mayRepeat(store, issue) {
  if (issue.humanState !== 'inbox') return null
  const declarationOf = i => latestObservationRecord(i).declaration ?? null
  const runs = new Set(issue.observations.map(o => o.runId))
  const declaration = declarationOf(issue)
  const close = store.issues.filter(other => {
    if (other.humanState !== 'suppressed' || other.suppressedBy === 'audit' || other.path !== issue.path) return false
    if (other.observations.some(o => runs.has(o.runId))) return false
    const known = declarationOf(other)
    if (declaration && declaration === known) return true
    // A decorator above a function counts as the function before it, so a line close by is enough.
    const near = Math.abs(other.line - issue.line) <= NEARBY_LINES
    return other.class === issue.class && (near || !declaration || !known)
  })
  const match = close.find(other => other.class === issue.class) ?? close[0]
  return match ? { id: match.id, title: match.title } : null
}

export function toCard(issue) {
  return {
    id: issue.id,
    class: issue.class,
    path: issue.path,
    line: issue.line,
    title: issue.title,
    severity: issue.severity,          // null stays null: a missing severity is not invented
    unsure: isUnsure(issue),
    ambiguous: Boolean(issue.ambiguous),
    // 'human' (a reviewer dismissed it) or 'audit' (the audit refuted it); null on the board.
    suppressedBy: issue.humanState === 'suppressed' ? (issue.suppressedBy ?? 'human') : null,
    observationCount: issue.observations.length,
    lastSeenRunId: issue.lastSeenRunId,
    allowedActions: ALLOWED[issue.humanState] ?? [],
  }
}

export function boardView(store) {
  const columns = { inbox: [], confirmed: [], done: [] }
  let archivedCount = 0
  let ambiguousCount = 0
  for (const issue of store.issues) {
    if (issue.ambiguous) ambiguousCount += 1
    if (issue.humanState === 'suppressed') { archivedCount += 1; continue }
    columns[issue.humanState].push({ ...toCard(issue), mayRepeat: mayRepeat(store, issue) })
  }
  // Each lane reads worst-first, like a run's record.
  for (const cards of Object.values(columns)) cards.sort(bySeverity)
  return { revision: store.revision, columns, archivedCount, ambiguousCount }
}

// Why the audit closed it. A person's decision carries no reason, so none is invented.
function closingReason(issue) {
  if (issue.suppressedBy !== 'audit') return null
  const latest = latestObservationRecord(issue)
  const reason = latest.traceVerdict === 'UNREACHABLE'
    ? latest.traceReason ?? latest.traceEvidence
    : latest.challengeReason
  return reason ?? null
}

// A person's own decisions come first, or many refuted findings bury them. The latest decision
// leads; what the audit closed has no decision, so there the latest finding leads.
export function archiveView(store) {
  const closed = store.issues.filter(i => i.humanState === 'suppressed').reverse()
  const byAudit = issue => Number(issue.suppressedBy === 'audit')
  const decided = issue => Date.parse(issue.lastHumanUtc) || 0
  return {
    revision: store.revision,
    cards: closed.sort((a, b) => byAudit(a) - byAudit(b) || decided(b) - decided(a))
      .map(issue => ({ ...toCard(issue), reason: closingReason(issue) })),
  }
}

// "First seen" is the oldest run that reported it, also when that run was imported late.
function seenFacts(store, issue) {
  const seen = new Set(issue.observations.map(o => o.runId))
  const dates = store.importedRuns.filter(r => seen.has(r.runId) && r.createdUtc).map(r => r.createdUtc).sort()
  return { firstSeenUtc: dates[0] ?? null, seenIn: seen.size, runCount: store.importedRuns.length }
}

export function detailView(store, issueId) {
  const issue = store.issues.find(i => i.id === issueId)
  if (!issue) return null
  const latest = latestObservationRecord(issue)
  return {
    revision: store.revision,
    issue: {
      ...issue, unsure: isUnsure(issue), latestObservation: latest,
      earlierReport: earlierReport(issue), mayRepeat: mayRepeat(store, issue),
    },
    // Same source as the card's buttons, so the detail can never offer a rejected move either.
    allowedActions: ALLOWED[issue.humanState] ?? [],
    facts: seenFacts(store, issue),
  }
}
