import { mkdir } from 'node:fs/promises'
import { MongoMemoryServer } from 'mongodb-memory-server-core'
import { localDbPath, stopLocalDatabase } from './local-db-utils.js'

// Reuse the test binary, keeping development records in a separate persistent directory.
await mkdir(localDbPath, { recursive: true })
const db = await MongoMemoryServer.create({
  // Fail if another MongoDB process already owns the configured port.
  instance: { ip: '127.0.0.1', port: 27017, portGeneration: false, dbPath: localDbPath, storageEngine: 'wiredTiger' }
})
console.log('Local development MongoDB running on 127.0.0.1:27017')

let stopping
async function stop() {
  if (!stopping) {
    stopping = stopLocalDatabase(db).catch(error => {
      console.error('Failed to stop local MongoDB cleanly.', error)
      process.exitCode = 1
    })
  }
  await stopping
}

process.once('SIGINT', stop)
process.once('SIGTERM', stop)
