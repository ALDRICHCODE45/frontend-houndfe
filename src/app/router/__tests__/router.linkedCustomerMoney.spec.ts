// linked-customers T3a (handoff 76 §9.4, §9.8): the REAL global guard for «Cuentas entre sucursales»
// (read:InterBranchBalance) and «Clientes vinculados» (read:Customer, the GET's own rule, and more than
// one branch; editing is gated inside the view by update:LinkedCustomerMoneySettings).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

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

vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => mockAuthStore }))
// L13-F1: GET /inter-branch/store-credit/access decides the report's route (§9.8).
const httpGet = vi.hoisted(() => vi.fn())
vi.mock('@/core/shared/api/http', () => ({ http: { get: (...args: unknown[]) => httpGet(...args), post: vi.fn() } }))
vi.mock('@/features/auth/login/views/LoginView.vue', () => ({ default: { name: 'LoginView' } }))
vi.mock('@/features/errors/views/ForbiddenView.vue', () => ({ default: { name: 'ForbiddenView' } }))
vi.mock('@/features/errors/views/NotFoundView.vue', () => ({ default: { name: 'NotFoundView' } }))
vi.mock('@/features/inter-branch/views/InterBranchAccountsView.vue', () => ({ default: { name: 'InterBranchAccountsView' } }))
vi.mock('@/features/system/linked-customers-settings/views/LinkedCustomerMoneySettingsView.vue', () => ({
  default: { name: 'LinkedCustomerMoneySettingsView' },
}))
vi.mock('@/features/POS/customers/views/CustomersView.vue', () => ({ default: { name: 'CustomersView' } }))

function authenticate(...granted: Array<[string, string]>) {
  mockAuthStore.accessToken = 'access-token'
  mockAuthStore.user = { id: 'user-1' }
  mockAuthStore.isAuthenticated = true
  mockAuthStore.permissionsLoaded = true
  mockAuthStore.authPhase = 'authenticated'
  mockAuthStore.currentTenant = { id: 'tenant-1', name: 'Centro', slug: 'centro' }
  mockAuthStore.userCan.mockImplementation((action: string, subject: string) => granted.some(([a, s]) => a === action && s === subject))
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

beforeEach(() => {
  vi.clearAllMocks()
  vi.resetModules()
  localStorage.clear()
  mockAuthStore.isAuthenticated = false
  mockAuthStore.permissionsLoaded = false
  mockAuthStore.currentTenant = null
  mockAuthStore.memberships = []
  mockAuthStore.userCan.mockReturnValue(false)
  // Without an answer of the signal the session check applies (as before L13-F1).
  httpGet.mockRejectedValue(Object.assign(new Error('offline'), { response: { status: 500 } }))
})

describe('router — /pos/cuentas-entre-sucursales', () => {
  it('opens with read:InterBranchBalance', async () => {
    authenticate(['read', 'InterBranchBalance'])
    mockAuthStore.memberships = [CENTRO, NORTE]
    expect((await visit('/pos/cuentas-entre-sucursales')).name).toBe('pos-inter-branch-accounts')
  })

  it('sends a user without it to /403 (create:InterBranchSettlement alone is not enough)', async () => {
    authenticate(['create', 'InterBranchSettlement'], ['read', 'Customer'])
    expect((await visit('/pos/cuentas-entre-sucursales')).path).toBe('/403')
  })
})

describe('router — /pos/cuentas-entre-sucursales by the access signal (L13-F1, §9.8)', () => {
  const access = (canRead: boolean) =>
    httpGet.mockImplementation(async (url: string) => {
      if (url === '/inter-branch/store-credit/access') return { data: { canRead, readableTenantIds: canRead ? ['n'] : [], canSettleIn: [] } }
      throw new Error(`unexpected GET ${url}`)
    })

  it('opens when canRead is true although the session branch lacks read:InterBranchBalance', async () => {
    authenticate(['read', 'Customer'])
    mockAuthStore.memberships = [CENTRO, NORTE]
    access(true)
    expect((await visit('/pos/cuentas-entre-sucursales')).name).toBe('pos-inter-branch-accounts')
  })

  it('sends to /403 when canRead is false although the session branch has the permission', async () => {
    authenticate(['read', 'InterBranchBalance'])
    mockAuthStore.memberships = [CENTRO, NORTE]
    access(false)
    expect((await visit('/pos/cuentas-entre-sucursales')).path).toBe('/403')
  })

  it('a failed signal keeps the session check', async () => {
    authenticate(['read', 'Customer'])
    expect((await visit('/pos/cuentas-entre-sucursales')).path).toBe('/403')
  })
})

// linked-customers S6 (verification of 44973fa7): the answer belongs to one user on one branch, a
// single-branch user never asks, and a signal that never answers lets the session check decide after
// the bounded wait (4 s).
describe('router — /pos/cuentas-entre-sucursales: per user, single branch, timeout (S6)', () => {
  const accessCalls = () => httpGet.mock.calls.filter(([url]) => url === '/inter-branch/store-credit/access').length
  const answerFor = (byUser: Record<string, boolean>) =>
    httpGet.mockImplementation(async (url: string) => {
      if (url !== '/inter-branch/store-credit/access') throw new Error(`unexpected GET ${url}`)
      const canRead = byUser[mockAuthStore.user?.id ?? ''] ?? false
      return { data: { canRead, readableTenantIds: canRead ? ['n'] : [], canSettleIn: [] } }
    })

  afterEach(() => vi.useRealTimers())

  it("user A's answer is never used for user B on the same branch", async () => {
    authenticate(['read', 'Customer'])
    mockAuthStore.memberships = [CENTRO, NORTE]
    answerFor({ 'user-1': true, 'user-2': false })
    expect((await visit('/pos/cuentas-entre-sucursales')).name).toBe('pos-inter-branch-accounts')

    mockAuthStore.user = { id: 'user-2' }
    expect((await visit('/pos/cuentas-entre-sucursales')).path).toBe('/403')
    expect(accessCalls()).toBe(2)
  })

  it('a single-branch user is decided by the session check with zero requests', async () => {
    authenticate(['read', 'InterBranchBalance'])
    mockAuthStore.memberships = [CENTRO]
    answerFor({ 'user-1': false })
    expect((await visit('/pos/cuentas-entre-sucursales')).name).toBe('pos-inter-branch-accounts')

    authenticate(['read', 'Customer'])
    answerFor({ 'user-1': true })
    expect((await visit('/pos/cuentas-entre-sucursales')).path).toBe('/403')
    expect(accessCalls()).toBe(0)
  })

  it.each([
    ['grants', [['read', 'InterBranchBalance']] as Array<[string, string]>, 'pos-inter-branch-accounts'],
    ['denies', [['read', 'Customer']] as Array<[string, string]>, '/403'],
  ])('a signal that never answers: after 4 s the session check %s', async (_label, granted, expected) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    authenticate(...granted)
    mockAuthStore.memberships = [CENTRO, NORTE]
    httpGet.mockImplementation(() => new Promise(() => {}))
    const { default: router } = await import('../index')
    await router.push('/403')
    await router.isReady()

    let settled = false
    const navigation = router.push('/pos/cuentas-entre-sucursales').then(() => {
      settled = true
    })
    await vi.advanceTimersByTimeAsync(3999)
    expect(settled).toBe(false) // still waiting for the signal
    await vi.advanceTimersByTimeAsync(1)
    await navigation
    expect(settled).toBe(true)
    expect(accessCalls()).toBe(1)
    const current = router.currentRoute.value
    expect(expected.startsWith('/') ? current.path : current.name).toBe(expected)
  })
})

describe('router — /sistema/clientes-vinculados', () => {
  it('opens with read:Customer for a user with more than one branch (read only without the update key)', async () => {
    authenticate(['read', 'Customer'])
    mockAuthStore.memberships = [CENTRO, NORTE]
    expect((await visit('/sistema/clientes-vinculados')).name).toBe('sistema-linked-customers')
  })

  it('a single-branch user goes to the customers list', async () => {
    authenticate(['read', 'Customer'], ['update', 'LinkedCustomerMoneySettings'])
    mockAuthStore.memberships = [CENTRO]
    expect((await visit('/sistema/clientes-vinculados')).name).toBe('pos-customers')
  })

  it('sends a user without read:Customer to /403', async () => {
    authenticate(['update', 'LinkedCustomerMoneySettings'])
    mockAuthStore.memberships = [CENTRO, NORTE]
    expect((await visit('/sistema/clientes-vinculados')).path).toBe('/403')
  })
})
