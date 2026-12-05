// RoleUpsertSlideover — server answers show inside the panel (ADMIN-SISTEMA-04)
// and an empty name asks for it in plain words (ADMIN-SISTEMA-15).
import { describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import RoleUpsertSlideover from '../RoleUpsertSlideover.vue'
import { useRoleForm } from '../../composables/useRoleForm'

const USlideover = {
  name: 'USlideover',
  props: ['open'],
  template: '<div v-if="open"><slot name="body" /><slot name="footer" /></div>',
}

const Form = { template: '<form><slot /></form>' }
const FormField = {
  props: ['label', 'name', 'error'],
  template: '<div :data-field="name"><slot /><p v-if="error" data-testid="field-error">{{ error }}</p></div>',
}
const Alert = { props: ['title'], template: '<div role="alert">{{ title }}</div>' }

function mountPanel(props: Record<string, unknown>) {
  return mount(RoleUpsertSlideover, {
    props: { open: true, mode: 'create', ...props },
    global: {
      stubs: {
        USlideover,
        Slideover: USlideover,
        UForm: Form,
        Form,
        UFormField: FormField,
        FormField,
        UInput: true,
        Input: true,
        UTextarea: true,
        Textarea: true,
        UButton: true,
        Button: true,
        UAlert: Alert,
        Alert,
      },
    },
  })
}

describe('RoleUpsertSlideover', () => {
  it('shows the duplicate-name message under «Nombre»', async () => {
    const wrapper = mountPanel({ nameError: 'Ya existe un rol con ese nombre en esta sucursal.' })
    await flushPromises()
    expect(wrapper.get('[data-field="name"] [data-testid="field-error"]').text()).toBe(
      'Ya existe un rol con ese nombre en esta sucursal.',
    )
  })

  it('shows any other failure above the form', async () => {
    const wrapper = mountPanel({ formError: 'No se pudo guardar el rol. Revisa tu conexión e intenta de nuevo.' })
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toBe(
      'No se pudo guardar el rol. Revisa tu conexión e intenta de nuevo.',
    )
  })
})

describe('role form validation', () => {
  it('asks for the name when it is empty instead of «Mínimo 2 caracteres»', () => {
    const { schema } = useRoleForm()
    const result = schema.value.safeParse({ name: '', description: '' })
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.message).toBe('Escribe el nombre del rol')
  })
})
