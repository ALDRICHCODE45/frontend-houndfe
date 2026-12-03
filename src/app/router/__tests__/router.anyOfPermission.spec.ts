// router.anyOfPermission.spec.ts — the REAL global guard and root landing with an «any of» route
// permission (ODD shipping-support-policy T5, S6).
//
//   /sistema/envios  permission [['read','ShippingSettings'], ['read','ShippingSupport'], ['manage','ShippingSupport']]
//
// An array of tuples grants entry with ANY listed permission; a single tuple keeps today's meaning.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readRememberedLanding, writeRememberedLanding } from '@/app/navigation/navigation.memory'

const mockAuthStore = {
  accessToken: null as string | null,
  user: null as { id: string } | null,
  isAuthenticated: false,
  permissionsLoaded: false,
  authPhase: 'idle' as string,
  currentTenant: null as { id: string; name: string; slug: string } | null,
  isSuperAdmin: false,
  permissionCodes: [] as string[],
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

// Route-view stubs: this spec pins the guard, not the UI.
vi.mock('@/features/auth/login/views/LoginView.vue', () => ({ default: { name: 'LoginView' } }))
vi.mock('@/features/errors/views/ForbiddenView.vue', () => ({ default: { name: 'ForbiddenView' } }))
vi.mock('@/features/errors/views/NotFoundView.vue', () => ({ default: { name: 'NotFoundView' } }))
vi.mock('@/features/shipping/shipping-settings/views/ShippingSettingsView.vue', () => ({
  default: { name: 'ShippingSettingsView' },
}))
vi.mock('@/features/shipping/delivery-zones/views/ZoneValidationsView.vue', () => ({
  default: { name: 'ZoneValidationsView' },
}))
vi.mock('@/features/system/chatbot-settings/views/ChatbotSettingsView.vue', () => ({
  default: { name: 'ChatbotSettingsView' },
}))
vi.mock('@/features/admin/users/views/AdminUsersView.vue', () => ({ default: { name: 'AdminUsersView' } }))
vi.mock('@/features/POS/sales/views/SalesListView.vue', () => ({ default: { name: 'SalesListView' } }))

const SCOPE = { userId: 'user-1', tenantId: 'tenant-1' }

function authenticate(...granted: Array<[string, string]>) {
  mockAuthStore.accessToken = 'access-token'
  mockAuthStore.user = { id: 'user-1' }
  mockAuthStore.isAuthenticated = true
  mockAuthStore.permissionsLoaded = true
  mockAuthStore.authPhase = 'authenticated'
  mockAuthStore.currentTenant = { id: 'tenant-1', name: 'Centro', slug: 'centro' }
  mockAuthStore.userCan.mockImplementation((action: string, subject: string) =>
    granted.some(([a, s]) => a === action && s === subject),
  )
}

async function visit(path: string) {
  const { default: router } = await import('../index')
  await router.push('/login')
  await router.isReady()
  await router.push(path)
  return router.currentRoute.value
}

describe('router — any-of route permission', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.resetModules()
    localStorage.clear()
    mockAuthStore.accessToken = null
    mockAuthStore.user = null
    mockAuthStore.isAuthenticated = false
    mockAuthStore.permissionsLoaded = false
    mockAuthStore.authPhase = 'idle'
    mockAuthStore.currentTenant = null
    mockAuthStore.isSuperAdmin = false
    mockAuthStore.userCan.mockReturnValue(false)
  })

  it('declares the any-of requirement on /sistema/envios', async () => {
    const { default: router } = await import('../index')
    expect(router.resolve('/sistema/envios').meta.permission).toEqual([
      ['read', 'ShippingSettings'],
      ['read', 'ShippingSupport'],
      ['manage', 'ShippingSupport'],
    ])
  })

  it.each([
    [['read', 'ShippingSettings']],
    [['read', 'ShippingSupport']],
    [['manage', 'ShippingSupport']],
  ] as Array<[[string, string]]>)('opens /sistema/envios with only %j', async (grant) => {
    authenticate(grant)
    const route = await visit('/sistema/envios?tab=apoyo')
    expect(route.name).toBe('sistema-shipping')
    expect(route.query.tab).toBe('apoyo')
  })

  it('sends an identity without any listed permission to /403', async () => {
    authenticate(['read', 'DeliveryZone'], ['update', 'ShippingSettings'])
    expect((await visit('/sistema/envios')).path).toBe('/403')
  })

  it('remembers /sistema/envios after a direct visit with only support permissions', async () => {
    authenticate(['read', 'ShippingSupport'])
    const { default: router } = await import('../index')
    // Start on a public page: /login would already redirect here (an automatic landing, never remembered).
    await router.push('/403')
    await router.isReady()
    await router.push('/sistema/envios')
    expect(router.currentRoute.value.redirectedFrom).toBeUndefined()
    expect(readRememberedLanding(SCOPE)).toEqual({ hasRecord: true, path: '/sistema/envios' })
  })

  it('restores the remembered any-of route on a root visit', async () => {
    authenticate(['manage', 'ShippingSupport'])
    writeRememberedLanding(SCOPE, '/sistema/envios')
    const { default: router } = await import('../index')
    await router.push('/')
    await router.isReady()
    expect(router.currentRoute.value.path).toBe('/sistema/envios')
  })

  it('without a record, root lands a support-only identity on /sistema/envios', async () => {
    authenticate(['read', 'ShippingSupport'])
    const { default: router } = await import('../index')
    await router.push('/')
    await router.isReady()
    expect(router.currentRoute.value.path).toBe('/sistema/envios')
  })

  it('ignores and clears a remembered any-of route when no listed grant is held', async () => {
    authenticate(['read', 'Sale'])
    writeRememberedLanding(SCOPE, '/sistema/envios')
    const { default: router } = await import('../index')
    await router.push('/')
    await router.isReady()
    expect(router.currentRoute.value.path).toBe('/pos/ventas')
    expect(readRememberedLanding(SCOPE)).toEqual({ hasRecord: false, path: null })
  })

  // Regression: single-tuple routes behave exactly as before.
  it.each([
    ['/sistema/envios/validaciones', ['validate', 'DeliveryZone']],
    ['/sistema/atencion-chatbot', ['read', 'ChatbotSettings']],
    ['/admin/users', ['read', 'User']],
    ['/pos/ventas', ['read', 'Sale']],
  ] as Array<[string, [string, string]]>)('single-tuple route %s keeps its %j gate', async (path, tuple) => {
    const { default: router } = await import('../index')
    expect(router.resolve(path).meta.permission).toEqual(tuple)

    authenticate(tuple)
    expect((await visit(path)).path).toBe(path)

    vi.resetModules()
    authenticate(['read', 'ShippingSupport'], ['manage', 'ShippingSupport'])
    expect((await visit(path)).path).toBe('/403')
  })
})
