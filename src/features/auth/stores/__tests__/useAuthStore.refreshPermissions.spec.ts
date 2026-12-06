import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useAuthStore } from '../useAuthStore'
import { authStorage } from '../../services/auth-storage'
import { ability } from '../../authorization/ability'
import type { AuthUser, TenantSummary } from '../../interfaces/auth.types'

/**
 * SMOKE-02 (handoff 51 §9): POST /auth/refresh also returns the user and the current
 * permissions for the token's branch. The store replaces them on every refresh, keeps
 * the previous ones when an older backend omits them, and treats an empty list as a
 * branch the person no longer has access to (never for a super admin).
 */

vi.mock('@/core/shared/api/queryClient', () => ({ queryClient: { clear: vi.fn() } }))

vi.mock('../../services/auth-storage', () => ({
  authStorage: {
    getSessionGeneration: vi.fn(() => 0),
    setPermissionCodes: vi.fn(),
    clearPermissionCodes: vi.fn(),
    setUser: vi.fn(),
    setMemberships: vi.fn(),
    clear: vi.fn(),
  },
}))

const centro: TenantSummary = { id: 'tenant-centro', name: 'Centro', slug: 'centro' }
const norte: TenantSummary = { id: 'tenant-norte', name: 'Norte', slug: 'norte' }
const previousUser: AuthUser = {
  id: 'user-1',
  email: 'ana@hound.test',
  name: 'Ana',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
}
const receipt = { accessToken: 'rotated-access', refreshToken: 'rotated-refresh', generation: 0 }

function signedInStore(options: { isSuperAdmin?: boolean } = {}) {
  const store = useAuthStore()
  store.accessToken = 'old-access'
  store.refreshToken = 'old-refresh'
  store.user = previousUser
  store.currentTenant = centro
  store.memberships = [centro, norte]
  store.isSuperAdmin = options.isSuperAdmin ?? false
  store.setPermissionCodes(['read:Product'])
  vi.mocked(authStorage.setPermissionCodes).mockClear()
  return store
}

describe('applySessionRotation with refreshed permissions', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    vi.mocked(authStorage.getSessionGeneration).mockReturnValue(0)
  })

  it('replaces permissions and user from the refresh and rebuilds the ability', () => {
    const store = signedInStore()
    expect(ability.can('read', 'Customer')).toBe(false)

    const outcome = store.applySessionRotation(receipt, {
      ...receipt,
      user: { ...previousUser, name: 'Ana López' },
      permissions: [
        { action: 'read', subject: 'Customer' },
        { action: 'read', subject: 'Product' },
      ],
      permissionCodes: ['read:Customer', 'read:Product'],
    })

    expect(outcome).toBe('applied')
    expect(store.accessToken).toBe('rotated-access')
    expect(store.permissionCodes).toEqual(['read:Customer', 'read:Product'])
    expect(store.userCan('read', 'Customer')).toBe(true)
    expect(authStorage.setPermissionCodes).toHaveBeenCalledWith(['read:Customer', 'read:Product'])
    expect(store.user?.name).toBe('Ana López')
    expect(authStorage.setUser).toHaveBeenCalledWith({ ...previousUser, name: 'Ana López' })
    expect(store.branchAccessLost).toBe(false)
  })

  it('derives the codes from `permissions` when `permissionCodes` is missing', () => {
    const store = signedInStore()

    store.applySessionRotation(receipt, {
      ...receipt,
      permissions: [{ action: 'update', subject: 'Product' }],
    })

    expect(store.permissionCodes).toEqual(['update:Product'])
    expect(store.userCan('update', 'Product')).toBe(true)
  })

  it('keeps the previous permissions and user when the refresh omits them (older backend)', () => {
    const store = signedInStore()

    const outcome = store.applySessionRotation(receipt, { ...receipt })

    expect(outcome).toBe('applied')
    expect(store.accessToken).toBe('rotated-access')
    expect(store.permissionCodes).toEqual(['read:Product'])
    expect(store.userCan('read', 'Product')).toBe(true)
    expect(store.user).toEqual(previousUser)
    expect(authStorage.setPermissionCodes).not.toHaveBeenCalled()
    expect(authStorage.setUser).not.toHaveBeenCalled()
  })

  it('ignores malformed permission and user fields instead of dropping access', () => {
    const store = signedInStore()

    store.applySessionRotation(receipt, {
      ...receipt,
      permissionCodes: 'read:Customer',
      permissions: [{ action: 1 }],
      user: { id: 'user-1' },
    })

    expect(store.permissionCodes).toEqual(['read:Product'])
    expect(store.user).toEqual(previousUser)
    expect(authStorage.setUser).not.toHaveBeenCalled()
  })

  it('marks the branch as lost once when a non-super-admin refresh returns no permissions', () => {
    const store = signedInStore()

    const outcome = store.applySessionRotation(receipt, {
      ...receipt,
      permissions: [],
      permissionCodes: [],
    })

    expect(outcome).toBe('access-lost')
    expect(store.branchAccessLost).toBe(true)
    expect(store.permissionCodes).toEqual([])
    expect(store.userCan('read', 'Product')).toBe(false)
    // The branch left behind is no longer offered as a choice.
    expect(store.memberships).toEqual([norte])
    expect(authStorage.setMemberships).toHaveBeenCalledWith([norte])

    // A later refresh that is still empty does not report the loss again (no loops).
    const again = store.applySessionRotation(
      { ...receipt, accessToken: 'second' },
      { ...receipt, permissionCodes: [] },
    )
    expect(again).toBe('applied')
    expect(store.branchAccessLost).toBe(true)
  })

  it('never treats an empty list as lost access for a super admin', () => {
    const store = signedInStore({ isSuperAdmin: true })

    const outcome = store.applySessionRotation(receipt, { ...receipt, permissionCodes: [] })

    expect(outcome).toBe('applied')
    expect(store.branchAccessLost).toBe(false)
    expect(store.permissionCodes).toEqual(['read:Product'])
    expect(store.memberships).toEqual([centro, norte])
  })

  it('a new session (switching branch) clears the lost-access mark', () => {
    const store = signedInStore()
    store.applySessionRotation(receipt, { ...receipt, permissionCodes: [] })
    expect(store.branchAccessLost).toBe(true)

    store.clearSession()

    expect(store.branchAccessLost).toBe(false)
  })

  it('ignores a rotation of a superseded session', () => {
    const store = signedInStore()
    vi.mocked(authStorage.getSessionGeneration).mockReturnValue(3)

    const outcome = store.applySessionRotation(receipt, { ...receipt, permissionCodes: [] })

    expect(outcome).toBe('ignored')
    expect(store.accessToken).toBe('old-access')
    expect(store.permissionCodes).toEqual(['read:Product'])
    expect(store.branchAccessLost).toBe(false)
  })
})
