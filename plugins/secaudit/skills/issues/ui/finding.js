// One finding: what it is, how it is reached, and the decision about it.
import { el, button, icon, withKey, severityTag, richText, pathText, topBar } from './dom.js'
import {
  findingSections, findingLead, decisionPanel, evidenceLabel, queuePosition,
  weaknessName, formatDate, formatTime, NOT_RECORDED,
} from './format.js'

const EVENTS = {
  observed: 'Found by the audit',
  'refuted-by-audit': 'Refuted by the audit',
  repeat: 'Found again by another audit',
  'suppressed-match': 'Found again by an audit and kept closed',
  'no-longer-refuted': 'No longer refuted by the audit, moved to the inbox',
  reopened: 'Found again by an audit and moved from done to confirmed',
  recheck: 'An audit could not decide, moved from done to the inbox',
  confirm: 'Confirmed by a reviewer',
  done: 'Marked as done by a reviewer',
  reopen: 'Moved back to the inbox by a reviewer',
  'false-positive': 'Marked as a false positive by a reviewer',
  restore: 'Restored to the inbox by a reviewer',
}

// Previous and Next replace the page, so the link at the left still leads where it did.
function queueNav(app, view) {
  const at = view.queue && queuePosition(view.queue, view.issueId)
  if (!at) return null
  const move = (issueId, ...content) => {
    const node = button('bar-button', () => app.replaceView({ ...view, issueId }), ...content)
    node.disabled = !issueId
    return node
  }
  return el('div', 'queue', withKey(move(at.previous, icon('previous'), 'Previous'), 'ArrowLeft', 'Left arrow'),
    el('span', '', `${at.index} of ${at.total} to review`), withKey(move(at.next, 'Next', icon('next')), 'ArrowRight', 'Right arrow'))
}

const repeatNote = (app, { id, title }) => el('p', 'finding-merge', 'May be a repeat of a dismissed issue: ',
  button('repeat-link', () => app.navigate({ name: 'detail', issueId: id }), title))

function header(app, issue) {
  const lead = findingLead(issue)
  return el('div', 'finding-head',
    el('div', 'finding-tags', severityTag(issue), el('span', '', weaknessName(app.state.hunters, issue.class))),
    issue.ambiguous ? el('p', 'finding-merge', 'Identity needs a merge decision') : null,
    issue.mayRepeat ? repeatNote(app, issue.mayRepeat) : null,
    el('h1', '', issue.title),
    lead ? richText('p', 'finding-lead prose', lead) : null)
}

function stepItem({ step, at }) {
  const text = richText('span', '', step)
  if (at) text.append(' (', el('code', 'step-place', at), ')')
  text.normalize()   // one text run, so the bracket sits where the words end
  return el('li', '', text)
}

// Steps as a chain, or the text of an older audit. The condition closes both.
function pathBody({ steps, condition, text }) {
  const limit = condition ? richText('p', 'condition prose', 'Only works if ' + condition) : null
  if (!steps) return [text ? richText('p', 'prose', text) : null, limit]
  return [el('div', 'path-box', el('ol', 'steps', ...steps.map(stepItem)), limit)]
}

function sectionBody({ key, text, path }) {
  if (key === 'path') return pathBody(path)
  if (key === 'places') return [el('ul', 'places', ...text.split('\n').map(place => el('li', '', place)))]
  return [richText('p', 'prose', text)]
}

const section = entry => el('section', 'finding-section',
  el('h2', '', entry.title), ...sectionBody(entry).filter(Boolean))

function history(events) {
  const when = utc => (utc ? `${formatDate(utc)}, ${formatTime(utc)}` : NOT_RECORDED)
  const lines = [...events].reverse().map(({ utc, type }) =>
    el('li', '', el('span', '', when(utc)), el('span', '', EVENTS[type] ?? type)))
  return el('details', 'history', el('summary', '', 'History'), el('ul', '', ...lines))
}

function decision(app, issue, allowedActions) {
  const { title, actions, note } = decisionPanel(issue, allowedActions)
  const panel = el('section', 'decision', el('h2', '', title))
  panel.setAttribute('aria-label', 'Your decision')
  panel.append(...actions.map(({ action, label, kind }) => button('decision-' + kind, () => {
    // A second click would send the old revision and read as someone else's change.
    const lock = locked => { for (const other of panel.querySelectorAll('button')) other.disabled = locked }
    lock(true)
    void app.transition(issue.id, action).then(() => lock(false))
  }, label)))
  if (note) panel.append(el('p', '', note))
  return panel
}

function factList(issue, { firstSeenUtc, seenIn, runCount }) {
  const { path, line, latestObservation } = issue
  const fact = (label, value, className) => el('div', '', el('dt', '', label), el('dd', className, value))
  return el('dl', 'facts',
    fact('Evidence', evidenceLabel(latestObservation)),
    fact('Location', pathText('', path, line), 'mono'),
    fact('First seen', formatDate(firstSeenUtc)),
    fact('Seen in', `${seenIn} of ${runCount} ${runCount === 1 ? 'audit' : 'audits'}`),
    fact('Finding ID', issue.id, 'mono'))
}

export async function renderFinding(app, view) {
  const { revision, issue, allowedActions, facts } = await app.api('/api/issues/' + view.issueId)
  app.state.revision = revision
  return el('div', 'opened finding',
    topBar(app, queueNav(app, view)),
    el('div', 'finding-grid scrolls',
      el('article', '', header(app, issue),
        ...findingSections(issue).map(section),
        history(issue.events)),
      el('aside', '', decision(app, issue, allowedActions), factList(issue, facts))))
}
