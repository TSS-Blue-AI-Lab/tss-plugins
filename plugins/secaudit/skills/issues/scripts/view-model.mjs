// plugins/secaudit/skills/issues/scripts/view-model.mjs
// A pure projection of the store into what the board shows. No I/O, no dates, no randomness:
// every view is a deterministic function of the store, which is what makes the UI testable
// without a browser.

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

// Observations stored by older versions have neither list.
const otherPlaces = ({ alsoAt = [], alsoFoundAs = [] }) =>
  [...alsoAt, ...alsoFoundAs.map(o => o.class + ' at ' + o.at)].join('\n')

const SECTIONS = [
  { key: 'location', label: 'Location', from: o => o.path + ':' + o.line },
  { key: 'challenge', label: 'Challenge', from: o => o.challengeReason },
  { key: 'trace', label: 'Trace evidence', from: o => o.traceEvidence },
  { key: 'places', label: 'Other places', from: otherPlaces },
  { key: 'impact', label: 'Impact', from: o => o.impact },
  { key: 'remediation', label: 'Remediation', from: o => o.remediation },
  { key: 'dynamicTest', label: 'Dynamic test', from: o => o.dynamicTest },
]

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
  return { ...last, ...(issue.evidence?.[last.observationId] ?? {}) }
}

// Unrated because Challenge could not decide — not refuted. Read from the latest evidence, which
// every stored observation keeps, so older stores without a bucket still qualify.
const isUnsure = issue =>
  issue.severity == null && latestObservationRecord(issue).challengeVerdict === 'UNSURE'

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
    columns[issue.humanState].push(toCard(issue))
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

export function archiveView(store) {
  return {
    revision: store.revision,
    cards: store.issues.filter(i => i.humanState === 'suppressed')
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
  // Every emitted field, verbatim. An empty field yields NO section rather than an empty one:
  // an invented "Impact: n/a" reads as an audit finding that was never made.
  const sections = SECTIONS
    .map(s => ({ key: s.key, label: s.label, text: s.from(latest) }))
    .filter(s => typeof s.text === 'string' && s.text.trim().length > 0)
  return {
    revision: store.revision,
    issue: { ...issue, unsure: isUnsure(issue), latestObservation: latest },
    // Same source as the card's buttons, so the detail can never offer a rejected move either.
    allowedActions: ALLOWED[issue.humanState] ?? [],
    facts: seenFacts(store, issue),
    sections,
  }
}
