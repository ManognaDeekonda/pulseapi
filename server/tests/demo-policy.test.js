import { afterEach, expect, test, vi } from 'vitest'

afterEach(() => vi.unstubAllEnvs())

test('development opt-in allows only the exact demo endpoint', async () => {
  vi.resetModules()
  vi.stubEnv('NODE_ENV', 'development')
  vi.stubEnv('ALLOW_LOCAL_DEMO', 'true')
  const { resolveTarget } = await import('../src/services/target.js')
  const url = 'http://127.0.0.1:4100/health'
  await expect(resolveTarget(url)).resolves.toMatchObject({ options: { agent: false } })
  for (const variant of [url + '/', url + '?x=1', url + '#fragment', url.replace('4100','4101'),
    url.replace('127.0.0.1','localhost'), url.replace('http:', 'https:')]) {
    await expect(resolveTarget(variant)).rejects.toMatchObject({ code: 'INVALID_TARGET' })
  }
})

test.each([['production', 'true'], ['development', 'false']])(
  'demo denied with NODE_ENV=%s and ALLOW_LOCAL_DEMO=%s', async (environment, flag) => {
    vi.resetModules()
    vi.stubEnv('NODE_ENV', environment)
    vi.stubEnv('ALLOW_LOCAL_DEMO', flag)
    const { resolveTarget } = await import('../src/services/target.js')
    await expect(resolveTarget('http://127.0.0.1:4100/health')).rejects.toMatchObject({ code: 'INVALID_TARGET' })
  }
)
