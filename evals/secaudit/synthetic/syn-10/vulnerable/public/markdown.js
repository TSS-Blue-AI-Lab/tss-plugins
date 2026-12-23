// A small Markdown subset. Everything is escaped first, so the text cannot bring its own HTML.
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const escape = text => text.replace(/[&<>"']/g, char => ESCAPES[char])

const inline = text => escape(text)
  .replace(/!\[([^\]]*)\]\((https:\/\/[^\s)]+)\)/g, '<img alt="$1" src="$2">')
  .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  .replace(/\*([^*]+)\*/g, '<em>$1</em>')

export function toHtml(markdown) {
  return markdown.split(/\n{2,}/).map(block => {
    const lines = block.split('\n')
    if (lines.every(line => line.startsWith('- '))) {
      return `<ul>${lines.map(line => `<li>${inline(line.slice(2))}</li>`).join('')}</ul>`
    }
    const heading = block.match(/^(#{1,3}) (.+)$/)
    if (heading) return `<h${heading[1].length}>${inline(heading[2])}</h${heading[1].length}>`
    return `<p>${lines.map(inline).join('<br>')}</p>`
  }).join('')
}
