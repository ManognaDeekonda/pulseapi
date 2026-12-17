import mongoose from 'mongoose'
import { env } from './config/env.js'
import { connectDatabase } from './config/database.js'
import { app } from './app.js'
import { startScheduler } from './services/scheduler.js'
import { startDiagnosisWorker } from './services/diagnosis.js'

try {
  await connectDatabase(env.MONGODB_URI)
  let stopScheduler, stopDiagnosis
  const server = app.listen(env.PORT, '127.0.0.1', error => {
    if (error) {
      console.error('Cannot listen on configured port.')
      process.exitCode = 1
      void mongoose.disconnect()
    } else {
      stopScheduler = startScheduler()
      stopDiagnosis = startDiagnosisWorker()
      console.log(`PulseAPI listening at http://127.0.0.1:${env.PORT}`)
    }
  })
  async function shutdown() {
    await Promise.all([stopScheduler?.(), stopDiagnosis?.(), new Promise(resolve => server.close(resolve))])
    await mongoose.disconnect()
  }
  process.once('SIGTERM', shutdown)
  process.once('SIGINT', shutdown)
} catch {
  console.error('MongoDB connection or index setup failed. Check MONGODB_URI and database access.')
  await mongoose.disconnect()
  process.exitCode = 1
}
