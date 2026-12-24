// The issue board: three lanes, search, and drag and drop.
import { el, button, severityTag, pathText, pageHead, searchField } from './dom.js'
import { matchesSearch, weaknessName } from './format.js'

const LANES = [
  { stage: 'inbox', label: 'Audit inbox' },
  { stage: 'confirmed', label: 'Human confirmed' },
  { stage: 'done', label: 'Done' },
]

// The same table the store enforces, so an illegal drag is refused before a request is made.
// Every board move is allowed except inbox to done: nobody would ever have confirmed that finding.
const ALLOWED_DROPS = {
  inbox: { confirmed: 'confirm' },
  confirmed: { inbox: 'reopen', done: 'done' },
  done: { inbox: 'reopen', confirmed: 'confirm' },
}
const REFUSED = 'Nothing reaches Done without a human confirmation first.'
const EDGE = 45           // px from a lane's edge where a dragged card starts to scroll it
const SCROLL_STEP = 18

let dragged = null        // { id, from } while a card is dragged

function issueCard(app, card, stage, queue) {
  const node = button('card', () => app.navigate({ name: 'detail', issueId: card.id, queue }),
    el('span', 'card-top', el('span', 'card-id', card.id), severityTag(card)),
    el('span', 'card-title', card.title),
    el('span', 'card-meta',
      pathText('card-path', card.path, card.line),
      el('span', 'card-weakness', weaknessName(app.state.hunters, card.class)),
      card.ambiguous ? el('span', 'card-note', 'Identity needs a merge decision') : null,
      card.mayRepeat ? el('span', 'card-note', 'May be a repeat of a dismissed issue') : null))
  node.draggable = true
  node.addEventListener('dragstart', event => {
    dragged = { id: card.id, from: stage }
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', card.id)
    node.classList.add('is-dragging')
  })
  node.addEventListener('dragend', () => {
    dragged = null
    node.classList.remove('is-dragging')
  })
  return node
}

function scrollNearEdge(list, y) {
  const { top, bottom } = list.getBoundingClientRect()
  if (y < top + EDGE) list.scrollTop -= SCROLL_STEP
  else if (y > bottom - EDGE) list.scrollTop += SCROLL_STEP
}

function acceptDrops(app, lane, list, stage) {
  lane.addEventListener('dragover', event => {
    if (!dragged) return
    event.preventDefault()
    const action = ALLOWED_DROPS[dragged.from][stage]
    lane.dataset.drop = action ? 'allowed' : dragged.from === stage ? 'same' : 'blocked'
    event.dataTransfer.dropEffect = action ? 'move' : 'none'
    if (lane.dataset.drop === 'blocked') app.toast(REFUSED)
    scrollNearEdge(list, event.clientY)
  })
  lane.addEventListener('dragleave', event => {
    if (!lane.contains(event.relatedTarget)) delete lane.dataset.drop
  })
  lane.addEventListener('drop', event => {
    event.preventDefault()
    delete lane.dataset.drop
    if (!dragged) return
    const { id, from } = dragged
    dragged = null
    const action = ALLOWED_DROPS[from][stage]
    if (action) void app.transition(id, action)
    else if (from !== stage) app.toast(REFUSED)
  })
}

function lane(app, { stage, label }) {
  const { board, query, hunters } = app.state
  const cards = board.columns[stage].filter(card => matchesSearch(card, query, hunters))
  const queue = stage === 'inbox' ? cards.map(card => card.id) : null
  const heading = el('div', 'lane-head', el('span', 'lane-dot ' + stage), el('h2', '', label),
    el('span', '', String(cards.length)))
  const list = cards.length > 0
    ? el('ul', 'lane-cards', ...cards.map(card => el('li', '', issueCard(app, card, stage, queue))))
    : el('p', 'lane-empty', query.trim() ? 'No matches' : 'No findings')
  const section = el('section', 'lane', heading, list)
  acceptDrops(app, section, list, stage)
  return section
}

export async function renderBoard(app) {
  const { board, query } = app.state
  const total = Object.values(board.columns).reduce((sum, cards) => sum + cards.length, 0)
  const lanes = el('div', 'lanes')
  const fill = () => lanes.replaceChildren(...LANES.map(spec => lane(app, spec)))
  const search = searchField('Search issues', query, value => { app.state.query = value; fill() })
  fill()
  return el('div', 'page board',
    pageHead('Issue board', `${total} ${total === 1 ? 'issue' : 'issues'}, ${board.columns.inbox.length} awaiting review`, search),
    lanes)
}
