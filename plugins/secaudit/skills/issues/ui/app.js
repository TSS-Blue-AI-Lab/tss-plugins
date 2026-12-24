// The issues board client: state, navigation, sidebar and messages. Each screen has its own file.
// An issue moves only after the server confirms the move: a card that silently failed to save is
// worse than a slow one.
import { el, button, icon } from './dom.js'
import { latestOnly } from './format.js'
import { renderBoard } from './board.js'
import { renderFinding } from './finding.js'
import { renderRuns, renderRunDetail } from './runs.js'
import { renderFalsePositives } from './false-positives.js'
import { renderHunters, renderHunter } from './hunters.js'

// `title` names the page in the link that leads back to it.
const PAGES = [
  { page: 'board', label: 'Issues', title: 'Issue board' },
  { page: 'runs', label: 'Audit runs', title: 'Audit runs' },
  { page: 'falsepositives', label: 'False positives', title: 'False positives' },
  { page: 'hunters', label: 'Hunters', title: 'Hunters' },
]
const SCREENS = {
  board: renderBoard, detail: renderFinding, runs: renderRuns, runDetail: renderRunDetail,
  falsepositives: renderFalsePositives, hunters: renderHunters, hunter: renderHunter,
}
const SAVED = {
  confirm: 'Finding confirmed.', done: 'Marked as done.', reopen: 'Moved back to the inbox.',
  'false-positive': 'Marked as a false positive.', restore: 'Moved back to the inbox.',
}
const TOAST_MS = 6000

const content = document.querySelector('#content')
const message = document.querySelector('#message')
const begin = latestOnly()
let toastTimer = null

const state = { view: { name: 'board' }, stack: [], revision: 0, board: null, hunters: [], query: '' }

async function api(path, options) {
  const response = await fetch(path, options)
  const payload = await response.json()
  if (!payload.ok) throw Object.assign(new Error(payload.error.message), payload.error)
  return payload.data
}

function toast(text) {
  clearTimeout(toastTimer)
  message.textContent = text
  if (text) toastTimer = setTimeout(() => { message.textContent = '' }, TOAST_MS)
}

function takeBoard(board) {
  state.board = board
  state.revision = board.revision
}

function renderSidebar() {
  const root = [state.view, ...[...state.stack].reverse()]
    .find(view => PAGES.some(({ page }) => page === view.name)).name
  document.querySelector('#project-name').textContent = state.board.projectName
  document.querySelector('#navigation').replaceChildren(...PAGES.map(({ page, label }) => {
    const link = button('nav-link', () => openPage(page),
      icon(page), el('span', 'nav-label', label), el('span', 'nav-count', String(state.board.navCounts[page])))
    if (page === root) link.setAttribute('aria-current', 'page')
    return link
  }))
}

// The part of a page that moves; its title or top bar stays. The board has one per lane instead.
const scroller = () => content.querySelector('.scrolls') ?? content

// A slow answer never replaces a page that was opened after it.
async function render(scrollTop = 0) {
  const isCurrent = begin()
  const hadFocus = content.contains(document.activeElement) || document.activeElement === document.body
  renderSidebar()
  const page = await SCREENS[state.view.name](app, state.view)
    .catch(err => el('p', 'load-error', 'This page could not be loaded: ' + err.message))
  if (!isCurrent()) return
  content.replaceChildren(page)
  scroller().scrollTop = scrollTop
  if (hadFocus) content.focus({ preventScroll: true })
}

function navigate(view) {
  state.stack = [...state.stack, { ...state.view, scrollTop: scroller().scrollTop }]
  state.view = view
  toast('')
  void render()
}

function replaceView(view) {
  state.view = view
  toast('')
  void render()
}

function back() {
  const previous = state.stack.at(-1)
  if (!previous) return
  state.stack = state.stack.slice(0, -1)
  state.view = previous
  toast('')
  void render(previous.scrollTop)
}

function backLabel() {
  const previous = state.stack.at(-1)
  return previous?.title ?? PAGES.find(({ page }) => page === previous?.name)?.title ?? 'Back'
}

function openPage(page) {
  state.stack = []
  state.view = { name: page }
  state.query = ''
  toast('')
  void render()
}

async function transition(issueId, action) {
  let text = SAVED[action]
  try {
    const { board } = await api('/api/issues/' + issueId + '/transition', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action, revision: state.revision }),
    })
    takeBoard(board)
  } catch (err) {
    // Not saved: show what the server holds, and say why.
    const board = err.board ?? await api('/api/board').catch(() => null)
    // No server, no newer state: the page stays, so nothing the reviewer was reading is lost.
    if (!board) return toast('That change was not saved: the board cannot reach its server.')
    takeBoard(board)
    text = err.code === 'E_CONFLICT'
      ? 'Someone else changed this issue. The page now shows the current state.'
      : 'That change was not saved: ' + err.message
  }
  await render(scroller().scrollTop)
  toast(text)
}

// Esc goes back, the arrows go through the queue. A key only presses a button that is on the page.
const KEYS = ['Escape', 'ArrowLeft', 'ArrowRight']
document.addEventListener('keydown', event => {
  if (!KEYS.includes(event.key) || event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
  if (event.target.closest('input, select')) return
  document.querySelector(`[aria-keyshortcuts="${event.key}"]:enabled`)?.click()
})

const app = { state, api, navigate, replaceView, back, backLabel, openPage, transition, toast }

try {
  const [board, { hunters }] = await Promise.all([api('/api/board'), api('/api/hunters')])
  takeBoard(board)
  state.hunters = hunters
  await render()
} catch (err) {
  content.replaceChildren(el('p', 'load-error', 'The issues board could not be loaded: ' + err.message))
}
