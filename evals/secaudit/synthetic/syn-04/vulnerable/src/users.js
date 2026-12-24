import { readFileSync } from 'node:fs'
import { scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const derive = promisify(scrypt)
const users = JSON.parse(readFileSync(process.env.USERS_FILE, 'utf8'))

export const findUser = id => users.find(user => user.id === id)

export async function checkPassword(email, password) {
  const user = users.find(candidate => candidate.email === email)
  if (!user) return null
  const expected = Buffer.from(user.hash, 'hex')
  const actual = await derive(password, Buffer.from(user.salt, 'hex'), expected.length)
  return timingSafeEqual(expected, actual) ? user : null
}
