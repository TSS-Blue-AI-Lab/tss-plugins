import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'

const db = new DatabaseSync(process.env.PAYROLL_DB ?? 'payroll.db')

// The login service on the same database creates the sessions. It sets the cookie with
// Secure, HttpOnly and SameSite=None, because the web apps run on other domains.
export function userOfSession(token) {
  const hash = createHash('sha256').update(token).digest('hex')
  return db.prepare('SELECT user_id FROM sessions WHERE token_hash = ? AND expires > ?').get(hash, Date.now())?.user_id
}

export function payslipsOf(userId) {
  return db.prepare('SELECT month, gross_cents, net_cents, iban FROM payslips WHERE user_id = ? ORDER BY month DESC').all(userId)
}
