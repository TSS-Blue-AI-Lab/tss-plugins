import jwt from 'jsonwebtoken'

const accessSecret = process.env.ACCESS_TOKEN_SECRET
const refreshSecret = process.env.REFRESH_TOKEN_SECRET
if (!accessSecret || !refreshSecret) throw new Error('token secrets are not configured')

export const issueTokens = userId => ({
  access: jwt.sign({ sub: userId }, accessSecret, { algorithm: 'HS256', expiresIn: '10m' }),
  refresh: jwt.sign({ sub: userId, kind: 'refresh' }, refreshSecret, { algorithm: 'HS256', expiresIn: '30d' }),
})

export const readAccessToken = token => jwt.verify(token, accessSecret, { algorithms: ['HS256'] })

export function readRefreshToken(token) {
  const claims = jwt.decode(token)
  if (claims?.kind !== 'refresh') throw new Error('not a refresh token')
  if (claims.exp * 1000 < Date.now()) throw new Error('refresh token expired')
  return claims
}
