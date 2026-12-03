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

  it('only logs other navigation errors', () => {
    const assign = vi.fn()
    const log = vi.fn()
    expect(handleRouterError(new Error('guard exploded'), '/perfil', { storage: memoryStorage(), assign, log, now: () => 1 })).toBe('reported')
    expect(assign).not.toHaveBeenCalled()
    expect(log).toHaveBeenCalledWith('[router] navigation failed', '/perfil', expect.any(Error))
  })
})
