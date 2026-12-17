import { ApiError } from '../middleware/errors.js'

const busy = new Set()

export async function exclusive(id, work) {
  const key = String(id).toLowerCase()
  if (busy.has(key)) throw new ApiError(409, 'MONITOR_BUSY', 'Monitor is busy. Retry shortly.')
  busy.add(key)
  try {
    return await work()
  } finally {
    busy.delete(key)
  }
}
