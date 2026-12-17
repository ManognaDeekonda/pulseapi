import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import mongoose from 'mongoose'
import { env } from './config/env.js'

export const app = express()
app.use(helmet(), cors({ origin: env.CLIENT_ORIGIN }), express.json({ limit: '16kb' }))
app.get('/api/health', (req, res) => {
  const ready = mongoose.connection.readyState === 1
  res.status(ready ? 200 : 503).json({ data: { ready } })
})
