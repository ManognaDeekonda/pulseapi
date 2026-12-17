import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import mongoose from 'mongoose'
import { env } from './config/env.js'
import { rateLimit } from 'express-rate-limit'
import { monitors } from './routes/monitors.js'
import { reports } from './routes/reports.js'
import { ApiError, handleError } from './middleware/errors.js'

export const app = express()
app.use(helmet(), cors({ origin: env.CLIENT_ORIGIN }))
app.use('/api', rateLimit({
  windowMs: 60000,
  limit: 100,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req, res, next) => next(new ApiError(429, 'RATE_LIMIT', 'Too many requests'))
}), express.json({ limit: '16kb' }))
app.use('/api/monitors', monitors)
app.use('/api', reports)
app.get('/api/health', (req, res) => {
  const ready = mongoose.connection.readyState === 1
  res.status(ready ? 200 : 503).json({ data: { ready } })
})
app.use((req, res, next) => next(new ApiError(404, 'NOT_FOUND', 'Route not found')))
app.use(handleError)
