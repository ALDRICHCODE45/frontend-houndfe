/**
 * ODD move-user-customer T3 (S3, S8; doc 80 §5; board 06): «Crear usuario» with «Sucursal».
 * With the branch options the form sends `memberships[]`; without them it keeps the single
 * `roleId` body of today (pinned in UserUpsertSlideover.spec.ts) and still shows the branch.
 */
import { describe, expect, it, vi } from 'vitest'
import { shallowMount } from '@vue/test-utils'
import { ref } from 'vue'
import type { CreateOptionBranch } from '../../utils/userCreateBranches.utils'

vi.mock('../../composables/useAdminRolesQuery', () => ({
  useAdminRolesQuery: () => ({ roleOptions: ref([]), isLoading: ref(false), isError: ref(false), error: ref(null) }),
}))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    userCan: () => true,
    currentTenantId: 'centro',
    currentTenant: { id: 'centro', name: 'Sucursal Centro' },
    memberships: [{ id: 'centro', name: 'Sucursal Centro' }],
  }),
}))

import UserUpsertSlideover from '../UserUpsertSlideover.vue'
import UserCreateBranchField from '../UserCreateBranchField.vue'

const OPTIONS: CreateOptionBranch[] = [
  { tenantId: 'centro', name: 'Sucursal Centro', isCurrent: true, roles: [{ id: 'r-caj', name: 'Cajero', grantable: true }] },
  { tenantId: 'norte', name: 'Sucursal Norte', isCurrent: false, roles: [{ id: 'r-ven', name: 'Vendedor', grantable: true }] },
]

type Vm = {
  createState: { name: string; email: string; password: string; roleId: string }
  branchChoices: { selected: string[]; roles: Record<string, string[]> }
  onSubmit: (event: { data: unknown }) => void
}

function mountCreate(props: Record<string, unknown> = {}) {
  const slot = (tag: string) => ({ template: `<${tag}><slot /><slot name="body" /><slot name="footer" /></${tag}>` })
  const wrapper = shallowMount(UserUpsertSlideover, {
    props: { mode: 'create', open: true, branchOptions: OPTIONS, ...props },
    global: { stubs: { USlideover: slot('div'), Slideover: slot('div'), UForm: slot('form'), Form: slot('form'), UFormField: slot('div'), FormField: slot('div') } },
  })
  const vm = wrapper.vm as unknown as Vm
  Object.assign(vm.createState, { name: 'Prueba Uno', email: 'prueba.uno@huellitas.mx', password: 'secreta123' })
  return { wrapper, vm }
}

describe('UserUpsertSlideover — «Sucursal»', () => {
  it('comes with the current branch chosen and no role chosen (S3, S8)', () => {
    const { wrapper } = mountCreate()
    const field = wrapper.findComponent(UserCreateBranchField)
    expect(field.exists()).toBe(true)
    expect(field.props('modelValue')).toEqual({ selected: ['centro'], roles: { centro: [] } })
  })

  it('sends memberships[] with the roles picked in each chosen branch', () => {
    const { wrapper, vm } = mountCreate()
    vm.branchChoices.selected = ['centro', 'norte']
    vm.branchChoices.roles = { centro: ['r-caj'], norte: ['r-ven'] }

    vm.onSubmit({ data: { ...vm.createState } })

    expect(wrapper.emitted('create')?.[0]?.[0]).toEqual({
      name: 'Prueba Uno',
      email: 'prueba.uno@huellitas.mx',
      password: 'secreta123',
      memberships: [
        { tenantId: 'centro', roleIds: ['r-caj'] },
        { tenantId: 'norte', roleIds: ['r-ven'] },
      ],
    })
  })

  it('does not create while a chosen branch has no role, and says which one', async () => {
    const { wrapper, vm } = mountCreate()

    vm.onSubmit({ data: { ...vm.createState } })
    await wrapper.vm.$nextTick()

    expect(wrapper.emitted('create')).toBeFalsy()
    expect(wrapper.findComponent(UserCreateBranchField).props('errors')).toEqual({ centro: 'Elige al menos un rol en Centro.' })
  })

  it('shows a server refusal on the row of its branch', () => {
    const { wrapper } = mountCreate({ branchErrors: { norte: 'Ya no puedes dar «Vendedor» en Norte. Quítalo o elige otro.' } })
    expect(wrapper.findComponent(UserCreateBranchField).props('errors')).toEqual({
      norte: 'Ya no puedes dar «Vendedor» en Norte. Quítalo o elige otro.',
    })
  })

  it('without branch options keeps the roleId form and still names the branch', () => {
    const { wrapper } = mountCreate({ branchOptions: null })
    expect(wrapper.findComponent(UserCreateBranchField).exists()).toBe(false)
    expect(wrapper.html()).toContain('data-testid="user-create-fixed-branch"')
  })
})

describe('UserUpsertSlideover — «Sucursal» on a first attempt with profile errors', () => {
  it('also says which branch is missing roles', async () => {
    const { wrapper, vm } = mountCreate()
    ;(vm as unknown as { onFormError: () => void }).onFormError()
    await wrapper.vm.$nextTick()
    expect(wrapper.findComponent(UserCreateBranchField).props('errors')).toEqual({ centro: 'Elige al menos un rol en Centro.' })
  })
})
