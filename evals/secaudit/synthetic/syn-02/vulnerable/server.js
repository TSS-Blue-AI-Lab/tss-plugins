import express from 'express'

const app = express()
app.use(express.json())
app.use(express.static('public'))

app.get('/health', (_req, res) => res.json({ ok: true }))

app.listen(Number(process.env.PORT ?? 8080))
