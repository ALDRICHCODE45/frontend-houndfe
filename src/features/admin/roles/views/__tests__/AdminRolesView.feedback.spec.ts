/**
 * AdminRolesView — saving a role always says what happened (ADMIN-SISTEMA-04/14),
 * a new role goes straight to its permissions (ROLES-12), deleting warns about
 * its users (ROLES-11) and «Ver roles» alone can read the permissions (ROLES-10).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'
import AdminRolesView from '../AdminRolesView.vue'
import { resetTableState, tableState } from '@/features/admin/__tests__/helpers/serverTableMock'
import type { RoleTableRow } from '../../interfaces/role.types'

vi.mock('@/core/shared/composables/useServerTable', async () =>
  (await import('@/features/admin/__tests__/helpers/serverTableMock')).serverTableModule,
)
vi.mock('@vueuse/core', async (importOriginal) =>
  (await import('@/features/admin/__tests__/helpers/serverTableMock')).withBreakpointMock(
    await importOriginal<object>(),
  ),
)

const toast = vi.hoisted(() => ({ add: vi.fn() }))
vi.mock('@nuxt/ui/runtime/composables/useToast', () => ({ useToast: () => toast }))

const authMock = {
  userCan: vi.fn((..._args: string[]) => true),
  isSuperAdmin: false,
  permissionsLoaded: true,
  permissionCodes: undefined as string[] | undefined,
  currentTenantId: 'tenant-1',
  currentTenant: { name: 'Acme' },
}
vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => authMock }))

const api = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  assignPermissions: vi.fn(),
  getPaginated: vi.fn(),
}))
vi.mock('../../api/roles.api', () => ({ rolesApi: api }))

// Runs the real mutationFn and the view's own callbacks.
vi.mock('@tanstack/vue-query', async () => {
  const { ref: vueRef } = await vi.importActual<typeof import('vue')>('vue')
  return {
    useQuery: () => ({ data: vueRef([]), isLoading: vueRef(false) }),
    useQueryClient: () => ({ invalidateQueries: vi.fn(async () => {}), refetchQueries: vi.fn() }),
    useMutation: (options: {
      mutationFn: (vars: unknown) => Promise<unknown>
      onSuccess?: (data: unknown, vars: unknown) => unknown
      onError?: (err: unknown, vars: unknown) => unknown
    }) => {
      const isPending = vueRef(false)
      const run = async (vars: unknown) => {
        try {
          const data = await options.mutationFn(vars)
          await options.onSuccess?.(data, vars)
          return data
        } catch (err) {
          await options.onError?.(err, vars)
          throw err
        }
      }
      return { mutate: (vars: unknown) => void run(vars).catch(() => {}), mutateAsync: run, isPending }
    },
  }
})

const Upsert = {
  name: 'RoleUpsertSlideover',
  props: ['open', 'mode', 'role', 'loading', 'nameError', 'formError', 'holdersNote'],
  emits: ['create', 'edit', 'update:open'],
  template: '<div />',
}
const Permissions = {
  name: 'RolePermissionsSlideover',
  props: ['open', 'role', 'loading', 'readonly', 'heldPermissionCodes', 'lockedReason', 'holdersNote'],
  emits: ['save', 'update:open'],
  template: '<div />',
}
const Confirm = {
  name: 'ConfirmModal',
  props: ['open', 'title', 'description', 'confirmLabel', 'confirmColor', 'loading', 'ui'],
  emits: ['update:open', 'confirm'],
  template: '<div />',
}

function makeRole(overrides: Partial<RoleTableRow> = {}): RoleTableRow {
  return {
    id: 'role-1',
    name: 'Gerente',
    description: null,
    isSystem: false,
    permissionCount: 12,
    userCount: 2,
    createdAt: '2024-01-15T10:00:00.000Z',
    updatedAt: '2024-01-15T10:00:00.000Z',
    ...overrides,
  }
}

const mounted: Array<ReturnType<typeof mount>> = []
function mountView() {
  const wrapper = mount(AdminRolesView, {
    attachTo: document.body,
    global: {
      stubs: {
        DataTableToolbar: { template: '<div />' },
        DataTablePagination: { template: '<div />' },
        RoleUpsertSlideover: Upsert,
        RolePermissionsSlideover: Permissions,
        ConfirmModal: Confirm,
      },
    },
  })
  mounted.push(wrapper)
  return wrapper
}

const upsert = (w: ReturnType<typeof mount>, mode: 'create' | 'edit') =>
  w.findAllComponents({ name: 'RoleUpsertSlideover' }).find((s) => s.props('mode') === mode)!
const permissionsPanel = (w: ReturnType<typeof mount>) => w.findComponent({ name: 'RolePermissionsSlideover' })

afterEach(() => mounted.splice(0).forEach((w) => w.unmount()))
beforeEach(() => {
  resetTableState()
  vi.clearAllMocks()
  authMock.userCan.mockReset()
  authMock.userCan.mockReturnValue(true)
  authMock.isSuperAdmin = false
  authMock.permissionCodes = undefined
})

describe('AdminRolesView — create', () => {
  it('confirms the new role and opens its permissions right away', async () => {
    api.create.mockResolvedValue({ id: 'role-9', name: 'Bodega', description: null, isSystem: false, permissions: [] })
    const wrapper = mountView()

    upsert(wrapper, 'create').vm.$emit('create', { name: 'Bodega', description: '' })
    await flushPromises()

    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Rol creado', description: 'Ahora elige qué puede hacer este rol.', color: 'success' }),
    )
    expect(permissionsPanel(wrapper).props('open')).toBe(true)
    expect(permissionsPanel(wrapper).props('role')).toMatchObject({ id: 'role-9', name: 'Bodega' })
  })

  it('keeps the panel open and marks the name when it already exists', async () => {
    api.create.mockRejectedValue({ response: { status: 409, data: { message: 'Role "Cashier" already exists' } } })
    const wrapper = mountView()
    await wrapper.findAllComponents({ name: 'RoleUpsertSlideover' })[0]!.vm.$emit('update:open', true)

    upsert(wrapper, 'create').vm.$emit('create', { name: 'Cashier', description: '' })
    await flushPromises()

    expect(upsert(wrapper, 'create').props('open')).toBe(true)
    expect(upsert(wrapper, 'create').props('nameError')).toBe('Ya existe un rol con ese nombre en esta sucursal.')
  })
})

describe('AdminRolesView — edit', () => {
  it('confirms saved changes', async () => {
    tableState.data.value = [makeRole()]
    api.update.mockResolvedValue({})
    const wrapper = mountView()
    await wrapper.get('[data-testid="role-name"]').trigger('click')

    upsert(wrapper, 'edit').vm.$emit('edit', { name: 'Gerente general', description: '' })
    await flushPromises()

    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ title: 'Cambios guardados', color: 'success' }))
  })

  it('shows a duplicate name on the field on rename', async () => {
    tableState.data.value = [makeRole()]
    api.update.mockRejectedValue({ response: { status: 409, data: { message: 'Role "Manager" already exists' } } })
    const wrapper = mountView()
    await wrapper.get('[data-testid="role-name"]').trigger('click')

    upsert(wrapper, 'edit').vm.$emit('edit', { name: 'Manager', description: '' })
    await flushPromises()

    expect(upsert(wrapper, 'edit').props('open')).toBe(true)
    expect(upsert(wrapper, 'edit').props('nameError')).toBe('Ya existe un rol con ese nombre en esta sucursal.')
  })
})

describe('AdminRolesView — delete', () => {
  it('names the role and says how many users lose its permissions', async () => {
    tableState.data.value = [makeRole({ name: 'Cajero', userCount: 1 })]
    const wrapper = mountView()

    ;(wrapper.vm as unknown as { handleRowAction: (k: string, r: RoleTableRow) => void }).handleRowAction(
      'delete',
      tableState.data.value[0] as RoleTableRow,
    )
    await flushPromises()

    const confirm = wrapper.findComponent({ name: 'ConfirmModal' })
    expect(confirm.props('title')).toBe('Eliminar rol')
    expect(confirm.props('description')).toBe(
      '1 usuario tiene el rol «Cajero» y se quedará sin sus permisos en esta sucursal. Esta acción no se puede deshacer.',
    )
  })
})

describe('AdminRolesView — read-only permissions (ROLES-10)', () => {
  it('offers «Ver permisos» with only «Ver roles» and opens the editor read-only', async () => {
    authMock.userCan.mockImplementation((action: string) => action === 'read')
    tableState.data.value = [makeRole()]
    const wrapper = mountView()

    const view = wrapper.vm as unknown as {
      actionsFor: (r: RoleTableRow) => Array<{ key: string; label: string }>
      handleRowAction: (k: string, r: RoleTableRow) => void
    }
    expect(view.actionsFor(makeRole()).map((a) => a.label)).toEqual(['Ver permisos'])

    view.handleRowAction('view-permissions', makeRole())
    await flushPromises()

    expect(permissionsPanel(wrapper).props('open')).toBe(true)
    expect(permissionsPanel(wrapper).props('readonly')).toBe(true)
  })
})

// Handoff 51 §4e: a role holding a permission you lack cannot be edited, renamed or deleted.
describe('AdminRolesView — roles above you', () => {
  type View = {
    actionsFor: (r: RoleTableRow) => Array<{ key: string; label: string }>
    handleRowAction: (k: string, r: RoleTableRow) => void
  }
  const mine = ['read:Role', 'update:Role', 'delete:Role', 'read:Sale']

  beforeEach(() => {
    authMock.permissionCodes = mine
  })

  it('offers only «Ver permisos» for a role with a permission you lack', () => {
    const wrapper = mountView()
    const view = wrapper.vm as unknown as View
    const above = makeRole({ permissionCodes: ['read:Sale', 'delete:User'] })
    expect(view.actionsFor(above).map((a) => a.label)).toEqual(['Ver permisos'])
  })

  it('keeps edit, permissions and delete for a role within your permissions', () => {
    const wrapper = mountView()
    const view = wrapper.vm as unknown as View
    const within = makeRole({ permissionCodes: ['read:Sale'] })
    expect(view.actionsFor(within).map((a) => a.key)).toEqual(['edit', 'permissions', 'delete'])
  })

  it('opens a role above you read-only with the reason', async () => {
    tableState.data.value = [makeRole({ permissionCodes: ['delete:User'] })]
    const wrapper = mountView()
    await wrapper.get('[data-testid="role-name"]').trigger('click')
    await flushPromises()

    expect(permissionsPanel(wrapper).props('open')).toBe(true)
    expect(permissionsPanel(wrapper).props('readonly')).toBe(true)
    expect(permissionsPanel(wrapper).props('lockedReason')).toBe(
      'Este rol tiene permisos que tú no tienes, así que no puedes cambiarlo ni eliminarlo.',
    )
  })

  it('hands your permission codes to the editor so it disables the rest', async () => {
    tableState.data.value = [makeRole({ permissionCodes: ['read:Sale'] })]
    const wrapper = mountView()
    ;(wrapper.vm as unknown as View).handleRowAction('permissions', tableState.data.value[0] as RoleTableRow)
    await flushPromises()

    expect(permissionsPanel(wrapper).props('heldPermissionCodes')).toEqual(mine)
  })

  it('gives a super admin no limit', async () => {
    authMock.isSuperAdmin = true
    const wrapper = mountView()
    const view = wrapper.vm as unknown as View
    expect(view.actionsFor(makeRole({ permissionCodes: ['delete:User'] })).map((a) => a.key)).toContain('edit')
    view.handleRowAction('permissions', makeRole())
    await flushPromises()
    expect(permissionsPanel(wrapper).props('heldPermissionCodes')).toBeNull()
  })

  it('explains a refused permissions save and a refused delete in Spanish', async () => {
    api.assignPermissions.mockRejectedValue({ response: { status: 403, data: { message: 'INSUFFICIENT_RANK' } } })
    api.remove.mockRejectedValue({ response: { status: 404, data: { message: 'Not Found' } } })
    tableState.data.value = [makeRole({ permissionCodes: ['read:Sale'] })]
    const wrapper = mountView()

    permissionsPanel(wrapper).vm.$emit('save', { roleId: 'role-1', permissionIds: ['x'] })
    await flushPromises()
    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'No se guardaron los permisos',
        description: 'No puedes dar permisos que no tienes ni cambiar un rol con permisos que tú no tienes. Para quitarle permisos a un rol, renombrarlo o eliminarlo, necesitas más permisos que cada una de las otras personas que lo tienen.',
      }),
    )

    ;(wrapper.vm as unknown as View).handleRowAction('delete', tableState.data.value[0] as RoleTableRow)
    await flushPromises()
    wrapper.findComponent({ name: 'ConfirmModal' }).vm.$emit('confirm')
    await flushPromises()
    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'No se pudo eliminar el rol',
        description: 'Este rol no es de tu sucursal o ya no existe. Vuelve a cargar la lista.',
      }),
    )
  })
})

// Handoff 51 §4e (L9): the frontend cannot see each holder's permissions, so it warns
// before removing permissions or renaming a role that other people hold.
describe('AdminRolesView — role holders', () => {
  type View = { handleRowAction: (k: string, r: RoleTableRow) => void }
  const note = 'Este rol lo tienen 2 personas. Para quitarle permisos a un rol, renombrarlo o eliminarlo, necesitas más permisos que cada una de las otras personas que lo tienen.'

  it('hands the holders note to the permissions and edit panels', async () => {
    tableState.data.value = [makeRole({ userCount: 2 })]
    const wrapper = mountView()
    const view = wrapper.vm as unknown as View
    view.handleRowAction('permissions', tableState.data.value[0] as RoleTableRow)
    await flushPromises()
    expect(permissionsPanel(wrapper).props('holdersNote')).toBe(note)
    view.handleRowAction('edit', tableState.data.value[0] as RoleTableRow)
    await flushPromises()
    expect(upsert(wrapper, 'edit').props('holdersNote')).toBe(note)
  })

  it('gives a super admin no holders note', async () => {
    authMock.isSuperAdmin = true
    tableState.data.value = [makeRole({ userCount: 2 })]
    const wrapper = mountView()
    ;(wrapper.vm as unknown as View).handleRowAction('permissions', tableState.data.value[0] as RoleTableRow)
    await flushPromises()
    expect(permissionsPanel(wrapper).props('holdersNote')).toBe('')
  })
})
