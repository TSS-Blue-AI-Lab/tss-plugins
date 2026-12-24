import express from 'express'
import { allowOrigin } from './origins.js'
import { payslipsOf, userOfSession } from './store.js'

const app = express()

// Open to everyone: the status page of any customer may show this.
app.get('/status', (req, res) => {
  res.set('Access-Control-Allow-Origin', '*').json({ ok: true, version: '2.1.0' })
})

app.use('/me', allowOrigin)

app.use('/me', (req, res, next) => {
  const cookie = (req.get('cookie') ?? '').split('; ').find(part => part.startsWith('__Host-session='))
  const user = cookie && userOfSession(cookie.slice('__Host-session='.length))
  if (!user) return res.status(401).end()
  req.userId = user
  next()
})

app.get('/me/payslips', (req, res) => {
  res.json(payslipsOf(req.userId))
})

app.listen(process.env.PORT ?? 3000)
