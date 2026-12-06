// D23 (handoff 51 §2): «¿Olvidaste tu contraseña?» asks for the email and always answers
// with the same neutral text, so the page never tells whether the account exists.
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mountWithUApp } from '@/test/mountWithUApp'
import ForgotPasswordView from '../ForgotPasswordView.vue'
import { passwordRecoveryApi } from '../../api/passwordRecovery.api'

vi.mock('../../api/passwordRecovery.api', () => ({
  passwordRecoveryApi: { requestReset: vi.fn(), reset: vi.fn() },
}))

const NEUTRAL = 'Si el correo está registrado, te enviaremos un enlace para restablecer la contraseña.'
const RouterLink = { props: ['to'], template: '<a :href="to"><slot /></a>' }

function render() {
  return mountWithUApp(ForgotPasswordView, { global: { stubs: { RouterLink } } })
}

async function submit(wrapper: ReturnType<typeof render>, email: string) {
  await wrapper.get('#forgot-email').setValue(email)
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  await new Promise((resolve) => setTimeout(resolve, 0))
  await flushPromises()
}

describe('ForgotPasswordView', () => {
  beforeEach(() => vi.clearAllMocks())

  it('sends the trimmed email and shows the neutral confirmation', async () => {
    vi.mocked(passwordRecoveryApi.requestReset).mockResolvedValue(undefined)
    const wrapper = render()

    await submit(wrapper, '  ana@ejemplo.com ')

    expect(passwordRecoveryApi.requestReset).toHaveBeenCalledExactlyOnceWith('ana@ejemplo.com')
    expect(wrapper.text()).toContain(NEUTRAL)
    expect(wrapper.find('form').exists()).toBe(false)
  })

  it('does not call the server for an invalid email', async () => {
    const wrapper = render()

    await submit(wrapper, 'no-es-correo')

    expect(passwordRecoveryApi.requestReset).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Escribe un correo válido')
  })

  it('explains the wait on 429 and keeps the form', async () => {
    vi.mocked(passwordRecoveryApi.requestReset).mockRejectedValue({
      response: { status: 429, data: { message: 'OTP_RATE_LIMITED', retryAfter: 600 }, headers: {} },
    })
    const wrapper = render()

    await submit(wrapper, 'ana@ejemplo.com')

    expect(wrapper.text()).toContain('Demasiados intentos. Espera 10 minutos y vuelve a intentarlo.')
    expect(wrapper.text()).not.toContain(NEUTRAL)
    expect(wrapper.find('form').exists()).toBe(true)
  })

  it('reads the wait from the Retry-After header when the body has none', async () => {
    vi.mocked(passwordRecoveryApi.requestReset).mockRejectedValue({
      response: { status: 429, data: {}, headers: { 'retry-after': '45' } },
    })
    const wrapper = render()

    await submit(wrapper, 'ana@ejemplo.com')

    expect(wrapper.text()).toContain('Demasiados intentos. Espera 45 segundos y vuelve a intentarlo.')
  })

  it('shows a generic retry message when the request fails for another reason', async () => {
    vi.mocked(passwordRecoveryApi.requestReset).mockRejectedValue(new Error('Network Error'))
    const wrapper = render()

    await submit(wrapper, 'ana@ejemplo.com')

    expect(wrapper.text()).toContain('No se pudo enviar la solicitud. Revisa tu conexión e intenta de nuevo.')
    expect(wrapper.text()).not.toContain(NEUTRAL)
  })

  it('links back to the sign-in page', () => {
    const wrapper = render()

    expect(wrapper.get('a[href="/login"]').text()).toBe('Volver a iniciar sesión')
  })
})
