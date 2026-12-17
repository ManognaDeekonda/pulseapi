import { Incident } from '../models/index.js'
import { env } from '../config/env.js'

export async function observe({ monitorId, health, checkedAt, responseTimeMs, elapsedMs, httpStatus, errorCategory, errorMessage }) {
  const filter = { monitorId, status: 'OPEN' }
  if (health === 'UP') {
    const incident = await Incident.findOne(filter)
    if (!incident) return
    incident.status = 'RESOLVED'
    incident.resolvedAt = new Date(Math.max(checkedAt, incident.lastObservedAt))
    return incident.save()
  }

  // On insert both dates start equal. Subsequent observations can only advance
  // lastObservedAt. OPEN records never receive a resolvedAt.
  const change = {
    $setOnInsert: {
      startedAt: checkedAt,
      ...(env.GEMINI_API_KEY ? { aiStatus: 'PENDING', aiRequestedAt: new Date() } : { aiStatus: 'UNAVAILABLE' })
    },
    $max: { lastObservedAt: checkedAt },
    $inc: { occurrences: 1 },
    $set: {
      incidentType: health, severity: health === 'DOWN' ? 'CRITICAL' : 'WARNING',
      responseTimeMs, elapsedMs: elapsedMs ?? responseTimeMs, errorCategory, errorMessage
    }
  }
  if (httpStatus == null) change.$unset = { httpStatus: 1 }
  else change.$set.httpStatus = httpStatus
  const options = { returnDocument: 'after', runValidators: true }
  try {
    return await Incident.findOneAndUpdate(filter, change, { ...options, upsert: true })
  } catch (error) {
    if (error.code !== 11000) throw error
    const winner = await Incident.findOneAndUpdate(filter, change, options)
    if (!winner) throw error
    return winner
  }
}
