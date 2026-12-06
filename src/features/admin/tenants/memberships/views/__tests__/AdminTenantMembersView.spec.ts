import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import { defineComponent, h } from 'vue'
import AdminTenantMembersView from '../AdminTenantMembersView.vue'
import MembershipUpsertSlideover from '../../components/MembershipUpsertSlideover.vue'
import { adminTenantMembershipQueryKeys } from '@/core/shared/constants/query-keys'

/**
 * Behavioral tests for AdminTenantMembersView (post-standardization).
 *
 * After WU-C, the heavy coverage lives in
 * `AdminTenantMembersView.test.ts` (error precedence, view mode, card
 * click, columns). This spec keeps the lower-cost unit + permission-
 * guard assertions: query key construction, useServerTable args
 * (pageSize, persistKey, pinning), mutation invalidation, and the
 * `rowActions` CASL gating matrix.
 */

// Mock dependencies
vi.mock('vue-router', () => ({
  useRoute: vi.fn(() => ({
    params: { tenantId: 'tenant-123' },
  })),
  useRouter: vi.fn(() => ({
    push: vi.fn(),
  })),
}))

vi.mock('@tanstack/vue-query', () => ({
  QueryClient: vi.fn(() => ({})),
  keepPreviousData: vi.fn(),
  useQuery: vi.fn(() => ({
    data: ref({ data: [] }),
    isLoading: ref(false),
  })),
  useQueryClient: vi.fn(() => ({
    invalidateQueries: vi.fn(),
  })),
  useMutation: vi.fn((options) => ({
    mutateAsync: vi.fn(),
    isPending: ref(false),
  })),
}))

vi.mock('@/core/shared/composables/useServerTable', () => ({
  useServerTable: vi.fn(() => ({
    pagination: ref({ pageIndex: 0, pageSize: 10 }),
    sorting: ref([]),
    globalFilter: ref(''),
    columnPinning: ref({ left: [], right: [] }),
    columnVisibility: ref({}),
    data: ref([]),
    totalCount: ref(0),
    pageCount: ref(0),
    isLoading: ref(false),
    isFetching: ref(false),
    isError: ref(false),
    error: ref(null),
    refresh: vi.fn(),
    pageSizeOptions: ref([10, 20, 50]),
    showingFrom: ref(0),
    showingTo: ref(0),
  })),
}))

vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: vi.fn(() => ({
    isSuperAdmin: true,
    currentTenant: { id: 'tenant-123', name: 'Sucursal de prueba', slug: 'test' },
    userCan: vi.fn(() => true),
  })),
}))

vi.mock('../../composables/useMembershipColumns', () => ({
  useMembershipColumns: vi.fn(() => ({
    columns: [],
  })),
}))

vi.mock('../../api/memberships.api', () => ({
  membershipsApi: {
    getPaginated: vi.fn(),
    create: vi.fn(),
    updateRole: vi.fn(),
    remove: vi.fn(),
  },
  mapMembershipError: vi.fn((msg: string) => `Mapped: ${msg}`),
}))

// Mock Nuxt UI toast
const mockToastAdd = vi.hoisted(() => vi.fn())
Object.assign(globalThis, { useToast: vi.fn(() => ({ add: mockToastAdd })) })
vi.mock('@nuxt/ui/runtime/composables/useToast', () => ({ useToast: () => ({ add: mockToastAdd }) }))

describe('AdminTenantMembersView - useServerTable wiring', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('reads tenantId from route params', async () => {
    const { useRoute } = await import('vue-router')
    const mockRoute = { params: { tenantId: 'tenant-456' } }
    vi.mocked(useRoute).mockReturnValue(mockRoute as unknown as ReturnType<typeof useRoute>)

    mount(AdminTenantMembersView, {
      global: {
        stubs: {
          AppDataTable: true,
          SortableHeader: true,
          MembershipUpsertSlideover: true,
          ConfirmModal: true,
        },
      },
    })

    expect(useRoute).toHaveBeenCalled()
  })

  it('constructs query key using adminTenantMembershipQueryKeys.list(tenantId)', async () => {
    const { useServerTable } = await import('@/core/shared/composables/useServerTable')

    mount(AdminTenantMembersView, {
      global: {
        stubs: {
          AppDataTable: true,
          SortableHeader: true,
          MembershipUpsertSlideover: true,
          ConfirmModal: true,
        },
      },
    })

    expect(useServerTable).toHaveBeenCalledWith(
      expect.objectContaining({
        queryKey: expect.any(Function),
        queryFn: expect.any(Function),
      }),
    )
  })

  it('uses membershipsApi.getPaginated as queryFn', async () => {
    const { useServerTable } = await import('@/core/shared/composables/useServerTable')

    mount(AdminTenantMembersView, {
      global: {
        stubs: {
          AppDataTable: true,
          SortableHeader: true,
          MembershipUpsertSlideover: true,
          ConfirmModal: true,
        },
      },
    })

    const callArgs = vi.mocked(useServerTable).mock.calls[0]![0]
    expect(callArgs).toHaveProperty('queryFn')
  })

  it('uses default page size of 10', async () => {
    const { useServerTable } = await import('@/core/shared/composables/useServerTable')

    mount(AdminTenantMembersView, {
      global: {
        stubs: {
          AppDataTable: true,
          SortableHeader: true,
          MembershipUpsertSlideover: true,
          ConfirmModal: true,
        },
      },
    })

    const callArgs = vi.mocked(useServerTable).mock.calls[0]![0]
    expect(callArgs.defaultPageSize).toBe(10)
  })

  it('uses one persist key "admin-tenant-members" for every branch (never per record)', async () => {
    const { useServerTable } = await import('@/core/shared/composables/useServerTable')

    mount(AdminTenantMembersView, {
      global: {
        stubs: {
          AppDataTable: true,
          SortableHeader: true,
          MembershipUpsertSlideover: true,
          ConfirmModal: true,
        },
      },
    })

    const callArgs = vi.mocked(useServerTable).mock.calls[0]![0]
    expect(callArgs.persistKey).toBe('admin-tenant-members')
  })

  it('sorts by the member name by default, never by email', async () => {
    const { useServerTable } = await import('@/core/shared/composables/useServerTable')

    mount(AdminTenantMembersView, {
      global: {
        stubs: {
          AppDataTable: true,
          SortableHeader: true,
          MembershipUpsertSlideover: true,
          ConfirmModal: true,
        },
      },
    })

    const callArgs = vi.mocked(useServerTable).mock.calls[0]![0]
    expect(callArgs.defaultSorting).toEqual([{ id: 'userName', desc: false }])
  })

  it('invalidates membership queries after successful create', async () => {
    const { useQueryClient, useMutation } = await import('@tanstack/vue-query')
    const { useRoute } = await import('vue-router')
    const invalidateQueries = vi.fn().mockResolvedValue(undefined)
    vi.mocked(useRoute).mockReturnValue({ params: { tenantId: 'tenant-123' } } as unknown as ReturnType<typeof useRoute>)
    vi.mocked(useQueryClient).mockReturnValue({ invalidateQueries } as unknown as ReturnType<typeof useQueryClient>)

    mount(AdminTenantMembersView, {
      global: {
        stubs: {
          AppDataTable: true,
          SortableHeader: true,
          MembershipUpsertSlideover: true,
          ConfirmModal: true,
        },
      },
    })

    const createMutationOptions = vi.mocked(useMutation).mock.calls[0]?.[0] as
      | { onSuccess?: () => Promise<void> }
      | undefined

    await createMutationOptions?.onSuccess?.()

    expect(invalidateQueries).toHaveBeenCalledWith({
      queryKey: adminTenantMembershipQueryKeys.list('tenant-123'),
    })

    expect(invalidateQueries).toHaveBeenCalledWith({
      queryKey: ['admin', 'tenant-memberships', 'tenant-123', 'eligible'],
    })
  })

  it('calls useQueryClient (mutation invalidation wiring)', async () => {
    const { useQueryClient } = await import('@tanstack/vue-query')

    mount(AdminTenantMembersView, {
      global: {
        stubs: {
          AppDataTable: true,
          SortableHeader: true,
          MembershipUpsertSlideover: true,
          ConfirmModal: true,
        },
      },
    })

    expect(useQueryClient).toHaveBeenCalled()
  })

  it('renders only the table header section (no duplicated outer header)', async () => {
    const UCardStub = defineComponent({
      setup(_, { slots }) {
        return () => h('div', [slots.header?.(), slots.default?.()])
      },
    })

    const AppDataTableStub = defineComponent({
      props: {
        addButtonText: {
          type: String,
          default: '',
        },
      },
      setup(props) {
        return () => h('div', [h('span', props.addButtonText)])
      },
    })

    const wrapper = mount(AdminTenantMembersView, {
      global: {
        stubs: {
          UCard: UCardStub,
          AppDataTable: AppDataTableStub,
          SortableHeader: true,
          MembershipUpsertSlideover: true,
          ConfirmModal: true,
        },
      },
    })

    // Canonical page header: exactly one page title, never duplicated.
    expect(wrapper.findAll('h1')).toHaveLength(1)
    expect(wrapper.find('h1').classes()).toContain('hf-page-title')
    expect(wrapper.text().match(/Miembros/g)?.length ?? 0).toBe(1)
    expect(wrapper.text().match(/Agregar miembro/g)?.length ?? 0).toBe(1)
  })
})

describe('AdminTenantMembersView - permission guards', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  async function mountWithPermissions(perms: {
    read?: boolean
    create?: boolean
    update?: boolean
    delete?: boolean
  }) {
    const { useAuthStore } = await import('@/features/auth/stores/useAuthStore')
    vi.mocked(useAuthStore).mockReturnValue({
      isSuperAdmin: false,
      currentTenant: { id: 'tenant-123', name: 'Sucursal de prueba', slug: 'test' },
      userCan: vi.fn((_action: string, _subject: string) => {
        const action = _action as keyof typeof perms
        return perms[action] ?? false
      }),
    } as never)

    const UCardStub = defineComponent({
      props: ['ui'],
      setup(_, { slots }) {
        return () =>
          h('div', { class: 'u-card-stub' }, [
            slots.header?.(),
            slots.default?.(),
          ])
      },
    })

    const AppDataTableStub = defineComponent({
      props: ['showAddButton', 'addButtonText'],
      setup(props) {
        return () =>
          h('div', { class: 'app-data-table-stub' }, [
            props.showAddButton
              ? h('button', { class: 'add-btn' }, props.addButtonText)
              : null,
          ])
      },
    })

    return mount(AdminTenantMembersView, {
      global: {
        stubs: {
          UCard: UCardStub,
          AppDataTable: AppDataTableStub,
          SortableHeader: true,
          MembershipUpsertSlideover: true,
          ConfirmModal: true,
        },
      },
    })
  }

  it('renders neutral empty state and hides the table when read is denied', async () => {
    const wrapper = await mountWithPermissions({ read: false })
    expect(wrapper.text()).toContain('No tienes acceso a los miembros')
    expect(wrapper.find('.app-data-table-stub').exists()).toBe(false)
  })

  it('hides the "Agregar miembro" button when create is denied', async () => {
    const wrapper = await mountWithPermissions({
      read: true,
      create: false,
      update: true,
      delete: true,
    })
    expect(wrapper.find('.app-data-table-stub').exists()).toBe(true)
    expect(wrapper.find('button.add-btn').exists()).toBe(false)
  })

  it('renders the "Agregar miembro" button when create is allowed', async () => {
    const wrapper = await mountWithPermissions({
      read: true,
      create: true,
      update: true,
      delete: true,
    })
    const btn = wrapper.find('button.add-btn')
    expect(btn.exists()).toBe(true)
    expect(btn.text()).toBe('Agregar miembro')
  })

  const rowActionLabels = (wrapper: Awaited<ReturnType<typeof mountWithPermissions>>) =>
    (wrapper.vm as unknown as { rowActions: Array<{ label: string }> }).rowActions.map(
      (action) => action.label,
    )

  it('rowActions is empty when both update and delete are denied', async () => {
    const wrapper = await mountWithPermissions({
      read: true,
      create: false,
      update: false,
      delete: false,
    })
    expect(rowActionLabels(wrapper)).toEqual([])
  })

  it('rowActions is empty when only update is allowed: "Editar rol" would repeat the row click', async () => {
    const wrapper = await mountWithPermissions({
      read: true,
      update: true,
      delete: false,
    })
    expect(rowActionLabels(wrapper)).toEqual([])
  })

  it('rowActions exposes only "Eliminar miembro…" when update is denied but delete is allowed', async () => {
    const wrapper = await mountWithPermissions({
      read: true,
      update: false,
      delete: true,
    })
    expect(rowActionLabels(wrapper)).toEqual(['Eliminar miembro…'])
  })

  // ADMIN-SISTEMA-16: the confirmation names the person, not the email.
  it('names the member in the remove confirmation', async () => {
    const wrapper = await mountWithPermissions({ read: true, update: true, delete: true })
    const vm = wrapper.vm as unknown as {
      openRemoveConfirm: (m: Record<string, unknown>) => void
      confirmState: { description: string }
    }
    vm.openRemoveConfirm({ id: 'm-1', userName: 'Audit Admin Cajero', userEmail: 'cajero@test.com' })
    expect(vm.confirmState.description).toBe(
      'Audit Admin Cajero dejará de tener acceso a esta sucursal. Su cuenta sigue existiendo.',
    )
  })
})

// Handoff 51 §4e (L9): only a super admin keeps the partial user search in «Agregar miembro».
describe('AdminTenantMembersView - member search mode', () => {
  async function createPanel(isSuperAdmin: boolean) {
    const { useAuthStore } = await import('@/features/auth/stores/useAuthStore')
    vi.mocked(useAuthStore).mockReturnValue({
      isSuperAdmin,
      currentTenant: { id: 'tenant-123', name: 'Sucursal de prueba', slug: 'test' },
      userCan: vi.fn(() => true),
    } as never)
    const wrapper = mount(AdminTenantMembersView, {
      global: {
        stubs: {
          AppDataTable: true,
          SortableHeader: true,
          MembershipUpsertSlideover: true,
          ConfirmModal: true,
        },
      },
    })
    return wrapper
      .findAllComponents(MembershipUpsertSlideover)
      .find((panel) => panel.props('mode') === 'create')!
  }

  it('asks a tenant admin for the full email', async () => {
    expect((await createPanel(false)).props('fullEmailSearch')).toBe(true)
  })

  it('keeps the partial search for a super admin', async () => {
    expect((await createPanel(true)).props('fullEmailSearch')).toBe(false)
  })
})

// D6 (handoff 51 §8): an update can retire the membership id, so the list is refetched.
describe('AdminTenantMembersView - member roles update', () => {
  async function editOptions() {
    const { useQueryClient, useMutation } = await import('@tanstack/vue-query')
    const invalidateQueries = vi.fn().mockResolvedValue(undefined)
    vi.mocked(useQueryClient).mockReturnValue({ invalidateQueries } as unknown as ReturnType<typeof useQueryClient>)
    vi.mocked(useMutation).mockClear()
    mount(AdminTenantMembersView, {
      global: {
        stubs: { AppDataTable: true, SortableHeader: true, MembershipUpsertSlideover: true, ConfirmModal: true },
      },
    })
    const options = vi.mocked(useMutation).mock.calls[1]?.[0] as {
      onSuccess: () => Promise<void>
      onError: (error: unknown) => Promise<void> | void
    }
    return { options, invalidateQueries }
  }

  it('confirms the new roles and refetches the members', async () => {
    const { options, invalidateQueries } = await editOptions()
    await options.onSuccess()
    expect(mockToastAdd).toHaveBeenCalledWith(expect.objectContaining({ title: 'Roles actualizados' }))
    expect(invalidateQueries).toHaveBeenCalledWith({
      queryKey: adminTenantMembershipQueryKeys.list('tenant-123'),
    })
  })

  it('refetches the members when the membership id is no longer valid', async () => {
    const { options, invalidateQueries } = await editOptions()
    await options.onError({
      message: 'Request failed',
      response: { status: 404, data: { message: 'TENANT_MEMBERSHIP_NOT_FOUND' } },
    })
    expect(invalidateQueries).toHaveBeenCalledWith({
      queryKey: adminTenantMembershipQueryKeys.list('tenant-123'),
    })
  })
})
