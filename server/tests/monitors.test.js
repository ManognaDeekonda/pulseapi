import { beforeAll, afterAll, afterEach, test, expect, vi } from 'vitest'
import dns from 'node:dns/promises'
import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server-core'
import request from 'supertest'
import { app } from '../src/app.js'
import { connectDatabase } from '../src/config/database.js'
import { Monitor, Incident, CheckResult } from '../src/models/index.js'
import { resolveTarget } from '../src/services/target.js'

let db
const api = request(app)
const base = '/api/monitors'
const config = { name: ' Status ', url: 'https://8.8.8.8/status' }

beforeAll(async () => {
  db = await MongoMemoryServer.create()
  await connectDatabase(db.getUri('pulseapi_api_test'))
}, Number(process.env.PULSEAPI_TEST_DB_TIMEOUT_MS ?? 600000))

afterEach(async () => {
  vi.restoreAllMocks()
  await Promise.all([Monitor, Incident, CheckResult].map(model => model.deleteMany({})))
})
afterAll(async () => {
  await mongoose.disconnect()
  await db?.stop()
})

test('create, list, read, edit, pause and resume', async () => {
  const { body: { data } } = await api.post(base).send(config).expect(201)
  expect(data).toMatchObject({ name: 'Status', expectedStatus: 200, health: 'UNKNOWN' })
  const path = base + '/' + data._id
  await api.get(base).expect(200, { data: [data] })
  await api.get(path).expect(200, { data })
  await api.patch(path).send({ expectedStatus: 204 }).expect(200)
  await api.patch(path + '/pause').expect(200)
  expect((await api.get(path)).body.data).toMatchObject({ enabled: false, expectedStatus: 204 })
  expect((await api.patch(path + '/resume')).body.data.enabled).toBe(true)
})

test('reject invalid IDs, missing monitors, malformed JSON and oversized bodies', async () => {
  await api.get(base + '/xyz').expect(400)
  await api.get(base + '/' + new mongoose.Types.ObjectId()).expect(404)
  await api.post(base).type('json').send('{').expect(400)
  await api.post(base).send({ name: 'x'.repeat(17000) }).expect(413)
  expect((await api.get('/api/missing').expect(404)).body.error.code).toBe('NOT_FOUND')
})

test('strict configuration and partial edits', async () => {
  for (const invalid of [{ name: ' ' }, { health: 'UP' }, { method: 'POST' }, { enabled: 1 },
    { expectedStatus: 600 }, { intervalSeconds: 9 }, { timeoutMs: '100' }, { latencyThresholdMs: 1.5 }]) {
    await api.post(base).send({ ...config, ...invalid }).expect(400)
  }
  const monitor = await Monitor.create(config)
  for (const invalid of [{}, { $set: { name: 'changed' } }, { url: 'http://localhost' }]) {
    await api.patch(base + '/' + monitor.id).send(invalid).expect(400)
  }
  expect((await Monitor.findById(monitor.id)).url).toBe(config.url)
})

test('reject unsafe destinations and mixed or failed DNS answers', async () => {
  const lookup = vi.spyOn(dns, 'lookup').mockResolvedValue([
    { address: '8.8.8.8', family: 4 }, { address: 'fc00::1', family: 6 }
  ])
  for (const url of ['file:///tmp', 'https://user:pass@example.org', 'http://127.1', 'http://2130706433',
    'http://169.254.169.254', 'http://10.1.2.3', 'http://[::1]', 'http://[::ffff:127.0.0.1]', 'https://mixed.test']) {
    expect((await api.post(base).send({ ...config, url }).expect(400)).body.error.code).toBe('INVALID_TARGET')
  }
  lookup.mockRejectedValueOnce(new Error('lookup failed'))
  expect((await api.post(base).send({ ...config, url: 'https://missing.test' }).expect(400)).body.error.code).toBe('DNS_FAILURE')
  expect(await Monitor.countDocuments()).toBe(0)
})

test('socket resolver pins the approved IP and a fresh resolution rejects rebinding', async () => {
  const answer = { address: '8.8.8.8', family: 4 }
  const lookup = vi.spyOn(dns, 'lookup').mockResolvedValueOnce([answer])
    .mockResolvedValue([{ address: '127.0.0.1', family: 4 }])
  const url = 'https://target.test/path'
  const { options } = await resolveTarget(url)
  const callback = vi.fn()
  options.lookup('target.test', {}, callback)
  expect(callback).toHaveBeenCalledWith(null, answer.address, 4)
  options.lookup('target.test', { all: true }, callback)
  expect(callback).toHaveBeenCalledWith(null, [answer])
  expect(lookup).toHaveBeenCalledTimes(1)
  await expect(resolveTarget(url)).rejects.toMatchObject({ code: 'INVALID_TARGET' })
})

test('confirmed cleanup is scoped and retryable after partial failure', async () => {
  const [first, other] = await Monitor.create([config, config])
  for (const monitor of [first, other]) {
    const evidence = { monitorId: monitor.id, responseTimeMs: 1 }
    await CheckResult.create({ ...evidence, health: 'DOWN' })
    await Incident.create({ ...evidence, incidentType: 'DOWN', severity: 'CRITICAL',
      startedAt: new Date(0), lastObservedAt: new Date() })
  }
  const path = base + '/' + first.id
  await api.delete(path).expect(400)
  expect(await CheckResult.countDocuments()).toBe(2)
  vi.spyOn(Incident, 'deleteMany').mockRejectedValueOnce(new Error('private detail'))
  const failed = await api.delete(path + '?confirm=true').expect(500)
  expect(failed.text).not.toContain('private detail')
  expect((await Monitor.findById(first.id)).enabled).toBe(false)
  await api.delete(path + '?confirm=true').expect(200)
  await api.get(path).expect(404)
  for (const model of [CheckResult, Incident]) {
    expect(await model.countDocuments()).toBe(1)
    expect(await model.countDocuments({ monitorId: other.id })).toBe(1)
  }
})
