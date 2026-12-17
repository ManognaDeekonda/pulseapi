import { buildEvidence, diagnose } from '../src/services/gemini.js'

// One explicit opt-in request. No database access or provider output in the console.
const evidence = buildEvidence(
  { expectedStatus: 200, latencyThresholdMs: 1000, timeoutMs: 5000 },
  { httpStatus: 500, responseTimeMs: 123, errorCategory: 'HTTP', occurrences: 1, severity: 'CRITICAL' },
  [{ health: 'DOWN', httpStatus: 500, responseTimeMs: 123 }, { health: 'UP', httpStatus: 200, responseTimeMs: 80 }]
)
const result = await diagnose(evidence)
if (result.aiError) {
  console.error('Gemini verification failed:', result.aiError)
  process.exitCode = 1
} else {
  console.log('Gemini verification passed: structured advisory response validated.')
}
