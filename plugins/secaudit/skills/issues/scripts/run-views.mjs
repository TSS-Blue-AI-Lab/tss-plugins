// plugins/secaudit/skills/issues/scripts/run-views.mjs
// What the pages about audits and hunters show. Pure projections of the store, like view-model.mjs.
import { classifyFinding } from '../../secaudit-generate-artifacts/scripts/report-contract.mjs'
import { recordOf } from './issue-store.mjs'
import { toCard, bySeverity } from './view-model.mjs'

const LEVELS = ['Critical', 'High', 'Medium', 'Low', 'Unsure']
const levelOf = card => card.severity ?? (card.unsure ? 'Unsure' : null)
const countLevels = cards => LEVELS
  .map(level => ({ level, count: cards.filter(card => levelOf(card) === level).length }))
  .filter(({ count }) => count > 0)

function isRefuted(record) {
  if (record.bucket) return record.bucket === 'refuted'
  try {
    return classifyFinding(record).bucket === 'refuted'
  } catch {
    return false                          // evidence of an old store: unknown is not refuted
  }
}

// One card per finding that audit reported, in that audit's own words, with the issue's state of
// today next to it. Chips, refuted count and table all come from here, so they always agree.
function runCards(store, runId) {
  return store.issues.flatMap(issue => issue.observations
    .filter(o => o.runId === runId)
    .map(observation => {
      const record = recordOf(issue, observation)
      // The rating of another audit would be wrong here, so a lost record shows none.
      if (!record) return { ...toCard(issue), severity: null, unsure: false, refuted: false, recorded: false, humanState: issue.humanState }
      const refuted = isRefuted(record)
      const severity = refuted ? null : record.severity ?? null
      return {
        ...toCard(issue),
        title: record.title, path: record.path, line: record.line, severity, refuted, recorded: true,
        unsure: severity == null && record.challengeVerdict === 'UNSURE',
        humanState: issue.humanState,
      }
    })).sort(bySeverity)
}

function durationOf({ createdUtc, publishedUtc }) {
  const ms = Date.parse(publishedUtc) - Date.parse(createdUtc)
  return ms >= 0 ? ms : null              // NaN, for a missing or broken date, is not >= 0 either
}

const huntersOf = run => (run?.hunters?.length > 0 ? run.hunters : null)

function runFacts(store, run) {
  const cards = runCards(store, run.runId)
  return {
    cards,
    facts: {
      runId: run.runId,
      createdUtc: run.createdUtc ?? null,
      durationMs: durationOf(run),
      severities: countLevels(cards),
      refuted: cards.filter(card => card.refuted).length,
      unrecorded: cards.filter(card => !card.recorded).length,
      hunters: huntersOf(run),
    },
  }
}

// A run id begins with its own UTC timestamp, so it is the one key every run has.
const byNewestFirst = (a, b) => (a.runId < b.runId ? 1 : a.runId > b.runId ? -1 : 0)

export function runsView(store, discovered) {
  const byId = new Map(store.importedRuns.map(r => [r.runId, r]))
  return {
    runs: discovered.map(({ runId, createdUtc, hasReport }) => {
      const imported = byId.get(runId)
      const run = imported ?? { runId, createdUtc }
      return { ...runFacts(store, run).facts, status: imported ? 'imported' : 'not-imported', hasReport: Boolean(hasReport) }
    }).sort(byNewestFirst),
  }
}

export function runDetailView(store, runId) {
  const imported = store.importedRuns.find(r => r.runId === runId)
  if (!imported) return null
  const { cards, facts } = runFacts(store, imported)
  return { revision: store.revision, ...facts, scope: imported.scope ?? null, cards }
}

export function huntersView(store, hunters) {
  const recorded = store.importedRuns.filter(huntersOf).sort(byNewestFirst)
  return {
    hunters: hunters.map(hunter => {
      const cards = store.issues
        .filter(issue => issue.class === hunter.id && issue.humanState !== 'suppressed')
        .map(issue => ({ ...toCard(issue), humanState: issue.humanState }))
        .sort(bySeverity)
      const used = recorded.filter(run => run.hunters.includes(hunter.id))
      return {
        ...hunter,
        cards,
        openSeverities: countLevels(cards.filter(card => card.humanState !== 'done')),
        usedIn: used.length,
        recordedRuns: recorded.length,
        lastRun: used.length > 0 ? { runId: used[0].runId, createdUtc: used[0].createdUtc ?? null } : null,
      }
    }),
  }
}
