// Granted or revoked permissions reach an open session without a new login or a branch switch:
// the session refetches /auth/me/permissions when the tab comes back, every few minutes while it
// is visible, and right after the server answers 403. Every path is throttled.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import {
  PERMISSIONS_FORBIDDEN_MIN_GAP_MS,
  PERMISSIONS_REFRESH_INTERVAL_MS,
  PERMISSIONS_REFRESH_MIN_GAP_MS,
  usePermissionsFreshness,
} from '../usePermissionsFreshness'

type Rejected = (error: unknown) => unknown

function fakeHttp() {
  const handlers = new Map<number, Rejected>()
  let next = 0
  return {
    interceptors: {
      response: {
        use: (_ok: unknown, rejected: Rejected) => {
          handlers.set(next, rejected)
          return next++
        },
        eject: (id: number) => handlers.delete(id),
      },
    },
    fail: (status: number, url = '/sales/refunds') =>
      Promise.all([...handlers.values()].map((h) => Promise.resolve(h({ response: { status }, config: { url } })).catch(() => undefined))),
    handlerCount: () => handlers.size,
  }
}

let visibility: DocumentVisibilityState = 'visible'
const auth = { isAuthenticated: true, permissionsLoaded: true, fetchPermissions: vi.fn(async () => null) }

function start(http = fakeHttp()) {
  const scope = effectScope()
  scope.run(() => usePermissionsFreshness({ auth, http }))
  return { scope, http }
}

function setVisibility(state: DocumentVisibilityState) {
  visibility = state
  document.dispatchEvent(new Event('visibilitychange'))
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-10T10:00:00Z'))
  visibility = 'visible'
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
  auth.isAuthenticated = true
  auth.permissionsLoaded = true
  auth.fetchPermissions.mockClear()
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('usePermissionsFreshness', () => {
  it('refetches when the tab comes back after the minimum gap, not before', async () => {
    const { scope } = start()
    setVisibility('hidden')
    vi.advanceTimersByTime(PERMISSIONS_REFRESH_MIN_GAP_MS - 1000)
    setVisibility('visible')
    expect(auth.fetchPermissions).not.toHaveBeenCalled()

    setVisibility('hidden')
    vi.advanceTimersByTime(2000)
    setVisibility('visible')
    expect(auth.fetchPermissions).toHaveBeenCalledTimes(1)
    scope.stop()
  })

  it('refetches every interval while visible and skips while hidden', async () => {
    const { scope } = start()
    vi.advanceTimersByTime(PERMISSIONS_REFRESH_INTERVAL_MS)
    expect(auth.fetchPermissions).toHaveBeenCalledTimes(1)
    visibility = 'hidden'
    vi.advanceTimersByTime(PERMISSIONS_REFRESH_INTERVAL_MS)
    expect(auth.fetchPermissions).toHaveBeenCalledTimes(1)
    scope.stop()
  })

  it('refetches right after a 403, throttled, and never for the permissions call itself', async () => {
    const { scope, http } = start()
    // The permissions were loaded with the session: a 403 within the gap does not refetch.
    await http.fail(403)
    expect(auth.fetchPermissions).not.toHaveBeenCalled()
    vi.advanceTimersByTime(PERMISSIONS_FORBIDDEN_MIN_GAP_MS + 1)
    await http.fail(403)
    expect(auth.fetchPermissions).toHaveBeenCalledTimes(1)
    await http.fail(403)
    expect(auth.fetchPermissions).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(PERMISSIONS_FORBIDDEN_MIN_GAP_MS + 1)
    await http.fail(403, '/auth/me/permissions')
    expect(auth.fetchPermissions).toHaveBeenCalledTimes(1)
    await http.fail(404)
    expect(auth.fetchPermissions).toHaveBeenCalledTimes(1)
    await http.fail(403)
    expect(auth.fetchPermissions).toHaveBeenCalledTimes(2)
    scope.stop()
  })

  it('keeps rejecting the failed request so callers still see their error', async () => {
    const http = fakeHttp()
    let captured: Rejected | undefined
    const spy = vi.spyOn(http.interceptors.response, 'use').mockImplementation((_ok, rejected) => {
      captured = rejected as Rejected
      return 0
    })
    const scope = effectScope()
    scope.run(() => usePermissionsFreshness({ auth, http }))
    const error = { response: { status: 403 }, config: { url: '/x' } }
    await expect(captured!(error)).rejects.toBe(error)
    spy.mockRestore()
    scope.stop()
  })

  it('does nothing without a loaded session, and a failed refetch is swallowed', async () => {
    auth.permissionsLoaded = false
    const { scope, http } = start()
    vi.advanceTimersByTime(PERMISSIONS_REFRESH_INTERVAL_MS)
    await http.fail(403)
    expect(auth.fetchPermissions).not.toHaveBeenCalled()

    auth.permissionsLoaded = true
    auth.fetchPermissions.mockRejectedValueOnce(new Error('offline'))
    vi.advanceTimersByTime(PERMISSIONS_REFRESH_INTERVAL_MS)
    await vi.runOnlyPendingTimersAsync()
    expect(auth.fetchPermissions).toHaveBeenCalled()
    scope.stop()
  })

  it('removes its listener, timer and interceptor when the scope stops', async () => {
    const { scope, http } = start()
    expect(http.handlerCount()).toBe(1)
    scope.stop()
    expect(http.handlerCount()).toBe(0)
    vi.advanceTimersByTime(PERMISSIONS_REFRESH_INTERVAL_MS * 2)
    setVisibility('hidden')
    setVisibility('visible')
    expect(auth.fetchPermissions).not.toHaveBeenCalled()
  })
})

// Review R3-004: where the browser blocks sessionStorage, reading it throws; setup must not.
describe('usePermissionsFreshness — blocked storage', () => {
  it('starts without throwing when window.sessionStorage itself throws', () => {
    const spy = vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    const scope = effectScope()
    expect(() => scope.run(() => usePermissionsFreshness({ auth, http: fakeHttp() }))).not.toThrow()
    scope.stop()
    spy.mockRestore()
  })
})
