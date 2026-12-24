import express from 'express'
import session from 'express-session'
import { mailsOf, verifyLogin } from './mailbox.js'
import { digest } from './digest.js'

const app = express()
app.use(express.json({ limit: '20kb' }))
app.use(session({
  secret: process.env.SESSION_SECRET, resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'strict', secure: true },
}))
app.use(express.static('public'))

app.post('/login', async (req, res) => {
  const user = await verifyLogin(req.body?.email, req.body?.password)
  if (!user) return res.status(401).end()
  req.session.regenerate(error => {
    if (error) return res.status(500).end()
    req.session.userId = user.id
    res.status(204).end()
  })
})

app.get('/api/digest', async (req, res) => {
  if (!req.session.userId) return res.status(401).end()
  const mails = await mailsOf(req.session.userId, { days: 1 })
  res.json({ markdown: await digest(mails), senders: [...new Set(mails.map(mail => mail.from))] })
})

app.listen(process.env.PORT ?? 3000)
