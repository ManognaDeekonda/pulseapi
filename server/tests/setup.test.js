import { afterAll, beforeAll, expect, test } from 'vitest'
import { MongoMemoryServer } from 'mongodb-memory-server-core'
import mongoose from 'mongoose'
import request from 'supertest'
import { app } from '../src/app.js'
import { connectDatabase } from '../src/config/database.js'
import { Monitor, Incident, CheckResult } from '../src/models/index.js'

let db
beforeAll(async () => {
  db = await MongoMemoryServer.create()
  await connectDatabase(db.getUri('pulseapi_test'))
}, 3600000) // First run may download a large MongoDB archive on Windows.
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
