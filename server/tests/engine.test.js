import { beforeAll, afterAll, beforeEach, afterEach, test, expect, vi } from 'vitest'
import { once } from 'node:events'
import { PassThrough, Readable, addAbortSignal } from 'node:stream'
import { setImmediate as nextTurn } from 'node:timers/promises'
import cron from 'node-cron'
import dns from 'node:dns/promises'
import axios from 'axios'
import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server-core'
import request from 'supertest'
import { demo } from '../scripts/demo.js'
import { app } from '../src/app.js'
import { connectDatabase } from '../src/config/database.js'
import { Monitor, CheckResult, Incident } from '../src/models/index.js'
import { check, capacity } from '../src/services/checks.js'
import { tick, startScheduler } from '../src/services/scheduler.js'
import { observe } from '../src/services/incidents.js'

vi.hoisted(() => {
  vi.stubEnv('NODE_ENV', 'development')
  vi.stubEnv('ALLOW_LOCAL_DEMO', 'true')
})

const api = request(app)
const base = '/api/monitors'
const config = { name: 'Demo', url: 'http://127.0.0.1:4100/health', latencyThresholdMs: 2000 }
let db, server, demoInterceptor
beforeAll(async () => {
  db = await MongoMemoryServer.create()
  await connectDatabase(db.getUri('pulseapi_engine_test'))
  server = demo.listen(0, '127.0.0.1')
  await once(server, 'listening')
  // Route only the already validated demo URL to this suite's private listener.
  demoInterceptor = axios.interceptors.request.use(options => {
    if (options.url === config.url) options.url = 'http://127.0.0.1:' + server.address().port + '/health'
    return options
  })
}, Number(process.env.PULSEAPI_TEST_DB_TIMEOUT_MS ?? 600000))

const mode = value => request(server).post('/mode/' + value).expect(200)
beforeEach(async () => {
  await mode('healthy')
  await Promise.all([Monitor, CheckResult, Incident].map(model => model.deleteMany({})))
})
afterEach(() => vi.restoreAllMocks())
afterAll(async () => {
  axios.interceptors.request.eject(demoInterceptor)
  server?.close()
  await mongoose.disconnect()
  await db?.stop()
  vi.unstubAllEnvs()
})

test('real loopback workflow records one incident, resolves it and reports analytics', async () => {
  const { body: { data } } = await api.post(base).send(config).expect(201)
  const path = base + '/' + data._id
  const run = async () => (await api.post(path + '/check').expect(200)).body.data
  expect((await api.get(path + '/stats')).body.data.uptimePercentage).toBeNull()
  expect(await run()).toMatchObject({ health: 'UP', httpStatus: 200 })
  await mode('failure')
  expect(await run()).toMatchObject({ health: 'DOWN', httpStatus: 500, errorCategory: 'HTTP' })
  const first = await Incident.findOne()
  await run()
  const open = (await api.get('/api/incidents?status=OPEN&limit=1').expect(200)).body.data
  expect(open.total).toBe(1)
  expect(open.items[0]).toMatchObject({ _id: String(first._id), occurrences: 2, severity: 'CRITICAL' })
  await mode('healthy')
  expect((await run()).health).toBe('UP')
  const resolved = (await api.get('/api/incidents/' + String(first._id)).expect(200)).body.data
  expect(resolved.status).toBe('RESOLVED')
  expect(resolved.durationMs).toBe(Date.parse(resolved.resolvedAt) - Date.parse(resolved.startedAt))
  expect(resolved.durationMs).toBeGreaterThan(0)
  expect(await Incident.countDocuments()).toBe(1)
  const history = (await api.get(path + '/history')).body.data
  expect(history.total).toBe(4)
  const stats = (await api.get('/api/dashboard/stats')).body.data
  expect(stats).toMatchObject({ up: 1, totalChecks: 4, uptimePercentage: 50, activeIncidents: 0,
    resolvedIncidents: 1, averageResolvedDurationMs: resolved.durationMs })
  expect(stats.averageResponseTimeMs).toBeCloseTo(history.items.reduce((n, x) => n + x.responseTimeMs, 0) / 4)
  expect((await api.get('/api/dashboard/trends')).body.data.reduce((n, row) => n + row.totalChecks, 0)).toBe(4)
  await api.get('/api/incidents?status=foo').expect(400)
  await api.get(path + '/history?limit=101').expect(400)
  console.log('Demo UP -> DOWN -> DOWN -> UP', { occurrences: resolved.occurrences, status: resolved.status, durationMs: resolved.durationMs })
})

test('a new failure after recovery preserves the resolved incident and starts a fresh count', async () => {
  const monitor = await Monitor.create(config)
  const filter = { monitorId: monitor._id }
  expect((await check(monitor.id)).health).toBe('UP')
  expect(await Incident.countDocuments(filter)).toBe(0)

  await mode('failure')
  expect((await check(monitor.id)).health).toBe('DOWN')
  const first = await Incident.findOne(filter).lean()
  expect(first).toMatchObject({ status: 'OPEN', occurrences: 1 })
  expect((await check(monitor.id)).health).toBe('DOWN')
  expect(await Incident.findById(first._id).lean()).toMatchObject({ status: 'OPEN', occurrences: 2 })

  await mode('healthy')
  expect((await check(monitor.id)).health).toBe('UP')
  const resolved = await Incident.findById(first._id).lean()
  expect(resolved).toMatchObject({ status: 'RESOLVED', occurrences: 2, resolvedAt: expect.any(Date) })

  await mode('failure')
  expect((await check(monitor.id)).health).toBe('DOWN')
  const fresh = await Incident.findOne({ ...filter, status: 'OPEN' }).lean()
  expect(fresh).toMatchObject({ occurrences: 1, incidentType: 'DOWN' })
  expect(String(fresh._id)).not.toBe(String(first._id))
  expect(await Incident.countDocuments(filter)).toBe(2)
  expect(await Incident.findById(first._id).lean()).toEqual(resolved)
})

test('DOWN to DEGRADED lowers severity from CRITICAL to WARNING on the same open incident', async () => {
  const monitor = await Monitor.create({ ...config, latencyThresholdMs: 5 })
  await mode('failure')
  expect((await check(monitor.id)).health).toBe('DOWN')
  const first = await Incident.findOne({ monitorId: monitor._id }).lean()
  expect(first).toMatchObject({ status: 'OPEN', incidentType: 'DOWN', severity: 'CRITICAL', occurrences: 1 })

  await mode('slow?delay=50')
  expect((await check(monitor.id)).health).toBe('DEGRADED')
  expect(await Incident.countDocuments({ monitorId: monitor._id })).toBe(1)
  expect(await Incident.findById(first._id).lean()).toMatchObject({
    status: 'OPEN', incidentType: 'DEGRADED', severity: 'WARNING', occurrences: 2, startedAt: first.startedAt
  })
})

test('slow and timeout change severity and clear stale HTTP evidence', async () => {
  const monitor = await Monitor.create({ ...config, latencyThresholdMs: 5, timeoutMs: 500 })
  await mode('slow?delay=50')
  expect(await check(monitor.id)).toMatchObject({ health: 'DEGRADED', errorCategory: 'LATENCY' })
  expect((await Incident.findOne()).severity).toBe('WARNING')
  await mode('timeout')
  expect(await check(monitor.id)).toMatchObject({ health: 'DOWN', errorCategory: 'TIMEOUT' })
  const incident = await Incident.findOne()
  expect(incident).toMatchObject({ severity: 'CRITICAL', occurrences: 2 })
  expect(incident.httpStatus).toBeUndefined()
  expect((await api.get(base + '/' + monitor.id + '/stats')).body.data.uptimePercentage).toBe(50)
})

test('a delayed timer after host suspension cannot turn a late HTTP 200 into latency', async () => {
  const monitor = await Monitor.create(config)
  let clock = 0
  const now = vi.spyOn(performance, 'now').mockImplementation(() => clock)
  vi.spyOn(axios, 'get').mockImplementationOnce(async () => {
    clock += 6879805
    return { status: 200, data: Readable.from(['late']) }
  })
  const result = await check(monitor.id)
  now.mockRestore()
  expect(result).toMatchObject({ health: 'DOWN', errorCategory: 'TIMEOUT', elapsedMs: 6879805, responseTimeMs: null })
  const stats = (await api.get(base + '/' + monitor.id + '/stats').expect(200)).body.data
  expect(stats).toMatchObject({ totalChecks: 1, uptimePercentage: 0, averageResponseTimeMs: null })
  expect((await api.get('/api/dashboard/trends')).body.data[0].averageResponseTimeMs).toBeNull()
})

test('legacy timeout elapsed values stay auditable without distorting UTC buckets or uptime', async () => {
  const monitor = await Monitor.create(config)
  const checkedAt = new Date(Date.now() - 60000)
  const sample = { monitorId: monitor._id, checkedAt }
  await CheckResult.create([
    { ...sample, health: 'DOWN', errorCategory: 'TIMEOUT', responseTimeMs: 693247 },
    { ...sample, health: 'UP', httpStatus: 200, responseTimeMs: 123 },
    { ...sample, health: 'DOWN', errorCategory: 'HTTP', httpStatus: 500, responseTimeMs: 321 },
    { ...sample, health: 'UP', checkedAt: new Date(Date.now() - 90000000), responseTimeMs: 600 }
  ])
  const stats = (await api.get('/api/dashboard/stats').expect(200)).body.data
  expect(stats).toMatchObject({ totalChecks: 4, uptimePercentage: 50, averageResponseTimeMs: 348 })
  const rows = (await api.get('/api/dashboard/trends').expect(200)).body.data
  expect(rows).toEqual([{ hour: checkedAt.toISOString().slice(0,13)+':00:00Z', totalChecks: 3, averageResponseTimeMs: 222 }])
  const history = (await api.get(base + '/' + monitor.id + '/history')).body.data.items
  expect(history.find(row => row.errorCategory === 'TIMEOUT')).toMatchObject({ elapsedMs: 693247, responseTimeMs: null })
})

test('a stalled response body is bounded by the monitor timeout', async () => {
  const monitor = await Monitor.create({ ...config, timeoutMs: 3000 })
  const deadline = new AbortController()
  const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(deadline.signal)
  const reading = Promise.withResolvers()
  const body = new Readable({ read() { reading.resolve() } })
  vi.spyOn(axios, 'get').mockImplementationOnce(async (_url, { signal }) => ({
    status: 200, data: addAbortSignal(signal, body)
  }))

  const pending = check(monitor.id)
  // A checker that finishes on headers must also reach the assertion.
  await Promise.race([reading.promise, pending])
  deadline.abort()
  await expect(pending).resolves.toMatchObject({
    health: 'DOWN', errorCategory: 'TIMEOUT', httpStatus: 200
  })
  expect(timeout).toHaveBeenCalledWith(monitor.timeoutMs)
  expect(body.destroyed).toBe(true)
})

test('a timed-out DNS lookup cannot start a late HTTP request', async () => {
  const monitor = await Monitor.create({ ...config, url: 'https://delayed-dns.test', timeoutMs: 3000 })
  const deadline = new AbortController()
  const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(deadline.signal)
  const entered = Promise.withResolvers()
  const lookup = Promise.withResolvers()
  vi.spyOn(dns, 'lookup').mockImplementationOnce(() => {
    entered.resolve()
    return lookup.promise
  })
  const http = vi.spyOn(axios, 'get').mockRejectedValue(new Error('Unexpected outbound request'))

  const pending = check(monitor.id)
  await entered.promise
  deadline.abort()
  await expect(pending).resolves.toMatchObject({ health: 'DOWN', errorCategory: 'TIMEOUT' })
  expect(timeout).toHaveBeenCalledWith(monitor.timeoutMs)
  expect(http).not.toHaveBeenCalled()
  lookup.resolve([{ address: '8.8.8.8', family: 4 }])
  await nextTurn()
  expect(http).not.toHaveBeenCalled()
})

test('scheduler selects due enabled monitors only and bounds the batch', async () => {
  const paused = await Monitor.create({ ...config, enabled: false })
  await Monitor.create({ ...config, nextCheckAt: new Date(Date.now() + 60000) })
  await Monitor.create(Array.from({ length: capacity + 1 }, () => ({ ...config })))
  await tick()
  expect(await CheckResult.countDocuments()).toBe(capacity)
  await tick()
  expect(await CheckResult.countDocuments()).toBe(capacity + 1)
  expect(await Monitor.countDocuments({ health: 'UNKNOWN' })).toBe(2)
  await api.post(base + '/' + paused.id + '/check').expect(409)
  const checked = await Monitor.findOne({ health: 'UP' })
  expect(checked.nextCheckAt - checked.lastCheckedAt).toBe(60000)
})

test('manual and scheduled checks share the concurrency limit', async () => {
  const manual = await Monitor.create(Array.from({ length: 2 }, (_, index) => ({
    ...config, name: 'Manual ' + index, nextCheckAt: new Date(Date.now() + 60000)
  })))
  await Monitor.create(Array.from({ length: capacity }, (_, index) => ({
    ...config, name: 'Scheduled ' + index, nextCheckAt: new Date(0)
  })))

  const overflow = await Monitor.create({ ...config, enabled: true, nextCheckAt: new Date(Date.now() + 60000) })
  const manualReady = Promise.withResolvers()
  const full = Promise.withResolvers()
  const release = Promise.withResolvers()
  let active = 0
  let peak = 0
  const http = vi.spyOn(axios, 'get').mockImplementation(async () => {
    active++
    peak = Math.max(peak, active)
    if (active === manual.length) manualReady.resolve()
    if (active === capacity) full.resolve()
    await release.promise
    active--
    return { status: 200, data: Readable.from(['healthy']) }
  })

  const requests = Promise.all(manual.map(m => api.post(base + '/' + m.id + '/check').expect(200)))
  await manualReady.promise
  const scheduled = tick()
  try {
    await full.promise
    const rejected = await api.post(base + '/' + overflow.id + '/check').expect(503)
    expect(rejected.body.error.code).toBe('CHECK_CAPACITY')
  } finally {
    release.resolve()
    await Promise.all([requests, scheduled])
  }
  expect(peak).toBe(4)
  expect(active).toBe(0)
  expect(http).toHaveBeenCalledTimes(capacity)
  expect(await CheckResult.countDocuments()).toBe(capacity)
})

test('live cron checks a due monitor and stops before another is added', async () => {
  const monitor = await Monitor.create(config)
  const stop = startScheduler()
  try {
    await vi.waitFor(async () => {
      expect((await Monitor.findById(monitor.id)).health).toBe('UP')
    }, { timeout: 4000, interval: 100 })
  } finally {
    await stop()
  }
  await Monitor.create(config)
  await new Promise(resolve => setTimeout(resolve, 1200))
  expect(await CheckResult.countDocuments()).toBe(1)
}, 8000)

test('stopping the scheduler waits for its in-flight health check', async () => {
  const monitor = await Monitor.create({ ...config, nextCheckAt: new Date(0) })
  const task = { stop: vi.fn() }
  const schedule = vi.spyOn(cron, 'schedule').mockReturnValue(task)
  const entered = Promise.withResolvers()
  const release = Promise.withResolvers()
  vi.spyOn(axios, 'get').mockImplementationOnce(() => {
    entered.resolve()
    return release.promise
  })

  const stop = startScheduler()
  const run = schedule.mock.calls[0][1]()
  await entered.promise
  let stopped = false
  const stopping = stop().then(() => { stopped = true })
  try {
    await nextTurn()
    expect(task.stop).toHaveBeenCalledOnce()
    expect(stopped).toBe(false)
  } finally {
    release.resolve({ status: 200, data: Readable.from(['healthy']) })
    await stopping
  }
  expect(await CheckResult.countDocuments({ monitorId: monitor.id })).toBe(1)
  expect((await Monitor.findById(monitor.id)).health).toBe('UP')
  await run
})

test('active request blocks competing checks, edits and deletion until retry', async () => {
  const monitor = await Monitor.create(config)
  const path = base + '/' + monitor.id
  const gate = Promise.withResolvers()
  const entered = Promise.withResolvers()
  vi.spyOn(axios, 'get').mockImplementationOnce(() => {
    entered.resolve()
    return gate.promise
  })
  const pending = check(monitor.id, true)
  await entered.promise
  await api.post(path.toUpperCase() + '/check').expect(409)
  await api.patch(path).send({ name: 'modified' }).expect(409)
  await api.delete(path + '?confirm=true').expect(409)
  const body = new PassThrough()
  gate.resolve({ status: 500, data: body })
  body.end('failure')
  await pending
  await api.delete(path + '?confirm=true').expect(200)
  expect(await CheckResult.countDocuments()).toBe(0)
  expect(await Incident.countDocuments()).toBe(0)
})

test('concurrent failure upserts count every occurrence', async () => {
  const monitor = await Monitor.create(config)
  await Promise.all(Array.from({ length: 12 }, () => observe({
    monitorId: monitor._id, checkedAt: new Date(), health: 'DOWN', responseTimeMs: 20, httpStatus: 500
  })))
  expect(await Incident.countDocuments()).toBe(1)
  expect((await Incident.findOne()).occurrences).toBe(12)
})

test('check revalidates DNS and sanitizes network errors', async () => {
  await api.post(base).send({ ...config, url: config.url + '?extra=1' }).expect(400)
  const monitor = await Monitor.create({ ...config, url: 'https://target.test' })
  const http = vi.spyOn(axios, 'get').mockRejectedValue(new Error('private'))
  const lookup = vi.spyOn(dns, 'lookup').mockResolvedValueOnce([{ address: '127.0.0.1', family: 4 }])
    .mockRejectedValueOnce(new Error('DNS detail'))
  expect((await check(monitor.id)).errorCategory).toBe('POLICY')
  expect((await check(monitor.id)).errorCategory).toBe('NETWORK')
  expect(http).not.toHaveBeenCalled()
  lookup.mockResolvedValue([{ address: '8.8.8.8', family: 4 }])
  expect(await check(monitor.id)).toMatchObject({ health: 'DOWN', errorMessage: 'Network request failed' })
  expect(http.mock.calls[0][1]).toMatchObject({ lookup: expect.any(Function), maxRedirects: 0, proxy: false, httpsAgent: false })
})
