// T5 (S4, S9, S10; risk 1): «Generar guía» dialog against the real purchase composable. Only the
// HTTP layer, the provider/origin reads and the key generator are mocked.
import { AxiosError, AxiosHeaders } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { computed, reactive, ref } from 'vue'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { mountWithUApp as mountInUApp } from '@/test/mountWithUApp'
import LabelPurchaseDialog from '../LabelPurchaseDialog.vue'

const api = vi.hoisted(() => ({ purchase: vi.fn(), getLabel: vi.fn(), getInsurancePolicy: vi.fn(), reconcile: vi.fn() }))
vi.mock('../../api/shipments.api', () => ({ shipmentsApi: api }))
vi.mock('@/features/auth/composables/useSafeTenantId', () => ({ useSafeTenantId: () => computed(() => 'tenant-1') }))
let keySeq = 0
vi.mock('@/features/POS/sales/utils/idempotency.utils', () => ({ newIdempotencyKey: () => `key-${++keySeq}` }))
vi.mock('@nuxt/ui/composables/useToast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@nuxt/ui/composables/useToast')>()),
  useToast: () => ({ add: vi.fn() }),
}))

const providers = ref([
  { provider: 'ENVIOS_PERROS', status: 'connected', labelFormats: { purchase: ['thermal_4x6', 'letter'], reprint: 'any' } },
  { provider: 'SKYDROPX', status: 'connected', labelFormats: { purchase: ['thermal_4x6', 'letter'], reprint: 'purchased_only' } },
])
vi.mock('@/features/shipping/shipping-providers/composables/useShippingProviders', () => ({
  useShippingProviders: () => ({ query: { data: computed(() => ({ providers: providers.value, warnings: [] })), isLoading: computed(() => false) } }),
}))
const origin = ref<Record<string, unknown> | null>({ defaultSatProductCode: '10121800', defaultSatUnitCode: 'H87', defaultSkydropxPackageType: '4G' })
vi.mock('@/features/shipping/shipping-settings/composables/useShippingOrigin', () => ({
  useShippingOrigin: () => ({ query: { data: computed(() => ({ configured: true, origin: origin.value })) } }),
}))
const perms = vi.hoisted(() => ({ editCustomer: true, editOrigin: true }))
vi.mock('@/features/shipping/pos-order/composables/usePosOrderPermissions', async () => {
  const { computed } = await import('vue')
  return {
    usePosOrderPermissions: () => ({
      canUseOrders: computed(() => true),
      canAdjustCharge: computed(() => false),
      canReadShipment: computed(() => true),
      canEditCustomerAddress: computed(() => perms.editCustomer),
      canEditShippingOrigin: computed(() => perms.editOrigin),
      canCreateShipment: computed(() => true),
      canManageShipment: computed(() => false),
    }),
  }
})
const commodities = vi.hoisted(() => vi.fn())
// T9: the Carta Porte catalogs (handoff 37 §10). Unavailable by default, so the older tests keep the
// free-text fallback; the picker tests resolve them.
const catalogs = vi.hoisted(() => ({ getCartaPorteProductCodes: vi.fn(), getCartaPortePackagings: vi.fn(), getCartaPorteUnitCodes: vi.fn() }))
vi.mock('@/features/shipping/shipping-providers/api/shippingProviders.api', () => ({
  shippingProvidersApi: { getInsuranceCommodities: commodities, ...catalogs },
}))
const catalogUnavailable = () => ({
  response: { status: 503, data: { statusCode: 503, code: 'CARTA_PORTE_CATALOG_UNAVAILABLE', details: { provider: 'SKYDROPX', reason: 'PROVIDER_NOT_CONNECTED' } } },
})

function httpError(status: number | null, data?: unknown): AxiosError {
  const error = new AxiosError('fail', status === null ? 'ERR_NETWORK' : 'ERR_BAD_RESPONSE')
  if (status !== null) error.response = { status, data, statusText: '', headers: {}, config: { headers: new AxiosHeaders() } }
  return error
}

function order(overrides: Record<string, unknown> = {}, shipping: Record<string, unknown> = {}) {
  return {
    deliveryMethod: 'CARRIER',
    pickupBy: null,
    shippingAddressId: 'addr-1',
    contact: null,
    pickupLocation: null,
    shipping: {
      quoteId: 'q-1', quoteExpiresAt: null, selectedOptionId: 'opt_1', provider: 'ENVIOS_PERROS', carrier: 'Estafeta', service: 'Terrestre',
      etaDays: 3, costCents: 17680, creditCents: 12000, insuranceCostCents: null, insuranceChargedToCustomer: null,
      computedChargeCents: 5680, chargeCents: 5680, adjustments: [], ...shipping,
    },
    shipments: [],
    actions: ['buy_label'],
    ...overrides,
  }
}

function sale(o: unknown = order()) {
  return { id: 'sale-1', status: 'CONFIRMED', deliveryStatus: 'PENDING', debtCents: 0, totalCents: 210280, folio: 'A-1', order: o }
}

const bought = { id: 'shp-1', status: 'PURCHASED', provider: 'ENVIOS_PERROS', carrier: 'Estafeta', service: 'Terrestre', trackingNumber: '0010000000112720015435', labelFormat: 'thermal_4x6', insurance: null }

// Every dialog is unmounted before the DOM is cleared. Wiping `document.body` under a live instance
// left it mounted on detached nodes: the next shared-ref write (e.g. `origin` in beforeEach) re-rendered
// it and Vue crashed removing a fragment («Cannot read properties of null (reading 'nextSibling')»).
const mounted: Array<ReturnType<typeof mountInUApp>> = []
const mountWithUApp: typeof mountInUApp = (component, options) => {
  const wrapper = mountInUApp(component, options)
  mounted.push(wrapper)
  return wrapper
}
function resetDom() {
  for (const wrapper of mounted.splice(0)) wrapper.vm.$.appContext.app.unmount()
  document.body.innerHTML = ''
}

function makeRouter(): Router {
  const page = { template: '<div />' }
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: page },
      { path: '/pos/customers/:id', name: 'pos-customer-detail', component: page },
      { path: '/sistema/envios', name: 'sistema-shipping', component: page },
    ],
  })
}

function mountDialog(props: Record<string, unknown> = {}, router?: Router) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return mountWithUApp(LabelPurchaseDialog, {
    props: { open: true, sale: sale(), ...props },
    attachTo: document.body,
    global: { plugins: router ? [[VueQueryPlugin, { queryClient }], router] : [[VueQueryPlugin, { queryClient }]] },
  })
}

const q = <T extends Element = HTMLElement>(testId: string) => document.body.querySelector<T>(`[data-testid="${testId}"]`) as unknown as T
const text = () => document.body.textContent ?? ''
async function click(testId: string) {
  q<HTMLButtonElement>(testId).click()
  await flushPromises()
}
async function type(testId: string, value: string) {
  const input = q<HTMLInputElement>(testId)
  input.value = value
  input.dispatchEvent(new Event('input'))
  await flushPromises()
}

afterEach(resetDom)

beforeEach(() => {
  vi.clearAllMocks()
  keySeq = 0
  localStorage.clear()
  resetDom()
  origin.value = { defaultSatProductCode: '10121800', defaultSatUnitCode: 'H87', defaultSkydropxPackageType: '4G' }
  perms.editCustomer = true
  perms.editOrigin = true
  catalogs.getCartaPorteProductCodes.mockRejectedValue(catalogUnavailable())
  catalogs.getCartaPortePackagings.mockRejectedValue(catalogUnavailable())
  catalogs.getCartaPorteUnitCodes.mockResolvedValue({ items: [{ code: 'H87', name: 'Pieza' }, { code: 'XBX', name: 'Caja' }], source: 'SAT' })
})

describe('LabelPurchaseDialog — form', () => {
  it('names the rate, offers the provider formats and prefills Carta Porte from the origin defaults', async () => {
    mountDialog()
    await flushPromises()
    expect(text()).toContain('Generar guía')
    expect(text()).toContain('Estafeta Terrestre · Envíos Perros · cotizada en $176.80')
    expect(q('label-format-thermal_4x6').getAttribute('aria-checked')).toBe('true')
    expect(q('label-format-letter')).toBeTruthy()
    expect(q<HTMLInputElement>('carta-porte-product').value).toBe('10121800')
    // T9: the unit code is a picker (static SAT list), never free text.
    expect(q('carta-porte-unit-picker').textContent).toContain('H87 · Pieza')
    // Package type is a Skydropx field only.
    expect(q('carta-porte-package')).toBeNull()
    // Not insured: no commodity.
    expect(q('insurance-commodity-search')).toBeNull()
    expect(text()).toContain('Se cobra del saldo de Envíos Perros')
  })

  it('remembers the last format per branch and preselects it next time', async () => {
    api.purchase.mockResolvedValue({ httpStatus: 201, shipment: bought })
    mountDialog()
    await flushPromises()
    await click('label-format-letter')
    await click('label-purchase-confirm')
    expect(api.purchase.mock.calls[0]![1]).toMatchObject({ labelFormat: 'letter' })
    expect(localStorage.getItem('hf:pos-orders:label-format:tenant-1')).toBe('letter')
    resetDom()

    mountDialog()
    await flushPromises()
    expect(q('label-format-letter').getAttribute('aria-checked')).toBe('true')
  })

  it('Skydropx asks for the package type (prefilled) and sends the Carta Porte codes', async () => {
    api.purchase.mockResolvedValue({ httpStatus: 201, shipment: { ...bought, provider: 'SKYDROPX' } })
    mountDialog({ sale: sale(order({}, { provider: 'SKYDROPX', carrier: 'FedEx', service: 'Express' })) })
    await flushPromises()
    expect(q<HTMLInputElement>('carta-porte-package').value).toBe('4G')
    await click('label-purchase-confirm')
    expect(api.purchase).toHaveBeenCalledWith(
      'sale-1',
      { labelFormat: 'thermal_4x6', cartaPorte: { satProductCode: '10121800', satUnitCode: 'H87', packageType: '4G' } },
      'key-1',
    )
  })

  // T9 (S9; handoff 37 §10): searchable pickers instead of free-text SAT codes.
  it('Skydropx with the catalogs: product code, packaging and unit are pickers, prefilled and sent as codes', async () => {
    catalogs.getCartaPorteProductCodes.mockResolvedValue({ items: [{ code: '10121800', description: 'Alimento para perros y gatos' }], source: 'SKYDROPX' })
    catalogs.getCartaPortePackagings.mockResolvedValue({ items: [{ code: '4G', name: 'Caja de cartón' }], source: 'SKYDROPX' })
    api.purchase.mockResolvedValue({ httpStatus: 201, shipment: { ...bought, provider: 'SKYDROPX' } })
    mountDialog({ sale: sale(order({}, { provider: 'SKYDROPX', carrier: 'FedEx', service: 'Express' })) })
    await flushPromises()
    expect(q('carta-porte-product')).toBeNull()
    expect(q('carta-porte-package')).toBeNull()
    expect(q('carta-porte-unit')).toBeNull()
    expect(q('carta-porte-product-picker').textContent).toContain('10121800 · Alimento para perros y gatos')
    expect(q('carta-porte-package-picker').textContent).toContain('4G · Caja de cartón')
    expect(q('carta-porte-unit-picker').textContent).toContain('H87 · Pieza')
    await click('label-purchase-confirm')
    expect(api.purchase).toHaveBeenCalledWith(
      'sale-1',
      { labelFormat: 'thermal_4x6', cartaPorte: { satProductCode: '10121800', satUnitCode: 'H87', packageType: '4G' } },
      'key-1',
    )
  })

  it('catalog unavailable (503): free-text inputs with a notice, validation unchanged', async () => {
    mountDialog({ sale: sale(order({}, { provider: 'SKYDROPX', carrier: 'FedEx', service: 'Express' })) })
    await flushPromises()
    expect(q<HTMLInputElement>('carta-porte-product').value).toBe('10121800')
    expect(q('carta-porte-product-notice').textContent).toContain('Skydropx no está conectado')
    expect(q<HTMLInputElement>('carta-porte-package').value).toBe('4G')
    await type('carta-porte-product', '1012')
    expect(q('carta-porte-error').textContent).toContain('La clave de producto lleva 8 dígitos.')
    expect(q<HTMLButtonElement>('label-purchase-confirm').disabled).toBe(true)
  })

  it('Skydropx without codes in the form nor origin defaults cannot buy (nothing is sent)', async () => {
    origin.value = { defaultSatProductCode: null, defaultSatUnitCode: null, defaultSkydropxPackageType: null }
    mountDialog({ sale: sale(order({}, { provider: 'SKYDROPX', carrier: 'FedEx', service: 'Express' })) })
    await flushPromises()
    expect(q('carta-porte-error').textContent).toContain('Skydropx pide la clave de producto y el tipo de empaque')
    expect(q<HTMLButtonElement>('label-purchase-confirm').disabled).toBe(true)
    expect(api.purchase).not.toHaveBeenCalled()
  })

  it('Envíos Perros with insurance needs the commodity (search) and the beneficiary before buying', async () => {
    commodities.mockResolvedValue({ commodities: [{ id: 1669, description: 'Alimento para perro', category: 'ALIMENTOS' }], source: 'ENVIOS_PERROS' })
    api.purchase.mockResolvedValue({ httpStatus: 201, shipment: bought })
    mountDialog({ sale: sale(order({}, { insuranceCostCents: 4500, insuranceChargedToCustomer: true })) })
    await flushPromises()

    expect(q<HTMLButtonElement>('label-purchase-confirm').disabled).toBe(true)
    vi.useFakeTimers()
    await type('insurance-commodity-search', 'perro')
    await vi.advanceTimersByTimeAsync(400)
    vi.useRealTimers()
    await flushPromises()
    expect(commodities).toHaveBeenCalledWith('perro', expect.anything())
    await click('insurance-commodity-1669')
    await click('insurance-beneficiary-recipient')
    expect(q<HTMLButtonElement>('label-purchase-confirm').disabled).toBe(false)

    await click('label-purchase-confirm')
    expect(api.purchase.mock.calls[0]![1]).toMatchObject({
      insurance: { commodityId: 1669, commodityDescription: 'Alimento para perro', beneficiary: 'recipient', condition: 'new' },
    })
  })
})

// Audit ENVIOS-03 (Alto, money): «Tienda (remitente)» came preselected although the origin had no RFC,
// so the purchase failed with 422 INSURANCE_RFC_REQUIRED after the insurance was already charged.
describe('LabelPurchaseDialog — insurance beneficiary needs an RFC (ENVIOS-03)', () => {
  const insuredSale = () => sale(order({}, { insuranceCostCents: 4500, insuranceChargedToCustomer: true }))
  async function pickCommodity() {
    commodities.mockResolvedValue({ commodities: [{ id: 1669, description: 'Alimento para perro', category: 'ALIMENTOS' }], source: 'ENVIOS_PERROS' })
    vi.useFakeTimers()
    await type('insurance-commodity-search', 'perro')
    await vi.advanceTimersByTimeAsync(400)
    vi.useRealTimers()
    await flushPromises()
    await click('insurance-commodity-1669')
  }

  it('without a store RFC «Tienda» is not preselected, says the RFC is missing, and nothing can be bought until a beneficiary is chosen', async () => {
    origin.value = { ...origin.value, rfc: null }
    mountDialog({ sale: insuredSale() })
    await flushPromises()
    await pickCommodity()
    expect(q('insurance-beneficiary-sender').getAttribute('aria-checked')).toBe('false')
    expect(q('insurance-beneficiary-recipient').getAttribute('aria-checked')).toBe('false')
    expect(q('insurance-beneficiary-sender').textContent).toContain('La tienda no tiene RFC')
    expect(q<HTMLButtonElement>('label-purchase-confirm').disabled).toBe(true)
    await click('insurance-beneficiary-recipient')
    expect(q<HTMLButtonElement>('label-purchase-confirm').disabled).toBe(false)
  })

  it('choosing «Tienda» without a store RFC blocks the purchase and offers to capture it in Envíos → Origen', async () => {
    origin.value = { ...origin.value, rfc: '' }
    const router = makeRouter()
    await router.push('/')
    mountDialog({ sale: insuredSale() }, router)
    await flushPromises()
    await pickCommodity()
    await click('insurance-beneficiary-sender')
    expect(q('insurance-rfc-missing').textContent).toContain('RFC de la tienda')
    expect(q<HTMLButtonElement>('label-purchase-confirm').disabled).toBe(true)
    await click('insurance-rfc-fix-origin')
    expect(router.currentRoute.value.query).toEqual({ tab: 'origen' })
    expect(api.purchase).not.toHaveBeenCalled()
  })

  it('with a store RFC «Tienda» stays preselected and the purchase sends it', async () => {
    origin.value = { ...origin.value, rfc: 'HMA190312KZ4' }
    api.purchase.mockResolvedValue({ httpStatus: 201, shipment: bought })
    mountDialog({ sale: insuredSale() })
    await flushPromises()
    await pickCommodity()
    expect(q('insurance-beneficiary-sender').getAttribute('aria-checked')).toBe('true')
    await click('label-purchase-confirm')
    expect(api.purchase.mock.calls[0]![1]).toMatchObject({ insurance: { beneficiary: 'sender' } })
  })
})

// Audit ENVIOS-11: the hint suggested «perro», which finds nothing, and an empty search said nothing.
describe('LabelPurchaseDialog — commodity search empty state (ENVIOS-11)', () => {
  it('an empty answer says «Sin resultados» with a search that works, and the hint no longer suggests «perro»', async () => {
    commodities.mockResolvedValue({ commodities: [], source: 'ENVIOS_PERROS' })
    mountDialog({ sale: sale(order({}, { insuranceCostCents: 4500, insuranceChargedToCustomer: true })) })
    await flushPromises()
    expect(q('insurance-section').textContent).not.toContain('«perro»')
    vi.useFakeTimers()
    await type('insurance-commodity-search', 'comida')
    await vi.advanceTimersByTimeAsync(400)
    vi.useRealTimers()
    await flushPromises()
    expect(q('insurance-commodity-empty').textContent).toContain('Sin resultados para «comida»')
    expect(q('insurance-commodity-empty').textContent).toContain('animales')
  })
})

// Audit ENVIOS-22: «Prellenado con los valores por defecto del origen» showed with three empty fields.
describe('LabelPurchaseDialog — Carta Porte defaults note (ENVIOS-22)', () => {
  it('says «Prellenado…» only when the origin has defaults, otherwise points to Envíos → Origen', async () => {
    mountDialog()
    await flushPromises()
    expect(q('carta-porte-defaults-note').textContent).toContain('Prellenado con los valores por defecto del origen')
    resetDom()
    origin.value = { defaultSatProductCode: null, defaultSatUnitCode: null, defaultSkydropxPackageType: null }
    mountDialog()
    await flushPromises()
    expect(q('carta-porte-defaults-note').textContent).not.toContain('Prellenado')
    expect(q('carta-porte-defaults-note').textContent).toContain('Envíos → Origen')
  })
})

describe('LabelPurchaseDialog — never buy twice', () => {
  it('disables «Comprar guía» while the purchase is in flight', async () => {
    let resolve!: (v: unknown) => void
    api.purchase.mockReturnValue(new Promise((r) => (resolve = r)))
    mountDialog()
    await flushPromises()
    q<HTMLButtonElement>('label-purchase-confirm').click()
    await flushPromises()
    expect(q<HTMLButtonElement>('label-purchase-confirm').disabled).toBe(true)
    q<HTMLButtonElement>('label-purchase-confirm').click()
    resolve({ httpStatus: 201, shipment: bought })
    await flushPromises()
    expect(api.purchase).toHaveBeenCalledTimes(1)
  })

  it('a network failure locks the form and «Reintentar» resends the same key and body', async () => {
    api.purchase.mockRejectedValueOnce(httpError(null)).mockResolvedValueOnce({ httpStatus: 201, shipment: bought })
    mountDialog()
    await flushPromises()
    await click('label-purchase-confirm')
    expect(text()).toContain('No supimos si se compró')
    expect(q<HTMLInputElement>('carta-porte-product').disabled).toBe(true)
    await click('label-purchase-retry')
    expect(api.purchase.mock.calls.map((c) => c[2])).toEqual(['key-1', 'key-1'])
    expect(api.purchase.mock.calls[1]![1]).toEqual(api.purchase.mock.calls[0]![1])
  })

  it('a cost increase asks to confirm with both amounts; confirming resends with acceptCostCents (new key)', async () => {
    api.purchase
      .mockRejectedValueOnce(httpError(409, { code: 'SHIPPING_COST_CHANGED', details: { quotedCostCents: 17680, currentCostCents: 19130 } }))
      .mockResolvedValueOnce({ httpStatus: 201, shipment: bought })
    mountDialog()
    await flushPromises()
    await click('label-purchase-confirm')

    expect(q('label-cost-changed').textContent).toContain('La tarifa subió de $176.80 a $191.30. La diferencia la absorbe la tienda.')
    expect(q('label-cost-changed').textContent).toContain('$14.50')
    await click('label-cost-accept')

    expect(api.purchase).toHaveBeenCalledTimes(2)
    expect(api.purchase.mock.calls[1]![1]).toMatchObject({ acceptCostCents: 19130 })
    expect(api.purchase.mock.calls[1]![2]).toBe('key-2')
  })

  // T7 (handoff 39 §7): the 409 now splits shipping vs insurance; the confirm shows both.
  it('a cost increase with the shipping / insurance breakdown shows both lines', async () => {
    api.purchase.mockRejectedValueOnce(
      httpError(409, {
        code: 'SHIPPING_COST_CHANGED',
        details: {
          quotedCostCents: 22180,
          currentCostCents: 24130,
          shipping: { quotedCents: 17680, currentCents: 19130 },
          insurance: { quotedCents: 4500, currentCents: 5000 },
        },
      }),
    )
    mountDialog()
    await flushPromises()
    await click('label-purchase-confirm')
    const panel = q('label-cost-changed').textContent ?? ''
    expect(q('label-cost-shipping').textContent).toContain('$176.80 → $191.30')
    expect(q('label-cost-insurance').textContent).toContain('$45.00 → $50.00')
    expect(panel).toContain('Envío')
    expect(panel).toContain('Seguro')
  })

  it('declining the cost increase buys nothing', async () => {
    api.purchase.mockRejectedValueOnce(httpError(409, { code: 'SHIPPING_COST_CHANGED', details: { quotedCostCents: 17680, currentCostCents: 19130 } }))
    const wrapper = mountDialog()
    await flushPromises()
    await click('label-purchase-confirm')
    await click('label-cost-decline')
    expect(api.purchase).toHaveBeenCalledTimes(1)
    expect(wrapper.emitted('update:open')?.slice(-1)[0]).toEqual([false])
  })

  it('202 PURCHASE_UNKNOWN: the L18 copy, no buy button, no retry, no reconcile without the backend action', async () => {
    api.purchase.mockResolvedValue({ httpStatus: 202, shipment: { ...bought, status: 'PURCHASE_UNKNOWN', trackingNumber: null } })
    mountDialog()
    await flushPromises()
    await click('label-purchase-confirm')
    expect(q('label-purchase-unknown').textContent).toContain(
      'No pudimos confirmar si la guía se generó. No la vuelvas a generar: la estamos verificando.',
    )
    expect(q('label-purchase-confirm')).toBeNull()
    expect(q('label-purchase-retry')).toBeNull()
    expect(q('label-purchase-reconcile')).toBeNull()
    expect(api.purchase).toHaveBeenCalledTimes(1)
  })

  // T9 (handoff 37 §2.1.1, L35): Skydropx bought and charged the label; it is still being generated.
  it('202 LABEL_PENDING: «Generando guía en Skydropx…» (info), no «Resultado incierto», no buy/retry, no «Conciliar» even for a manager', async () => {
    const pending = { ...bought, provider: 'SKYDROPX', status: 'PURCHASE_UNKNOWN', pendingReason: 'LABEL_PENDING', trackingNumber: null }
    api.purchase.mockResolvedValue({ httpStatus: 202, shipment: pending })
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    const props = reactive<Record<string, unknown>>({ open: true, sale: sale(order({}, { provider: 'SKYDROPX', carrier: 'FedEx', service: 'Express' })) })
    mountWithUApp(LabelPurchaseDialog, { props, attachTo: document.body, global: { plugins: [[VueQueryPlugin, { queryClient }]] } })
    await flushPromises()
    await click('label-purchase-confirm')
    const panel = q('label-purchase-label-pending')
    expect(panel.getAttribute('data-tone')).toBe('info')
    expect(panel.textContent).toContain('Generando guía en Skydropx…')
    expect(panel.textContent).toContain('Ya está pagada')
    expect(panel.textContent).toContain('PDF')
    expect(panel.querySelector('.animate-spin')).toBeTruthy()
    expect(q('label-purchase-unknown')).toBeNull()
    expect(text()).not.toContain('Resultado incierto')
    expect(q('label-purchase-confirm')).toBeNull()
    expect(q('label-purchase-retry')).toBeNull()
    props.sale = sale(order({ actions: ['reconcile'], shipments: [pending] }, { provider: 'SKYDROPX' }))
    await flushPromises()
    expect(q('label-purchase-reconcile')).toBeNull()
    expect(api.purchase).toHaveBeenCalledTimes(1)
  })

  it('202 PURCHASE_UNKNOWN: a manager (backend reconcile action) gets «Conciliar», which hands over and closes', async () => {
    api.purchase.mockResolvedValue({ httpStatus: 202, shipment: { ...bought, status: 'PURCHASE_UNKNOWN', trackingNumber: null } })
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    const props = reactive<Record<string, unknown>>({ open: true, sale: sale() })
    const wrapper = mountWithUApp(LabelPurchaseDialog, { props, attachTo: document.body, global: { plugins: [[VueQueryPlugin, { queryClient }]] } })
    await flushPromises()
    await click('label-purchase-confirm')
    expect(q('label-purchase-reconcile')).toBeNull()
    // The refreshed sale now carries the uncertain shipment and the backend `reconcile` action.
    props.sale = sale(order({ actions: ['reconcile'], shipments: [{ ...bought, status: 'PURCHASE_UNKNOWN', trackingNumber: null }] }))
    await flushPromises()
    expect(q('label-purchase-unknown').textContent).toContain('No la vuelvas a generar')
    await click('label-purchase-reconcile')
    expect(wrapper.emitted('reconcile')).toHaveLength(1)
    expect(wrapper.emitted('update:open')?.slice(-1)[0]).toEqual([false])
    expect(api.purchase).toHaveBeenCalledTimes(1)
  })

  it.each([
    [502, 'PROVIDER_ERROR'],
    [422, 'PROVIDER_INSUFFICIENT_BALANCE'],
    [422, 'PROVIDER_VALIDATION'],
  ])('%i %s is definite: the form stays editable and «Reintentar» sends a new attempt (fresh key)', async (status, code) => {
    api.purchase.mockRejectedValueOnce(httpError(status, { code, details: { provider: 'ENVIOS_PERROS', message: 'Saldo insuficiente' } })).mockResolvedValueOnce({ httpStatus: 201, shipment: bought })
    mountDialog()
    await flushPromises()
    await click('label-purchase-confirm')
    expect(q('label-purchase-error')).toBeTruthy()
    expect(q<HTMLInputElement>('carta-porte-product').disabled).toBe(false)
    expect(q('label-purchase-retry')).toBeNull()
    expect(q('label-purchase-confirm').textContent).toContain('Reintentar')
    await click('label-purchase-confirm')
    expect(api.purchase.mock.calls.map((c) => c[2])).toEqual(['key-1', 'key-2'])
  })

  it.each(['PROVIDER_NOT_CONNECTED', 'PROVIDER_AUTH_FAILED'])('503 %s: Spanish message and no retry nor buy button', async (code) => {
    api.purchase.mockRejectedValue(httpError(503, { code, details: { provider: 'SKYDROPX' } }))
    mountDialog()
    await flushPromises()
    await click('label-purchase-confirm')
    expect(q('label-purchase-error').textContent).toContain('Skydropx')
    expect(q('label-purchase-retry')).toBeNull()
    expect(q('label-purchase-confirm')).toBeNull()
    expect(api.purchase).toHaveBeenCalledTimes(1)
  })
})

describe('LabelPurchaseDialog — results', () => {
  it('success shows carrier, tracking number and «Descargar guía»', async () => {
    api.purchase.mockResolvedValue({ httpStatus: 201, shipment: bought })
    api.getLabel.mockResolvedValue({ blob: new Blob(['%PDF']), fileName: 'guia.pdf' })
    const wrapper = mountDialog()
    await flushPromises()
    await click('label-purchase-confirm')
    const done = q('label-purchase-done').textContent
    expect(done).toContain('Estafeta')
    expect(done).toContain('0010000000112720015435')
    expect(wrapper.emitted('purchased')).toHaveLength(1)
    vi.stubGlobal('URL', { ...URL, createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() })
    await click('label-download')
    expect(api.getLabel).toHaveBeenCalledWith('shp-1')
    vi.unstubAllGlobals()
  })

  it('ORDER_BALANCE_DUE shows the balance and «Cobrar saldo» opens the existing collect flow', async () => {
    api.purchase.mockRejectedValue(httpError(422, { code: 'ORDER_BALANCE_DUE', details: { openDebtCents: 5680 } }))
    const wrapper = mountDialog()
    await flushPromises()
    await click('label-purchase-confirm')
    expect(text()).toContain('$56.80')
    await click('label-collect-balance')
    expect(wrapper.emitted('collect-balance')).toHaveLength(1)
  })

  it.each(['PICKUP_REQUIRED_AT_PURCHASE', 'SHIPPING_OPTION_UNAVAILABLE'])('%s offers «Cambiar tarifa» when allowed', async (code) => {
    api.purchase.mockRejectedValue(httpError(code === 'SHIPPING_OPTION_UNAVAILABLE' ? 409 : 422, { code }))
    const wrapper = mountDialog({ canReselect: true })
    await flushPromises()
    await click('label-purchase-confirm')
    await click('label-reselect')
    expect(wrapper.emitted('reselect')).toHaveLength(1)
  })

  it('PRODUCTION_PURCHASE_BLOCKED reads in Spanish', async () => {
    api.purchase.mockRejectedValue(httpError(403, { code: 'PRODUCTION_PURCHASE_BLOCKED', details: { provider: 'SKYDROPX', environment: 'production' } }))
    mountDialog()
    await flushPromises()
    await click('label-purchase-confirm')
    expect(q('label-purchase-error').textContent).toContain('Este ambiente no puede comprar guías reales')
  })
})

// T8 (EP audit, handoff 37 §2 label limits): checked before any provider call; nothing written or bought.
describe('LabelPurchaseDialog — label data errors (T8)', () => {
  const saleWithCustomer = () => ({ ...sale(), customer: { id: 'cus-9', name: 'Ana' } })

  it('CONTACT_PHONE_INVALID recipient: names who and what, and «Corregir datos del cliente» opens the customer page', async () => {
    api.purchase.mockRejectedValueOnce(httpError(422, { code: 'CONTACT_PHONE_INVALID', details: { party: 'recipient', field: 'phone' } }))
    const router = makeRouter()
    const wrapper = mountDialog({ sale: saleWithCustomer() }, router)
    await flushPromises()
    await click('label-purchase-confirm')
    expect(q('label-purchase-error').textContent).toContain('El teléfono del cliente debe tener 10 dígitos.')
    expect(q('label-fix-origin')).toBeNull()
    await click('label-fix-customer')
    expect(router.currentRoute.value.name).toBe('pos-customer-detail')
    expect(router.currentRoute.value.params.id).toBe('cus-9')
    expect(router.currentRoute.value.query.tab).toBe('datos')
    expect(wrapper.emitted('update:open')?.slice(-1)[0]).toEqual([false])
  })

  it('LABEL_FIELD_INVALID sender: «La colonia del origen es demasiado larga (máx. 35)» and a link to Envíos → Origen', async () => {
    api.purchase.mockRejectedValueOnce(httpError(422, { code: 'LABEL_FIELD_INVALID', details: { party: 'sender', field: 'neighborhood', rule: 'MAX_LENGTH', limit: 35 } }))
    const router = makeRouter()
    mountDialog({}, router)
    await flushPromises()
    await click('label-purchase-confirm')
    expect(q('label-purchase-error').textContent).toContain('La colonia del origen es demasiado larga (máx. 35).')
    expect(q('label-fix-customer')).toBeNull()
    await click('label-fix-origin')
    expect(router.currentRoute.value.name).toBe('sistema-shipping')
    expect(router.currentRoute.value.query.tab).toBe('origen')
  })

  it('no link without the permission (or without the customer id); the message still says what to fix', async () => {
    perms.editCustomer = false
    perms.editOrigin = false
    api.purchase
      .mockRejectedValueOnce(httpError(422, { code: 'LABEL_FIELD_INVALID', details: { party: 'recipient', field: 'street', rule: 'MIN_LENGTH', limit: 3 } }))
      .mockRejectedValueOnce(httpError(422, { code: 'CONTACT_PHONE_INVALID', details: { party: 'sender', field: 'phone' } }))
    mountDialog({ sale: saleWithCustomer() }, makeRouter())
    await flushPromises()
    await click('label-purchase-confirm')
    expect(q('label-purchase-error').textContent).toContain('La calle del cliente debe tener al menos 3 caracteres.')
    expect(q('label-fix-customer')).toBeNull()
    await click('label-purchase-confirm')
    expect(q('label-purchase-error').textContent).toContain('El teléfono del origen debe tener 10 dígitos.')
    expect(q('label-fix-origin')).toBeNull()

    perms.editCustomer = true
    resetDom()
    api.purchase.mockRejectedValueOnce(httpError(422, { code: 'CONTACT_PHONE_INVALID', details: { party: 'recipient', field: 'phone' } }))
    mountDialog({}, makeRouter()) // sale without customer
    await flushPromises()
    await click('label-purchase-confirm')
    expect(q('label-fix-customer')).toBeNull()
  })

  it('is definite: the form stays editable and the next «Comprar guía» is a new attempt (fresh key)', async () => {
    api.purchase
      .mockRejectedValueOnce(httpError(422, { code: 'CONTACT_PHONE_INVALID', details: { party: 'recipient', field: 'phone' } }))
      .mockResolvedValueOnce({ httpStatus: 201, shipment: bought })
    mountDialog({ sale: saleWithCustomer() }, makeRouter())
    await flushPromises()
    await click('label-purchase-confirm')
    expect(q('label-purchase-retry')).toBeNull()
    expect(q<HTMLInputElement>('carta-porte-product').disabled).toBe(false)
    expect(q('label-purchase-confirm').textContent).toContain('Comprar guía')
    await click('label-purchase-confirm')
    expect(api.purchase.mock.calls.map((c) => c[2])).toEqual(['key-1', 'key-2'])
  })
})

// T8 (EP audit): the provider text arrives verbatim in `message`; shown under the Spanish summary.
describe('LabelPurchaseDialog — provider text (T8)', () => {
  it.each([
    [502, 'PROVIDER_ERROR'],
    [422, 'PROVIDER_VALIDATION'],
  ])('%i %s shows the provider text under the summary', async (status, code) => {
    api.purchase.mockRejectedValueOnce(httpError(status, { code, details: { provider: 'ENVIOS_PERROS', message: 'El campo peso del paquete debe ser de al menos 1.' } }))
    mountDialog()
    await flushPromises()
    await click('label-purchase-confirm')
    expect(q('label-purchase-error').textContent).toContain('Envíos Perros')
    expect(q('label-purchase-provider-text').textContent).toContain('El campo peso del paquete debe ser de al menos 1.')
  })

  it('without provider text there is no extra line', async () => {
    api.purchase.mockRejectedValueOnce(httpError(502, { code: 'PROVIDER_ERROR', details: { provider: 'SKYDROPX', message: null } }))
    mountDialog()
    await flushPromises()
    await click('label-purchase-confirm')
    expect(q('label-purchase-error')).toBeTruthy()
    expect(q('label-purchase-provider-text')).toBeNull()
  })
})
