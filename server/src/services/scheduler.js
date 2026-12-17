import cron from 'node-cron'
import { Monitor } from '../models/index.js'
import { capacity, check } from './checks.js'

export async function tick() {
  const due = await Monitor.find({ enabled: true, nextCheckAt: { $lte: new Date() } })
    .sort({ nextCheckAt: 1 }).limit(capacity).select('_id').lean()
  await Promise.all(due.map(async monitor => {
    try {
      await check(monitor._id, true)
    } catch (error) {
      if (![404, 409, 503].includes(error.status)) console.error('Scheduled check failed', monitor._id)
    }
  }))
}

export function startScheduler() {
  let running
  const task = cron.schedule('* * * * * *', () => {
    if (running) return
    running = tick().catch(() => console.error('Monitor selection failed')).finally(() => { running = null })
    return running
  })
  return async () => {
    await task.stop()
    await running
  }
}
