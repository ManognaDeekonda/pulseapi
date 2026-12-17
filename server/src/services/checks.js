import axios from 'axios'
import { CheckResult, incomplete } from '../models/index.js'
import { ApiError } from '../middleware/errors.js'
import { resolveTarget } from './target.js'
import { exclusive } from './guard.js'
import { get } from './monitors.js'
import { observe } from './incidents.js'

const failures = {
  HTTP: 'Unexpected HTTP status', LATENCY: 'Response exceeded latency threshold',
  NETWORK: 'Network request failed', TIMEOUT: 'Request timed out', POLICY: 'Destination blocked'
}

async function probe(monitor) {
  const start = performance.now()
  const signal = AbortSignal.timeout(monitor.timeoutMs)
  let httpStatus, errorCategory
  try {
    // Include DNS in the deadline. A late resolver cannot start a request.
    const { url, options } = await Promise.race([
      resolveTarget(monitor.url),
      new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))
    ])
    // A suspended host may resume before the timer callback is dispatched.
    if (performance.now() - start >= monitor.timeoutMs) throw new DOMException('Deadline exceeded', 'TimeoutError')
    const response = await axios.get(url.href, {
      signal, timeout: monitor.timeoutMs, lookup: options.lookup,
      httpAgent: options.agent, httpsAgent: options.agent, proxy: false, maxRedirects: 0,
      responseType: 'stream', decompress: false, validateStatus: () => true
    })
    httpStatus = response.status
    for await (const _chunk of response.data) {}
    if (httpStatus !== monitor.expectedStatus) errorCategory = 'HTTP'
  } catch (error) {
    if (signal.aborted || error.name === 'TimeoutError' || ['ECONNABORTED', 'ETIMEDOUT'].includes(error.code)) errorCategory = 'TIMEOUT'
    else if (error.code === 'INVALID_TARGET') errorCategory = 'POLICY'
    else errorCategory = 'NETWORK'
  }
  const elapsedMs = performance.now() - start
  if (elapsedMs >= monitor.timeoutMs) errorCategory = 'TIMEOUT'
  const responseTimeMs = incomplete.includes(errorCategory) ? null : elapsedMs
  if (!errorCategory && responseTimeMs > monitor.latencyThresholdMs) errorCategory = 'LATENCY'
  return {
    monitorId: monitor._id, checkedAt: new Date(), httpStatus, responseTimeMs, elapsedMs,
    health: !errorCategory ? 'UP' : errorCategory === 'LATENCY' ? 'DEGRADED' : 'DOWN',
    errorCategory, errorMessage: failures[errorCategory]
  }
}

export const capacity = 4
let active = 0

export function check(id, scheduled = false) {
  return exclusive(id, async () => {
    if (active >= capacity) throw new ApiError(503, 'CHECK_CAPACITY', 'All check slots are busy')
    active++
    try {
      const monitor = await get(id)
      if (scheduled && (!monitor.enabled || monitor.nextCheckAt > new Date())) return
      if (!monitor.enabled) throw new ApiError(409, 'PAUSED', 'Resume the monitor before checking')
      const result = await CheckResult.create(await probe(monitor))
      await observe(result)
      monitor.health = result.health
      monitor.lastCheckedAt = result.checkedAt
      monitor.nextCheckAt = new Date(+result.checkedAt + monitor.intervalSeconds * 1000)
      await monitor.save()
      return result
    } finally {
      active--
    }
  })
}
