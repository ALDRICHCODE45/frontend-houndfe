import { describe, it, expect, vi, beforeEach } from 'vitest'
import { reactive, ref } from 'vue'
import { useAdminRolesQuery } from '../useAdminRolesQuery'

// Handoff 51 §4e escalation guard: a role carrying a permission the current user
// lacks is answered 403 INSUFFICIENT_RANK, so the picker shows it disabled.
const auth = reactive({
  userCan: () => true,
  currentTenantId: 'tenant-1',
  isSuperAdmin: false,
  permissionsLoaded: true,
  permissionCodes: ['read:Role', 'read:Sale', 'create:User'],
})

vi.mock('@tanstack/vue-query', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/vue-query')>()
  return { ...actual, useQuery: vi.fn() }
})
vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => auth }))

async function withRoles() {
  const { useQuery } = await import('@tanstack/vue-query')
  vi.mocked(useQuery).mockReturnValue({
    data: ref({
      data: [
        { id: 'cashier', name: 'Cajero', permissionCodes: ['read:Sale'] },
        { id: 'manager', name: 'Gerente', permissionCodes: ['read:Sale', 'delete:Role'] },
        { id: 'legacy', name: 'Sin datos' },
      ],
      pagination: { pageIndex: 0, pageSize: 1000, totalCount: 3, pageCount: 1 },
    }),
    isLoading: ref(false),
    isError: ref(false),
    error: ref(null),
  } as never)
}

describe('useAdminRolesQuery — grant guard', () => {
  beforeEach(() => {
    auth.isSuperAdmin = false
    auth.permissionsLoaded = true
  })

  it('disables the roles with a permission the current user lacks', async () => {
    await withRoles()
    const { roleOptions } = useAdminRolesQuery(() => 'tenant-1')
    expect(roleOptions.value).toEqual([
      { value: 'cashier', label: 'Cajero' },
      { value: 'manager', label: 'Gerente', disabled: true },
      { value: 'legacy', label: 'Sin datos' },
    ])
  })

  it('disables nothing for a super admin', async () => {
    auth.isSuperAdmin = true
    await withRoles()
    const { roleOptions } = useAdminRolesQuery(() => 'tenant-1')
    expect(roleOptions.value.some((option) => option.disabled)).toBe(false)
  })

  it('exposes the permission codes of each role whose permissions are known', async () => {
    await withRoles()
    const { rolePermissionCodes } = useAdminRolesQuery(() => 'tenant-1')
    expect(rolePermissionCodes.value.get('manager')).toEqual(['read:Sale', 'delete:Role'])
    expect(rolePermissionCodes.value.has('legacy')).toBe(false)
  })
})
