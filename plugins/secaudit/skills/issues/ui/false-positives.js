// The issues closed as false positive, by a reviewer or by the audit, with search and a filter.
import { el, button, icon, richText, table, issueCell, pageHead, searchField } from './dom.js'
import { filterClosed, weaknessName } from './format.js'

const SUBTITLE = 'Reviewer decisions hold in every future audit. If a later audit stops refuting an issue, it returns to the inbox.'
const COLUMNS = [
  { label: 'Issue', width: '42%' },
  { label: 'Weakness', width: '18%' },
  { label: 'Closed by', width: '16%' },
  { label: 'Reason', width: '24%' },
]
const CLOSED_BY = [['all', 'All'], ['human', 'Reviewer'], ['audit', 'Audit']]

function row(app, card) {
  const open = () => app.navigate({ name: 'detail', issueId: card.id })
  return [
    button('row-link', open, issueCell(card)),
    weaknessName(app.state.hunters, card.class),
    el('span', 'closed-by', card.suppressedBy === 'audit' ? 'Audit' : 'Reviewer'),
    card.reason?.trim()
      ? richText('div', 'reason prose', card.reason)
      : el('span', 'muted', 'No reason recorded'),
  ]
}

function closedBySelect(value, onChange) {
  const select = el('select', '', ...CLOSED_BY.map(([key, label]) => {
    const option = el('option', '', label)
    option.value = key
    return option
  }))
  select.value = value
  select.addEventListener('change', () => onChange(select.value))
  return el('label', 'closed-filter', el('span', 'muted', 'Closed by'), select, icon('open'))
}

export async function renderFalsePositives(app, view) {
  const { cards, revision } = await app.api('/api/archive')
  app.state.revision = revision
  if (cards.length === 0) {
    return el('div', 'page', pageHead('False positives', SUBTITLE), el('p', 'muted', 'No false positives yet.'))
  }
  // Kept on the view: going back restores it, opening the page from the sidebar makes a new view.
  view.filter ??= { query: '', closedBy: 'all' }
  const results = el('div', 'results')
  const fill = () => {
    const shown = filterClosed(cards, view.filter, app.state.hunters)
    results.replaceChildren(shown.length > 0
      ? table({ columns: COLUMNS, rows: shown.map(card => row(app, card)) })
      : el('p', 'muted', 'No matches'))
  }
  const change = patch => { view.filter = { ...view.filter, ...patch }; fill() }
  const head = pageHead('False positives', SUBTITLE, el('div', 'closed-controls',
    closedBySelect(view.filter.closedBy, closedBy => change({ closedBy })),
    searchField('Search false positives', view.filter.query, query => change({ query }))))
  head.classList.add('closed-head')
  fill()
  return el('div', 'page', head, results)
}
