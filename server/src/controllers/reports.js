import { z } from 'zod'
import { CheckResult, Incident } from '../models/index.js'
import { ApiError } from '../middleware/errors.js'
import { get } from '../services/monitors.js'
import { check } from '../services/checks.js'
import { requestDiagnosis } from '../services/diagnosis.js'
import { page, stats, trends } from '../services/reports.js'

const pagination = z.strictObject({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
})
const incidentQuery = pagination.extend({ status: z.enum(['OPEN', 'RESOLVED']).optional() })

function parse(schema, req) {
  const result = schema.safeParse(req.query)
  if (!result.success) throw new ApiError(400, 'INVALID_QUERY', 'Invalid pagination or filter')
  return result.data
}

export async function manual(req, res) {
  res.json({ data: await check(req.params.id) })
}

export async function history(req, res) {
  const monitor = await get(req.params.id)
  res.json({ data: await page(CheckResult, { monitorId: monitor._id }, { checkedAt: -1, _id: -1 }, parse(pagination, req)) })
}

export async function incidents(req, res) {
  const query = parse(incidentQuery, req)
  res.json({ data: await page(Incident, query.status ? { status: query.status } : {}, { startedAt: -1, _id: -1 }, query) })
}

export async function analyze(req, res) {
  res.status(202).json({ data: await requestDiagnosis(req.params.id) })
}

export async function incident(req, res) {
  const data = await Incident.findById(req.params.id)
  if (!data) throw new ApiError(404, 'NOT_FOUND', 'Incident not found')
  res.json({ data })
}

export async function monitorStats(req, res) {
  const monitor = await get(req.params.id)
  res.json({ data: await stats(monitor._id) })
}

export async function dashboard(req, res) {
  res.json({ data: await stats() })
}

export async function dashboardTrends(req, res) {
  res.json({ data: await trends() })
}
