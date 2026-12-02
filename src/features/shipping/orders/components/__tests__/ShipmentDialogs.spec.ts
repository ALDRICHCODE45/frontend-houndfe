// T5 (S4, S10): reconcile an uncertain purchase, reprint in the allowed formats, and choose another
// rate on a charged order (mandatory reason, store absorbs). Composables mocked at their boundary.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { computed, ref } from 'vue'
import { mountWithUApp } from '@/test/mountWithUApp'
import ShipmentReconcileDialog from '../ShipmentReconcileDialog.vue'
import LabelReprintDialog from '../LabelReprintDialog.vue'
import OrderReselectDialog from '../OrderReselectDialog.vue'

const reconcile = vi.hoisted(() => vi.fn())
vi.mock('../../composables/useShipmentReconcile', () => ({
  useShipmentReconcile: () => ({ reconcile, isPending: computed(() => false) }),
}))
const docs = vi.hoisted(() => ({ downloadLabel: vi.fn(), downloadPolicy: vi.fn() }))
vi.mock('../../composables/useShipmentDocuments', () => ({
  useShipmentDocuments: () => ({ ...docs, downloading: ref(null) }),
}))
const reselect = vi.hoisted(() => ({ requote: vi.fn(), select: vi.fn() }))
vi.mock('../../composables/useOrderReselection', () => ({
  useOrderReselection: () => ({ ...reselect, isQuoting: computed(() => false), isSelecting: computed(() => false) }),
}))
vi.mock('@/features/shipping/shipping-providers/composables/useShippingProviders', () => ({
  useShippingProviders: () => ({
    query: {
      data: computed(() => ({
        providers: [
          { provider: 'ENVIOS_PERROS', labelFormats: { purchase: ['thermal_4x6', 'letter'], reprint: 'any' } },
          { provider: 'SKYDROPX', labelFormats: { purchase: ['thermal_4x6', 'letter'], reprint: 'purchased_only' } },
        ],
        warnings: [],
      })),
    },
  }),
}))
vi.mock('@nuxt/ui/composables/useToast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@nuxt/ui/composables/useToast')>()),
  useToast: () => ({ add: vi.fn() }),
}))

const q = <T extends HTMLElement = HTMLElement>(testId: string) => document.body.querySelector<T>(`[data-testid="${testId}"]`)
const text = () => document.body.textContent ?? ''
async function click(testId: string) {
  q<HTMLButtonElement>(testId)!.click()
  await flushPromises()
}
async function type(testId: string, value: string) {
  const input = q<HTMLInputElement>(testId)!
  input.value = value
  input.dispatchEvent(new Event('input'))
  await flushPromises()
}

const unknown = { id: 'shp-1', saleId: 'sale-1', provider: 'ENVIOS_PERROS', carrier: 'Estafeta', service: 'Terrestre', status: 'PURCHASE_UNKNOWN', trackingNumber: null, labelFormat: 'thermal_4x6', createdAt: '2026-12-01T19:24:00Z' }

beforeEach(() => {
  vi.clearAllMocks()
  document.body.innerHTML = ''
})

describe('ShipmentReconcileDialog', () => {
  function mountDialog() {
    return mountWithUApp(ShipmentReconcileDialog, { props: { open: true, saleId: 'sale-1', shipment: unknown }, attachTo: document.body })
  }

  it('asks the provider first and shows a found label', async () => {
    reconcile.mockResolvedValue({ kind: 'resolved', shipment: { ...unknown, status: 'PURCHASED', carrier: 'DHL', trackingNumber: '4410229031' } })
    mountDialog()
    await flushPromises()
    expect(text()).toContain('Conciliar nunca compra')
    await click('reconcile-ask-provider')
    expect(reconcile).toHaveBeenCalledWith('shp-1', {})
    expect(q('reconcile-outcome')!.textContent).toContain('la guía sí se compró (DHL 4410229031)')
  })

  it('a provider that cannot tell switches to the manual choice; «sí se compró» needs tracking and reason', async () => {
    reconcile.mockResolvedValueOnce({ kind: 'manual_required', provider: 'ENVIOS_PERROS' })
    reconcile.mockResolvedValueOnce({ kind: 'resolved', shipment: { ...unknown, status: 'PURCHASED', trackingNumber: '0010' } })
    mountDialog()
    await flushPromises()
    await click('reconcile-ask-provider')
    expect(text()).toContain('Revisa el panel de Envíos Perros')

    await click('reconcile-choice-purchased')
    expect(q<HTMLButtonElement>('reconcile-submit')!.disabled).toBe(true)
    await type('reconcile-tracking', '0010')
    await type('reconcile-reason', 'Visto en el panel')
    expect(q<HTMLButtonElement>('reconcile-submit')!.disabled).toBe(false)
    await click('reconcile-submit')
    expect(reconcile).toHaveBeenLastCalledWith('shp-1', { resolution: 'purchased', trackingNumber: '0010', reason: 'Visto en el panel' })
  })

  it('«no se compró» sends only the reason and says the order goes back to «Sin guía»', async () => {
    reconcile.mockResolvedValueOnce({ kind: 'manual_required', provider: 'ENVIOS_PERROS' })
    reconcile.mockResolvedValueOnce({ kind: 'resolved', shipment: { ...unknown, status: 'FAILED' } })
    mountDialog()
    await flushPromises()
    await click('reconcile-ask-provider')
    await click('reconcile-choice-not_purchased')
    await type('reconcile-reason', 'No aparece en el panel')
    await click('reconcile-submit')
    expect(reconcile).toHaveBeenLastCalledWith('shp-1', { resolution: 'not_purchased', reason: 'No aparece en el panel' })
    expect(q('reconcile-outcome')!.textContent).toContain('regresa a «Sin guía»')
  })
})

describe('LabelReprintDialog', () => {
  it('Skydropx: only the bought format is enabled, with the reason', async () => {
    mountWithUApp(LabelReprintDialog, {
      props: { open: true, shipment: { ...unknown, provider: 'SKYDROPX', status: 'PURCHASED', labelFormat: 'thermal_4x6' } },
      attachTo: document.body,
    })
    await flushPromises()
    expect(q<HTMLButtonElement>('reprint-format-letter')!.disabled).toBe(true)
    expect(text()).toContain('Skydropx solo reimprime en el formato comprado (Térmica 4 × 6)')
    docs.downloadLabel.mockResolvedValue({ ok: true })
    await click('reprint-confirm')
    expect(docs.downloadLabel).toHaveBeenCalledWith('shp-1', 'thermal_4x6')
  })

  it('Envíos Perros: either format; LABEL_FORMAT_NOT_SUPPORTED narrows to the supported one', async () => {
    docs.downloadLabel.mockResolvedValueOnce({ ok: false, code: 'LABEL_FORMAT_NOT_SUPPORTED', supported: ['thermal_4x6'], message: 'Esta guía solo se puede imprimir en Térmica 4 × 6.' })
    mountWithUApp(LabelReprintDialog, {
      props: { open: true, shipment: { ...unknown, status: 'PURCHASED', labelFormat: 'thermal_4x6' } },
      attachTo: document.body,
    })
    await flushPromises()
    await click('reprint-format-letter')
    await click('reprint-confirm')
    expect(docs.downloadLabel).toHaveBeenCalledWith('shp-1', 'letter')
    expect(text()).toContain('solo se puede imprimir en Térmica 4 × 6')
    expect(q<HTMLButtonElement>('reprint-format-letter')!.disabled).toBe(true)
  })
})

describe('OrderReselectDialog', () => {
  const options = [
    { optionId: 'opt_1', provider: 'ENVIOS_PERROS', carrier: 'PaqueteExpress', service: 'Económica con Recolección', etaDays: 4, costCents: 15000, insuranceCostCents: null, creditCents: 0, customerChargeCents: 0, pickup: { available: true, requiredAtPurchase: true }, recommended: false },
    { optionId: 'opt_2', provider: 'SKYDROPX', carrier: 'FedEx', service: 'Express', etaDays: 2, costCents: 19130, insuranceCostCents: null, creditCents: 0, customerChargeCents: 0, pickup: { available: true, requiredAtPurchase: false }, recommended: true },
  ]
  const order = {
    deliveryMethod: 'CARRIER', pickupBy: null, shippingAddressId: 'a', contact: null, pickupLocation: null, shipments: [], actions: [],
    shipping: { quoteId: 'q', quoteExpiresAt: null, selectedOptionId: 'old', provider: 'ENVIOS_PERROS', carrier: 'Estafeta', service: 'Terrestre', etaDays: 3, costCents: 17680, creditCents: 12000, insuranceCostCents: null, insuranceChargedToCustomer: null, computedChargeCents: 5680, chargeCents: 5680, adjustments: [] },
  }
  const sale = { id: 'sale-1', status: 'CONFIRMED', deliveryStatus: 'PENDING', debtCents: 0, totalCents: 210280, order }

  it('re-quotes on open, disables pickup-required services with the reason, and needs a reason to save', async () => {
    reselect.requote.mockResolvedValue({ ok: true, quote: { quoteId: 'shq_9', options, ownRoute: null, unavailableProviders: [] } })
    reselect.select.mockResolvedValue({ ok: true })
    const wrapper = mountWithUApp(OrderReselectDialog, { props: { open: true, sale }, attachTo: document.body })
    await flushPromises()

    expect(reselect.requote).toHaveBeenCalledWith(null)
    expect(text()).toContain('El cobro al cliente no cambia')
    expect(q<HTMLButtonElement>('reselect-option-opt_1')!.disabled).toBe(true)
    expect(text()).toContain('recolección')
    await click('reselect-option-opt_2')
    // More expensive than the original: the store absorbs it.
    expect(text()).toContain('la diferencia ($14.50) la absorbe la tienda')
    expect(q<HTMLButtonElement>('reselect-confirm')!.disabled).toBe(true)
    await type('reselect-reason', 'La tarifa ya no se ofrece')
    await click('reselect-confirm')

    expect(reselect.select).toHaveBeenCalledWith({ quoteId: 'shq_9', optionId: 'opt_2', insurance: null, reason: 'La tarifa ya no se ofrece' })
    expect(wrapper.emitted('update:open')?.slice(-1)[0]).toEqual([false])
  })

  it('an insurance paid by the customer is kept (enabled, charged) and options without insurance are disabled', async () => {
    const insured = { ...sale, order: { ...order, shipping: { ...order.shipping, insuranceCostCents: 4500, insuranceChargedToCustomer: true, declaredValueCents: 150000 } } }
    reselect.requote.mockResolvedValue({
      ok: true,
      quote: { quoteId: 'shq_9', options: [{ ...options[1]!, insuranceCostCents: null }, { ...options[1]!, optionId: 'opt_3', provider: 'ENVIOS_PERROS', insuranceCostCents: 4000 }], ownRoute: null, unavailableProviders: [] },
    })
    reselect.select.mockResolvedValue({ ok: true })
    mountWithUApp(OrderReselectDialog, { props: { open: true, sale: insured }, attachTo: document.body })
    await flushPromises()
    expect(reselect.requote).toHaveBeenCalledWith(150000)
    expect(q<HTMLButtonElement>('reselect-option-opt_2')!.disabled).toBe(true)
    await click('reselect-option-opt_3')
    await type('reselect-reason', 'Otra paquetería')
    await click('reselect-confirm')
    expect(reselect.select).toHaveBeenCalledWith(expect.objectContaining({ optionId: 'opt_3', insurance: { enabled: true, chargeToCustomer: true } }))
  })

  // L18: the declared value comes from the last shipment's insurance, else the original selection;
  // it is never guessed from the merchandise total (that would add store cost or 422 INSURANCE_CHARGE_LOCKED).
  describe('declared value of the re-quote (L18)', () => {
    const insuredShipping = { ...order.shipping, insuranceCostCents: 4500, insuranceChargedToCustomer: false }
    const failedInsured = { ...unknown, id: 'shp-0', status: 'FAILED', insurance: { declaredValueCents: 120000, costCents: 4500, policyNumber: null, policyAvailable: false } }
    beforeEach(() => reselect.requote.mockResolvedValue({ ok: true, quote: { quoteId: 'shq_9', options, ownRoute: null, unavailableProviders: [] } }))

    it('uses the last shipment insurance declared value first', async () => {
      const insured = { ...sale, order: { ...order, shipments: [failedInsured], shipping: { ...insuredShipping, declaredValueCents: 180000 } } }
      mountWithUApp(OrderReselectDialog, { props: { open: true, sale: insured }, attachTo: document.body })
      await flushPromises()
      expect(reselect.requote).toHaveBeenCalledWith(120000)
    })

    it('without a shipment uses the original selection declared value (order.shipping)', async () => {
      const insured = { ...sale, order: { ...order, shipping: { ...insuredShipping, declaredValueCents: 180000 } } }
      mountWithUApp(OrderReselectDialog, { props: { open: true, sale: insured }, attachTo: document.body })
      await flushPromises()
      expect(reselect.requote).toHaveBeenCalledWith(180000)
    })

    it('an insured order with no known declared value quotes {} — never the merchandise total', async () => {
      const insured = { ...sale, order: { ...order, shipping: insuredShipping } }
      mountWithUApp(OrderReselectDialog, { props: { open: true, sale: insured }, attachTo: document.body })
      await flushPromises()
      expect(reselect.requote).toHaveBeenCalledWith(null)
    })

    it('an order without insurance quotes {} even when a past shipment carried a declared value', async () => {
      const plain = { ...sale, order: { ...order, shipments: [failedInsured] } }
      mountWithUApp(OrderReselectDialog, { props: { open: true, sale: plain }, attachTo: document.body })
      await flushPromises()
      expect(reselect.requote).toHaveBeenCalledWith(null)
    })
  })

  it('shows a selection error in Spanish (INSURANCE_CHARGE_LOCKED)', async () => {
    reselect.requote.mockResolvedValue({ ok: true, quote: { quoteId: 'shq_9', options, ownRoute: null, unavailableProviders: [] } })
    reselect.select.mockResolvedValue({ ok: false, code: 'INSURANCE_CHARGE_LOCKED', message: 'No se puede cambiar el cobro del seguro.', requote: false })
    mountWithUApp(OrderReselectDialog, { props: { open: true, sale }, attachTo: document.body })
    await flushPromises()
    await click('reselect-option-opt_2')
    await type('reselect-reason', 'Motivo válido')
    await click('reselect-confirm')
    expect(q('reselect-error')!.textContent).toContain('No se puede cambiar el cobro del seguro.')
  })
})
