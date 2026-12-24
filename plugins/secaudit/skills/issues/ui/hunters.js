// The hunters: one card each, and the page about one of them.
import { el, button, richText, severityTag, severityChips, issueCell, pageHead, topBar } from './dom.js'
import { groupHunters, formatDate, statusLabel, NOT_RECORDED } from './format.js'

const CHALLENGE = ' A separate challenge step then tries to disprove each candidate before it reaches the board.'

// Only the name is the button; the stylesheet stretches it over the whole card.
function hunterCard(app, hunter) {
  const open = () => app.navigate({ name: 'hunter', hunterId: hunter.id, title: hunter.name })
  return el('div', 'card hunter-card',
    el('div', 'hunter-card-top',
      el('h3', '', button('hunter-open', open, hunter.name)),
      el('code', 'hunter-id', hunter.id)),
    richText('p', '', hunter.summary))
}

export async function renderHunters(app) {
  const { hunters } = await app.api('/api/hunters')
  return el('div', 'page',
    pageHead('Hunters', 'Each hunter looks for one type of weakness. You choose which ones run when you start an audit.'),
    el('div', 'hunter-groups scrolls', ...groupHunters(hunters).map(group => el('section', 'hunter-group',
      el('h2', '', group.group),
      el('ul', 'hunter-grid', ...group.hunters.map(hunter => el('li', '', hunterCard(app, hunter))))))))
}

const hunterIssue = (app, card) => button('card hunter-issue',
  () => app.navigate({ name: 'detail', issueId: card.id }),
  issueCell(card),
  el('span', 'hunter-issue-state', el('span', '', statusLabel(card)), severityTag(card)))

const section = (title, ...body) => el('section', 'hunter-section', el('h2', '', title), ...body)

function mainColumn(app, hunter) {
  const issues = hunter.cards.length > 0
    ? el('ul', 'hunter-issues', ...hunter.cards.map(card => el('li', '', hunterIssue(app, card))))
    : el('p', 'muted', 'No issues from this hunter on the board.')
  const looksFor = el('ul', 'looks-for', ...hunter.looksFor.map(({ label, example }) =>
    el('li', '', el('span', 'looks-label', label), example ? el('code', 'looks-example', example) : null)))
  return el('div', 'hunter-main',
    el('div', 'hunter-title', el('h1', '', hunter.name), richText('p', '', hunter.summary)),
    section('Issues in this project', issues),
    section('What it looks for', looksFor),
    section('How it decides', richText('p', 'hunter-text', hunter.method + CHALLENGE)),
    section('What it leaves out', richText('p', 'hunter-text', hunter.ignores)))
}

function lastRun(app, { lastRun: run, recordedRuns }) {
  if (!run) return recordedRuns === 0 ? NOT_RECORDED : 'Never'
  const date = formatDate(run.createdUtc)
  return button('run-link', () => app.navigate({ name: 'runDetail', runId: run.runId, title: 'Audit of ' + date }), date)
}

function facts(app, hunter) {
  const { openSeverities, usedIn, recordedRuns } = hunter
  const entries = [
    ['Open issues', openSeverities.length > 0 ? severityChips(openSeverities) : 'None'],
    ['Last run', lastRun(app, hunter)],
    ['Used in', recordedRuns === 0 ? NOT_RECORDED : `${usedIn} of ${recordedRuns} ${recordedRuns === 1 ? 'audit' : 'audits'}`],
    ['Group', hunter.group],
    ['Name in commands', el('code', '', hunter.id)],
  ]
  return el('dl', 'hunter-facts', ...entries.map(([term, value]) =>
    el('div', '', el('dt', '', term), el('dd', '', value))))
}

export async function renderHunter(app, view) {
  const { hunters } = await app.api('/api/hunters')
  const hunter = hunters.find(h => h.id === view.hunterId)
  if (!hunter) throw new Error('there is no hunter named ' + view.hunterId)
  return el('div', 'opened', topBar(app),
    el('div', 'hunter-page scrolls', mainColumn(app, hunter), facts(app, hunter)))
}
