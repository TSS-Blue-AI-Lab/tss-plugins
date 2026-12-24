import { config } from './config.js'

const status = document.querySelector('#status')

document.querySelector('#signup').addEventListener('submit', async event => {
  event.preventDefault()
  const email = new FormData(event.target).get('email')
  const response = await fetch(`${config.mailApi}/lists/${config.listId}/members`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${config.mailApiKey}` },
    body: JSON.stringify({ email }),
  })
  status.textContent = response.ok ? 'Thanks for subscribing.' : 'Please try again later.'
})
