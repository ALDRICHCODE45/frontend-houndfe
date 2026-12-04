// Route of the POS settings screen (ODD pos-sale-ux-redesign T4h1, handoff 44 §2).
//
//   /sistema/punto-de-venta  name sistema-pos-settings  read:PosSettings, remembered as landing

import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockAuthStore = {
  accessToken: null as string | null,
  user: null as { id: string } | null,
  isAuthenticated: false,
  permissionsLoaded: false,
  authPhase: 'idle' as string,
  currentTenant: null as { id: string; name: string; slug: string } | null,
  isSuperAdmin: false,
  tempToken: null as string | null,
  hydrateFromStorage: vi.fn(),
  fetchMe: vi.fn(),
  fetchPermissions: vi.fn(),
  clearSession: vi.fn(),
  userCan: vi.fn().mockReturnValue(false),
}

vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => mockAuthStore,
}))

vi.mock('@/features/auth/login/views/LoginView.vue', () => ({ default: { name: 'LoginView' } }))
vi.mock('@/features/errors/views/ForbiddenView.vue', () => ({ default: { name: 'ForbiddenView' } }))
vi.mock('@/features/errors/views/NotFoundView.vue', () => ({ default: { name: 'NotFoundView' } }))
vi.mock('@/features/system/pos-settings/views/PosSettingsView.vue', () => ({
  default: { name: 'PosSettingsView' },
}))

function authenticate(userCan: (action: string, subject: string) => boolean) {
  mockAuthStore.accessToken = 'access-token'
  mockAuthStore.user = { id: 'user-1' }
  mockAuthStore.isAuthenticated = true
  mockAuthStore.permissionsLoaded = true
  mockAuthStore.authPhase = 'authenticated'
  mockAuthStore.currentTenant = { id: 'tenant-1', name: 'Centro', slug: 'centro' }
  mockAuthStore.userCan.mockImplementation(userCan)
}

const readPosSettings = (action: string, subject: string) => action === 'read' && subject === 'PosSettings'

describe('router — POS settings (T4h1)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.unstubAllEnvs()
    vi.resetModules()
    mockAuthStore.accessToken = null
    mockAuthStore.user = null
    mockAuthStore.isAuthenticated = false
    mockAuthStore.permissionsLoaded = false
    mockAuthStore.authPhase = 'idle'
    mockAuthStore.currentTenant = null
    mockAuthStore.isSuperAdmin = false
    mockAuthStore.tempToken = null
    mockAuthStore.userCan.mockReturnValue(false)
  })

  it('/sistema/punto-de-venta: name, dashboard layout, read:PosSettings and landing opt-in', async () => {
    authenticate(readPosSettings)
    const { default: router } = await import('@/app/router/index')

    await router.push('/sistema/punto-de-venta')
    await router.isReady()

    const route = router.currentRoute.value
    expect(route.path).toBe('/sistema/punto-de-venta')
    expect(route.name).toBe('sistema-pos-settings')
    expect(route.meta.layout).toBe('dashboard')
    expect(route.meta.permission).toEqual(['read', 'PosSettings'])
    expect(route.meta.rememberAsLanding).toBe(true)
    expect(route.meta.public).toBeUndefined()
  })

  it('redirects to /403 with update:PosSettings or validate:PriceOverride alone', async () => {
    authenticate(
      (action, subject) =>
        (action === 'update' && subject === 'PosSettings') || (action === 'validate' && subject === 'PriceOverride'),
    )
    const { default: router } = await import('@/app/router/index')

    await router.push('/login')
    await router.isReady()
    await router.push('/sistema/punto-de-venta')
    await router.isReady()

    expect(router.currentRoute.value.path).toBe('/403')
  })
})
