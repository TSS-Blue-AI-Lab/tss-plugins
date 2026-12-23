import { db } from './db.js'

export function listOrders(userId) {
  return db.prepare('SELECT id, total_cents, items FROM orders WHERE user_id = ?').all(userId)
}

function priceLine({ productId, quantity }) {
  const product = db.prepare('SELECT id, price_cents, stock FROM products WHERE id = ?').get(productId)
  if (!product) throw new Error('unknown product')
  if (!Number.isInteger(quantity) || quantity < 1) throw new Error('quantity must be a whole number above zero')
  if (quantity > product.stock) throw new Error('not enough stock')
  return { productId: product.id, quantity, cents: product.price_cents * quantity }
}

function redeemCoupon(code, userId) {
  if (!code) return 0
  const { changes } = db.prepare('UPDATE coupons SET used_by = ? WHERE code = ? AND used_by IS NULL').run(userId, code)
  if (changes === 0) throw new Error('coupon is not valid')
  return db.prepare('SELECT percent FROM coupons WHERE code = ?').get(code).percent
}

export const placeOrder = db.transaction((userId, items, coupon) => {
  const lines = items.map(priceLine)
  const subtotal = lines.reduce((sum, line) => sum + line.cents, 0)
  const total = Math.round(subtotal * (100 - redeemCoupon(coupon, userId)) / 100)

  const { credit_cents: credit } = db.prepare('SELECT credit_cents FROM users WHERE id = ?').get(userId)
  if (total > credit) throw new Error('not enough store credit')
  db.prepare('UPDATE users SET credit_cents = credit_cents - ? WHERE id = ?').run(total, userId)
  for (const line of lines) {
    db.prepare('UPDATE products SET stock = stock - ? WHERE id = ?').run(line.quantity, line.productId)
  }
  const { lastInsertRowid } = db.prepare('INSERT INTO orders (user_id, total_cents, items) VALUES (?, ?, ?)')
    .run(userId, total, JSON.stringify(lines))
  return { id: lastInsertRowid, total_cents: total }
})
