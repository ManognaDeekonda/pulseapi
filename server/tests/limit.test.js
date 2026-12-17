import { test, expect } from 'vitest'
import request from 'supertest'
import { app } from '../src/app.js'

test('API requests share a per-client budget', async () => {
  const api = request(app)
  for (let i = 0; i < 100; i++) await api.get('/api/missing').expect(404)
  const response = await api.get('/api/monitors').expect(429)
  expect(response.body.error.code).toBe('RATE_LIMIT')
  expect(response.headers['retry-after']).toBeDefined()
})
