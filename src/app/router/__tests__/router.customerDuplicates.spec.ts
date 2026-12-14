// router.customerDuplicates.spec.ts — the REAL global guard for «Posibles duplicados»
// (linked-customers T4, S1; handoff 76 §5.4): read:Customer and more than one branch; a
// single-branch user goes back to the customers list (nothing across branches for them).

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
  memberships: [] as Array<{ id: string; name: string }>,
}

vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => mockAuthStore,
}))

vi.mock('@/features/auth/login/views/LoginView.vue', () => ({ default: { name: 'LoginView' } }))
vi.mock('@/features/errors/views/ForbiddenView.vue', () => ({ default: { name: 'ForbiddenView' } }))
vi.mock('@/features/errors/views/NotFoundView.vue', () => ({ default: { name: 'NotFoundView' } }))
vi.mock('@/features/POS/customers/views/CustomerDuplicatesView.vue', () => ({ default: { name: 'CustomerDuplicatesView' } }))
vi.mock('@/features/POS/customers/views/CustomersView.vue', () => ({ default: { name: 'CustomersView' } }))
vi.mock('@/features/POS/customers/views/CustomerDetailView.vue', () => ({ default: { name: 'CustomerDetailView' } }))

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

const CENTRO = { id: 'tenant-1', name: 'Centro' }
const NORTE = { id: 'n', name: 'Norte' }

describe('router — /pos/customers/duplicados (linked-customers T4)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.resetModules()
    localStorage.clear()
    mockAuthStore.isAuthenticated = false
    mockAuthStore.permissionsLoaded = false
    mockAuthStore.currentTenant = null
    mockAuthStore.memberships = []
    mockAuthStore.userCan.mockReturnValue(false)
  })

  it('resolves to its own route, not the customer page', async () => {
    const { default: router } = await import('../index')
    expect(router.resolve('/pos/customers/duplicados').name).toBe('pos-customer-duplicates')
  })

  it('opens with read:Customer for a user with more than one branch', async () => {
    authenticate(['read', 'Customer'])
    mockAuthStore.memberships = [CENTRO, NORTE]
    expect((await visit('/pos/customers/duplicados')).name).toBe('pos-customer-duplicates')
  })

  it('a single-branch user goes to the customers list', async () => {
    authenticate(['read', 'Customer'])
    mockAuthStore.memberships = [CENTRO]
    expect((await visit('/pos/customers/duplicados')).name).toBe('pos-customers')
  })

  it('sends a user without read:Customer to /403', async () => {
    authenticate(['update', 'Customer'])
    mockAuthStore.memberships = [CENTRO, NORTE]
    expect((await visit('/pos/customers/duplicados')).path).toBe('/403')
  })
})
