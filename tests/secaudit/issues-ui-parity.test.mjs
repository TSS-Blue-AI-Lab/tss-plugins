// Guards the measurable half of the approved design and the security rules of the page.
// The visual half is compared by eye with docs/superpowers/specs/2026-12-23-workbench-canvas/.
import { readFileSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert'

const plugin = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'plugins', 'secaudit')
const ui = join(plugin, 'skills', 'issues', 'ui')
const readAll = extension => readdirSync(ui).filter(name => name.endsWith(extension)).sort()
  .map(name => readFileSync(join(ui, name), 'utf8')).join('\n')
const css = readAll('.css')
const js = readAll('.js')
const html = readFileSync(join(ui, 'index.html'), 'utf8')
const notice = readFileSync(join(plugin, 'NOTICE'), 'utf8')

// Approved colours and measurements.
for (const [name, value] of Object.entries({
  ink: '#f1f4f6', body: '#cfd5db', muted: '#9ba4ae', accent: '#66ccba',
  line: '#2a323c', panel: '#171d25', deep: '#0a0f15', bg: '#0f141b',
})) assert.match(css, new RegExp(`--${name}:\\s*${value}`))
assert.match(css, /grid-template-columns:\s*232px/)
assert.match(css, /height:\s*100(vh|dvh)/)
assert.match(css, /overflow-wrap:\s*anywhere/)

// Fonts are local: the page must work offline.
assert.match(css, /@font-face[\s\S]*Geist[\s\S]*\.\/fonts\/Geist-Variable\.woff2/)
assert.match(css, /\.\/fonts\/GeistMono-Variable\.woff2/)
assert.ok(!/IBM Plex/.test(css + notice))
assert.ok(!/https?:\/\//.test(css + html + js.replaceAll('http://www.w3.org/2000/svg', '')),
  'the page must not reference any remote resource')

// Every stylesheet that ships is loaded.
for (const name of readdirSync(ui).filter(file => file.endsWith('.css'))) {
  assert.ok(html.includes(`href="./${name}"`), name + ' is not linked')
}

// The CSP forbids inline script, handlers and style attributes: one of them is a broken page.
assert.ok(!/<script(?![^>]*src=)/.test(html), 'index.html must not contain inline script')
assert.ok(!/\son[a-z]+=/i.test(html), 'index.html must not use inline event handlers')
assert.ok(!/\sstyle=/.test(html) && !/setAttribute\('style'/.test(js))

// Audit content is never injected as markup.
assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML/.test(js), 'report content must stay text')
assert.ok(!/\beval\(|new Function\(/.test(js), 'the page must not evaluate strings')
console.log('issues-ui-parity: ok')

assert.ok(!/SECAUDIT \/|Workbench<\/span>/.test(html + js))
assert.match(html, /Powered by TSS AI Lab/)
const pages = [...js.matchAll(/\{ page: '\w+', label: '([^']+)'/g)].map(match => match[1])
assert.deepEqual(pages, ['Issues', 'Audit runs', 'False positives', 'Hunters'])

// Dragging is optional, and the illegal move is refused on the page too.
assert.match(js, /addEventListener\('dragstart'/)
assert.match(js, /addEventListener\('drop'/)
assert.match(js, /ALLOWED_DROPS/, 'the drop rule must be explicit, not inferred at the drop site')
assert.match(js, /allowedActions/, 'buttons must come from the server-provided allowed actions')

// The finding page shows the full text with its line breaks.
const cuts = readdirSync(ui).filter(name => name.endsWith('.js') && name !== 'format.js')
  .filter(name => /slice\(0,\s*\d+\)|substring\(/.test(readFileSync(join(ui, name), 'utf8')))
assert.deepEqual(cuts, [], 'report text must never be cut in the page code')
assert.match(css, /white-space:\s*pre-wrap/)
console.log('issues-ui-parity interactions: ok')

// Every severity reads differently at a glance, and an undecided finding carries its own label.
const colorOf = level => {
  const rule = css.match(new RegExp('\\.severity\\.' + level + '\\s*\\{([^}]*)\\}'))
  assert.ok(rule, 'missing .severity.' + level)
  return rule[1]
}
assert.equal(new Set(['critical', 'high', 'medium', 'low', 'unsure'].map(colorOf)).size, 5)
assert.match(js, /'Unsure'/)
console.log('issues-ui-parity severity labels: ok')

// Only the board bounds a lane's height. Containing the scroll of a list that never scrolls
// itself swallows the wheel instead of handing it to the page.
const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^}]*)\}/g)]
const containing = rules.filter(([, , body]) => /overscroll-behavior:\s*contain/.test(body))
assert.ok(containing.length > 0, 'a board lane must contain its own scroll')
for (const [, selector, body] of containing) {
  assert.match(selector, /\.lane-cards/)
  assert.match(body, /overflow-y:\s*auto/)
}
console.log('issues-ui-parity scroll scope: ok')

// Audit runs say what is missing instead of guessing it.
const runs = readFileSync(join(ui, 'runs.js'), 'utf8')
for (const text of ['Every audit of this project, newest first.', 'No report found, so nothing was imported.',
  'Not imported yet. Open the board again. If this stays, its report cannot be read.', 'No audits in this project yet.', 'Whole project']) {
  assert.ok(runs.includes(text), 'the audit run pages do not say: ' + text)
}
console.log('issues-ui-parity audit runs: ok')

// A long reason is clamped by the stylesheet, so its full text stays on the page.
assert.match(css, /line-clamp:\s*3/)
for (const text of ['No reason recorded', 'No issues from this hunter on the board.',
  ' A separate challenge step then tries to disprove each candidate before it reaches the board.']) {
  assert.ok(js.includes(text), 'the page does not say: ' + text)
}
console.log('issues-ui-parity false positives and hunters: ok')
