import express from 'express'

const app = express()
app.use(express.json())
app.use(express.static('public'))

app.get('/health', (_req, res) => res.json({ ok: true }))

app.post('/subscribe', async (req, res) => {
  const email = req.body?.email
  if (typeof email !== 'string' || !email.includes('@')) return res.status(400).end()
  const response = await fetch('https://api.mailer.example/v2/lists/weekly-news/members', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.MAIL_API_KEY}` },
    body: JSON.stringify({ email }),
  })
  res.status(response.ok ? 204 : 502).end()
})

app.listen(Number(process.env.PORT ?? 8080))
