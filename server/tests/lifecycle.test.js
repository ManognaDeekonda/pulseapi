import { test, expect, beforeAll, afterAll } from 'vitest'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { spawn } from 'node:child_process'
import { MongoMemoryServer } from 'mongodb-memory-server-core'

let db
beforeAll(async () => {
  db = await MongoMemoryServer.create()
}, Number(process.env.PULSEAPI_TEST_DB_TIMEOUT_MS ?? 600000))
afterAll(async () => { await db?.stop() })

function launch(port, signal = '') {
  // Windows cannot deliver POSIX signals via child.kill. Emit on the child's real process instead.
  const source = `
    import mongoose from 'mongoose'
    mongoose.connection.once('disconnected', () => console.log('db closed'))
    await import('./src/server.js')
    process.on('message', value => { process.disconnect(); process.emit(value) })
  `
  const child = spawn(process.execPath, ['--input-type=module', '-e', source], {
    env: { ...process.env, NODE_ENV: 'test', PORT: String(port),
      MONGODB_URI: db.getUri('lifecycle_test'), GEMINI_API_KEY: '' },
    stdio: ['ignore','pipe','pipe', ...(signal && process.platform === 'win32' ? ['ipc'] : [])],
    windowsHide: true
  })
  let output = ''
  child.stdout.on('data', chunk => {
    output += chunk
    if (signal && output.includes('PulseAPI listening')) {
      if (process.platform === 'win32') child.send(signal)
      else child.kill(signal)
      signal = ''
    }
  })
  child.stderr.on('data', chunk => { output += chunk })
  const deadline = setTimeout(() => child.kill('SIGKILL'), 15000)
  return once(child, 'close').then(([code]) => ({ code, output })).finally(() => clearTimeout(deadline))
}

test.each(['SIGINT','SIGTERM'])('%s drains the real server and closes MongoDB', async signal => {
  const temp = createServer().listen(0, '127.0.0.1')
  await once(temp,'listening')
  const port = temp.address().port
  await new Promise(resolve => temp.close(resolve))
  const { code, output } = await launch(port,signal)
  expect(output).toContain('PulseAPI listening')
  expect(output).toContain('db closed')
  expect(code).toBe(0)
}, 20000)

test('a port collision disconnects the database and exits with failure', async () => {
  const occupied = createServer().listen(0, '127.0.0.1')
  await once(occupied,'listening')
  try {
    const { code, output } = await launch(occupied.address().port)
    expect(output).toContain('Cannot listen')
    expect(output).not.toContain('PulseAPI listening')
    expect(output).toContain('db closed')
    expect(code).toBe(1)
  } finally {
    occupied.close()
  }
}, 20000)
