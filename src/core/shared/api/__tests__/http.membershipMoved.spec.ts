/**
 * ODD move-user-customer T3 (S7, doc 80 §3.4): a 403 MEMBERSHIP_MOVED from any call, including
 * `/auth/refresh` and `/auth/me`, is handed to the «Te movieron a …» flow and never ends the
 * session; every other status and code behaves exactly as before.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AxiosError } from 'axios'
import axios from 'axios'
import { createPinia, setActivePinia } from 'pinia'
import { http } from '../http'
import { authStorage } from '@/features/auth/services/auth-storage'
import { emitSessionExpired } from '@/features/auth/services/session-events'
import { reportMembershipMoved } from '@/features/auth/services/membership-moved'

vi.mock('@/features/auth/services/auth-storage', () => ({
  authStorage: {
    getAccessToken: vi.fn(() => 'access-token'),
    getRefreshToken: vi.fn(() => 'refresh-token'),
    getSessionGeneration: vi.fn(() => 0),
    commitRotation: vi.fn((generation, tokens) => ({ ...tokens, generation })),
    setTokens: vi.fn(),
    clear: vi.fn(),
  },
}))

vi.mock('@/features/auth/services/session-seal', () => ({ isSessionSealed: vi.fn(() => false) }))
vi.mock('@/features/auth/services/session-events', () => ({ emitSessionExpired: vi.fn() }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ setSessionFromTokens: vi.fn(), applySessionRotation: vi.fn(() => 'applied') }),
}))
vi.mock('@/features/auth/services/membership-moved', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/auth/services/membership-moved')>()
  return { ...actual, reportMembershipMoved: vi.fn() }
})

const MOVED_BODY = {
  code: 'MEMBERSHIP_MOVED',
  message: 'Te movieron a Norte.',
  movedTo: { tenantId: 'norte', name: 'Sucursal Norte', roleNames: ['Cajero', 'Vendedor'] },
  movedAt: '2026-12-15T16:42:00.000Z',
  movedBy: { name: 'Laura Méndez' },
}

const MOVED_INFO = {
  tenantId: 'norte',
  tenantName: 'Sucursal Norte',
  roleNames: ['Cajero', 'Vendedor'],
  movedAt: '2026-12-15T16:42:00.000Z',
  movedByName: 'Laura Méndez',
}

describe('http: 403 MEMBERSHIP_MOVED', () => {
  const responseRejected = (
    http.interceptors.response.handlers as NonNullable<typeof http.interceptors.response.handlers>
  )[0]!.rejected as (error: AxiosError) => Promise<unknown>

  const originalAdapter = http.defaults.adapter
  const unexpectedTransport = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    setActivePinia(createPinia())
    vi.spyOn(axios, 'post').mockRejectedValue(new Error('Unexpected refresh transport'))
    unexpectedTransport.mockRejectedValue(new Error('Unexpected HTTP transport'))
    http.defaults.adapter = unexpectedTransport
  })

  afterEach(() => {
    http.defaults.adapter = originalAdapter
    vi.restoreAllMocks()
  })

  const forbidden = (url: string, data: unknown) =>
    ({ response: { status: 403, data }, config: { url, method: 'get', headers: {} } }) as unknown as AxiosError

  it.each(['/sales/abc', '/auth/me'])('hands a MEMBERSHIP_MOVED 403 on %s to the move notice, keeping the session', async (url) => {
    const error = forbidden(url, MOVED_BODY)

    await expect(responseRejected(error)).rejects.toBe(error)

    expect(reportMembershipMoved).toHaveBeenCalledOnce()
    expect(reportMembershipMoved).toHaveBeenCalledWith(MOVED_INFO)
    expect(axios.post).not.toHaveBeenCalled()
    expect(authStorage.clear).not.toHaveBeenCalled()
    expect(emitSessionExpired).not.toHaveBeenCalled()
  })

  // Review R3-003: a late 403 of a session that already ended (logout, the notice settled) or of a
  // token that was replaced must not open the notice again (for example on /login).
  it('ignores a MEMBERSHIP_MOVED 403 when no session is stored any more', async () => {
    vi.mocked(authStorage.getAccessToken).mockReturnValueOnce(null)
    const error = forbidden('/sales/abc', MOVED_BODY)

    await expect(responseRejected(error)).rejects.toBe(error)

    expect(reportMembershipMoved).not.toHaveBeenCalled()
  })

  it('ignores a MEMBERSHIP_MOVED 403 sent with a token that is no longer the stored one', async () => {
    const error = {
      response: { status: 403, data: MOVED_BODY },
      config: { url: '/sales/abc', method: 'get', headers: { Authorization: 'Bearer old-token' } },
    } as unknown as AxiosError

    await expect(responseRejected(error)).rejects.toBe(error)

    expect(reportMembershipMoved).not.toHaveBeenCalled()
  })

  it('leaves an ordinary 403 exactly as before: rejected untouched, no refresh, no logout, no notice', async () => {
    const error = forbidden('/sales/abc', { code: 'INSUFFICIENT_PERMISSIONS', message: 'Forbidden' })

    await expect(responseRejected(error)).rejects.toBe(error)

    expect(reportMembershipMoved).not.toHaveBeenCalled()
    expect(axios.post).not.toHaveBeenCalled()
    expect(authStorage.clear).not.toHaveBeenCalled()
    expect(emitSessionExpired).not.toHaveBeenCalled()
  })

  it('ignores a MEMBERSHIP_MOVED body without the movedTo field at all', async () => {
    const error = forbidden('/sales/abc', { code: 'MEMBERSHIP_MOVED' })

    await expect(responseRejected(error)).rejects.toBe(error)

    expect(reportMembershipMoved).not.toHaveBeenCalled()
  })

  // Backend decision 2026-12-15: `movedTo: null` — in no branch any more: the notice sends to login.
  it('hands a move to nowhere (movedTo: null) to the notice too, keeping the session for it to end', async () => {
    const refreshError = { response: { status: 403, data: { ...MOVED_BODY, movedTo: null } } }
    vi.mocked(axios.post).mockRejectedValueOnce(refreshError)
    const error = {
      config: { url: '/protected', headers: {}, adapter: vi.fn() },
      response: { status: 401, data: {} },
    } as unknown as AxiosError

    await expect(responseRejected(error)).rejects.toBe(refreshError)

    expect(reportMembershipMoved).toHaveBeenCalledWith(expect.objectContaining({ tenantId: null }))
    expect(authStorage.clear).not.toHaveBeenCalled()
    expect(emitSessionExpired).not.toHaveBeenCalled()
  })

  it('ignores the code on any status other than 403', async () => {
    const error = {
      response: { status: 409, data: MOVED_BODY },
      config: { url: '/sales/abc', method: 'get', headers: {} },
    } as unknown as AxiosError

    await expect(responseRejected(error)).rejects.toBe(error)

    expect(reportMembershipMoved).not.toHaveBeenCalled()
  })

  it('a refresh answered with MEMBERSHIP_MOVED keeps the session and shows the notice instead of logging out', async () => {
    const refreshError = { response: { status: 403, data: MOVED_BODY }, config: { url: '/auth/refresh' } }
    vi.mocked(axios.post).mockRejectedValueOnce(refreshError)
    const replay = vi.fn()
    const error = {
      config: { url: '/protected', headers: {}, adapter: replay },
      response: { status: 401, data: {} },
    } as unknown as AxiosError

    await expect(responseRejected(error)).rejects.toBe(refreshError)

    expect(reportMembershipMoved).toHaveBeenCalledWith(MOVED_INFO)
    expect(authStorage.clear).not.toHaveBeenCalled()
    expect(emitSessionExpired).not.toHaveBeenCalled()
    expect(replay).not.toHaveBeenCalled()
  })

  it('a refresh answered with an ordinary 403 still ends the session as before', async () => {
    const refreshError = { response: { status: 403, data: { code: 'INSUFFICIENT_PERMISSIONS' } } }
    vi.mocked(axios.post).mockRejectedValueOnce(refreshError)
    const error = {
      config: { url: '/protected', headers: {}, adapter: vi.fn() },
      response: { status: 401, data: {} },
    } as unknown as AxiosError

    await expect(responseRejected(error)).rejects.toBe(refreshError)

    expect(reportMembershipMoved).not.toHaveBeenCalled()
    expect(authStorage.clear).toHaveBeenCalledOnce()
    expect(emitSessionExpired).toHaveBeenCalledWith('refresh-failed')
  })
})
