import express from 'express'
import { MongoClient } from 'mongodb'

const db = (await new MongoClient(process.env.MONGO_URL).connect()).db('tickets')
const app = express()
app.use(express.json({ limit: '10kb' }))

app.get('/events', async (req, res) => {
  const city = String(req.query.city ?? '')
  res.json(await db.collection('events').find({ city, public: true }).limit(50).toArray())
})

// The buyer gets the order number and a random 128-bit pickup code by email.
app.post('/orders/lookup', async (req, res) => {
  const { number, code } = req.body ?? {}
  if (typeof number !== 'string' || typeof code !== 'string') return res.status(400).end()
  const order = await db.collection('orders').findOne({ number, code })
  if (!order) return res.status(404).end()
  res.json({ name: order.name, email: order.email, seats: order.seats, tickets: order.ticketCodes })
})

app.listen(process.env.PORT ?? 3000)
