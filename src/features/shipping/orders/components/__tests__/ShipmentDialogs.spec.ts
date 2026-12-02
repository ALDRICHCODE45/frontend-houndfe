// T5 (S4, S10): reconcile an uncertain purchase, reprint in the allowed formats, and choose another
// rate on a charged order (mandatory reason, store absorbs). Composables mocked at their boundary.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { computed, reactive, ref } from 'vue'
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
  function mountDialog(shipment: Record<string, unknown> = unknown) {
    return mountWithUApp(ShipmentReconcileDialog, { props: { open: true, saleId: 'sale-1', shipment }, attachTo: document.body })
  }

  // T9 (handoff 37 §2.1.1 / §4, L35; risk 1): a LABEL_PENDING label is bought and charged.
  it('LABEL_PENDING: explains the label is being generated and never offers «No se compró»', async () => {
    mountDialog({ ...unknown, provider: 'SKYDROPX', pendingReason: 'LABEL_PENDING' })
    await flushPromises()
    expect(text()).toContain('Skydropx ya cobró la guía y la está generando')
    await click('reconcile-go-manual')
    expect(q('reconcile-choice-purchased')).toBeTruthy()
    expect(q('reconcile-choice-not_purchased')).toBeNull()
    expect(text()).not.toContain('No se compró')
  })

  it('409 SHIPMENT_LABEL_PENDING: shows that it completes on its own and drops «No se compró»', async () => {
    reconcile.mockResolvedValueOnce({ kind: 'error', code: 'SHIPMENT_LABEL_PENDING', message: 'Skydropx todavía está generando la guía. Se completará sola.' })
    // Own id: the 409 answer is remembered for the session per shipment.
    mountDialog({ ...unknown, id: 'shp-pending-409', provider: 'SKYDROPX' })
    await flushPromises()
    await click('reconcile-ask-provider')
    expect(q('reconcile-error')!.textContent).toContain('Skydropx todavía está generando la guía. Se completará sola.')
    await click('reconcile-go-manual')
    expect(q('reconcile-choice-not_purchased')).toBeNull()
    expect(q('reconcile-choice-purchased')).toBeTruthy()
  })

  // Risk 1: the 409 answer is remembered per shipment for the session, even when the refreshed sale
  // lacks pendingReason and the dialog is reopened or mounted again.
  it('409 SHIPMENT_LABEL_PENDING is remembered per shipment: reopening (or a new dialog) still hides «No se compró»', async () => {
    reconcile.mockResolvedValueOnce({ kind: 'error', code: 'SHIPMENT_LABEL_PENDING', message: 'Skydropx todavía está generando la guía. Se completará sola.' })
    const skydropx = { ...unknown, id: 'shp-pending-memory', provider: 'SKYDROPX' }
    const props = reactive<Record<string, unknown>>({ open: true, saleId: 'sale-1', shipment: skydropx })
    const first = mountWithUApp(ShipmentReconcileDialog, { props, attachTo: document.body })
    await flushPromises()
    await click('reconcile-ask-provider')
    props.open = false
    await flushPromises()
    // The refreshed sale still reads PURCHASE_UNKNOWN without pendingReason.
    props.shipment = { ...skydropx }
    props.open = true
    await flushPromises()
    await click('reconcile-go-manual')
    expect(q('reconcile-choice-purchased')).toBeTruthy()
    expect(q('reconcile-choice-not_purchased')).toBeNull()

    // Unmounted (not wiped): a wiped DOM under a live instance crashes Vue on the next render.
    first.vm.$.appContext.app.unmount()
    const second = mountDialog({ ...skydropx })
    await flushPromises()
    await click('reconcile-go-manual')
    expect(q('reconcile-choice-not_purchased')).toBeNull()

    // Another shipment is not affected.
    second.vm.$.appContext.app.unmount()
    mountDialog({ ...unknown, id: 'shp-other', provider: 'SKYDROPX' })
    await flushPromises()
    await click('reconcile-go-manual')
    expect(q('reconcile-choice-not_purchased')).toBeTruthy()
  })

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

    expect(reselect.requote).toHaveBeenCalledWith()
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
    expect(reselect.requote).toHaveBeenCalledWith()
    expect(q<HTMLButtonElement>('reselect-option-opt_2')!.disabled).toBe(true)
    await click('reselect-option-opt_3')
    await type('reselect-reason', 'Otra paquetería')
    await click('reselect-confirm')
    expect(reselect.select).toHaveBeenCalledWith(expect.objectContaining({ optionId: 'opt_3', insurance: { enabled: true, chargeToCustomer: true } }))
  })

  // T7 (handoff 39 §4): the re-quote is always {} — the backend reuses the original declared value —
  // and order.shipping.declaredValueCents is only displayed. Never the merchandise total.
  describe('declared value of the re-quote (handoff 39 §4)', () => {
    const insuredShipping = { ...order.shipping, insuranceCostCents: 4500, insuranceChargedToCustomer: false }
    const failedInsured = { ...unknown, id: 'shp-0', status: 'FAILED', insurance: { declaredValueCents: 120000, costCents: 4500, policyNumber: null, policyAvailable: false } }
    beforeEach(() => reselect.requote.mockResolvedValue({ ok: true, quote: { quoteId: 'shq_9', options, ownRoute: null, unavailableProviders: [] } }))

    it('an insured order quotes {} and shows the original declared value from order.shipping', async () => {
      const insured = { ...sale, order: { ...order, shipments: [failedInsured], shipping: { ...insuredShipping, declaredValueCents: 180000 } } }
      mountWithUApp(OrderReselectDialog, { props: { open: true, sale: insured }, attachTo: document.body })
      await flushPromises()
      expect(reselect.requote).toHaveBeenCalledWith()
      expect(q('reselect-declared-value')!.textContent).toContain('$1,800.00')
    })

    it('without a declared value nothing is shown and the re-quote is still {}', async () => {
      const plain = { ...sale, order: { ...order, shipments: [failedInsured] } }
      mountWithUApp(OrderReselectDialog, { props: { open: true, sale: plain }, attachTo: document.body })
      await flushPromises()
      expect(reselect.requote).toHaveBeenCalledWith()
      expect(q('reselect-declared-value')).toBeNull()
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
