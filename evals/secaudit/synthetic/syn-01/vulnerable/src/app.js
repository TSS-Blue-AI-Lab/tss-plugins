import express from 'express'
import { requireUser } from './session.js'
import { placeOrder, listOrders } from './orders.js'

export const app = express()
app.use(express.json())

app.get('/orders', requireUser, (req, res) => {
  res.json(listOrders(req.user.id))
})

app.post('/orders', requireUser, (req, res) => {
  const { items, coupon } = req.body ?? {}
  if (!Array.isArray(items) || items.length === 0) return res.status(400).json({ error: 'items required' })
  try {
    res.status(201).json(placeOrder(req.user.id, items, coupon))
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

if (process.env.PORT) app.listen(Number(process.env.PORT))
