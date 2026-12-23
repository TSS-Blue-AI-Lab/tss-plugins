import { db } from './db.js'

export function requireUser(req, res, next) {
  const token = req.get('authorization')?.replace(/^Bearer /, '')
  const row = token && db.prepare(
    'SELECT users.id, users.email FROM sessions JOIN users ON users.id = sessions.user_id WHERE sessions.token = ? AND sessions.expires_at > ?',
  ).get(token, Date.now())
  if (!row) return res.status(401).json({ error: 'sign in first' })
  req.user = row
  next()
}
