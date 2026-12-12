// router.productLinks.spec.ts — the REAL global guard for «Vincular con otras sucursales»
// (linked-products T5, S5; handoff 75 §6.1): read:Product, like the products list.

import { beforeEach, describe, expect, it, vi } from 'vitest'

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

vi.mock('@/features/auth/login/views/LoginView.vue', () => ({ default: { name: 'LoginView' } }))
vi.mock('@/features/errors/views/ForbiddenView.vue', () => ({ default: { name: 'ForbiddenView' } }))
vi.mock('@/features/errors/views/NotFoundView.vue', () => ({ default: { name: 'NotFoundView' } }))
vi.mock('@/features/POS/products/views/ProductLinkSuggestionsView.vue', () => ({
  default: { name: 'ProductLinkSuggestionsView' },
}))
vi.mock('@/features/POS/products/views/ProductsView.vue', () => ({ default: { name: 'ProductsView' } }))
vi.mock('@/features/POS/products/views/ProductDetailView.vue', () => ({ default: { name: 'ProductDetailView' } }))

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
  await router.push('/403')
  await router.isReady()
  await router.push(path)
  return router.currentRoute.value
}

describe('router — /pos/products/vincular (linked-products T5)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.resetModules()
    localStorage.clear()
    mockAuthStore.isAuthenticated = false
    mockAuthStore.permissionsLoaded = false
    mockAuthStore.currentTenant = null
    mockAuthStore.userCan.mockReturnValue(false)
  })

  it('resolves to its own route, not the product detail', async () => {
    const { default: router } = await import('../index')
    expect(router.resolve('/pos/products/vincular').name).toBe('pos-product-links')
  })

  it('opens with read:Product (each branch authorizes linking itself)', async () => {
    authenticate(['read', 'Product'])
    expect((await visit('/pos/products/vincular')).name).toBe('pos-product-links')
  })

  it('sends a user without read:Product to /403', async () => {
    authenticate(['update', 'Product'])
    expect((await visit('/pos/products/vincular')).path).toBe('/403')
  })
})
