// Owner bug (also in production): after some minutes on one screen, sidebar navigation silently
// stops until a reload. A lazy route chunk that fails to load (deploy replaced the hashes, or the
// dev server re-optimized deps) rejects the navigation and nothing reported it.
import { describe, expect, it, vi } from 'vitest'
import { handleRouterError, isChunkLoadError } from '../chunkErrorRecovery'

function memoryStorage(): Storage {
  const data = new Map<string, string>()
  return {
    get length() {
      return data.size
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, String(value)),
  }
}

describe('isChunkLoadError', () => {
  it.each([
    'Failed to fetch dynamically imported module: http://127.0.0.1:4173/assets/OrdersListView-abc.js',
    'Importing a module script failed.',
    'error loading dynamically imported module: /assets/SalesView-xyz.js',
    'Unable to preload CSS for /assets/SalesView-xyz.css',
  ])('recognizes %s', (message) => {
    expect(isChunkLoadError(new TypeError(message))).toBe(true)
  })

  it('ignores ordinary errors', () => {
    expect(isChunkLoadError(new Error('Cannot read properties of undefined'))).toBe(false)
    expect(isChunkLoadError('nope')).toBe(false)
  })
})

describe('handleRouterError', () => {
  it('reloads the target once on a chunk error and never loops', () => {
    const storage = memoryStorage()
    const assign = vi.fn()
    const log = vi.fn()
    const error = new TypeError('Failed to fetch dynamically imported module: /assets/OrdersListView-abc.js')

    expect(handleRouterError(error, '/pos/pedidos', { storage, assign, log, now: () => 1_000 })).toBe('reloaded')
    expect(assign).toHaveBeenCalledWith('/pos/pedidos')

    // Same target fails again right after the reload: report it, do not reload forever.
    expect(handleRouterError(error, '/pos/pedidos', { storage, assign, log, now: () => 5_000 })).toBe('reported')
    expect(assign).toHaveBeenCalledTimes(1)
    expect(log).toHaveBeenCalled()

    // Much later the guard expires and a new failure may reload again.
    expect(handleRouterError(error, '/pos/pedidos', { storage, assign, log, now: () => 120_000 })).toBe('reloaded')
    expect(assign).toHaveBeenCalledTimes(2)
  })

  // Verifier L10: a target may still carry a secret (the reset link token) while the page loads;
  // the reload marker in sessionStorage and the console only ever see the path.
  it('stores, reloads and logs only the path, never the query or hash', () => {
    const storage = memoryStorage()
    const assign = vi.fn()
    const log = vi.fn()
    const chunk = new TypeError('Failed to fetch dynamically imported module: /assets/ResetPasswordView-abc.js')
    const target = '/reset-password?token=secret-link-token#frag'

    handleRouterError(chunk, target, { storage, assign, log, now: () => 1_000 })
    handleRouterError(chunk, target, { storage, assign, log, now: () => 2_000 })
    handleRouterError(new Error('guard exploded'), target, { storage, assign, log, now: () => 3_000 })

    expect(assign).toHaveBeenCalledExactlyOnceWith('/reset-password')
    expect(storage.getItem('hf:chunk-reload')).not.toContain('secret-link-token')
    expect(JSON.parse(storage.getItem('hf:chunk-reload')!)).toMatchObject({ target: '/reset-password' })
    expect(log).toHaveBeenCalledTimes(2)
    for (const call of log.mock.calls) {
      expect(call[1]).toBe('/reset-password')
      expect(JSON.stringify(call)).not.toContain('secret-link-token')
    }
  })

  it('only logs other navigation errors', () => {
    const assign = vi.fn()
    const log = vi.fn()
    expect(handleRouterError(new Error('guard exploded'), '/perfil', { storage: memoryStorage(), assign, log, now: () => 1 })).toBe('reported')
    expect(assign).not.toHaveBeenCalled()
    expect(log).toHaveBeenCalledWith('[router] navigation failed', '/perfil', expect.any(Error))
  })
})
