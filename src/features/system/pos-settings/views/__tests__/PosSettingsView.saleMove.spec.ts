// ODD move-sale T4 Part B item 7 (doc 79 §6, §7.2): «Corregir cortes cerrados hasta N días» in the POS
// settings, with the existing save pattern (the saved manager threshold travels with it) and permission
// (`update:PosSettings`). Empty = no limit (null), 0–3650, 30 by default; one line says the consequence.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import PosSettingsView from '../PosSettingsView.vue'

vi.mock('../../api/posSettings.api', () => ({ posSettingsApi: { get: vi.fn(), put: vi.fn() } }))

const auth = vi.hoisted(() => ({ codes: new Set<string>() }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    currentTenantId: 'tenant-1',
    userCan: (action: string, subject: string) => auth.codes.has(`${action}:${subject}`),
  }),
}))

import { posSettingsApi } from '../../api/posSettings.api'

const api = vi.mocked(posSettingsApi)
const SAVED = {
  manualPriceManagerApprovalPercent: 15,
  stockDeductionMode: 'AT_SALE' as const,
  reservedStockPolicy: 'BLOCK' as const,
  defaultCreditDays: 15,
  defaultCreditLimitCents: null,
  creditOverLimitPolicy: 'WARN' as const,
  creditOverduePolicy: 'OFF' as const,
  creditRemindersEnabled: false,
  creditReminderOffsetsDays: [-3, 0, 7],
  botCancelMode: 'INSTANT' as const,
  botCancelApprovalThresholdCents: null,
  botCancelApprovalReminderHours: 24,
  refundDeductionPolicy: { type: 'NONE' as const, percent: null },
  saleMoveClosedTillCorrectionMaxDays: 30 as number | null,
  updatedAt: '2026-12-05T16:20:11.512Z',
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

const daysField = (wrapper: VueWrapper) => wrapper.get('[data-testid="pos-sale-move-days"] input')
const saveButton = (wrapper: VueWrapper) => wrapper.get('[data-testid="pos-sale-move-save"]')

beforeEach(() => {
  vi.clearAllMocks()
  auth.codes = new Set(['read:PosSettings', 'update:PosSettings'])
  api.get.mockResolvedValue({ ...SAVED })
  api.put.mockImplementation(async (_tenant, body) => ({ ...SAVED, ...body, updatedAt: '2026-12-06T10:00:00.000Z' }))
})
afterEach(() => {
  mounted.splice(0).forEach((wrapper) => wrapper.unmount())
  document.body.innerHTML = ''
})

describe('PosSettingsView · moving sales (B7)', () => {
  it('shows the saved limit, its label, the range and the consequence in one line', async () => {
    const wrapper = mountView()
    await flushPromises()
    const card = wrapper.get('[data-testid="pos-sale-move-rules"]')
    expect(card.text()).toContain('Mover ventas a otra sucursal')
    expect(card.text()).toContain('Corregir cortes cerrados hasta')
    expect(card.text()).toContain('días')
    expect((daysField(wrapper).element as HTMLInputElement).value).toBe('30')
    expect(card.get('[data-testid="pos-sale-move-consequence"]').text()).toBe(
      'Una venta cuyo corte se cerró hace más días ya no se puede mover a otra sucursal; dentro del límite, el dinero sale como corrección después del corte y el corte no cambia.',
    )
    expect(card.text()).toContain('De 0 a 3650 días. Déjalo vacío para no poner límite.')
  })

  it('PUTs the new value with the saved threshold, and nothing else', async () => {
    const wrapper = mountView()
    await flushPromises()
    expect(saveButton(wrapper).attributes('disabled')).toBeDefined()
    await daysField(wrapper).setValue('45')
    await saveButton(wrapper).trigger('click')
    await flushPromises()
    expect(api.put).toHaveBeenCalledWith('tenant-1', { manualPriceManagerApprovalPercent: 15, saleMoveClosedTillCorrectionMaxDays: 45 })
    expect(wrapper.get('[data-testid="pos-sale-move-rules"]').text()).toContain('Guardado')
  })

  it('empty = no limit (null); 0 is a real value', async () => {
    const wrapper = mountView()
    await flushPromises()
    await daysField(wrapper).setValue('')
    // The sentence says what is saved, never the unsaved draft.
    expect(wrapper.get('[data-testid="pos-sale-move-current"]').text()).toBe('Una venta se puede mover hasta 30 días después de cerrar su corte.')
    await saveButton(wrapper).trigger('click')
    await flushPromises()
    expect(api.put).toHaveBeenLastCalledWith('tenant-1', { manualPriceManagerApprovalPercent: 15, saleMoveClosedTillCorrectionMaxDays: null })
    expect(wrapper.get('[data-testid="pos-sale-move-current"]').text()).toBe('Sin límite: una venta de cualquier corte cerrado se puede mover.')
    await daysField(wrapper).setValue('0')
    await saveButton(wrapper).trigger('click')
    await flushPromises()
    expect(api.put).toHaveBeenLastCalledWith('tenant-1', { manualPriceManagerApprovalPercent: 15, saleMoveClosedTillCorrectionMaxDays: 0 })
  })

  it('a saved «no limit» loads as an empty field', async () => {
    api.get.mockResolvedValue({ ...SAVED, saleMoveClosedTillCorrectionMaxDays: null })
    const wrapper = mountView()
    await flushPromises()
    expect((daysField(wrapper).element as HTMLInputElement).value).toBe('')
  })

  it.each(['3651', '-1', '2.5', 'diez'])('blocks «%s» with the error under the field', async (value) => {
    const wrapper = mountView()
    await flushPromises()
    await daysField(wrapper).setValue(value)
    expect(wrapper.get('[data-testid="pos-sale-move-rules"]').text()).toContain('Escribe un número entero de 0 a 3650, o déjalo vacío para no poner límite.')
    expect(saveButton(wrapper).attributes('disabled')).toBeDefined()
    expect(daysField(wrapper).attributes('aria-invalid')).toBe('true')
  })

  it('is read-only without update:PosSettings', async () => {
    auth.codes = new Set(['read:PosSettings'])
    const wrapper = mountView()
    await flushPromises()
    expect(daysField(wrapper).attributes('disabled')).toBeDefined()
    expect(wrapper.find('[data-testid="pos-sale-move-save"]').exists()).toBe(false)
  })

  it('the other cards never send its key (regression)', async () => {
    const wrapper = mountView()
    await flushPromises()
    await wrapper.get('[data-testid="pos-threshold-input"]').setValue('20')
    await wrapper.get('[data-testid="pos-settings-save"]').trigger('click')
    await flushPromises()
    expect(api.put).toHaveBeenCalledWith('tenant-1', { manualPriceManagerApprovalPercent: 20 })
  })
})
