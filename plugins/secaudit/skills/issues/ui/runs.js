// The audit runs list and the page of one audit.
import { el, button, pageHead, pathText, severityChips, severityTag, table, issueCell, topBar } from './dom.js'
import {
  formatDate, formatLongDate, formatTime, formatDuration, hunterSummary, hunterNames,
  weaknessName, statusLabel, NOT_RECORDED,
} from './format.js'

const notRecorded = () => el('span', 'muted', NOT_RECORDED)
const titleOf = (run, format) => (run.createdUtc ? 'Audit of ' + format(run.createdUtc) : 'Audit ' + run.runId)
const refutedText = count => `${count} refuted by the audit`

function dateCell(app, run) {
  const text = el('div', 'cell-title',
    el('span', 'cell-name', formatDate(run.createdUtc)), el('span', 'run-time', formatTime(run.createdUtc)))
  if (run.status !== 'imported') return text
  const view = { name: 'runDetail', runId: run.runId, title: titleOf(run, formatDate) }
  return button('run-open', () => app.navigate(view), text)
}

function issuesCell({ status, hasReport, severities, refuted }) {
  if (status !== 'imported') {
    return el('span', '', hasReport
      ? 'Not imported yet. Open the board again to import it.'
      : 'No report found, so nothing was imported.')
  }
  if (severities.length === 0 && refuted === 0) return el('span', '', 'No issues')
  return el('div', '',
    severities.length > 0 ? severityChips(severities) : null,
    refuted > 0 ? el('div', 'run-refuted', refutedText(refuted)) : null)
}

// With two names or fewer there is nothing to open.
function huntersCell(ids, hunters) {
  const summary = hunterSummary(ids, hunters)
  if (!summary) return notRecorded()
  const title = el('span', 'run-hunters-title', summary.title)
  const first = el('span', 'run-hunters-first', summary.first.join(', '))
  if (summary.more === 0) return el('div', 'run-hunters', title, first)
  first.append(' ', el('span', 'run-more', `+${summary.more} more`))
  return el('details', 'run-details',
    el('summary', 'run-hunters', title, first, el('span', 'run-less', 'Show less')),
    el('p', 'run-names', hunterNames(ids, hunters).join(', ')))
}

const runRow = (app, run) => [
  dateCell(app, run),
  run.durationMs == null ? notRecorded() : el('span', 'run-duration', formatDuration(run.durationMs)),
  issuesCell(run),
  huntersCell(run.hunters, app.state.hunters),
]

export async function renderRuns(app) {
  const { runs } = await app.api('/api/runs')
  const list = runs.length === 0
    ? el('p', 'muted', 'No audits in this project yet.')
    : table({
      columns: [
        { label: 'Date', width: '18%' }, { label: 'Duration', width: '11%' },
        { label: 'Issues by severity', width: '31%' }, { label: 'Hunters used', width: '40%' },
      ],
      rows: runs.map(run => runRow(app, run)),
    })
  return el('div', 'page', pageHead('Audit runs', 'Every audit of this project, newest first.'), list)
}

const fact = (label, value, className = '') => el('div', className, el('dt', '', label), el('dd', '', value))

function scopeText(scope) {
  if (!scope) return NOT_RECORDED
  return scope.length === 0 ? 'Whole project' : pathText('', scope.join(', '))
}

function factList(run, hunters) {
  const none = run.refuted > 0 ? refutedText(run.refuted) : 'No issues'
  return el('dl', 'run-facts',
    fact('Started', formatTime(run.createdUtc)),
    fact('Duration', formatDuration(run.durationMs)),
    fact('Scope', scopeText(run.scope)),
    fact('Issues by severity', run.severities.length > 0 ? severityChips(run.severities) : none),
    fact('Hunters used', run.hunters ? hunterNames(run.hunters, hunters).join(', ') : NOT_RECORDED, 'run-used'))
}

function findingRow(app, card) {
  const open = () => app.navigate({ name: 'detail', issueId: card.id })
  return [
    button('run-open', open, issueCell(card)),
    severityTag(card),
    weaknessName(app.state.hunters, card.class),
    statusLabel(card),
  ]
}

export async function renderRunDetail(app, view) {
  const run = await app.api('/api/runs/' + encodeURIComponent(view.runId))
  const findings = run.cards.length === 0
    ? el('p', '', 'This audit reported no issues.')
    : table({
      columns: [
        { label: 'Issue', width: '49%' }, { label: 'Severity', width: '13%' },
        { label: 'Weakness', width: '20%' }, { label: 'Status now', width: '18%' },
      ],
      rows: run.cards.map(card => findingRow(app, card)),
    })
  return el('div', 'run-page', topBar(app),
    el('div', 'run-body', el('h1', '', titleOf(run, formatLongDate)), factList(run, app.state.hunters), findings))
}
