// D23 (handoff 51 §3): the reset page uses the in-memory token, enforces the backend rule
// (at least 8 characters) plus a frontend-only confirmation, and explains a dead link.
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RouteLocationNormalized } from 'vue-router'
import { mountWithUApp } from '@/test/mountWithUApp'
import ResetPasswordView from '../ResetPasswordView.vue'
import { passwordRecoveryApi } from '../../api/passwordRecovery.api'
import {
  RESET_PASSWORD_ROUTE_NAME,
  captureResetTokenFromRoute,
  takeResetToken,
} from '../../utils/resetToken'

const replace = vi.fn()
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRouter: () => ({ replace }),
}))
vi.mock('../../api/passwordRecovery.api', () => ({
  passwordRecoveryApi: { requestReset: vi.fn(), reset: vi.fn() },
}))

const INVALID_LINK = 'El enlace no es válido o ya venció. Solicita uno nuevo.'
const RouterLink = { props: ['to'], template: '<a :href="to"><slot /></a>' }

function arriveWithToken(token: string) {
  captureResetTokenFromRoute({
    name: RESET_PASSWORD_ROUTE_NAME,
    query: { token },
  } as unknown as RouteLocationNormalized)
}

function render() {
  return mountWithUApp(ResetPasswordView, { global: { stubs: { RouterLink } } })
}

async function fill(wrapper: ReturnType<typeof render>, password: string, confirm: string) {
  await wrapper.get('#reset-new-password').setValue(password)
  await wrapper.get('#reset-confirm-password').setValue(confirm)
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  await new Promise((resolve) => setTimeout(resolve, 0))
  await flushPromises()
}

describe('ResetPasswordView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    takeResetToken()
  })

  it('without a token explains the link is not valid and offers a new one', () => {
    const wrapper = render()

    expect(wrapper.text()).toContain(INVALID_LINK)
    expect(wrapper.get('a[href="/forgot-password"]').text()).toBe('¿Olvidaste tu contraseña?')
    expect(wrapper.find('form').exists()).toBe(false)
  })

  it('resets with the in-memory token and sends the user to sign in with a notice', async () => {
    arriveWithToken('link-token')
    vi.mocked(passwordRecoveryApi.reset).mockResolvedValue(undefined)
    const wrapper = render()

    await fill(wrapper, 'nueva-clave-1', 'nueva-clave-1')

    expect(passwordRecoveryApi.reset).toHaveBeenCalledExactlyOnceWith({
      token: 'link-token',
      newPassword: 'nueva-clave-1',
    })
    expect(replace).toHaveBeenCalledExactlyOnceWith({
      name: 'login',
      query: { notice: 'password-reset' },
    })
  })

  it('blocks a password shorter than 8 characters', async () => {
    arriveWithToken('link-token')
    const wrapper = render()

    await fill(wrapper, 'corta', 'corta')

    expect(wrapper.text()).toContain('La contraseña debe tener al menos 8 caracteres')
    expect(passwordRecoveryApi.reset).not.toHaveBeenCalled()
  })

  it('blocks a confirmation that does not match', async () => {
    arriveWithToken('link-token')
    const wrapper = render()

    await fill(wrapper, 'nueva-clave-1', 'nueva-clave-2')

    expect(wrapper.text()).toContain('Las contraseñas no coinciden')
    expect(passwordRecoveryApi.reset).not.toHaveBeenCalled()
  })

  it.each([
    [{ code: 'PASSWORD_RESET_TOKEN_INVALID', message: 'El enlace no es válido o ya venció.' }],
    [{ message: 'PASSWORD_RESET_TOKEN_INVALID' }],
  ])('turns an expired or used link (%j) into the dead-link message and drops the form', async (data) => {
    arriveWithToken('link-token')
    vi.mocked(passwordRecoveryApi.reset).mockRejectedValue({ response: { status: 400, data } })
    const wrapper = render()

    await fill(wrapper, 'nueva-clave-1', 'nueva-clave-1')

    expect(wrapper.text()).toContain(INVALID_LINK)
    expect(wrapper.find('a[href="/forgot-password"]').exists()).toBe(true)
    expect(wrapper.find('form').exists()).toBe(false)
    expect(replace).not.toHaveBeenCalled()
  })

  it('keeps the token after a validation 400 so the user can retry', async () => {
    arriveWithToken('link-token')
    vi.mocked(passwordRecoveryApi.reset)
      .mockRejectedValueOnce({ response: { status: 400, data: { message: ['newPassword too short'] } } })
      .mockResolvedValueOnce(undefined)
    const wrapper = render()

    await fill(wrapper, 'nueva-clave-1', 'nueva-clave-1')

    expect(wrapper.text()).toContain('Revisa la nueva contraseña: debe tener al menos 8 caracteres.')
    await fill(wrapper, 'nueva-clave-1', 'nueva-clave-1')

    expect(passwordRecoveryApi.reset).toHaveBeenLastCalledWith({
      token: 'link-token',
      newPassword: 'nueva-clave-1',
    })
    expect(replace).toHaveBeenCalledOnce()
  })

  it('explains the wait on 429', async () => {
    arriveWithToken('link-token')
    vi.mocked(passwordRecoveryApi.reset).mockRejectedValue({
      response: { status: 429, data: { message: 'OTP_RATE_LIMITED', retryAfter: 61 } },
    })
    const wrapper = render()

    await fill(wrapper, 'nueva-clave-1', 'nueva-clave-1')

    expect(wrapper.text()).toContain('Demasiados intentos. Espera 2 minutos y vuelve a intentarlo.')
    expect(wrapper.find('form').exists()).toBe(true)
  })
})
