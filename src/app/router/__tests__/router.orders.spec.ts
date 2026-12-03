// router.orders.spec.ts — «Pedidos» (ODD pos-orders-shipping T4b, S11).
//
// Route contract:
//   /pos/pedidos  name pos-orders  ['read', 'Sale']  lazy OrdersListView, dashboard layout
// The neighbouring sales and restock-backorder routes keep resolving as before.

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
vi.mock('@/features/shipping/orders/views/OrdersListView.vue', () => ({ default: { name: 'OrdersListView' } }))
vi.mock('@/features/POS/sales/views/SalesListView.vue', () => ({ default: { name: 'SalesListView' } }))
vi.mock('@/features/POS/sales/views/SaleDetailView.vue', () => ({ default: { name: 'SaleDetailView' } }))
vi.mock('@/features/POS/backorders/views/BackordersListView.vue', () => ({ default: { name: 'BackordersListView' } }))

function authenticate(userCan: (action: string, subject: string) => boolean) {
  mockAuthStore.accessToken = 'access-token'
  mockAuthStore.user = { id: 'user-1' }
  mockAuthStore.isAuthenticated = true
  mockAuthStore.permissionsLoaded = true
  mockAuthStore.authPhase = 'authenticated'
  mockAuthStore.currentTenant = { id: 'tenant-1', name: 'Centro', slug: 'centro' }
  mockAuthStore.userCan.mockImplementation(userCan)
}

async function resolvedComponent(router: { currentRoute: { value: { matched: unknown[] } } }) {
  const matched = router.currentRoute.value.matched[0] as { components: { default: unknown } }
  const raw = matched.components.default
  const resolved = typeof raw === 'function' ? await (raw as () => Promise<unknown>)() : raw
  return (resolved as { default?: unknown }).default ?? resolved
}

describe('router — /pos/pedidos', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.resetModules()
    mockAuthStore.accessToken = null
    mockAuthStore.user = null
    mockAuthStore.isAuthenticated = false
    mockAuthStore.permissionsLoaded = false
    mockAuthStore.authPhase = 'idle'
    mockAuthStore.currentTenant = null
    mockAuthStore.userCan.mockReturnValue(false)
  })

  it('resolves Pedidos lazily in the dashboard layout, guarded by read:Sale', async () => {
    authenticate((action, subject) => action === 'read' && subject === 'Sale')
    const { default: router } = await import('../index')
    // Lazy: the component is a loader until the route is first visited.
    expect(typeof router.getRoutes().find((r) => r.name === 'pos-orders')?.components?.default).toBe('function')

    await router.push('/pos/pedidos')
    await router.isReady()

    expect(router.currentRoute.value.name).toBe('pos-orders')
    expect(router.currentRoute.value.meta.layout).toBe('dashboard')
    expect(router.currentRoute.value.meta.permission).toEqual(['read', 'Sale'])
    expect(router.currentRoute.value.meta.rememberAsLanding).toBe(true)
    expect(await resolvedComponent(router)).toBe(
      (await import('@/features/shipping/orders/views/OrdersListView.vue')).default,
    )
  })

  it('sends a user without read:Sale to /403', async () => {
    authenticate(() => false)
    const { default: router } = await import('../index')

    await router.push('/login')
    await router.isReady()
    await router.push('/pos/pedidos')

    expect(router.currentRoute.value.path).toBe('/403')
  })

  it('keeps the sales list, the sale detail and Pedidos por reposición resolving as before', async () => {
    authenticate((action, subject) => action === 'read' && (subject === 'Sale' || subject === 'Backorder'))
    const { default: router } = await import('../index')

    await router.push('/pos/ventas')
    await router.isReady()
    expect(router.currentRoute.value.name).toBe('pos-sales-list')

    await router.push('/pos/ventas/sale-1')
    expect(router.currentRoute.value.name).toBe('pos-sale-detail')

    await router.push('/pos/pedidos-reposicion')
    expect(router.currentRoute.value.name).toBe('pos-backorders')
  })
})
