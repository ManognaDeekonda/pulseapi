import { Monitor, Incident, CheckResult, incomplete } from '../models/index.js'

export async function page(model, filter, sort, { page, limit }) {
  const [items, total] = await Promise.all([
    model.find(filter).sort(sort).skip((page - 1) * limit).limit(limit),
    model.countDocuments(filter)
  ])
  return { items, total, page, limit }
}

const available = { $cond: [{ $in: ['$health', ['UP', 'DEGRADED']] }, 1, 0] }
// $avg ignores null. Keep all check attempts in availability and sample counts.
const averageResponseTimeMs = { $avg: {
  $cond: [{ $in: ['$errorCategory', incomplete] }, null, '$responseTimeMs']
} }
const countIf = (field, value) => ({ $sum: { $cond: [{ $eq: [field, value] }, 1, 0] } })

export async function stats(monitorId) {
  const filter = monitorId ? { monitorId } : {}
  const [[checks], [incidents]] = await Promise.all([
    CheckResult.aggregate([{ $match: filter }, { $group: {
      _id: null, totalChecks: { $sum: 1 }, availableChecks: { $sum: available },
      averageResponseTimeMs
    } }]),
    Incident.aggregate([{ $match: filter }, { $group: {
      _id: null, activeIncidents: countIf('$status', 'OPEN'), resolvedIncidents: countIf('$status', 'RESOLVED'),
      averageResolvedDurationMs: { $avg: { $subtract: ['$resolvedAt', '$startedAt'] } }
    } }])
  ])
  const data = {
    totalChecks: checks?.totalChecks ?? 0,
    averageResponseTimeMs: checks?.averageResponseTimeMs ?? null,
    uptimePercentage: checks ? checks.availableChecks * 100 / checks.totalChecks : null,
    activeIncidents: incidents?.activeIncidents ?? 0,
    resolvedIncidents: incidents?.resolvedIncidents ?? 0,
    averageResolvedDurationMs: incidents?.averageResolvedDurationMs ?? null
  }
  if (monitorId) return data
  const counts = await Monitor.aggregate([{ $group: {
    _id: { $cond: ['$enabled', '$health', 'PAUSED'] }, count: { $sum: 1 }
  } }])
  const states = Object.fromEntries(counts.map(row => [row._id, row.count]))
  return {
    ...data, totalMonitors: counts.reduce((sum, row) => sum + row.count, 0),
    up: states.UP ?? 0, down: states.DOWN ?? 0, degraded: states.DEGRADED ?? 0,
    paused: states.PAUSED ?? 0, unknown: states.UNKNOWN ?? 0
  }
}

export function trends() {
  return CheckResult.aggregate([
    { $match: { checkedAt: { $gte: new Date(Date.now() - 86400000), $lte: new Date() } } },
    { $group: {
      _id: { $dateToString: { date: '$checkedAt', format: '%Y-%m-%dT%H:00:00Z' } },
      averageResponseTimeMs, totalChecks: { $sum: 1 }
    } },
    { $sort: { _id: 1 } },
    { $project: { _id: 0, hour: '$_id', totalChecks: 1, averageResponseTimeMs: 1 } }
  ])
}
