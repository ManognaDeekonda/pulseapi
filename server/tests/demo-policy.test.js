import { afterEach, expect, test, vi } from 'vitest'

afterEach(() => vi.unstubAllEnvs())

test.each([['production', 'true'], ['development', 'false']])(
  'demo denied with NODE_ENV=%s and ALLOW_LOCAL_DEMO=%s', async (environment, flag) => {
    vi.resetModules()
    vi.stubEnv('NODE_ENV', environment)
    vi.stubEnv('ALLOW_LOCAL_DEMO', flag)
    const { resolveTarget } = await import('../src/services/target.js')
    await expect(resolveTarget('http://127.0.0.1:4100/health')).rejects.toMatchObject({ code: 'INVALID_TARGET' })
  }
)
