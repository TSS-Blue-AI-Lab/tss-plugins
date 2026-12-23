// Page building blocks. Report text is untrusted output from an audit of someone else's code, so
// it reaches the page only through textContent and text nodes, never as markup.
import { ICONS } from './icons.js'
import { codeParts } from './format.js'

export function el(tag, className, ...children) {
  const node = document.createElement(tag)
  if (className) node.className = className
  node.append(...children.filter(child => child != null))   // strings become text nodes
  return node
}

export function button(className, onClick, ...children) {
  const node = el('button', className, ...children)
  node.type = 'button'
  node.addEventListener('click', onClick)
  return node
}

const SVG_NS = 'http://www.w3.org/2000/svg'

function svgElement(tag, attributes) {
  const node = document.createElementNS(SVG_NS, tag)
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value)
  return node
}

export function icon(name) {
  const { viewBox, shapes } = ICONS[name]
  const svg = svgElement('svg', { viewBox, 'aria-hidden': 'true', focusable: 'false' })
  svg.append(...shapes.map(shape => svgElement(shape.tag, shape.attrs)))
  return svg
}

// Text with `code` in backticks.
export const richText = (tag, className, text) => el(tag, className,
  ...codeParts(text).map(part => (part.code ? el('code', '', part.text) : part.text)))

// A path may break after each slash, and anywhere when one part is too long.
export function pathText(className, path, line) {
  const pieces = (path + (line ? ':' + line : '')).split(/(?<=\/)/)
  return el('span', className, ...pieces.flatMap((piece, i) => (i === 0 ? [piece] : [el('wbr'), piece])))
}

const levelOf = item => item.severity ?? (item.unsure ? 'Unsure' : null)

// The audit gives a refuted finding no severity, and none is invented for it.
export function severityTag(item) {
  const level = levelOf(item)
  return level ? el('span', 'tag severity ' + level.toLowerCase(), level) : el('span', 'muted', 'Not rated')
}

// "1 Critical", "3 High", from [{level, count}].
export const severityChips = list => el('div', 'chips', ...list.map(({ level, count }) =>
  el('span', 'chip severity ' + level.toLowerCase(), el('strong', '', String(count)), ' ' + level)))

// The first cell of each row is its heading. Widths are CSS values such as '49%'.
export function table({ columns, rows }) {
  const headings = columns.map(({ label, width }) => {
    const cell = el('th', '', label)
    cell.scope = 'col'
    cell.style.width = width
    return cell
  })
  const lines = rows.map(([first, ...rest]) => {
    const heading = el('th', '', first)
    heading.scope = 'row'
    return el('tr', '', heading, ...rest.map(cell => el('td', '', cell)))
  })
  return el('div', 'table scrolls',
    el('table', '', el('thead', '', el('tr', '', ...headings)), el('tbody', '', ...lines)))
}

// Title and place of a finding, as the first cell of a table row.
export const issueCell = card => el('div', 'cell-title',
  el('span', 'cell-name', card.title), pathText('cell-path', card.path, card.line))

export const pageHead = (title, subtitle, ...controls) => el('div', 'page-head',
  el('div', 'page-head-text', el('h1', '', title), el('p', '', subtitle)), ...controls)

export function searchField(label, value, onInput) {
  const input = el('input')
  input.type = 'search'
  input.placeholder = label
  input.value = value
  input.addEventListener('input', () => onInput(input.value))
  return el('label', 'search', el('span', 'visually-hidden', label), input)
}

// The bar on top of a page that was opened from another page. The link carries that page's name.
// The button that a key presses; app.js listens for the keys.
export function withKey(node, key, hint) {
  node.setAttribute('aria-keyshortcuts', key)
  node.title = hint
  return node
}

export function topBar(app, ...right) {
  const back = button('bar-button', () => app.back(), icon('previous'), app.backLabel())
  back.setAttribute('aria-label', 'Back to ' + app.backLabel())
  return el('div', 'top-bar', withKey(back, 'Escape', 'Esc'), ...right)
}
