import { Schema, model } from 'mongoose'

const states = ['UP', 'DOWN', 'DEGRADED']
const integer = (min, max, fallback) => ({
  type: Number, required: true, min, max, validate: Number.isInteger, default: fallback
})

function isHttpUrl(value) {
  try {
    const url = new URL(value)
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password
  } catch {
    return false
  }
}

const monitorSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  url: { type: String, required: true, trim: true, maxlength: 2048, validate: isHttpUrl },
  method: { type: String, enum: ['GET'], required: true, default: 'GET' },
  expectedStatus: integer(100, 599, 200),
  intervalSeconds: integer(10, 86400, 60),
  timeoutMs: integer(100, 30000, 5000),
  latencyThresholdMs: integer(1, 30000, 1000),
  description: { type: String, trim: true, maxlength: 500 },
  enabled: { type: Boolean, required: true, default: true },
  health: { type: String, enum: [...states, 'UNKNOWN'], required: true, default: 'UNKNOWN' },
  lastCheckedAt: Date,
  nextCheckAt: { type: Date, default: Date.now }
}, { timestamps: true })
monitorSchema.index({ enabled: 1, nextCheckAt: 1 })

export const incomplete = ['NETWORK', 'TIMEOUT', 'POLICY']

// Old records used responseTimeMs for total probe time, even without a response.
function timingJSON(_doc, data) {
  if (incomplete.includes(data.errorCategory)) {
    data.elapsedMs ??= data.responseTimeMs
    data.responseTimeMs = null
  }
  return data
}

const evidence = {
  monitorId: { type: Schema.Types.ObjectId, ref: 'Monitor', required: true },
  httpStatus: { type: Number, min: 100, max: 599, validate: Number.isInteger },
  responseTimeMs: { type: Number, min: 0, required() { return !incomplete.includes(this.get('errorCategory')) } },
  elapsedMs: { type: Number, min: 0 },
  errorCategory: { type: String, enum: ['HTTP', 'TIMEOUT', 'NETWORK', 'LATENCY', 'POLICY'] },
  errorMessage: { type: String, maxlength: 500 }
}

const checkSchema = new Schema({
  ...evidence,
  health: { type: String, enum: states, required: true },
  checkedAt: { type: Date, required: true, default: Date.now }
}, { timestamps: true, collection: 'checkResults', toJSON: { transform: timingJSON } })
checkSchema.index({ monitorId: 1, checkedAt: -1 })
checkSchema.index({ checkedAt: -1 })

const incidentSchema = new Schema({
  ...evidence,
  incidentType: { type: String, enum: ['DOWN', 'DEGRADED'], required: true },
  severity: { type: String, enum: ['CRITICAL', 'WARNING'], required: true },
  status: { type: String, enum: ['OPEN', 'RESOLVED'], required: true, default: 'OPEN' },
  startedAt: { type: Date, required: true },
  lastObservedAt: { type: Date, required: true },
  resolvedAt: { type: Date, required() { return this.status === 'RESOLVED' } },
  occurrences: integer(1, Number.MAX_SAFE_INTEGER, 1),
  aiStatus: { type: String, enum: ['UNAVAILABLE', 'PENDING', 'PROCESSING', 'COMPLETED', 'FAILED'], default: 'UNAVAILABLE' },
  aiRequestedAt: Date,
  aiStartedAt: Date,
  aiFinishedAt: Date,
  aiManualAt: Date,
  aiModel: String,
  aiError: String,
  analysis: new Schema({
    summary: String, observedFacts: [String], possibleCauses: [String], troubleshooting: [String],
    prevention: [String], limitations: String
  }, { _id: false })
}, { timestamps: true, toJSON: { virtuals: true, transform: timingJSON }, id: false })

incidentSchema.virtual('durationMs').get(function () {
  return (this.resolvedAt ?? Date.now()) - this.startedAt
})
// Document update operations must save a validated document or enforce these same invariants themselves;
// runValidators on an update does not execute this document middleware.
incidentSchema.pre('validate', function () {
  if (this.status === 'OPEN' && this.resolvedAt !== undefined) {
    this.invalidate('resolvedAt', 'Open incidents must not have a resolvedAt value')
  }
  if (this.startedAt && this.lastObservedAt && this.startedAt > this.lastObservedAt) {
    this.invalidate('lastObservedAt', 'lastObservedAt must not be before startedAt')
  }
  if (this.lastObservedAt && this.resolvedAt && this.lastObservedAt > this.resolvedAt) {
    this.invalidate('resolvedAt', 'resolvedAt must not be before lastObservedAt')
  }
})
incidentSchema.index({ monitorId: 1 }, { unique: true, partialFilterExpression: { status: 'OPEN' } })
incidentSchema.index({ monitorId: 1, startedAt: -1 })
incidentSchema.index({ startedAt: -1 })
incidentSchema.index({ aiStatus: 1, aiRequestedAt: 1 })

export const Monitor = model('Monitor', monitorSchema)
export const CheckResult = model('CheckResult', checkSchema)
export const Incident = model('Incident', incidentSchema)
