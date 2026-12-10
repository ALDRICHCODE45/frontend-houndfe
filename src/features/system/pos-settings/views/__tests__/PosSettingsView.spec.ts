// PosSettingsView — «Punto de venta» under Sistema (handoff 44 §2), gated by read/update:PosSettings.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { ref } from 'vue'
import PosSettingsView from '../PosSettingsView.vue'

// Live audit H3: below sm the 4-option groups stack 2×2.
const isPhone = ref(false)
vi.mock('@vueuse/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vueuse/core')>()
  return { ...actual, useBreakpoints: () => ({ smaller: () => isPhone }) }
})

vi.mock('../../api/posSettings.api', () => ({ posSettingsApi: { get: vi.fn(), put: vi.fn() } }))

const auth = vi.hoisted(() => ({ codes: new Set<string>(), tenantId: 'tenant-1' }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    get currentTenantId() {
      return auth.tenantId
    },
    userCan: (action: string, subject: string) => auth.codes.has(`${action}:${subject}`),
  }),
}))

import { posSettingsApi } from '../../api/posSettings.api'

const api = vi.mocked(posSettingsApi)
const CREDIT_DEFAULTS = {
  defaultCreditDays: 15,
  defaultCreditLimitCents: null,
  creditOverLimitPolicy: 'WARN' as const,
  creditOverduePolicy: 'OFF' as const,
  creditRemindersEnabled: false,
  creditReminderOffsetsDays: [-3, 0, 7],
}
const CANCEL_DEFAULTS = {
  botCancelMode: 'INSTANT' as const,
  botCancelApprovalThresholdCents: null,
  botCancelApprovalReminderHours: 24,
  refundDeductionPolicy: { type: 'NONE' as const, percent: null },
}
const mounted: VueWrapper[] = []

function mountView() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = mount(PosSettingsView, {
    global: { plugins: [[VueQueryPlugin, { queryClient: client }]] },
    attachTo: document.body.appendChild(document.createElement('div')),
  })
  mounted.push(wrapper)
  return wrapper
}

const field = (wrapper: VueWrapper) => wrapper.get('[data-testid="pos-threshold-input"]')
const saveButton = (wrapper: VueWrapper) => wrapper.get('[data-testid="pos-settings-save"]')

beforeEach(() => {
  vi.clearAllMocks()
  isPhone.value = false
  auth.codes = new Set(['read:PosSettings', 'update:PosSettings'])
  api.get.mockResolvedValue({
    manualPriceManagerApprovalPercent: 15,
    stockDeductionMode: 'AT_SALE',
    reservedStockPolicy: 'BLOCK',
    ...CREDIT_DEFAULTS,
    ...CANCEL_DEFAULTS,
    updatedAt: '2026-12-05T16:20:11.512Z',
  })
  api.put.mockImplementation(async (_tenant, body) => ({
    stockDeductionMode: 'AT_SALE' as const,
    reservedStockPolicy: 'BLOCK' as const,
    ...CREDIT_DEFAULTS,
    ...CANCEL_DEFAULTS,
    ...body,
    updatedAt: '2026-12-06T10:00:00.000Z',
  }))
})

afterEach(() => {
  mounted.splice(0).forEach((wrapper) => wrapper.unmount())
  document.body.innerHTML = ''
})

describe('PosSettingsView', () => {
  it('titles the page and shows the current threshold', async () => {
    const wrapper = mountView()
    await flushPromises()
    expect(wrapper.find('h1').text()).toBe('Punto de venta')
    expect(wrapper.text()).toContain('Pedir gerente si el precio baja más de')
    expect((field(wrapper).element as HTMLInputElement).value).toBe('15')
    expect(api.get).toHaveBeenCalledWith('tenant-1')
  })

  it('PUTs the new percent and keeps Guardar disabled while unchanged', async () => {
    const wrapper = mountView()
    await flushPromises()
    expect(saveButton(wrapper).attributes('disabled')).toBeDefined()
    await field(wrapper).setValue('20')
    expect(saveButton(wrapper).attributes('disabled')).toBeUndefined()
    await saveButton(wrapper).trigger('click')
    await flushPromises()
    expect(api.put).toHaveBeenCalledTimes(1)
    expect(api.put).toHaveBeenCalledWith('tenant-1', { manualPriceManagerApprovalPercent: 20 })
    expect(wrapper.text()).toContain('Guardado')
  })

  it('an empty field sends null (never ask)', async () => {
    const wrapper = mountView()
    await flushPromises()
    await field(wrapper).setValue('')
    await saveButton(wrapper).trigger('click')
    await flushPromises()
    expect(api.put).toHaveBeenCalledWith('tenant-1', { manualPriceManagerApprovalPercent: null })
  })

  it('blocks an out-of-range value with an inline error', async () => {
    const wrapper = mountView()
    await flushPromises()
    await field(wrapper).setValue('100')
    expect(wrapper.text()).toContain('Escribe un número entero de 1 a 99, o déjalo vacío.')
    expect(saveButton(wrapper).attributes('disabled')).toBeDefined()
  })

  // ADMIN-SISTEMA-12: «100» or «15.5» must reach the validation, never be cut to «10»/«15».
  it('never truncates what the person types (no maxlength), so «15.5» shows the error', async () => {
    const wrapper = mountView()
    await flushPromises()
    expect(field(wrapper).attributes('maxlength')).toBeUndefined()
    await field(wrapper).setValue('15.5')
    expect(wrapper.text()).toContain('Escribe un número entero de 1 a 99, o déjalo vacío.')
    expect(saveButton(wrapper).attributes('disabled')).toBeDefined()
  })

  it('shows a save error', async () => {
    api.put.mockRejectedValueOnce(Object.assign(new Error('HTTP 400'), { response: { status: 400, data: {} } }))
    const wrapper = mountView()
    await flushPromises()
    await field(wrapper).setValue('30')
    await saveButton(wrapper).trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('No se pudo guardar')
  })

  it('is read-only without update:PosSettings', async () => {
    auth.codes = new Set(['read:PosSettings'])
    const wrapper = mountView()
    await flushPromises()
    expect(field(wrapper).attributes('disabled')).toBeDefined()
    expect(wrapper.find('[data-testid="pos-settings-save"]').exists()).toBe(false)
  })

  it('without read:PosSettings shows no data and never calls the API', async () => {
    auth.codes = new Set(['update:PosSettings'])
    const wrapper = mountView()
    await flushPromises()
    expect(api.get).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="pos-threshold-input"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('No tienes acceso')
  })

  // reserved-stock T1 (handoff 70 §2): «Cuándo se descuenta el inventario» and «Stock apartado».
  describe('stock rules', () => {
    const radio = (wrapper: VueWrapper, group: string, label: string) =>
      wrapper.get(`[data-testid="${group}"]`).findAll('[role="radio"]').find((node) => node.text() === label)!
    const stockSave = (wrapper: VueWrapper) => wrapper.get('[data-testid="pos-stock-save"]')

    it('shows both choices as radio groups with the saved values and plain explanations, no checkboxes', async () => {
      const wrapper = mountView()
      await flushPromises()
      expect(wrapper.text()).toContain('Cuándo se descuenta el inventario')
      expect(wrapper.text()).toContain('Stock apartado')
      expect(radio(wrapper, 'pos-stock-mode', 'Al cobrar').attributes('aria-checked')).toBe('true')
      expect(radio(wrapper, 'pos-stock-mode', 'Al entregar').attributes('aria-checked')).toBe('false')
      expect(radio(wrapper, 'pos-reserved-policy', 'Bloquear').attributes('aria-checked')).toBe('true')
      expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false)
      expect(wrapper.get('[data-testid="pos-stock-mode-help"]').text()).toContain('al cobrar')
      expect(stockSave(wrapper).attributes('disabled')).toBeDefined()
    })

    it('PUTs the chosen mode and policy with the saved threshold', async () => {
      const wrapper = mountView()
      await flushPromises()
      await radio(wrapper, 'pos-stock-mode', 'Al entregar').trigger('click')
      expect(wrapper.get('[data-testid="pos-stock-mode-help"]').text()).toContain('aparta')
      await radio(wrapper, 'pos-reserved-policy', 'Permitir con PIN').trigger('click')
      await stockSave(wrapper).trigger('click')
      await flushPromises()
      expect(api.put).toHaveBeenCalledWith('tenant-1', {
        manualPriceManagerApprovalPercent: 15,
        stockDeductionMode: 'AT_DELIVERY',
        reservedStockPolicy: 'ALLOW_WITH_PIN',
      })
      expect(wrapper.get('[data-testid="pos-stock-rules"]').text()).toContain('Guardado')
    })

    it('is reversible: going back to the saved value disables Guardar', async () => {
      const wrapper = mountView()
      await flushPromises()
      await radio(wrapper, 'pos-stock-mode', 'Al entregar').trigger('click')
      expect(stockSave(wrapper).attributes('disabled')).toBeUndefined()
      await radio(wrapper, 'pos-stock-mode', 'Al cobrar').trigger('click')
      expect(stockSave(wrapper).attributes('disabled')).toBeDefined()
    })

    it('is read-only without update:PosSettings', async () => {
      auth.codes = new Set(['read:PosSettings'])
      const wrapper = mountView()
      await flushPromises()
      expect(radio(wrapper, 'pos-stock-mode', 'Al entregar').attributes('disabled')).toBeDefined()
      expect(wrapper.find('[data-testid="pos-stock-save"]').exists()).toBe(false)
    })
  })

  // customer-credit T1 (handoff 72 §2): «Crédito a clientes».
  describe('customer credit', () => {
    const card = (wrapper: VueWrapper) => wrapper.get('[data-testid="pos-credit-rules"]')
    const radio = (wrapper: VueWrapper, group: string, label: string) =>
      wrapper.get(`[data-testid="${group}"]`).findAll('[role="radio"]').find((node) => node.text() === label)!
    const creditSave = (wrapper: VueWrapper) => wrapper.get('[data-testid="pos-credit-save"]')
    const input = (wrapper: VueWrapper, id: string) => wrapper.get(`[data-testid="${id}"]`)

    it('shows the suggested texts with the saved values, the WhatsApp note and no checkboxes', async () => {
      const wrapper = mountView()
      await flushPromises()
      const text = card(wrapper).text()
      expect(text).toContain('Crédito a clientes')
      expect(text).toContain('Plazo de crédito (días)')
      expect(text).toContain('Límite de crédito por defecto (vacío = sin límite)')
      expect(text).toContain('Si se pasa del límite')
      expect(text).toContain('Si tiene deuda vencida')
      expect(text).toContain('Recordar la deuda al cliente por WhatsApp')
      expect(text).toContain('Requiere la plantilla de WhatsApp aprobada')
      expect(text).toContain('Días del recordatorio (antes del vencimiento con signo menos)')
      expect((input(wrapper, 'pos-credit-days').element as HTMLInputElement).value).toBe('15')
      expect((input(wrapper, 'pos-credit-limit').element as HTMLInputElement).value).toBe('')
      expect((input(wrapper, 'pos-credit-offsets').element as HTMLInputElement).value).toBe('-3, 0, 7')
      expect(radio(wrapper, 'pos-credit-over-limit', 'Avisar').attributes('aria-checked')).toBe('true')
      expect(radio(wrapper, 'pos-credit-overdue', 'No revisar').attributes('aria-checked')).toBe('true')
      expect(input(wrapper, 'pos-credit-reminders').attributes('aria-checked')).toBe('false')
      expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false)
      expect(creditSave(wrapper).attributes('disabled')).toBeDefined()
    })

    it('PUTs the six credit fields with the saved threshold (no stock keys, never a null policy)', async () => {
      const wrapper = mountView()
      await flushPromises()
      await input(wrapper, 'pos-credit-days').setValue('30')
      await input(wrapper, 'pos-credit-limit').setValue('1000')
      await radio(wrapper, 'pos-credit-over-limit', 'Pedir PIN').trigger('click')
      await radio(wrapper, 'pos-credit-overdue', 'Bloquear').trigger('click')
      await input(wrapper, 'pos-credit-reminders').trigger('click')
      await input(wrapper, 'pos-credit-offsets').setValue('7, -5')
      await creditSave(wrapper).trigger('click')
      await flushPromises()
      expect(api.put).toHaveBeenCalledTimes(1)
      expect(api.put).toHaveBeenCalledWith('tenant-1', {
        manualPriceManagerApprovalPercent: 15,
        defaultCreditDays: 30,
        defaultCreditLimitCents: 100000,
        creditOverLimitPolicy: 'ALLOW_WITH_PIN',
        creditOverduePolicy: 'BLOCK',
        creditRemindersEnabled: true,
        creditReminderOffsetsDays: [-5, 7],
      })
      expect(card(wrapper).text()).toContain('Guardado')
    })

    it('an empty limit sends null (no limit)', async () => {
      api.get.mockResolvedValueOnce({
        manualPriceManagerApprovalPercent: null,
        stockDeductionMode: 'AT_SALE',
        reservedStockPolicy: 'BLOCK',
        ...CREDIT_DEFAULTS,
        ...CANCEL_DEFAULTS,
        defaultCreditLimitCents: 50000,
        updatedAt: null,
      })
      const wrapper = mountView()
      await flushPromises()
      expect((input(wrapper, 'pos-credit-limit').element as HTMLInputElement).value).toBe('500.00')
      await input(wrapper, 'pos-credit-limit').setValue('')
      await creditSave(wrapper).trigger('click')
      await flushPromises()
      expect(api.put.mock.calls[0]![1]).toMatchObject({ manualPriceManagerApprovalPercent: null, defaultCreditLimitCents: null })
    })

    it('blocks invalid days or reminder days with an inline error', async () => {
      const wrapper = mountView()
      await flushPromises()
      await input(wrapper, 'pos-credit-days').setValue('0')
      expect(card(wrapper).text()).toContain('Escribe un número entero de días de 1 a 365.')
      expect(creditSave(wrapper).attributes('disabled')).toBeDefined()
      await input(wrapper, 'pos-credit-days').setValue('20')
      // Live audit L4: the reminder days are editable only with reminders on.
      await input(wrapper, 'pos-credit-reminders').trigger('click')
      await input(wrapper, 'pos-credit-offsets').setValue('1, 1')
      expect(card(wrapper).text()).toContain('Hasta 5 días distintos')
      expect(creditSave(wrapper).attributes('disabled')).toBeDefined()
    })

    it('is reversible: going back to the saved values disables Guardar', async () => {
      const wrapper = mountView()
      await flushPromises()
      await radio(wrapper, 'pos-credit-over-limit', 'Bloquear').trigger('click')
      expect(creditSave(wrapper).attributes('disabled')).toBeUndefined()
      await radio(wrapper, 'pos-credit-over-limit', 'Avisar').trigger('click')
      expect(creditSave(wrapper).attributes('disabled')).toBeDefined()
    })

    it('explains the chosen policy and who can authorize with a PIN', async () => {
      const wrapper = mountView()
      await flushPromises()
      await radio(wrapper, 'pos-credit-over-limit', 'Pedir PIN').trigger('click')
      expect(card(wrapper).text()).toContain('«Autorizar ventas a crédito sobre el límite o con deuda vencida»')
    })

    it('is read-only without update:PosSettings', async () => {
      auth.codes = new Set(['read:PosSettings'])
      const wrapper = mountView()
      await flushPromises()
      expect(input(wrapper, 'pos-credit-days').attributes('disabled')).toBeDefined()
      expect(radio(wrapper, 'pos-credit-overdue', 'Bloquear').attributes('disabled')).toBeDefined()
      expect(wrapper.find('[data-testid="pos-credit-save"]').exists()).toBe(false)
    })
  })

  // bot-cancellations T2 (handoff 74 §2): «Cancelaciones y reembolsos».
  describe('cancellations and refunds', () => {
    const card = (wrapper: VueWrapper) => wrapper.get('[data-testid="pos-cancel-rules"]')
    const radio = (wrapper: VueWrapper, group: string, label: string) =>
      wrapper.get(`[data-testid="${group}"]`).findAll('[role="radio"]').find((node) => node.text() === label)!
    const cancelSave = (wrapper: VueWrapper) => wrapper.get('[data-testid="pos-cancel-save"]')
    const input = (wrapper: VueWrapper, id: string) => wrapper.get(`[data-testid="${id}"]`)
    const mountWith = async (overrides: Record<string, unknown>) => {
      api.get.mockResolvedValueOnce({
        manualPriceManagerApprovalPercent: 15,
        stockDeductionMode: 'AT_SALE',
        reservedStockPolicy: 'BLOCK',
        ...CREDIT_DEFAULTS,
        ...CANCEL_DEFAULTS,
        ...overrides,
        updatedAt: null,
      } as never)
      const wrapper = mountView()
      await flushPromises()
      return wrapper
    }

    it('shows the owner wording with the saved values, the WhatsApp scope and no checkboxes', async () => {
      const wrapper = mountView()
      await flushPromises()
      const text = card(wrapper).text()
      expect(text).toContain('Cancelaciones y reembolsos')
      expect(text).toContain('WhatsApp')
      expect(radio(wrapper, 'pos-cancel-mode', 'Cancelar al momento').attributes('aria-checked')).toBe('true')
      expect(radio(wrapper, 'pos-cancel-mode', 'Pedir aprobación desde un monto').attributes('aria-checked')).toBe('false')
      expect(radio(wrapper, 'pos-cancel-mode', 'Pedir siempre aprobación').attributes('aria-checked')).toBe('false')
      expect(radio(wrapper, 'pos-cancel-deduction', 'No descontar').attributes('aria-checked')).toBe('true')
      expect(text).toContain('Descontar el envío pagado')
      expect(text).toContain('Descontar un porcentaje')
      expect(text).toContain('Recordar al equipo cada')
      expect(text).toContain('horas mientras siga pendiente')
      // Owner S4: the expected deduction applies to every cancellation and can be edited with a reason.
      expect(input(wrapper, 'pos-cancel-deduction-note').text()).toContain('POS')
      expect(input(wrapper, 'pos-cancel-deduction-note').text()).toContain('motivo')
      expect(wrapper.find('[data-testid="pos-cancel-threshold"]').exists()).toBe(false)
      expect(wrapper.find('[data-testid="pos-cancel-percent"]').exists()).toBe(false)
      expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false)
      expect(cancelSave(wrapper).attributes('disabled')).toBeDefined()
    })

    it('PUTs only the changed keys with the saved manager threshold', async () => {
      const wrapper = mountView()
      await flushPromises()
      await radio(wrapper, 'pos-cancel-mode', 'Pedir siempre aprobación').trigger('click')
      await cancelSave(wrapper).trigger('click')
      await flushPromises()
      expect(api.put).toHaveBeenCalledTimes(1)
      expect(api.put).toHaveBeenCalledWith('tenant-1', {
        manualPriceManagerApprovalPercent: 15,
        botCancelMode: 'ALWAYS_APPROVAL',
      })
      expect(card(wrapper).text()).toContain('Guardado')
    })

    it('shows the threshold only with «desde un monto», requires it and sends it in cents', async () => {
      const wrapper = mountView()
      await flushPromises()
      await radio(wrapper, 'pos-cancel-mode', 'Pedir aprobación desde un monto').trigger('click')
      expect(card(wrapper).text()).toContain('Monto pagado desde el que se pide aprobación')
      // Live check (Norte) #4: no error before the field is touched or a save is tried.
      expect(card(wrapper).text()).not.toContain('Escribe el monto pagado desde el que se pide aprobación.')
      await cancelSave(wrapper).trigger('click')
      await flushPromises()
      expect(api.put).not.toHaveBeenCalled()
      expect(card(wrapper).text()).toContain('Escribe el monto pagado desde el que se pide aprobación.')
      await input(wrapper, 'pos-cancel-threshold').setValue('1500')
      expect(card(wrapper).text()).not.toContain('Escribe el monto pagado desde el que se pide aprobación.')
      await input(wrapper, 'pos-cancel-reminder-hours').setValue('12')
      await cancelSave(wrapper).trigger('click')
      await flushPromises()
      expect(api.put).toHaveBeenCalledWith('tenant-1', {
        manualPriceManagerApprovalPercent: 15,
        botCancelMode: 'APPROVAL_ABOVE_THRESHOLD',
        botCancelApprovalThresholdCents: 150000,
        botCancelApprovalReminderHours: 12,
      })
    })

    it('blocks reminder hours outside 1–168', async () => {
      const wrapper = await mountWith({ botCancelMode: 'ALWAYS_APPROVAL' })
      await input(wrapper, 'pos-cancel-reminder-hours').setValue('169')
      expect(card(wrapper).text()).toContain('Escribe un número entero de horas de 1 a 168.')
      await cancelSave(wrapper).trigger('click')
      await flushPromises()
      expect(api.put).not.toHaveBeenCalled()
    })

    it('an empty percent field left without typing shows its error once left', async () => {
      const wrapper = mountView()
      await flushPromises()
      await radio(wrapper, 'pos-cancel-deduction', 'Descontar un porcentaje').trigger('click')
      await input(wrapper, 'pos-cancel-percent').trigger('focusout') // what a blur fires, bubbling
      expect(card(wrapper).text()).toContain('Escribe un porcentaje de 0.01 a 100')
    })

    it('dims the reminder hours with a reason while cancelling at once', async () => {
      const wrapper = mountView()
      await flushPromises()
      expect(input(wrapper, 'pos-cancel-reminder-hours').attributes('disabled')).toBeDefined()
      expect(input(wrapper, 'pos-cancel-reminder-off').text()).toContain('aprobación')
      await radio(wrapper, 'pos-cancel-mode', 'Pedir siempre aprobación').trigger('click')
      expect(input(wrapper, 'pos-cancel-reminder-hours').attributes('disabled')).toBeUndefined()
    })

    it('asks the percent only with «Descontar un porcentaje» and validates 0.01–100', async () => {
      const wrapper = mountView()
      await flushPromises()
      await radio(wrapper, 'pos-cancel-deduction', 'Descontar un porcentaje').trigger('click')
      // Live check (Norte) #4: the empty percent says nothing until it is touched or a save is tried.
      expect(card(wrapper).text()).not.toContain('Escribe un porcentaje de 0.01 a 100')
      await input(wrapper, 'pos-cancel-percent').setValue('101')
      expect(card(wrapper).text()).toContain('Escribe un porcentaje de 0.01 a 100')
      await cancelSave(wrapper).trigger('click')
      await flushPromises()
      expect(api.put).not.toHaveBeenCalled()
      await input(wrapper, 'pos-cancel-percent').setValue('10')
      await cancelSave(wrapper).trigger('click')
      await flushPromises()
      expect(api.put).toHaveBeenCalledWith('tenant-1', {
        manualPriceManagerApprovalPercent: 15,
        refundDeductionPolicy: { type: 'PERCENT', percent: 10 },
      })
    })

    it('loads a saved threshold and percent, and going back to them disables Guardar', async () => {
      const wrapper = await mountWith({
        botCancelMode: 'APPROVAL_ABOVE_THRESHOLD',
        botCancelApprovalThresholdCents: 50000,
        refundDeductionPolicy: { type: 'PERCENT', percent: 12.5 },
      })
      expect((input(wrapper, 'pos-cancel-threshold').element as HTMLInputElement).value).toBe('500.00')
      expect((input(wrapper, 'pos-cancel-percent').element as HTMLInputElement).value).toBe('12.5')
      await radio(wrapper, 'pos-cancel-deduction', 'Descontar el envío pagado').trigger('click')
      expect(cancelSave(wrapper).attributes('disabled')).toBeUndefined()
      await radio(wrapper, 'pos-cancel-deduction', 'Descontar un porcentaje').trigger('click')
      expect(cancelSave(wrapper).attributes('disabled')).toBeDefined()
    })

    it('maps a 400 to Spanish', async () => {
      api.put.mockRejectedValueOnce({
        response: { status: 400, data: { statusCode: 400, message: 'botCancelApprovalThresholdCents is required' } },
      })
      const wrapper = await mountWith({ botCancelApprovalThresholdCents: 50000 })
      await radio(wrapper, 'pos-cancel-mode', 'Pedir aprobación desde un monto').trigger('click')
      await cancelSave(wrapper).trigger('click')
      await flushPromises()
      expect(card(wrapper).text()).toContain('Escribe el monto pagado desde el que se pide aprobación.')
      expect(card(wrapper).text()).not.toContain('Guardado')
    })

    // T8 / F7 (Log L3): 400 {error: VALIDATION, fields: {<field>: <code>}} shows under each field.
    it('shows a structured 400 under each field until it is edited', async () => {
      api.put.mockRejectedValueOnce({
        response: {
          status: 400,
          data: { error: 'VALIDATION', fields: { botCancelApprovalReminderHours: 'REMINDER_HOURS_OUT_OF_RANGE', refundDeductionPolicy: 'PERCENT_OUT_OF_RANGE' } },
        },
      })
      const wrapper = await mountWith({ botCancelMode: 'ALWAYS_APPROVAL', refundDeductionPolicy: { type: 'PERCENT', percent: 10 } })
      await input(wrapper, 'pos-cancel-reminder-hours').setValue('48')
      await cancelSave(wrapper).trigger('click')
      await flushPromises()
      expect(card(wrapper).text()).toContain('Escribe un número entero de horas de 1 a 168.')
      expect(card(wrapper).text()).toContain('Escribe un porcentaje de 0.01 a 100, con hasta dos decimales.')
      expect(card(wrapper).text()).toContain('Revisa los campos marcados.')
      expect(input(wrapper, 'pos-cancel-percent').attributes('aria-invalid')).toBe('true')

      await input(wrapper, 'pos-cancel-percent').setValue('12')
      expect(card(wrapper).text()).not.toContain('Escribe un porcentaje de 0.01 a 100, con hasta dos decimales.')
    })

    // T9 (doc 74 «Diferencias (T2)» #1): the exact T2 body, percent key `refundDeductionPolicy.percent`.
    it('shows the exact T2 400 (root fields) under the percent input', async () => {
      api.put.mockRejectedValueOnce({
        response: {
          status: 400,
          data: { statusCode: 400, error: 'VALIDATION', message: 'VALIDATION', fields: { 'refundDeductionPolicy.percent': 'PERCENT_OUT_OF_RANGE' } },
        },
      })
      const wrapper = await mountWith({ refundDeductionPolicy: { type: 'PERCENT', percent: 10 } })
      await input(wrapper, 'pos-cancel-percent').setValue('12')
      await cancelSave(wrapper).trigger('click')
      await flushPromises()
      expect(card(wrapper).text()).toContain('Escribe un porcentaje de 0.01 a 100, con hasta dos decimales.')
      expect(input(wrapper, 'pos-cancel-percent').attributes('aria-invalid')).toBe('true')
      expect(card(wrapper).text()).toContain('Revisa los campos marcados.')
    })

    it('says an INVALID mode on the save line', async () => {
      api.put.mockRejectedValueOnce({
        response: { status: 400, data: { statusCode: 400, error: 'VALIDATION', message: 'VALIDATION', fields: { botCancelMode: 'INVALID' } } },
      })
      const wrapper = await mountWith({})
      await radio(wrapper, 'pos-cancel-mode', 'Pedir siempre aprobación').trigger('click')
      await cancelSave(wrapper).trigger('click')
      await flushPromises()
      expect(card(wrapper).text()).toContain('Elige una opción válida para las cancelaciones por WhatsApp.')
    })

    it('saving it keeps an unsaved edit in another card, and the other cards never send its keys', async () => {
      const wrapper = mountView()
      await flushPromises()
      await input(wrapper, 'pos-credit-days').setValue('30')
      await radio(wrapper, 'pos-cancel-deduction', 'Descontar el envío pagado').trigger('click')
      await cancelSave(wrapper).trigger('click')
      await flushPromises()
      expect((input(wrapper, 'pos-credit-days').element as HTMLInputElement).value).toBe('30')
      await wrapper.get('[data-testid="pos-credit-save"]').trigger('click')
      await flushPromises()
      expect(Object.keys(api.put.mock.calls[1]![1]).some((key) => key.startsWith('botCancel') || key === 'refundDeductionPolicy')).toBe(false)
    })

    it('is read-only without update:PosSettings', async () => {
      auth.codes = new Set(['read:PosSettings'])
      const wrapper = await mountWith({ botCancelMode: 'APPROVAL_ABOVE_THRESHOLD', botCancelApprovalThresholdCents: 50000 })
      expect(radio(wrapper, 'pos-cancel-mode', 'Pedir siempre aprobación').attributes('disabled')).toBeDefined()
      expect(radio(wrapper, 'pos-cancel-deduction', 'No descontar').attributes('disabled')).toBeDefined()
      expect(input(wrapper, 'pos-cancel-threshold').attributes('disabled')).toBeDefined()
      expect(input(wrapper, 'pos-cancel-reminder-hours').attributes('disabled')).toBeDefined()
      expect(wrapper.find('[data-testid="pos-cancel-save"]').exists()).toBe(false)
      expect(card(wrapper).text()).toContain('Solo lectura')
    })
  })

  // Live audit H3, L4, M6: readable choices on a phone, one PIN label, the note under both groups, the
  // reminder days off while reminders are off, 44px «Guardar».
  describe('live audit', () => {
    const group = (wrapper: VueWrapper, id: string) => wrapper.get(`[data-testid="${id}"]`)
    const labels = (wrapper: VueWrapper, id: string) => group(wrapper, id).findAll('[role="radio"]').map((n) => n.text())

    it('uses short labels: «Permitir con PIN» and «Pedir PIN» in both credit groups, «de gerente» in the help', async () => {
      const wrapper = mountView()
      await flushPromises()
      expect(labels(wrapper, 'pos-reserved-policy')).toEqual(['Bloquear', 'Permitir con PIN'])
      expect(labels(wrapper, 'pos-credit-over-limit')).toEqual(['Permitir', 'Avisar', 'Pedir PIN', 'Bloquear'])
      expect(labels(wrapper, 'pos-credit-overdue')).toEqual(['No revisar', 'Avisar', 'Pedir PIN', 'Bloquear'])
      await group(wrapper, 'pos-reserved-policy').findAll('[role="radio"]')[1]!.trigger('click')
      expect(wrapper.get('[data-testid="pos-reserved-policy-help"]').text()).toContain('gerente')
    })

    it('stacks the 4-option credit groups 2×2 below sm, one row on wider screens', async () => {
      const wide = mountView()
      await flushPromises()
      expect(group(wide, 'pos-credit-over-limit').attributes('style')).toContain('--hf-segments: 4')
      isPhone.value = true
      const phone = mountView()
      await flushPromises()
      expect(group(phone, 'pos-credit-over-limit').attributes('style')).toContain('--hf-segments: 2')
      expect(group(phone, 'pos-credit-overdue').attributes('style')).toContain('--hf-segments: 2')
    })

    it('puts the approver note under both credit groups (after the overdue group)', async () => {
      const wrapper = mountView()
      await flushPromises()
      await wrapper.get('[data-testid="pos-credit-over-limit"]').findAll('[role="radio"]')[2]!.trigger('click')
      const card = wrapper.get('[data-testid="pos-credit-rules"]').html()
      const note = card.indexOf('data-testid="pos-credit-pin-note"')
      expect(note).toBeGreaterThan(card.indexOf('data-testid="pos-credit-overdue-help"'))
    })

    it('dims the reminder days with a reason while reminders are off', async () => {
      const wrapper = mountView()
      await flushPromises()
      const offsets = wrapper.get('[data-testid="pos-credit-offsets"]')
      expect(offsets.attributes('disabled')).toBeDefined()
      expect(wrapper.get('[data-testid="pos-credit-offsets-off"]').text()).toBe('Enciende el recordatorio para elegir los días.')
      await wrapper.get('[data-testid="pos-credit-reminders"]').trigger('click')
      expect(wrapper.get('[data-testid="pos-credit-offsets"]').attributes('disabled')).toBeUndefined()
    })

    it('«Guardar» of each card is a 44px control', async () => {
      const wrapper = mountView()
      await flushPromises()
      for (const id of ['pos-settings-save', 'pos-stock-save', 'pos-credit-save', 'pos-cancel-save']) {
        expect(wrapper.get(`[data-testid="${id}"]`).classes()).toContain('min-h-11')
      }
    })
  })
})
