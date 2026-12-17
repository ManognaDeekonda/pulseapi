import { Monitor, CheckResult, Incident } from '../models/index.js'
import { ApiError } from '../middleware/errors.js'
import { resolveTarget } from './target.js'
import { exclusive } from './guard.js'

function required(monitor) {
  if (!monitor) throw new ApiError(404, 'NOT_FOUND', 'Monitor not found')
  return monitor
}

export function list() {
  return Monitor.find().sort({ createdAt: -1, _id: -1 })
}

export async function get(id) {
  return required(await Monitor.findById(id))
}

export async function create(config) {
  await resolveTarget(config.url)
  return Monitor.create(config)
}

export function update(id, changes) {
  return exclusive(id, () => applyChanges(id, changes))
}

async function applyChanges(id, changes) {
  if (changes.url) await resolveTarget(changes.url)
  if (changes.enabled === true) changes.nextCheckAt = new Date()
  return required(await Monitor.findByIdAndUpdate(id, { $set: changes }, { returnDocument: 'after', runValidators: true }))
}

export function remove(id) {
  return exclusive(id, () => cleanup(id))
}

async function cleanup(id) {
  // Standalone MongoDB has no multi-document transactions. Keep the parent until cleanup succeeds.
  await applyChanges(id, { enabled: false })
  await CheckResult.deleteMany({ monitorId: id })
  await Incident.deleteMany({ monitorId: id })
  required(await Monitor.findByIdAndDelete(id))
  return { deleted: true, id }
}
