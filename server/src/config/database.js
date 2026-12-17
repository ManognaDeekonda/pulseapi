import mongoose from 'mongoose'
import { Monitor, CheckResult, Incident } from '../models/index.js'

export async function connectDatabase(uri) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 })
  await Promise.all([Monitor.init(), CheckResult.init(), Incident.init()])
}
