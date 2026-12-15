// ODD move-user-customer T3 (S7, doc 80 §3.4): on a fresh load the guard reads /auth/me and
// /auth/me/permissions. A 403 MEMBERSHIP_MOVED there goes to «Te movieron a …» (its switch flow)
// instead of ending the session; every other failure still ends it as before.

import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockAuthStore = {
  accessToken: null as string | null,
  user: null as { id: string } | null,
  isAuthenticated: false,
  permissionsLoaded: false,
  authPhase: 'idle' as string,
  currentTenant: null as { id: string; name: string; slug: string } | null,
  tempToken: null as string | null,
  isSuperAdmin: false,
  hydrateFromStorage: vi.fn(),
  fetchMe: vi.fn(),
  fetchPermissions: vi.fn(),
  clearSession: vi.fn(),
  userCan: vi.fn().mockReturnValue(true),
}

vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => mockAuthStore }))
vi.mock('@/features/auth/services/membership-moved', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/auth/services/membership-moved')>()
  return { ...actual, reportMembershipMoved: vi.fn() }
})
vi.mock('@/features/auth/login/views/LoginView.vue', () => ({ default: { name: 'LoginView' } }))
vi.mock('@/features/errors/views/ForbiddenView.vue', () => ({ default: { name: 'ForbiddenView' } }))
vi.mock('@/features/errors/views/NotFoundView.vue', () => ({ default: { name: 'NotFoundView' } }))
vi.mock('@/features/profile/views/ProfileView.vue', () => ({ default: { name: 'ProfileView' } }))

import { reportMembershipMoved } from '@/features/auth/services/membership-moved'

const MOVED = {
  response: { status: 403, data: { code: 'MEMBERSHIP_MOVED', movedTo: { tenantId: 'norte', name: 'Sucursal Norte', roleNames: ['Cajero'] } } },
}
const ORDINARY = { response: { status: 403, data: { code: 'INSUFFICIENT_PERMISSIONS' } } }

let visit = 0
const target = () => `/perfil?visita=${++visit}`

function freshLoad() {
  mockAuthStore.accessToken = 'access-token'
  mockAuthStore.user = null
  mockAuthStore.isAuthenticated = true
  mockAuthStore.permissionsLoaded = false
  mockAuthStore.authPhase = 'authenticated'
  mockAuthStore.currentTenant = { id: 'centro', name: 'Centro', slug: 'centro' }
  mockAuthStore.clearSession.mockImplementation(() => {
    mockAuthStore.accessToken = null
    mockAuthStore.isAuthenticated = false
  })
}

describe('router guard — MEMBERSHIP_MOVED on a fresh load', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    freshLoad()
  })

  it('/auth/me answering MEMBERSHIP_MOVED keeps the session and opens the notice', async () => {
    mockAuthStore.fetchMe.mockRejectedValueOnce(MOVED)
    mockAuthStore.fetchPermissions.mockResolvedValueOnce(undefined)
    const { default: router } = await import('../index')

    await router.push(target())

    expect(mockAuthStore.clearSession).not.toHaveBeenCalled()
    expect(reportMembershipMoved).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 'norte', roleNames: ['Cajero'] }))
    expect(router.currentRoute.value.path).not.toBe('/login')
  })

  it('/auth/me/permissions answering MEMBERSHIP_MOVED keeps the session and opens the notice', async () => {
    mockAuthStore.user = { id: 'user-1' }
    mockAuthStore.fetchPermissions.mockRejectedValueOnce(MOVED)
    const { default: router } = await import('../index')

    await router.push(target())

    expect(mockAuthStore.clearSession).not.toHaveBeenCalled()
    expect(reportMembershipMoved).toHaveBeenCalledOnce()
    expect(router.currentRoute.value.path).not.toBe('/login')
  })

  it('any other /auth/me failure still ends the session (unchanged)', async () => {
    mockAuthStore.fetchMe.mockRejectedValueOnce(ORDINARY)
    const { default: router } = await import('../index')

    await router.push(target())

    expect(mockAuthStore.clearSession).toHaveBeenCalledOnce()
    expect(reportMembershipMoved).not.toHaveBeenCalled()
    expect(router.currentRoute.value.path).toBe('/login')
  })

  it('any other permissions failure still ends the session and goes to login (unchanged)', async () => {
    mockAuthStore.user = { id: 'user-1' }
    mockAuthStore.fetchPermissions.mockRejectedValueOnce(new Error('Network Error'))
    const { default: router } = await import('../index')

    await router.push(target())

    expect(mockAuthStore.clearSession).toHaveBeenCalledOnce()
    expect(reportMembershipMoved).not.toHaveBeenCalled()
    expect(router.currentRoute.value.path).toBe('/login')
  })
})
