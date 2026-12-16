// ODD move-user-customer T3 (S7, doc 80 §3.4): on a fresh load the guard reads /auth/me and
// /auth/me/permissions. A 403 MEMBERSHIP_MOVED there goes to «Te movieron a …» (its switch flow)
// instead of ending the session; every other failure still ends it as before.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mockAuthStore = {
  accessToken: null as string | null,
  user: null as { id: string } | null,
  isAuthenticated: false,
  permissionsLoaded: false,
  authPhase: 'idle' as string,
  currentTenant: null as { id: string; name: string; slug: string } | null,
  tempToken: null as string | null,
  isSuperAdmin: false,
  permissionCodes: [] as string[],
  hydrateFromStorage: vi.fn(),
  fetchMe: vi.fn(),
  fetchPermissions: vi.fn(),
  clearSession: vi.fn(),
  probeMovedWithoutPermissions: vi.fn(),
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
vi.mock('@/features/admin/users/views/AdminUsersView.vue', () => ({ default: { name: 'AdminUsersView' } }))

import { reportMembershipMoved } from '@/features/auth/services/membership-moved'

// Review R3-005: no mock answer survives its test.
afterEach(() => {
  mockAuthStore.fetchMe.mockReset()
  mockAuthStore.fetchPermissions.mockReset()
  mockAuthStore.probeMovedWithoutPermissions.mockReset()
})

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
  mockAuthStore.permissionCodes = ['read:Sale']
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

// Live with backend e358d02d: a reload after the move finds the stored, empty permission list
// (/auth/me/permissions answers 200 [] to a moved person) and reads nothing else. The guard asks
// /auth/me once for an identity with no permission at all, so the notice opens instead of a bare 403.
describe('router guard — a stored empty permission list', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    freshLoad()
    mockAuthStore.user = { id: 'user-1' }
    mockAuthStore.permissionsLoaded = true
  })

  // Review R3-001 / R4-002: ONE probe site (the store's, once per token) — the guard asks the store,
  // never /auth/me on its own, so a token gets at most one /auth/me. A real MEMBERSHIP_MOVED still
  // opens the notice (through http.ts, which sees that /auth/me answer).
  it('asks the store probe, never /auth/me by itself', async () => {
    mockAuthStore.permissionCodes = []
    const { default: router } = await import('../index')

    await router.push(target())

    expect(mockAuthStore.probeMovedWithoutPermissions).toHaveBeenCalledOnce()
    expect(mockAuthStore.fetchMe).not.toHaveBeenCalled()
  })

  // Review R3-002: a stalled or failed probe never holds the navigation nor ends the session.
  it('does not wait for the probe, and a probe that fails changes nothing', async () => {
    mockAuthStore.permissionCodes = []
    mockAuthStore.probeMovedWithoutPermissions.mockReturnValueOnce(new Promise(() => undefined))
    const { default: router } = await import('../index')
    const to = target()

    await router.push(to)

    expect(router.currentRoute.value.fullPath).toBe(to)
    mockAuthStore.probeMovedWithoutPermissions.mockRejectedValueOnce(ORDINARY)
    await router.push(target())
    expect(mockAuthStore.clearSession).not.toHaveBeenCalled()
  })

  it('never asks with permissions, or for a super admin', async () => {
    const { default: router } = await import('../index')
    await router.push(target())
    mockAuthStore.permissionCodes = []
    mockAuthStore.isSuperAdmin = true
    await router.push(target())
    mockAuthStore.isSuperAdmin = false

    expect(mockAuthStore.probeMovedWithoutPermissions).not.toHaveBeenCalled()
  })
})

// Verify: a permissions failure with MEMBERSHIP_MOVED must not let that navigation skip the route
// permission check; the protected page is never drawn behind the notice.
describe('router guard — the protected page stays out while the notice is open', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    freshLoad()
    mockAuthStore.user = { id: 'user-1' }
  })

  it('an in-app navigation stays where it was', async () => {
    const { default: router } = await import('../index')
    mockAuthStore.permissionsLoaded = true
    const before = target()
    await router.push(before)
    mockAuthStore.permissionsLoaded = false
    mockAuthStore.fetchPermissions.mockRejectedValueOnce(MOVED)

    await router.push('/admin/users')

    expect(reportMembershipMoved).toHaveBeenCalledOnce()
    expect(router.currentRoute.value.fullPath).toBe(before)
    expect(mockAuthStore.clearSession).not.toHaveBeenCalled()
  })

  it('the first navigation of a fresh load lands on the neutral /403, never on the protected page', async () => {
    const { movedNavigationResult } = await import('../index')
    const { START_LOCATION } = await import('vue-router')
    expect(movedNavigationResult(START_LOCATION)).toBe('/403')
    expect(movedNavigationResult({ ...START_LOCATION, path: '/perfil', matched: [{}] } as never)).toBe(false)
  })
})
