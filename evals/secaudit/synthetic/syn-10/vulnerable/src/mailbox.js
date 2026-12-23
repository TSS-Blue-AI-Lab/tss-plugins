import { scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { promisify } from 'node:util'

const scrypt = promisify(scryptCallback)
const db = new DatabaseSync(process.env.MAIL_DB ?? 'mail.db')
const COST = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 }

export async function verifyLogin(email, password) {
  if (typeof email !== 'string' || typeof password !== 'string') return null
  const user = db.prepare('SELECT id, salt, hash FROM users WHERE email = ?').get(email)
  if (!user) return null
  const hash = await scrypt(password, user.salt, 64, COST)
  return timingSafeEqual(hash, user.hash) ? { id: user.id } : null
}

export async function mailsOf(userId, { days }) {
  const since = Date.now() - days * 86_400_000
  return db.prepare('SELECT sender AS "from", subject, text FROM mails WHERE user_id = ? AND received > ? ORDER BY received DESC LIMIT 50')
    .all(userId, since)
}
