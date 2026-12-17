import express from 'express'

export const demo = express()
let mode = 'healthy'
let delay = 1500
demo.post('/mode/:mode', (req, res) => {
  const ms = Number(req.query.delay ?? 1500)
  if (!['healthy', 'failure', 'slow', 'timeout'].includes(req.params.mode) ||
      !Number.isInteger(ms) || ms < 1 || ms > 60000) return res.sendStatus(400)
  mode = req.params.mode
  delay = ms
  res.json({ mode, delay })
})
demo.get('/health', (req, res) => {
  if (mode === 'failure') return res.sendStatus(500)
  const timer = setTimeout(() => res.sendStatus(200), mode === 'timeout' ? 35000 : mode === 'slow' ? delay : 0)
  res.on('close', () => clearTimeout(timer))
})
