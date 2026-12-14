// linked-customers fix unit (L13-F1, handoff 76 §9.8): «Cuentas entre sucursales» is gated by
// GET /inter-branch/store-credit/access `canRead` (the branches where the user is a member with
// read:InterBranchBalance), not by the session branch's permissions. The answer is cached for the
// session and asked again after a branch switch (the shared query cache is cleared then). While it
// loads, or when it fails, the session-permission check stays (never more than before).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'

const httpGet = vi.hoisted(() => vi.fn())
vi.mock('@/core/shared/api/http', () => ({ http: { get: (...args: unknown[]) => httpGet(...args), post: vi.fn() } }))

const { navigationGroups } = await import('../navigation.registry')
const { buildCanAccess, filterAccessibleGroups } = await import('../navigation.access')
const { queryClient } = await import('@/core/shared/api/queryClient')

const store = {
  isSuperAdmin: false,
  currentTenantId: 'centro' as string | null,
  // S6 fix: the answer is per user (shared terminal) and only for users with more than one branch.
  user: { id: 'user-a' } as { id: string } | null,
  memberships: [{ id: 'centro' }, { id: 'norte' }] as readonly unknown[] | undefined,
  granted: [] as Array<[string, string]>,
  userCan(action: string, subject: string) {
    return this.granted.some(([a, s]) => a === action && s === subject)
  },
}

const visible = () =>
  filterAccessibleGroups(navigationGroups, buildCanAccess(store as never))
    .flatMap((group) => group.children.map((child) => child.id))
    .includes('pos-inter-branch-accounts')

const accessCalls = () => httpGet.mock.calls.filter(([url]) => url === '/inter-branch/store-credit/access').length

beforeEach(() => {
  vi.clearAllMocks()
  queryClient.clear()
  store.currentTenantId = 'centro'
  store.user = { id: 'user-a' }
  store.memberships = [{ id: 'centro' }, { id: 'norte' }]
  store.granted = []
})
afterEach(() => queryClient.clear())

describe('«Cuentas entre sucursales» — the access signal decides', () => {
  it('shows the entry when canRead is true although the session branch lacks read:InterBranchBalance', async () => {
    httpGet.mockResolvedValue({ data: { canRead: true, readableTenantIds: ['norte'], canSettleIn: [] } })
    expect(visible()).toBe(false) // loading: the session check (no permission here)
    await flushPromises()
    expect(visible()).toBe(true)
  })

  it('hides it when canRead is false although the session branch has the permission', async () => {
    store.granted = [['read', 'InterBranchBalance']]
    httpGet.mockResolvedValue({ data: { canRead: false, readableTenantIds: [], canSettleIn: ['centro'] } })
    expect(visible()).toBe(true) // loading: as before
    await flushPromises()
    expect(visible()).toBe(false)
  })

  it('a failed signal keeps the session check (never more than before)', async () => {
    httpGet.mockRejectedValue(Object.assign(new Error('offline'), { response: { status: 500 } }))
    visible()
    await flushPromises()
    expect(visible()).toBe(false)
    store.granted = [['read', 'InterBranchBalance']]
    expect(visible()).toBe(true)
  })

  it('is asked once per session and again after a branch switch', async () => {
    httpGet.mockResolvedValue({ data: { canRead: true, readableTenantIds: ['norte'], canSettleIn: [] } })
    visible()
    await flushPromises()
    visible()
    visible()
    await flushPromises()
    expect(accessCalls()).toBe(1)

    // A branch switch clears the shared cache (useAuthStore.switchTenant) and changes the tenant.
    httpGet.mockResolvedValue({ data: { canRead: false, readableTenantIds: [], canSettleIn: [] } })
    queryClient.clear()
    store.currentTenantId = 'norte'
    visible()
    await flushPromises()
    expect(accessCalls()).toBe(2)
    expect(visible()).toBe(false)
  })

  it('a store without a tenant (global mode, tests) keeps the session check and asks nothing', async () => {
    store.currentTenantId = null
    store.granted = [['read', 'InterBranchBalance']]
    expect(visible()).toBe(true)
    await flushPromises()
    expect(accessCalls()).toBe(0)
  })
})

// linked-customers S6 (verification of 44973fa7): on a shared terminal one user's answer must never
// open (or close) the entry for the next user; a single-branch user never asks (nothing to add).
describe('«Cuentas entre sucursales» — the signal is per user and only for several branches', () => {
  const answerFor = (byUser: Record<string, boolean>) =>
    httpGet.mockImplementation(async (url: string) => {
      if (url !== '/inter-branch/store-credit/access') throw new Error(`unexpected GET ${url}`)
      const canRead = byUser[store.user?.id ?? ''] ?? false
      return { data: { canRead, readableTenantIds: canRead ? ['norte'] : [], canSettleIn: [] } }
    })

  it("user A's answer is never used for user B on the same branch (no cache clear in between)", async () => {
    answerFor({ 'user-a': true, 'user-b': false })
    visible()
    await flushPromises()
    expect(visible()).toBe(true)

    store.user = { id: 'user-b' }
    expect(visible()).toBe(false) // B's own answer is not known yet: the session check (B has none)
    await flushPromises()
    expect(accessCalls()).toBe(2)
    expect(visible()).toBe(false)

    store.user = { id: 'user-a' }
    expect(visible()).toBe(true) // A's answer stays A's
    expect(accessCalls()).toBe(2)
  })

  it('after logout or an expired session the next user asks again', async () => {
    answerFor({ 'user-a': true, 'user-b': true })
    visible()
    await flushPromises()
    expect(accessCalls()).toBe(1)

    store.user = null // session expired / logged out: no user, no signal
    expect(visible()).toBe(false)
    await flushPromises()
    expect(accessCalls()).toBe(1)

    store.user = { id: 'user-b' }
    visible()
    await flushPromises()
    expect(accessCalls()).toBe(2)
    expect(visible()).toBe(true)
  })

  it('without a user id it keeps the session check and asks nothing', async () => {
    answerFor({ 'user-a': true })
    store.user = null
    store.granted = [['read', 'InterBranchBalance']]
    expect(visible()).toBe(true)
    await flushPromises()
    expect(visible()).toBe(true)
    expect(accessCalls()).toBe(0)
  })

  it.each([
    ['one branch', [{ id: 'centro' }]],
    ['no branch list', []],
  ])('a single-branch user (%s) keeps the session check and asks nothing', async (_label, memberships) => {
    answerFor({ 'user-a': true })
    store.memberships = memberships
    expect(visible()).toBe(false)
    await flushPromises()
    expect(visible()).toBe(false)
    store.granted = [['read', 'InterBranchBalance']]
    expect(visible()).toBe(true)
    await flushPromises()
    expect(accessCalls()).toBe(0)
  })

  it('a store that does not expose memberships still asks (store-agnostic)', async () => {
    answerFor({ 'user-a': true })
    store.memberships = undefined
    visible()
    await flushPromises()
    expect(accessCalls()).toBe(1)
    expect(visible()).toBe(true)
  })
})
