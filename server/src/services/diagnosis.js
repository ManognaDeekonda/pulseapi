import { env } from '../config/env.js'
import { ApiError } from '../middleware/errors.js'
import { Monitor, CheckResult, Incident } from '../models/index.js'
import { buildEvidence, diagnose } from './gemini.js'

export async function requestDiagnosis(id) {
  const now = new Date()
  if (!env.GEMINI_API_KEY) throw new ApiError(503, 'AI_UNAVAILABLE', 'Gemini is not configured')
  const queued = await Incident.findOneAndUpdate({
    _id: id, aiStatus: { $in: ['FAILED', 'UNAVAILABLE'] },
    $or: [{ aiManualAt: null }, { aiManualAt: { $lte: new Date(+now - 60000) } }]
  }, {
    $set: { aiStatus: 'PENDING', aiRequestedAt: now, aiManualAt: now },
    $unset: { aiError: 1, aiStartedAt: 1, aiFinishedAt: 1, aiModel: 1 }
  }, { returnDocument: 'after' }).select('aiStatus aiRequestedAt')
  if (queued) return queued
  const current = await Incident.findById(id).select('aiStatus')
  if (!current) throw new ApiError(404, 'NOT_FOUND', 'Incident not found')
  if (['FAILED', 'UNAVAILABLE'].includes(current.aiStatus)) {
    throw new ApiError(429, 'AI_COOLDOWN', 'Wait one minute between manual requests')
  }
  throw new ApiError(409, 'AI_EXISTS', 'Analysis already queued, processing or completed')
}

export async function recoverDiagnoses() {
  // An interrupted provider call may already have been billed. Require explicit retry.
  await Incident.updateMany({ aiStatus: 'PROCESSING' }, {
    $set: { aiStatus: 'FAILED', aiFinishedAt: new Date(), aiError: 'INTERRUPTED' }
  })
  if (!env.GEMINI_API_KEY) {
    await Incident.updateMany({ aiStatus: 'PENDING' }, {
      $set: { aiStatus: 'UNAVAILABLE', aiError: 'MISSING_KEY', aiFinishedAt: new Date() }
    })
  }
}

export async function processNextDiagnosis() {
  if (!env.GEMINI_API_KEY) return
  const incident = await Incident.findOneAndUpdate({ aiStatus: 'PENDING' }, {
    $set: { aiStatus: 'PROCESSING', aiStartedAt: new Date(), aiModel: env.GEMINI_MODEL }
  }, { sort: { aiRequestedAt: 1 }, returnDocument: 'after' })
  if (!incident) return

  let result
  try {
    const [monitor, history] = await Promise.all([
      Monitor.findById(incident.monitorId).select('expectedStatus timeoutMs latencyThresholdMs').lean(),
      CheckResult.find({ monitorId: incident.monitorId, checkedAt: { $lte: incident.lastObservedAt } })
        .sort({ checkedAt: -1 }).limit(5).select('health httpStatus responseTimeMs errorCategory').lean()
    ])
    result = monitor
      ? await diagnose(buildEvidence(monitor, incident, history), incident.aiModel)
      : { aiError: 'MISSING_MONITOR' }
  } catch {
    result = { aiError: 'EVIDENCE_UNAVAILABLE' }
  }
  // Never upsert here. Deletion and recovery may occur while Gemini is answering.
  await Incident.updateOne({ _id: incident._id, aiStatus: 'PROCESSING', aiStartedAt: incident.aiStartedAt }, {
    $set: { ...result, aiStatus: result.analysis ? 'COMPLETED' : 'FAILED', aiFinishedAt: new Date() }
  })
  return true
}

export function startDiagnosisWorker() {
  let timer, running, stopped = false, initialized = false
  async function poll() {
    let delay = 1000
    try {
      if (!initialized) {
        await recoverDiagnoses()
        initialized = true
      }
      if (!stopped && await processNextDiagnosis()) delay = 6000
    } catch {
      console.error('Diagnosis storage unavailable')
      initialized = false
      delay = 6000
    } finally {
      if (!stopped && (!initialized || env.GEMINI_API_KEY)) timer = setTimeout(run, delay)
    }
  }
  function run() {
    running = poll()
  }
  run()
  return async () => {
    stopped = true
    clearTimeout(timer)
    await running
  }
}
