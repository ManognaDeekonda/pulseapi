import { fileURLToPath } from 'node:url'

export const localDbPath = fileURLToPath(new URL('../../.local-db', import.meta.url))

export async function stopLocalDatabase(db) {
  await db.stop({ doCleanup: false })
}
