import { toHtml } from './markdown.js'

const reply = await fetch('/api/digest')
if (reply.status === 401) location.href = '/login.html'
const { markdown, senders } = await reply.json()

document.querySelector('#digest').innerHTML = toHtml(markdown)
document.querySelector('#senders').append(...senders.map(sender => {
  const item = document.createElement('li')
  item.textContent = sender
  return item
}))
