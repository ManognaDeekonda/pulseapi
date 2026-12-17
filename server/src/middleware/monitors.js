import { z } from 'zod'
import { isObjectIdOrHexString } from 'mongoose'
import { ApiError } from './errors.js'

const config = z.strictObject({
  name: z.string().trim().min(1).max(100),
  url: z.string().trim().min(1).max(2048),
  method: z.literal('GET').optional(),
  description: z.string().trim().max(500).optional(),
  enabled: z.boolean().optional(),
  expectedStatus: z.int().min(100).max(599).optional(),
  intervalSeconds: z.int().min(10).max(86400).optional(),
  timeoutMs: z.int().min(100).max(30000).optional(),
  latencyThresholdMs: z.int().min(1).max(30000).optional()
})
const changes = config.partial().refine(value => Object.keys(value).length > 0)

export function validateConfig(req, res, next) {
  const result = (req.method === 'POST' ? config : changes).safeParse(req.body)
  if (!result.success) {
    const issue = result.error.issues[0]
    throw new ApiError(400, 'INVALID_CONFIG', 'Invalid ' + (issue.path[0] || 'monitor configuration'))
  }
  req.body = result.data
  next()
}

export function validateId(req, res, next, id) {
  if (!isObjectIdOrHexString(id)) throw new ApiError(400, 'INVALID_ID', 'Expected a 24-digit hexadecimal ID')
  next()
}
