// PosSettingsView — «Punto de venta» under Sistema (handoff 44 §2), gated by read/update:PosSettings.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import PosSettingsView from '../PosSettingsView.vue'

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
  auth.codes = new Set(['read:PosSettings', 'update:PosSettings'])
  api.get.mockResolvedValue({
    manualPriceManagerApprovalPercent: 15,
    stockDeductionMode: 'AT_SALE',
    reservedStockPolicy: 'BLOCK',
    updatedAt: '2026-12-05T16:20:11.512Z',
  })
  api.put.mockImplementation(async (_tenant, body) => ({
    stockDeductionMode: 'AT_SALE' as const,
    reservedStockPolicy: 'BLOCK' as const,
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
      expect(radio(wrapper, 'pos-stock-mode', 'Al vender').attributes('aria-checked')).toBe('true')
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
      await radio(wrapper, 'pos-reserved-policy', 'Permitir con PIN de gerente').trigger('click')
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
      await radio(wrapper, 'pos-stock-mode', 'Al vender').trigger('click')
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
})
