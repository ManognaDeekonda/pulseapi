import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { MongoMemoryServer } from 'mongodb-memory-server-core'

// Reuse the test binary, keeping development records in a separate persistent directory.
const dbPath = resolve('.local-db')
await mkdir(dbPath, { recursive: true })
const db = await MongoMemoryServer.create({
  // Fail if another MongoDB process already owns the configured port.
  instance: { ip: '127.0.0.1', port: 27017, portGeneration: false, dbPath, storageEngine: 'wiredTiger' }
})
console.log('Local development MongoDB running on 127.0.0.1:27017')
const stop = () => db.stop({ doCleanup: false })
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
