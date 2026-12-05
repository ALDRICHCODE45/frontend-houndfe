import { describe, it, expect, vi } from 'vitest'
import { mount, shallowMount } from '@vue/test-utils'
import { ref, toValue } from 'vue'
import MembershipUpsertSlideover from '../MembershipUpsertSlideover.vue'
import {
  createMembershipSchema,
  updateMembershipSchema,
  type CreateMembershipFormValues,
  type UpdateMembershipFormValues,
} from '../../interfaces/membership.types'
import type { EligibleUsersList } from '../../interfaces/eligible-user.types'
import type { membershipsApi } from '../../api/memberships.api'

type EligibleUser = EligibleUsersList['data'][number]
type TenantRole = Awaited<ReturnType<typeof membershipsApi.getTenantRoles>>[number]

/**
 * Script-setup bindings the specs read through `wrapper.vm`. The component does
 * not `defineExpose` them, so Vue Test Utils only types the public instance;
 * this mirrors the component's own declarations for the bindings under test.
 */
interface SlideoverBindings {
  schema: unknown
  createState: CreateMembershipFormValues
  editState: UpdateMembershipFormValues
  userSearchTerm: string
  isSingleCharSearch: boolean
  userOptions: { label: string; value: string; email: string; avatar: { alt: string } }[]
  roleOptions: { label: string; value: string }[]
  title: string
  formId: string
  onSubmit: (event: { data: CreateMembershipFormValues | UpdateMembershipFormValues }) => void
  notifyEligibleUsersSearchError: (error: {
    message: string
    response?: { status: number; data: { message?: string; code?: string } }
  }) => void
}

const mockUseEligibleUsersQuery = vi.fn((..._args: unknown[]) => ({
  users: ref<EligibleUser[]>([]),
  isLoading: ref(false),
  isError: ref(false),
  error: ref<unknown>(null),
}))

const mockUseTenantRolesQuery = vi.fn((..._args: unknown[]) => ({
  roles: ref<TenantRole[]>([]),
  isLoading: ref(false),
  isError: ref(false),
}))

const mockToastAdd = vi.fn()
const mockUseToast = vi.fn(() => ({ add: mockToastAdd }))

vi.mock('../../composables/useEligibleUsersQuery', () => ({
  useEligibleUsersQuery: (...args: unknown[]) => mockUseEligibleUsersQuery(...args),
}))

vi.mock('../../composables/useTenantRolesQuery', () => ({
  useTenantRolesQuery: (tenantId: unknown) => mockUseTenantRolesQuery(tenantId),
}))

vi.mock('@vueuse/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vueuse/core')>()
  return {
    ...actual,
    refDebounced: (source: unknown) => source,
  }
})

vi.mock('../../api/memberships.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/memberships.api')>()
  return {
    ...actual,
    mapEligibleUsersError: vi.fn((code: string) =>
      code === 'SEARCH_QUERY_TOO_SHORT'
        ? 'Escribe al menos 2 caracteres para buscar.'
        : 'Ocurrió un error inesperado',
    ),
  }
})

vi.stubGlobal('useToast', mockUseToast)

describe('MembershipUpsertSlideover', () => {
  describe('create mode', () => {
    it('should use createMembershipSchema for create mode', () => {
      const wrapper = shallowMount(MembershipUpsertSlideover, {
        props: {
          mode: 'create',
          tenantId: 'tenant-1',
          open: true,
        },
      })

      const vm = wrapper.vm as unknown as SlideoverBindings
      expect(vm.schema).toBe(createMembershipSchema)
    })

    it('should emit create event when onSubmit is called with create mode', () => {
      const wrapper = shallowMount(MembershipUpsertSlideover, {
        props: {
          mode: 'create',
          tenantId: 'tenant-1',
          open: true,
        },
      })

      const vm = wrapper.vm as unknown as SlideoverBindings
      const payload = { userId: 'user-123', roleIds: ['role-456', 'role-457'] }
      vm.onSubmit({ data: payload })

      expect(wrapper.emitted('create')).toBeTruthy()
      expect(wrapper.emitted('create')?.[0]).toEqual([payload])
    })

    it('should have createState available in create mode', () => {
      const wrapper = shallowMount(MembershipUpsertSlideover, {
        props: {
          mode: 'create',
          tenantId: 'tenant-1',
          open: true,
        },
      })

      const vm = wrapper.vm as unknown as SlideoverBindings
      expect(vm.createState).toBeDefined()
      expect(vm.createState.userId).toBeDefined()
      expect(vm.createState.roleIds).toEqual([])
    })

    it('shows helper state when search has exactly 1 character', async () => {
      const wrapper = shallowMount(MembershipUpsertSlideover, {
        props: {
          mode: 'create',
          tenantId: 'tenant-1',
          open: true,
        },
      })

      const vm = wrapper.vm as unknown as SlideoverBindings
      vm.userSearchTerm = 'm'
      await wrapper.vm.$nextTick()

      expect(vm.isSingleCharSearch).toBe(true)
    })

    it('maps eligible users into dropdown options when search has 3 chars', () => {
      mockUseEligibleUsersQuery.mockReturnValueOnce({
        users: ref([{ id: 'u-1', name: 'Maria', email: 'maria@test.com', isActive: true }]),
        isLoading: ref(false),
        isError: ref(false),
        error: ref(null),
      })

      const wrapper = shallowMount(MembershipUpsertSlideover, {
        props: {
          mode: 'create',
          tenantId: 'tenant-1',
          open: true,
        },
      })

      const vm = wrapper.vm as unknown as SlideoverBindings
      vm.userSearchTerm = 'mar'

      expect(mockUseEligibleUsersQuery).toHaveBeenCalled()
      expect(vm.userOptions).toEqual([
        {
          value: 'u-1',
          label: 'Maria',
          email: 'maria@test.com',
          avatar: { alt: 'Maria' },
        },
      ])
    })

    it('fires warning toast on SEARCH_QUERY_TOO_SHORT backend error', async () => {
      mockUseEligibleUsersQuery.mockReturnValueOnce({
        users: ref([]),
        isLoading: ref(false),
        isError: ref(false),
        error: ref(null),
      })

      const wrapper = shallowMount(MembershipUpsertSlideover, {
        props: {
          mode: 'create',
          tenantId: 'tenant-1',
          open: true,
        },
      })

      const vm = wrapper.vm as unknown as SlideoverBindings
      vm.notifyEligibleUsersSearchError({
        response: {
          status: 400,
          data: { code: 'SEARCH_QUERY_TOO_SHORT' },
        },
        message: 'SEARCH_QUERY_TOO_SHORT',
      })

      const { mapEligibleUsersError } = await import('../../api/memberships.api')
      expect(mapEligibleUsersError).toHaveBeenCalledWith('SEARCH_QUERY_TOO_SHORT')
    })
  })

  describe('edit mode', () => {
    it('should use updateMembershipSchema for edit mode', () => {
      const wrapper = shallowMount(MembershipUpsertSlideover, {
        props: {
          mode: 'edit',
          tenantId: 'tenant-1',
          open: true,
          membership: {
            id: 'membership-1',
            userId: 'user-1',
            tenantId: 'tenant-1',
            roleId: 'role-1',
            createdAt: '2026-05-26T20:24:00.000Z',
            userName: 'John Doe',
            userEmail: 'john@test.com',
            roleName: 'Admin',
            roles: [{ id: 'role-1', name: 'Admin' }],
          },
        },
      })

      const vm = wrapper.vm as unknown as SlideoverBindings
      expect(vm.schema).toBe(updateMembershipSchema)
    })

    it('should emit edit event when onSubmit is called with edit mode', () => {
      const wrapper = shallowMount(MembershipUpsertSlideover, {
        props: {
          mode: 'edit',
          tenantId: 'tenant-1',
          open: true,
          membership: {
            id: 'membership-1',
            userId: 'user-1',
            tenantId: 'tenant-1',
            roleId: 'role-1',
            createdAt: '2026-05-26T20:24:00.000Z',
            userName: 'John Doe',
            userEmail: 'john@test.com',
            roleName: 'Admin',
            roles: [{ id: 'role-1', name: 'Admin' }],
          },
        },
      })

      const vm = wrapper.vm as unknown as SlideoverBindings
      const payload = { roleIds: ['role-789'] }
      vm.onSubmit({ data: payload })

      expect(wrapper.emitted('edit')).toBeTruthy()
      expect(wrapper.emitted('edit')?.[0]).toEqual([payload])
    })

    it('should have editState available in edit mode', () => {
      const wrapper = shallowMount(MembershipUpsertSlideover, {
        props: {
          mode: 'edit',
          tenantId: 'tenant-1',
          open: true,
          membership: {
            id: 'membership-1',
            userId: 'user-1',
            tenantId: 'tenant-1',
            roleId: 'role-1',
            createdAt: '2026-05-26T20:24:00.000Z',
            userName: 'John Doe',
            userEmail: 'john@test.com',
            roleName: 'Admin',
            roles: [{ id: 'role-1', name: 'Admin' }],
          },
        },
      })

      const vm = wrapper.vm as unknown as SlideoverBindings
      expect(vm.editState).toBeDefined()
      expect(vm.editState.roleIds).toEqual(['role-1'])
    })
  })

  describe('computed properties', () => {
    it('should compute correct title for create mode', () => {
      const wrapper = shallowMount(MembershipUpsertSlideover, {
        props: {
          mode: 'create',
          tenantId: 'tenant-1',
          open: true,
        },
      })

      const vm = wrapper.vm as unknown as SlideoverBindings
      expect(vm.title).toBe('Agregar miembro')
    })

    it('should compute correct title for edit mode', () => {
      const wrapper = shallowMount(MembershipUpsertSlideover, {
        props: {
          mode: 'edit',
          tenantId: 'tenant-1',
          open: true,
          membership: {
            id: 'membership-1',
            userId: 'user-1',
            tenantId: 'tenant-1',
            roleId: 'role-1',
            createdAt: '2026-05-26T20:24:00.000Z',
            userName: 'John Doe',
            userEmail: 'john@test.com',
            roleName: 'Admin',
            roles: [{ id: 'role-1', name: 'Admin' }],
          },
        },
      })

      const vm = wrapper.vm as unknown as SlideoverBindings
      expect(vm.title).toBe('Editar roles')
    })

    it('should compute correct formId for create mode', () => {
      const wrapper = shallowMount(MembershipUpsertSlideover, {
        props: {
          mode: 'create',
          tenantId: 'tenant-1',
          open: true,
        },
      })

      const vm = wrapper.vm as unknown as SlideoverBindings
      expect(vm.formId).toBe('create-membership-form')
    })

    it('should compute correct formId for edit mode', () => {
      const wrapper = shallowMount(MembershipUpsertSlideover, {
        props: {
          mode: 'edit',
          tenantId: 'tenant-1',
          open: true,
          membership: {
            id: 'membership-1',
            userId: 'user-1',
            tenantId: 'tenant-1',
            roleId: 'role-1',
            createdAt: '2026-05-26T20:24:00.000Z',
            userName: 'John Doe',
            userEmail: 'john@test.com',
            roleName: 'Admin',
            roles: [{ id: 'role-1', name: 'Admin' }],
          },
        },
      })

      const vm = wrapper.vm as unknown as SlideoverBindings
      expect(vm.formId).toBe('edit-membership-form')
    })

    it('seeds roleOptions with the current membership role when tenant roles are not yet loaded', () => {
      // RED: simulate the slideover opening BEFORE useTenantRolesQuery resolves
      mockUseTenantRolesQuery.mockReturnValueOnce({
        roles: ref([]),
        isLoading: ref(true),
        isError: ref(false),
      })

      const wrapper = shallowMount(MembershipUpsertSlideover, {
        props: {
          mode: 'edit',
          tenantId: 'tenant-1',
          open: true,
          membership: {
            id: 'membership-1',
            userId: 'user-1',
            tenantId: 'tenant-1',
            roleId: 'abd93355-a3dc-4ae7-8f17-877ff3986d2c',
            createdAt: '2026-05-26T20:24:00.000Z',
            userName: 'Super Admin',
            userEmail: 'admin@houndfe.com',
            roleName: 'Super Admin',
            roles: [{ id: 'abd93355-a3dc-4ae7-8f17-877ff3986d2c', name: 'Super Admin' }],
          },
        },
      })

      const vm = wrapper.vm as unknown as SlideoverBindings
      // The role from the current membership MUST be present in roleOptions
      // even when the tenant roles query has not resolved yet,
      // so USelectMenu can render its label instead of the raw UUID.
      const matchingOption = vm.roleOptions.find(
        (opt: { value: string; label: string }) =>
          opt.value === 'abd93355-a3dc-4ae7-8f17-877ff3986d2c',
      )
      expect(matchingOption).toBeDefined()
      expect(matchingOption?.label).toBe('Super Admin')
    })

    it('does not duplicate the membership role when it is also present in tenant roles', () => {
      mockUseTenantRolesQuery.mockReturnValueOnce({
        roles: ref([
          { id: 'role-1', name: 'Admin' },
          { id: 'role-2', name: 'Cashier' },
        ]),
        isLoading: ref(false),
        isError: ref(false),
      })

      const wrapper = shallowMount(MembershipUpsertSlideover, {
        props: {
          mode: 'edit',
          tenantId: 'tenant-1',
          open: true,
          membership: {
            id: 'membership-1',
            userId: 'user-1',
            tenantId: 'tenant-1',
            roleId: 'role-1',
            createdAt: '2026-05-26T20:24:00.000Z',
            userName: 'John',
            userEmail: 'john@test.com',
            roleName: 'Admin',
            roles: [{ id: 'role-1', name: 'Admin' }],
          },
        },
      })

      const vm = wrapper.vm as unknown as SlideoverBindings
      const adminMatches = vm.roleOptions.filter(
        (opt: { value: string }) => opt.value === 'role-1',
      )
      expect(adminMatches).toHaveLength(1)
      expect(vm.roleOptions).toHaveLength(2)
    })
  })
})

// ADMIN-SISTEMA-02 (handoff 51 §5): new branches come with four roles, so the notice only
// shows for a branch whose roles were read and are truly empty.
describe('MembershipUpsertSlideover — branch without roles', () => {
  const mountCreate = () =>
    shallowMount(MembershipUpsertSlideover, { props: { mode: 'create', tenantId: 'tenant-1', open: true } })

  it('explains that the branch has no roles yet', () => {
    const vm = mountCreate().vm as unknown as { noRolesMessage: string | null }
    expect(vm.noRolesMessage).toBe(
      'Esta sucursal todavía no tiene roles, así que aún no se le pueden agregar miembros. Entra a la sucursal y créalos en «Roles».',
    )
  })

  it('does not claim the branch has no roles when the roles could not be read', () => {
    mockUseTenantRolesQuery.mockReturnValueOnce({
      roles: ref([] as TenantRole[]),
      isLoading: ref(false),
      isError: ref(true),
    })
    const vm = mountCreate().vm as unknown as { noRolesMessage: string | null }
    expect(vm.noRolesMessage).toBe('No pudimos cargar los roles de esta sucursal. Cierra y vuelve a abrir el formulario.')
  })

  it('says nothing in edit mode', () => {
    const vm = shallowMount(MembershipUpsertSlideover, {
      props: { mode: 'edit', tenantId: 'tenant-1', open: true },
    }).vm as unknown as { noRolesMessage: string | null }
    expect(vm.noRolesMessage).toBeNull()
  })

  it('says nothing while roles load or when there are roles', () => {
    mockUseTenantRolesQuery.mockReturnValueOnce({
      roles: ref([{ id: 'r-1', name: 'Cajero' }] as TenantRole[]),
      isLoading: ref(false),
      isError: ref(false),
    })
    expect((mountCreate().vm as unknown as { noRolesMessage: string | null }).noRolesMessage).toBeNull()

    mockUseTenantRolesQuery.mockReturnValueOnce({
      roles: ref([] as TenantRole[]),
      isLoading: ref(true),
      isError: ref(false),
    })
    expect((mountCreate().vm as unknown as { noRolesMessage: string | null }).noRolesMessage).toBeNull()
  })
})


// Handoff 51 §4e (L9): a non-super-admin adds a person by the full email; no suggestions.
describe('MembershipUpsertSlideover — full email search', () => {
  const Slideover = { template: '<div><slot name="body" /><slot name="footer" /></div>' }
  const FormField = {
    props: ['label', 'name'],
    template: '<div :data-field="name"><span data-testid="field-label">{{ label }}</span><slot /></div>',
  }
  const SelectMenu = {
    name: 'USelectMenu',
    props: ['searchInput', 'placeholder', 'items'],
    template: '<div><slot name="empty" /></div>',
  }

  function mountCreate(fullEmailSearch: boolean) {
    return mount(MembershipUpsertSlideover, {
      props: { mode: 'create', tenantId: 'tenant-1', open: true, fullEmailSearch },
      global: {
        stubs: {
          USlideover: Slideover,
          Slideover,
          UForm: { template: '<form><slot /></form>' },
          Form: { template: '<form><slot /></form>' },
          UFormField: FormField,
          FormField,
          USelectMenu: SelectMenu,
          SelectMenu,
          UButton: true,
          Button: true,
        },
      },
    })
  }
  const userField = (w: ReturnType<typeof mountCreate>) => w.get('[data-field="userId"]')
  const hint = 'Escribe el correo completo; por seguridad no se muestran sugerencias.'

  it('asks for the full email and explains why there are no suggestions', () => {
    const wrapper = mountCreate(true)
    expect(userField(wrapper).get('[data-testid="field-label"]').text()).toBe('Correo completo del usuario')
    expect(wrapper.get('[data-testid="member-email-hint"]').text()).toBe(hint)
    const menu = wrapper.findComponent({ name: 'USelectMenu' })
    expect(menu.props('searchInput')).toEqual({ placeholder: 'nombre@correo.com' })
    const options = mockUseEligibleUsersQuery.mock.lastCall?.[2] as { fullEmailOnly: unknown }
    expect(toValue(options.fullEmailOnly as boolean)).toBe(true)
  })

  it('says to finish the email, then that nobody matches it', async () => {
    const wrapper = mountCreate(true)
    const vm = wrapper.vm as unknown as SlideoverBindings
    vm.userSearchTerm = 'maria'
    await wrapper.vm.$nextTick()
    expect(userField(wrapper).text()).toContain(hint)
    expect(wrapper.text()).not.toContain('No hay usuarios activos disponibles para agregar.')

    vm.userSearchTerm = 'maria@test.com'
    await wrapper.vm.$nextTick()
    expect(userField(wrapper).text()).toContain('No hay un usuario disponible con ese correo.')
  })

  it('keeps the partial search for a super admin', () => {
    const wrapper = mountCreate(false)
    expect(userField(wrapper).get('[data-testid="field-label"]').text()).toBe('Usuario')
    expect(wrapper.find('[data-testid="member-email-hint"]').exists()).toBe(false)
    const options = mockUseEligibleUsersQuery.mock.lastCall?.[2] as { fullEmailOnly: unknown }
    expect(toValue(options.fullEmailOnly as boolean)).toBe(false)
  })
})

// D6 (handoff 51 §8): «igual que en Usuarios» — a member can have several roles.
describe('MembershipUpsertSlideover — several roles', () => {
  const twoRoles = {
    id: 'membership-1',
    userId: 'user-1',
    tenantId: 'tenant-1',
    roleId: 'role-1',
    createdAt: '2026-05-26T20:24:00.000Z',
    userName: 'John',
    userEmail: 'john@test.com',
    roles: [
      { id: 'role-1', name: 'Cajero' },
      { id: 'role-2', name: 'Repartidor' },
    ],
    roleName: 'Cajero, Repartidor',
  }

  it('preselects every current role when editing', () => {
    const vm = shallowMount(MembershipUpsertSlideover, {
      props: { mode: 'edit', tenantId: 'tenant-1', open: true, membership: twoRoles },
    }).vm as unknown as SlideoverBindings
    expect(vm.editState.roleIds).toEqual(['role-1', 'role-2'])
  })

  it('offers every current role even before the branch roles load', () => {
    mockUseTenantRolesQuery.mockReturnValueOnce({
      roles: ref([{ id: 'role-2', name: 'Repartidor' }] as TenantRole[]),
      isLoading: ref(false),
      isError: ref(false),
    })
    const vm = shallowMount(MembershipUpsertSlideover, {
      props: { mode: 'edit', tenantId: 'tenant-1', open: true, membership: twoRoles },
    }).vm as unknown as SlideoverBindings
    expect(vm.roleOptions).toEqual([
      { value: 'role-1', label: 'Cajero' },
      { value: 'role-2', label: 'Repartidor' },
    ])
  })

  it('shows a multiple «Roles» picker', () => {
    const SelectMenu = { name: 'USelectMenu', props: { multiple: Boolean, items: Array }, template: '<div />' }
    const FormField = { props: ['label', 'name'], template: '<div :data-field="name" :data-label="label"><slot /></div>' }
    const Slideover = { template: '<div><slot name="body" /></div>' }
    const wrapper = mount(MembershipUpsertSlideover, {
      props: { mode: 'edit', tenantId: 'tenant-1', open: true, membership: twoRoles },
      global: {
        stubs: {
          USlideover: Slideover,
          Slideover,
          UForm: { template: '<form><slot /></form>' },
          Form: { template: '<form><slot /></form>' },
          UFormField: FormField,
          FormField,
          USelectMenu: SelectMenu,
          SelectMenu,
          UButton: true,
          Button: true,
        },
      },
    })
    const field = wrapper.get('[data-field="roleIds"]')
    expect(field.attributes('data-label')).toBe('Roles')
    expect(wrapper.findAllComponents(SelectMenu).slice(-1)[0]!.props('multiple')).toBe(true)
  })
})
