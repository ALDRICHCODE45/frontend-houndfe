// «PIN de autorización» in Mi perfil (handoff 44 §3): status, create/change with the current password.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import ApprovalPinSection from '../ApprovalPinSection.vue'

vi.mock('../../api/approval-pin.api', () => ({ approvalPinApi: { getStatus: vi.fn(), setPin: vi.fn() } }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ user: { id: 'user-1', name: 'Laura' }, userCan: () => true }),
}))

import { approvalPinApi } from '../../api/approval-pin.api'

const api = vi.mocked(approvalPinApi)
const PIN = '4821'
const PASSWORD = 'mi-contraseña'
const mounted: VueWrapper[] = []
let client: QueryClient

function mountSection() {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = mount(ApprovalPinSection, {
    global: { plugins: [[VueQueryPlugin, { queryClient: client }]] },
    attachTo: document.body.appendChild(document.createElement('div')),
  })
  mounted.push(wrapper)
  return wrapper
}

const byTestId = (wrapper: VueWrapper, id: string) => wrapper.get(`[data-testid="${id}"]`)

async function openAndFill(wrapper: VueWrapper, pin = PIN, confirm = PIN) {
  await byTestId(wrapper, 'approval-pin-open').trigger('click')
  await byTestId(wrapper, 'approval-pin-password').setValue(PASSWORD)
  await byTestId(wrapper, 'approval-pin-new').setValue(pin)
  await byTestId(wrapper, 'approval-pin-confirm').setValue(confirm)
}

function rejection(status: number, data: Record<string, unknown>) {
  return Object.assign(new Error('Request failed'), { isAxiosError: true, response: { status, data } })
}

let consoleSpies: ReturnType<typeof vi.spyOn>[] = []

beforeEach(() => {
  vi.clearAllMocks()
  api.getStatus.mockResolvedValue({ hasPin: false, lockedUntil: null, pinSetAt: null })
  api.setPin.mockResolvedValue({ hasPin: true, lockedUntil: null, pinSetAt: '2026-12-06T10:00:00.000Z' })
  consoleSpies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}))
})

afterEach(() => {
  mounted.splice(0).forEach((wrapper) => wrapper.unmount())
  consoleSpies.forEach((spy) => spy.mockRestore())
  document.body.innerHTML = ''
})

function expectSecretsNowhere(wrapper: VueWrapper) {
  for (const spy of consoleSpies) {
    const logged = JSON.stringify(spy.mock.calls)
    expect(logged).not.toContain(PIN)
    expect(logged).not.toContain(PASSWORD)
  }
  expect(JSON.stringify(wrapper.emitted())).not.toContain(PIN)
  const cache = JSON.stringify(client.getQueryCache().getAll().map((q) => [q.queryKey, q.state.data]))
  expect(cache).not.toContain(PIN)
  expect(cache).not.toContain(PASSWORD)
  expect(JSON.stringify(client.getMutationCache().getAll().map((m) => m.state))).not.toContain(PIN)
}

describe('ApprovalPinSection — status', () => {
  it('without a PIN offers «Crear PIN»', async () => {
    const wrapper = mountSection()
    await flushPromises()
    expect(wrapper.text()).toContain('PIN de autorización')
    expect(wrapper.text()).toContain('Todavía no tienes PIN')
    expect(byTestId(wrapper, 'approval-pin-open').text()).toBe('Crear PIN')
  })

  // customer-credit T2: the copy names every approval the PIN serves, never only prices.
  it('without a PIN the status is generic and the subtitle lists prices, reserved stock and credit', async () => {
    const wrapper = mountSection()
    await flushPromises()
    expect(byTestId(wrapper, 'approval-pin-status').text()).toBe(
      'Todavía no tienes PIN. Sin él no puedes autorizar en el punto de venta.',
    )
    const text = wrapper.text()
    expect(text).toContain('precios y descuentos manuales que bajan más del límite')
    expect(text).toContain('la venta de stock apartado')
    expect(text).toContain('las ventas a crédito sobre el límite o con deuda vencida')
  })

  it('with a PIN offers «Cambiar PIN»', async () => {
    api.getStatus.mockResolvedValue({ hasPin: true, lockedUntil: null, pinSetAt: '2026-12-05T16:25:00.000Z' })
    const wrapper = mountSection()
    await flushPromises()
    expect(wrapper.text()).toContain('Tienes un PIN')
    expect(byTestId(wrapper, 'approval-pin-open').text()).toBe('Cambiar PIN')
  })

  it('shows «Bloqueado hasta …» while locked and that a new PIN unlocks it', async () => {
    api.getStatus.mockResolvedValue({ hasPin: true, lockedUntil: '2999-01-01T16:45:00.000Z', pinSetAt: '2026-12-05T16:25:00.000Z' })
    const wrapper = mountSection()
    await flushPromises()
    expect(byTestId(wrapper, 'approval-pin-locked').text()).toContain('Bloqueado hasta')
    expect(byTestId(wrapper, 'approval-pin-locked').text()).toContain('Crear un PIN nuevo lo desbloquea')
  })
})

describe('ApprovalPinSection — set the PIN', () => {
  it('PUTs { currentPassword, pin } once and clears every field', async () => {
    const wrapper = mountSection()
    await flushPromises()
    await openAndFill(wrapper, '0042', '0042')
    const form = byTestId(wrapper, 'approval-pin-form')
    void form.trigger('submit')
    void form.trigger('submit')
    await flushPromises()

    expect(api.setPin).toHaveBeenCalledTimes(1)
    expect(api.setPin).toHaveBeenCalledWith({ currentPassword: PASSWORD, pin: '0042' })
    expect(wrapper.find('[data-testid="approval-pin-form"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('PIN guardado')
    expect(byTestId(wrapper, 'approval-pin-open').text()).toBe('Cambiar PIN')
    expectSecretsNowhere(wrapper)
  })

  it('masks the PIN fields, numeric, without autocomplete, digits only', async () => {
    const wrapper = mountSection()
    await flushPromises()
    await byTestId(wrapper, 'approval-pin-open').trigger('click')
    for (const id of ['approval-pin-new', 'approval-pin-confirm']) {
      const input = byTestId(wrapper, id)
      expect(input.attributes('type')).toBe('password')
      expect(input.attributes('inputmode')).toBe('numeric')
      expect(input.attributes('autocomplete')).toBe('off')
    }
    expect(byTestId(wrapper, 'approval-pin-password').attributes('type')).toBe('password')
    expect(byTestId(wrapper, 'approval-pin-password').attributes('autocomplete')).toBe('current-password')
    await byTestId(wrapper, 'approval-pin-new').setValue('12a3456789')
    expect((byTestId(wrapper, 'approval-pin-new').element as HTMLInputElement).value).toBe('123456')
  })

  it('needs 4–6 digits, a matching confirmation and the password before saving', async () => {
    const wrapper = mountSection()
    await flushPromises()
    await openAndFill(wrapper, '123', '123')
    expect(byTestId(wrapper, 'approval-pin-save').attributes('disabled')).toBeDefined()
    await byTestId(wrapper, 'approval-pin-new').setValue('1234')
    await byTestId(wrapper, 'approval-pin-confirm').setValue('1235')
    expect(wrapper.text()).toContain('Los PIN no coinciden.')
    expect(byTestId(wrapper, 'approval-pin-save').attributes('disabled')).toBeDefined()
    await byTestId(wrapper, 'approval-pin-confirm').setValue('1234')
    expect(byTestId(wrapper, 'approval-pin-save').attributes('disabled')).toBeUndefined()
    await byTestId(wrapper, 'approval-pin-password').setValue('')
    expect(byTestId(wrapper, 'approval-pin-save').attributes('disabled')).toBeDefined()
  })

  it('shows CURRENT_PASSWORD_INVALID under the password and clears the secrets', async () => {
    api.setPin.mockRejectedValueOnce(rejection(422, { statusCode: 422, error: 'CURRENT_PASSWORD_INVALID', message: 'CURRENT_PASSWORD_INVALID' }))
    const wrapper = mountSection()
    await flushPromises()
    await openAndFill(wrapper)
    await byTestId(wrapper, 'approval-pin-form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('La contraseña no es correcta.')
    expect((byTestId(wrapper, 'approval-pin-password').element as HTMLInputElement).value).toBe('')
    expect((byTestId(wrapper, 'approval-pin-new').element as HTMLInputElement).value).toBe('')
    expectSecretsNowhere(wrapper)
  })

  // T4g (L18): the axios error keeps the serialized request (password + PIN) in config.data.
  it('drops config.data from the rejected request once the error is mapped', async () => {
    const error = Object.assign(
      rejection(422, { statusCode: 422, error: 'CURRENT_PASSWORD_INVALID', message: 'CURRENT_PASSWORD_INVALID' }),
      { config: { url: '/pos-settings/approval-pin', data: JSON.stringify({ currentPassword: PASSWORD, pin: PIN }) } },
    )
    api.setPin.mockRejectedValueOnce(error)
    const wrapper = mountSection()
    await flushPromises()
    await openAndFill(wrapper)
    await byTestId(wrapper, 'approval-pin-form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('La contraseña no es correcta.')
    expect(error.config.data).toBeUndefined()
    expect(JSON.stringify(error.config)).not.toContain(PIN)
    expect(JSON.stringify(error.config)).not.toContain(PASSWORD)
  })

  it('shows 429 APPROVAL_PIN_PASSWORD_RATE_LIMITED with the wait', async () => {
    api.setPin.mockRejectedValueOnce(
      rejection(429, { statusCode: 429, error: 'Too Many Requests', code: 'APPROVAL_PIN_PASSWORD_RATE_LIMITED', retryAfter: 812 }),
    )
    const wrapper = mountSection()
    await flushPromises()
    await openAndFill(wrapper)
    await byTestId(wrapper, 'approval-pin-form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('Demasiadas contraseñas incorrectas. Intenta de nuevo en 14 minutos.')
  })
})
