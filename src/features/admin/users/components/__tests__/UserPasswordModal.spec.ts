// ADMIN-SISTEMA-03 (handoff 51 §4b): an admin sets a user's password. Same rule as
// «Crear usuario» (at least 8), a frontend-only confirmation, and the dialog says the
// user's open sessions close.
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { mountWithUApp } from '@/test/mountWithUApp'
import UserPasswordModal from '../UserPasswordModal.vue'

function render(props: Record<string, unknown> = {}) {
  return mountWithUApp(UserPasswordModal, {
    props: { open: true, userName: 'Juan Pérez', ...props },
    attachTo: document.body,
  })
}

const body = () => document.body
const settle = async () => {
  await flushPromises()
  await new Promise((resolve) => setTimeout(resolve, 20))
  await flushPromises()
}

afterEach(() => {
  document.body.innerHTML = ''
})

async function fill(password: string, confirm: string) {
  const inputs = body().querySelectorAll<HTMLInputElement>('#user-new-password, #user-confirm-password')
  inputs[0]!.value = password
  inputs[0]!.dispatchEvent(new Event('input'))
  inputs[1]!.value = confirm
  inputs[1]!.dispatchEvent(new Event('input'))
  await settle()
  body().querySelector<HTMLFormElement>('#user-password-form')!.dispatchEvent(new Event('submit'))
  await settle()
}

describe('UserPasswordModal', () => {
  it('says whose password changes and that their sessions close', async () => {
    render()
    await settle()

    expect(body().textContent).toContain('Cambiar contraseña')
    expect(body().textContent).toContain(
      'Se cerrarán las sesiones abiertas de Juan Pérez. Tendrá que entrar con la nueva contraseña.',
    )
  })

  it('emits the new password when both fields match and have 8+ characters', async () => {
    const wrapper = render()
    await settle()

    await fill('nueva-clave-1', 'nueva-clave-1')

    expect(wrapper.emitted('submit')).toEqual([['nueva-clave-1']])
  })

  it('blocks a short password', async () => {
    const wrapper = render()
    await settle()

    await fill('corta', 'corta')

    expect(wrapper.emitted('submit')).toBeUndefined()
    expect(body().textContent).toContain('La contraseña debe tener al menos 8 caracteres')
  })

  it('blocks a confirmation that does not match', async () => {
    const wrapper = render()
    await settle()

    await fill('nueva-clave-1', 'nueva-clave-2')

    expect(wrapper.emitted('submit')).toBeUndefined()
    expect(body().textContent).toContain('Las contraseñas no coinciden')
  })

  it('shows the server error it receives', async () => {
    render({ errorMessage: 'No puedes cambiar la cuenta de alguien con más permisos que tú.' })
    await settle()

    expect(body().textContent).toContain('No puedes cambiar la cuenta de alguien con más permisos que tú.')
  })
})
