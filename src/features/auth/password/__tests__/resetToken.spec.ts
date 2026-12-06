// D23 (handoff 51 §2): the reset token leaves the address bar before the page renders
// and lives only in memory, handed once to the reset view.
import { beforeEach, describe, expect, it } from 'vitest'
import type { RouteLocationNormalized } from 'vue-router'
import {
  RESET_PASSWORD_ROUTE_NAME,
  captureResetTokenFromRoute,
  takeResetToken,
} from '../utils/resetToken'

function location(name: string, query: Record<string, unknown>): RouteLocationNormalized {
  return { name, query, hash: '#x', path: '/reset-password' } as unknown as RouteLocationNormalized
}

describe('reset token capture', () => {
  beforeEach(() => {
    takeResetToken()
  })

  it('keeps the token in memory and redirects to the same page without any query', () => {
    const redirect = captureResetTokenFromRoute(
      location(RESET_PASSWORD_ROUTE_NAME, { token: 'link-token' }),
    )

    expect(redirect).toEqual({ name: RESET_PASSWORD_ROUTE_NAME, query: {}, hash: '', replace: true })
    expect(takeResetToken()).toBe('link-token')
  })

  // Verifier L10: the router redirect only lands after session hydration and the lazy view
  // chunk; until then nothing (chunk recovery, logs) may read the token from the address bar.
  it('clears the token from the address bar at once, keeping the history state', () => {
    const state = { back: null, current: '/reset-password', position: 3 }
    window.history.replaceState(state, '', '/reset-password?token=link-token#x')

    captureResetTokenFromRoute(location(RESET_PASSWORD_ROUTE_NAME, { token: 'link-token' }))

    expect(window.location.pathname).toBe('/reset-password')
    expect(window.location.search).toBe('')
    expect(window.location.hash).toBe('')
    expect(window.history.state).toEqual(state)
    expect(takeResetToken()).toBe('link-token')
  })

  it('leaves the address bar alone when it does not hold a token', () => {
    window.history.replaceState(null, '', '/pos/ventas?page=2')

    captureResetTokenFromRoute(location(RESET_PASSWORD_ROUTE_NAME, { token: 'link-token' }))

    expect(window.location.pathname + window.location.search).toBe('/pos/ventas?page=2')
  })

  it('hands the token out only once', () => {
    captureResetTokenFromRoute(location(RESET_PASSWORD_ROUTE_NAME, { token: 'link-token' }))

    takeResetToken()

    expect(takeResetToken()).toBeNull()
  })

  it('does nothing on the clean reset page or on other routes', () => {
    expect(captureResetTokenFromRoute(location(RESET_PASSWORD_ROUTE_NAME, {}))).toBeNull()
    expect(captureResetTokenFromRoute(location('login', { token: 'other' }))).toBeNull()
    expect(takeResetToken()).toBeNull()
  })

  it.each([[''], ['   '], [['a', 'b']], [null]])(
    'strips a malformed token (%j) without keeping it',
    (token) => {
      const redirect = captureResetTokenFromRoute(location(RESET_PASSWORD_ROUTE_NAME, { token }))

      expect(redirect).not.toBeNull()
      expect(takeResetToken()).toBeNull()
    },
  )
})
