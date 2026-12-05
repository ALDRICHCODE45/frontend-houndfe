/**
 * UserUpsertSlideover — handoff 51 §4e: your own email and password are not
 * edited here (the server answers SELF_EMAIL_CHANGE_FORBIDDEN / USE_PASSWORD_CHANGE),
 * an account you cannot change says why, and roles you cannot grant are explained.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { reactive, ref } from 'vue'
import UserUpsertSlideover from '../UserUpsertSlideover.vue'
import type { UserWithRolesResponse } from '../../../shared/interfaces/rbac.types'
import type { EditUserFormValues } from '../../composables/useUserForm'

const roleA = 'abd93355-a3dc-4ae7-8f17-877ff3986d2c'
const roleB = 'bdbaea96-4b0b-4c6e-ae92-b1306f7e369d'
const options = ref<{ value: string; label: string; disabled?: boolean }[]>([])

vi.mock('../../composables/useAdminRolesQuery', () => ({
  useAdminRolesQuery: () => ({
    roleOptions: options,
    isLoading: ref(false),
    isError: ref(false),
    error: ref(null),
  }),
}))

const auth = reactive({
  userCan: () => true,
  currentTenantId: 'tenant-1',
  user: null as { id: string } | null,
})
vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => auth }))

const user = { id: 'user-1', name: 'Juan Pérez', email: 'juan@test.com', isActive: true, createdAt: '', roles: [] }
const detail = {
  user: { id: 'user-1', name: 'Juan Pérez', email: 'juan@test.com', isActive: true },
  roles: [{ id: roleA, name: 'Cajero' }],
} as UserWithRolesResponse

const slideoverStub = { template: '<section><slot name="body" /><slot name="footer" /></section>' }
const formStub = { props: ['id', 'disabled'], template: '<form :id="id" :data-disabled="String(disabled)"><slot /></form>' }
const fieldStub = { props: ['label', 'help'], template: '<label><span>{{ label }}</span><small>{{ help }}</small><slot /></label>' }
const passthrough = { template: '<div />' }
const buttonStub = {
  props: ['label', 'disabled'],
  template: '<button :disabled="disabled" @click="$emit(\'click\')">{{ label }}</button>',
}
const linkStub = { props: ['to'], template: '<a :href="to"><slot /></a>' }

function mountEditor(props: Record<string, unknown> = {}) {
  return mount(UserUpsertSlideover, {
    props: { mode: 'edit', open: true, user, detail, ...props },
    global: {
      stubs: {
        USlideover: slideoverStub,
        Slideover: slideoverStub,
        UForm: formStub,
        Form: formStub,
        UFormField: fieldStub,
        FormField: fieldStub,
        UInput: passthrough,
        Input: passthrough,
        USelectMenu: passthrough,
        SelectMenu: passthrough,
        UButton: buttonStub,
        Button: buttonStub,
        RouterLink: linkStub,
      },
    },
  })
}

type Vm = { editState: EditUserFormValues; onSubmit: (event: { data: unknown }) => void }

beforeEach(() => {
  auth.user = null
  options.value = [
    { value: roleA, label: 'Cajero' },
    { value: roleB, label: 'Gerente' },
  ]
})

describe('UserUpsertSlideover — your own account', () => {
  it('hides the email field and points to «Mi perfil» for the password', () => {
    auth.user = { id: 'user-1' }
    const wrapper = mountEditor()

    expect(wrapper.findAll('label span').map((span) => span.text())).not.toContain('Correo electrónico')
    expect(wrapper.text()).toContain('juan@test.com')
    const link = wrapper.get('a[href="/perfil"]')
    expect(link.text()).toContain('Mi perfil')
  })

  it('never sends an email change for yourself', () => {
    auth.user = { id: 'user-1' }
    const wrapper = mountEditor()
    const vm = wrapper.vm as unknown as Vm
    vm.editState.name = 'Juan P.'
    vm.editState.email = 'otro@test.com'
    vm.onSubmit({ data: {} })

    const payload = wrapper.emitted('edit')?.[0]?.[0] as Record<string, unknown>
    expect(payload).toEqual({ name: 'Juan P.' })
  })

  it('keeps the email field for another person', () => {
    const wrapper = mountEditor()
    expect(wrapper.findAll('label span').map((span) => span.text())).toContain('Correo electrónico')
  })
})

describe('UserUpsertSlideover — account you cannot change', () => {
  it('says why and disables the form and «Guardar cambios»', () => {
    const wrapper = mountEditor({ lockedReason: 'Esta persona tiene los mismos o más permisos que tú.' })

    expect(wrapper.get('[data-testid="user-rank-locked"]').text()).toBe(
      'Esta persona tiene los mismos o más permisos que tú.',
    )
    expect(wrapper.get('form').attributes('data-disabled')).toBe('true')
    const save = wrapper.findAll('button').find((button) => button.text() === 'Guardar cambios')!
    expect(save.attributes('disabled')).toBeDefined()
  })

  it('emits nothing on submit', () => {
    const wrapper = mountEditor({ lockedReason: 'x' })
    ;(wrapper.vm as unknown as Vm).onSubmit({ data: {} })
    expect(wrapper.emitted('edit')).toBeUndefined()
  })
})

describe('UserUpsertSlideover — roles you cannot grant', () => {
  const hint =
    'Los roles con permisos que tú no tienes aparecen desactivados: no puedes otorgar permisos que tú no tienes.'

  it('explains the disabled roles in edit and create', () => {
    options.value = [
      { value: roleA, label: 'Cajero' },
      { value: roleB, label: 'Gerente', disabled: true },
    ]
    expect(mountEditor().text()).toContain(hint)
    expect(mountEditor({ mode: 'create', user: null, detail: null }).text()).toContain(hint)
  })

  it('says nothing when every role can be granted', () => {
    expect(mountEditor().text()).not.toContain(hint)
  })
})
