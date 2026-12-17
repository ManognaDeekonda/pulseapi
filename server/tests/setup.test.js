import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { MongoMemoryServer } from 'mongodb-memory-server-core'
import mongoose from 'mongoose'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import request from 'supertest'
import { app } from '../src/app.js'
import { connectDatabase } from '../src/config/database.js'
import { Monitor, Incident, CheckResult } from '../src/models/index.js'
import { localDbPath, stopLocalDatabase } from '../scripts/local-db-utils.js'

let db
const setupTimeoutMs = Number(process.env.PULSEAPI_TEST_DB_TIMEOUT_MS ?? 600000)
if (!Number.isSafeInteger(setupTimeoutMs) || setupTimeoutMs < 1) {
  throw new Error('PULSEAPI_TEST_DB_TIMEOUT_MS must be a positive integer')
}

beforeAll(async () => {
  db = await MongoMemoryServer.create()
  await connectDatabase(db.getUri('pulseapi_test'))
}, setupTimeoutMs) // Override with PULSEAPI_TEST_DB_TIMEOUT_MS for slow binary downloads.
beforeEach(async () => {
  await Promise.all([
    Monitor.deleteMany({}),
    CheckResult.deleteMany({}),
    Incident.deleteMany({})
  ])
})
afterAll(async () => {
  await mongoose.disconnect()
  await db?.stop()
})

test('API reports readiness after database initialization', async () => {
  await request(app).get('/api/health').expect(200, { data: { ready: true } })
})

test('monitor defaults and validation', async () => {
  const monitor = await Monitor.create({ name: 'Health', url: 'https://example.org' })
  expect(monitor).toMatchObject({ enabled: true, health: 'UNKNOWN', method: 'GET' })
  monitor.timeoutMs = -1
  await expect(monitor.save()).rejects.toThrow(/timeoutMs/)
  await expect(CheckResult.create({ monitorId: monitor.id, health: 'UNKNOWN', responseTimeMs: 0 }))
    .rejects.toThrow(/health/)
})

test('test collections are isolated and use a test-only database', async () => {
  expect(mongoose.connection.name).toBe('pulseapi_test')
  await expect(Monitor.countDocuments()).resolves.toBe(0)
  await expect(CheckResult.countDocuments()).resolves.toBe(0)
  await expect(Incident.countDocuments()).resolves.toBe(0)
})

test('only open incidents compete for the unique index', async () => {
  const observed = new Date(10000)
  const evidence = {
    monitorId: new mongoose.Types.ObjectId(), responseTimeMs: 100,
    incidentType: 'DOWN', severity: 'CRITICAL', startedAt: observed, lastObservedAt: observed
  }
  const first = await Incident.create(evidence)
  await expect(Incident.create(evidence)).rejects.toMatchObject({ code: 11000 })
  first.status = 'RESOLVED'
  first.resolvedAt = new Date(12000)
  await first.save()
  expect(first.durationMs).toBe(2000)
  await Incident.create({ ...evidence, startedAt: new Date(), lastObservedAt: new Date() })
  expect(await Incident.countDocuments({ monitorId: evidence.monitorId })).toBe(2)
})

test('incident status and timestamps must be consistent', async () => {
  const startedAt = new Date(10000)
  const lastObservedAt = new Date(11000)
  const evidence = {
    monitorId: new mongoose.Types.ObjectId(), responseTimeMs: 100,
    incidentType: 'DOWN', severity: 'CRITICAL', startedAt, lastObservedAt
  }

  await expect(Incident.create({ ...evidence, resolvedAt: new Date(12000) }))
    .rejects.toThrow(/resolvedAt/)
  await expect(Incident.create({ ...evidence, status: 'RESOLVED' }))
    .rejects.toThrow(/resolvedAt/)
  await expect(Incident.create({ ...evidence, startedAt: new Date(12000) }))
    .rejects.toThrow(/lastObservedAt/)
  await expect(Incident.create({ ...evidence, status: 'RESOLVED', resolvedAt: new Date(10000) }))
    .rejects.toThrow(/resolvedAt/)
})

test('local database path is anchored to the project and shutdown preserves data', async () => {
  const projectRoot = fileURLToPath(new URL('../../', import.meta.url))
  expect(localDbPath).toBe(resolve(projectRoot, '.local-db'))

  let finishStop
  let stopOptions
  const db = {
    stop: options => {
      stopOptions = options
      return new Promise(resolveStop => { finishStop = resolveStop })
    }
  }
  let stopped = false
  const stopPromise = stopLocalDatabase(db).then(() => { stopped = true })
  expect(stopOptions).toEqual({ doCleanup: false })
  await Promise.resolve()
  expect(stopped).toBe(false)
  finishStop()
  await stopPromise
  expect(stopped).toBe(true)
})
