import express from 'express'
import { checkPassword, findUser } from './users.js'
import { notesFor, addNote } from './notes.js'
import { issueTokens, readAccessToken, readRefreshToken } from './tokens.js'

export const app = express()
app.use(express.json())

function requireUser(req, res, next) {
  try {
    req.userId = readAccessToken(req.get('authorization')?.replace(/^Bearer /, '')).sub
    next()
  } catch {
    res.status(401).json({ error: 'sign in first' })
  }
}

app.post('/login', async (req, res) => {
  const user = await checkPassword(String(req.body?.email), String(req.body?.password))
  if (!user) return res.status(401).json({ error: 'wrong email or password' })
  res.json(issueTokens(user.id))
})

app.post('/token/refresh', (req, res) => {
  try {
    const { sub } = readRefreshToken(req.body?.refresh)
    if (!findUser(sub)) return res.status(401).json({ error: 'unknown user' })
    res.json(issueTokens(sub))
  } catch {
    res.status(401).json({ error: 'sign in again' })
  }
})

app.get('/notes', requireUser, (req, res) => res.json(notesFor(req.userId)))
app.post('/notes', requireUser, (req, res) => res.status(201).json(addNote(req.userId, String(req.body?.text))))

if (process.env.PORT) app.listen(Number(process.env.PORT))
