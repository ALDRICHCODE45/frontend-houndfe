// T3 (direction B): the cart turned into the order summary — charges, insurance,
// manager adjustment (update:ShippingCharge), pendientes and «Cobrar pedido»
// (backend slice 3: charges merchandise + shipping through the shared payment sheet).
import { afterEach, describe, expect, it } from 'vitest'
import { mountWithUApp } from '@/test/mountWithUApp'
import OrderSummaryPanel from '../OrderSummaryPanel.vue'
import { makeDraft, makeOption, makeOrder, makeQuote } from './orderFixtures'
import type { PosOrderController } from '@/features/shipping/pos-order/composables/usePosOrder'
import type { SelectionResponse, ShippingSupport } from '@/features/shipping/pos-order/interfaces/pos-order.types'

afterEach(() => {
  document.body.innerHTML = ''
})

function mountSummary(order: PosOrderController, props: Record<string, unknown> = {}) {
  const wrapper = mountWithUApp(OrderSummaryPanel, {
    props: { order, draft: makeDraft(), canAdjustCharge: false, ...props },
    attachTo: document.body,
  })
  return wrapper
}

const SELECTION: SelectionResponse = {
  saleId: 's1',
  quoteId: 'shq_1',
  deliveryMethod: 'CARRIER',
  selectedOptionId: 'opt_1',
  insurance: null,
  merchandiseTotalCents: 186700,
  shippingChargeComputedCents: 5680,
  shippingChargeCents: 5680,
  totalCents: 192380,
}

function selectedOrder(extra: Partial<PosOrderController> = {}) {
  const quote = makeQuote()
  return makeOrder({
    method: 'CARRIER',
    quote,
    quoteStatus: 'ready',
    selection: SELECTION,
    selectedOptionId: 'opt_1',
    selectedOption: quote.options[0]!,
    shippingChargeCents: 5680,
    totalCents: 192380,
    ...extra,
  })
}

describe('OrderSummaryPanel — charges', () => {
  it('lists the items read-only with the customer', () => {
    const wrapper = mountSummary(selectedOrder())
    expect(wrapper.text()).toContain('Mariana López Ortega')
    expect(wrapper.text()).toContain('Alimento seco 15 kg')
    expect(wrapper.text()).toContain('Arena aglomerante 10 kg × 2')
    expect(wrapper.text()).toContain('$578.00')
  })

  it('shows shipping cost, apoyo, charge to the customer and the order total', () => {
    const wrapper = mountSummary(selectedOrder())
    const charges = wrapper.get('[data-testid="order-charges"]')
    expect(charges.text()).toContain('Envío · Estafeta Terrestre')
    expect(charges.text()).toContain('Costo del envío')
    expect(charges.text()).toContain('$176.80')
    expect(charges.text()).toContain('Apoyo de envío')
    expect(charges.text()).toContain('−$120.00')
    expect(charges.text()).toContain('Cobro al cliente')
    expect(charges.text()).toContain('$56.80')
    expect(wrapper.get('[data-testid="order-total"]').text()).toContain('$1,923.80')
  })

  it('hides the apoyo row when there is no shipping credit (never «−$0.00»)', () => {
    const quote = makeQuote({ options: [makeOption('opt_1', { creditCents: 0, customerChargeCents: 17680 })] })
    const wrapper = mountSummary(selectedOrder({ quote, selectedOption: quote.options[0]! }))
    const charges = wrapper.get('[data-testid="order-charges"]')
    expect(charges.text()).toContain('Costo del envío')
    expect(charges.text()).not.toContain('Apoyo de envío')
    expect(charges.text()).not.toContain('−$0.00')
    expect(charges.find('[data-kind="credit"]').exists()).toBe(false)
  })

  it('hides the own-route apoyo row when its credit is 0', () => {
    const quote = makeQuote({ ownRoute: { costCents: 15000, creditCents: 0, customerChargeCents: 15000 } })
    const wrapper = mountSummary(makeOrder({ method: 'OWN_ROUTE', quote, quoteStatus: 'ready' }))
    const charges = wrapper.get('[data-testid="order-charges"]')
    expect(charges.text()).toContain('Envío · Reparto propio')
    expect(charges.text()).not.toContain('Apoyo de envío')
  })

  it('store pickup has no shipping lines', () => {
    const wrapper = mountSummary(makeOrder({ method: 'STORE_PICKUP' }))
    expect(wrapper.find('[data-testid="order-charges"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="order-total"]').text()).toContain('$1,867.00')
  })
})

describe('OrderSummaryPanel — insurance', () => {
  it('turns insurance on', async () => {
    const order = selectedOrder()
    const wrapper = mountSummary(order)
    await wrapper.get('[data-testid="order-insurance-switch"]').trigger('click')
    expect(order.setInsuranceEnabled).toHaveBeenCalledWith(true)
  })

  it('with insurance on: declared value, cost and who pays it', async () => {
    const quote = makeQuote({ options: [makeOption('opt_1', { recommended: true, insuranceCostCents: 4500 })] })
    const order = selectedOrder({
      quote,
      selectedOption: quote.options[0]!,
      insurance: { enabled: true, chargeToCustomer: true },
      declaredValueCents: 186700,
      selection: { ...SELECTION, insurance: { enabled: true, chargeToCustomer: true, costCents: 4500 } },
    })
    const wrapper = mountSummary(order)
    expect(wrapper.get('[data-testid="order-insurance"]').text()).toContain('$45.00')
    await wrapper.get('[data-testid="order-insurance-charge-switch"]').trigger('click')
    expect(order.setInsuranceChargeToCustomer).toHaveBeenCalledWith(false)
    const input = wrapper.get('[data-testid="order-declared-value"]')
    await input.setValue('2000')
    expect(order.setDeclaredValue).toHaveBeenCalledWith(200000)
  })

  it('a Skydropx option disables insurance with the reason (L14) and the switch does nothing', async () => {
    const quote = makeQuote({ options: [makeOption('opt_3', { provider: 'SKYDROPX', insuranceCostCents: null })] })
    const order = selectedOrder({ quote, selectedOption: quote.options[0]!, selectedOptionId: 'opt_3' })
    const wrapper = mountSummary(order)
    const toggle = wrapper.get('[data-testid="order-insurance-switch"]')
    expect(toggle.attributes('aria-disabled')).toBe('true')
    expect(wrapper.get('[data-testid="order-insurance"]').text()).toContain('Seguro no disponible con esta paquetería')
    await toggle.trigger('click')
    expect(order.setInsuranceEnabled).not.toHaveBeenCalled()
  })

  it('a Skydropx option shows insurance off even when the cashier turned it on for another rate', () => {
    const quote = makeQuote({ options: [makeOption('opt_3', { provider: 'SKYDROPX', insuranceCostCents: null })] })
    const wrapper = mountSummary(
      selectedOrder({ quote, selectedOption: quote.options[0]!, insurance: { enabled: true, chargeToCustomer: true }, declaredValueCents: 186700 }),
    )
    expect(wrapper.get('[data-testid="order-insurance-switch"]').attributes('aria-checked')).toBe('false')
    expect(wrapper.find('[data-testid="order-declared-value"]').exists()).toBe(false)
  })

  it('shows the insurance error (DECLARED_VALUE_REQUIRED / INSURANCE_NOT_AVAILABLE)', () => {
    const wrapper = mountSummary(selectedOrder({ insuranceError: 'Skydropx no permite asegurar esta tarifa desde el punto de venta.' }))
    expect(wrapper.get('[data-testid="order-insurance"]').text()).toContain('Skydropx no permite asegurar')
  })
})

describe('OrderSummaryPanel — manager adjustment (update:ShippingCharge)', () => {
  it('a cashier sees the control locked with the reason', () => {
    const wrapper = mountSummary(selectedOrder())
    expect(wrapper.find('[data-testid="order-adjust-open"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="order-adjust-locked"]').text()).toContain('Necesitas el permiso de ajustar cobro de envío')
  })

  it('a manager adjusts the charge in place with a mandatory reason', async () => {
    const order = selectedOrder()
    const wrapper = mountSummary(order, { canAdjustCharge: true })
    await wrapper.get('[data-testid="order-adjust-open"]').trigger('click')
    expect(wrapper.text()).toContain('Cobro calculado')
    await wrapper.get('[data-testid="order-adjust-amount"]').setValue('0')
    await wrapper.get('[data-testid="order-adjust-reason"]').setValue('ok')
    await wrapper.get('[data-testid="order-adjust-submit"]').trigger('click')
    expect(order.adjustCharge).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('El motivo lleva de 3 a 200 caracteres.')
    await wrapper.get('[data-testid="order-adjust-reason"]').setValue('Cliente frecuente')
    await wrapper.get('[data-testid="order-adjust-submit"]').trigger('click')
    expect(order.adjustCharge).toHaveBeenCalledWith(0, 'Cliente frecuente')
  })

  it('shows an adjusted charge and the server error of the adjustment', () => {
    const wrapper = mountSummary(
      selectedOrder({
        isChargeAdjusted: true,
        selection: { ...SELECTION, shippingChargeCents: 0, totalCents: 186700 },
        shippingChargeCents: 0,
        chargeError: 'Necesitas el permiso de ajustar cobro de envío.',
      }),
      { canAdjustCharge: true },
    )
    expect(wrapper.text()).toContain('Cobro ajustado')
    expect(wrapper.get('[data-testid="order-charge-error"]').text()).toContain('Necesitas el permiso')
  })
})

// ── Shipping support policy T3 (S3, S4, S7, S8; handoff 41; design 04) ──

const PER_PIECE: ShippingSupport = {
  policyVersion: 2,
  breakdown: [
    { type: 'PER_PIECE', amountCents: 12000, applies: true },
    { type: 'FREE_FROM_TOTAL', amountCents: 0, applies: true },
  ],
  winningRule: 'PER_PIECE',
  cappedBy: null,
  freeShippingRemainingCents: 47400,
}

function supportOrder(support: ShippingSupport | null, optionExtra: Parameters<typeof makeOption>[1] = {}, extra: Partial<PosOrderController> = {}) {
  const quote = makeQuote({ options: [makeOption('opt_1', { recommended: true, support, ...optionExtra })] })
  return selectedOrder({ quote, selectedOption: quote.options[0]!, ...extra })
}

describe('OrderSummaryPanel — apoyo de envío (support policy)', () => {
  it('names the rule that gave the apoyo and explains it under «Por qué»', async () => {
    const wrapper = mountSummary(supportOrder(PER_PIECE))
    const charges = wrapper.get('[data-testid="order-charges"]')
    expect(charges.get('[data-kind="credit"]').text()).toContain('Apoyo · Por pieza')
    expect(charges.get('[data-kind="credit"]').text()).toContain('−$120.00')
    expect(charges.text()).not.toContain('Apoyo de envío')
    const toggle = wrapper.get('[data-testid="support-why-toggle"]')
    expect(toggle.text()).toContain('Por qué')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(wrapper.find('[data-testid="support-why"]').exists()).toBe(false)
    await toggle.trigger('click')
    expect(toggle.attributes('aria-expanded')).toBe('true')
    const rows = wrapper.findAll('[data-testid="support-why-rule"]')
    expect(rows).toHaveLength(2)
    expect(rows[0]!.text()).toContain('Por pieza')
    expect(rows[0]!.text()).toContain('$120.00')
    expect(rows[0]!.text()).toContain('Gana')
    expect(rows[1]!.text()).toContain('Envío gratis por total del pedido')
    expect(rows[1]!.text()).toContain('No aplica: te faltan $474.00')
    expect(rows[1]!.text()).not.toContain('Gana')
    expect(wrapper.get('[data-testid="support-why"]').text()).toContain('Política v2 · se da la más alta, no se suman')
  })

  it('greys a rule that does not apply to this delivery', async () => {
    const support: ShippingSupport = { ...PER_PIECE, breakdown: [{ type: 'PER_PIECE', amountCents: 24000, applies: false }], winningRule: null, freeShippingRemainingCents: null }
    const wrapper = mountSummary(supportOrder(support, { creditCents: 0, customerChargeCents: 17680 }))
    await wrapper.get('[data-testid="support-why-toggle"]').trigger('click')
    const row = wrapper.get('[data-testid="support-why-rule"]')
    expect(row.attributes('data-applies')).toBe('false')
    expect(row.text()).toContain('No aplica a esta entrega')
  })

  it('says «Sin apoyo» when no rule gave anything (never a mute $0)', () => {
    const support: ShippingSupport = { ...PER_PIECE, breakdown: [{ type: 'PER_PIECE', amountCents: 0, applies: true }], winningRule: null, freeShippingRemainingCents: null }
    const wrapper = mountSummary(supportOrder(support, { creditCents: 0, customerChargeCents: 17680 }))
    const row = wrapper.get('[data-testid="support-none"]')
    expect(row.text()).toContain('Apoyo')
    expect(row.text()).toContain('Sin apoyo')
    expect(wrapper.get('[data-testid="order-charges"]').text()).not.toContain('−$0.00')
  })

  it.each([
    ['COST', 'limitado al costo del envío'],
    ['MAX_PER_ORDER', 'limitado por el tope por pedido'],
  ] as const)('says when the apoyo was capped (%s)', (cappedBy, text) => {
    const wrapper = mountSummary(supportOrder({ ...PER_PIECE, cappedBy }))
    expect(wrapper.get('[data-testid="support-cap"]').text()).toContain(text)
  })

  it('shows «Te faltan $X para envío gratis» only when something is missing', () => {
    const wrapper = mountSummary(supportOrder(PER_PIECE))
    const chip = wrapper.get('[data-testid="support-upsell"]')
    expect(chip.text()).toBe('Te faltan $474.00 para envío gratis')
    expect(chip.attributes('role')).toBe('status')
    const none = mountSummary(supportOrder({ ...PER_PIECE, freeShippingRemainingCents: null }))
    expect(none.find('[data-testid="support-upsell"]').exists()).toBe(false)
    const zero = mountSummary(supportOrder({ ...PER_PIECE, freeShippingRemainingCents: 0 }))
    expect(zero.find('[data-testid="support-upsell"]').exists()).toBe(false)
  })

  it('explains the own-route surcharge apoyo too', () => {
    const quote = makeQuote({
      ownRoute: { costCents: 15000, creditCents: 0, customerChargeCents: 15000, support: { ...PER_PIECE, breakdown: [{ type: 'PER_PIECE', amountCents: 12000, applies: false }], winningRule: null, freeShippingRemainingCents: null } },
    })
    const wrapper = mountSummary(makeOrder({ method: 'OWN_ROUTE', quote, quoteStatus: 'ready' }))
    expect(wrapper.get('[data-testid="support-none"]').text()).toContain('Sin apoyo')
  })

  it('regression: an order without the support block renders as before', () => {
    const wrapper = mountSummary(selectedOrder())
    const charges = wrapper.get('[data-testid="order-charges"]')
    expect(charges.text()).toContain('Apoyo de envío')
    expect(charges.text()).toContain('−$120.00')
    expect(wrapper.find('[data-testid="support-why-toggle"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="support-upsell"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="support-none"]').exists()).toBe(false)
  })
})

describe('OrderSummaryPanel — manager presets (S7, update:ShippingCharge)', () => {
  async function openAdjust(order: PosOrderController) {
    const wrapper = mountSummary(order, { canAdjustCharge: true })
    await wrapper.get('[data-testid="order-adjust-open"]').trigger('click')
    return wrapper
  }

  it('offers the four quick options plus the manual amount to charge', async () => {
    const wrapper = await openAdjust(supportOrder(PER_PIECE))
    const presets = wrapper.findAll('[data-testid="order-adjust-presets"] button')
    expect(presets.map((b) => b.text())).toEqual(['Envío gratis', '% de apoyo', 'Monto de apoyo', 'Volver al predeterminado', 'Monto a cobrar'])
    // Nothing adjusted yet: «Volver al predeterminado» has nothing to undo.
    expect(wrapper.get('[data-testid="order-adjust-preset-DEFAULT"]').attributes('disabled')).toBeDefined()
  })

  it('«Envío gratis» previews the charge and needs a reason', async () => {
    const order = supportOrder(PER_PIECE)
    const wrapper = await openAdjust(order)
    await wrapper.get('[data-testid="order-adjust-preset-FREE"]').trigger('click')
    expect(wrapper.get('[data-testid="order-adjust-preset-FREE"]').attributes('aria-pressed')).toBe('true')
    const preview = wrapper.get('[data-testid="order-adjust-preview"]')
    expect(preview.text()).toContain('$120.00 → $176.80')
    expect(preview.text()).toContain('$56.80 → $0.00')
    await wrapper.get('[data-testid="order-adjust-submit"]').trigger('click')
    expect(order.adjustCharge).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('El motivo lleva de 3 a 200 caracteres.')
    await wrapper.get('[data-testid="order-adjust-reason"]').setValue('Compensación por retraso')
    await wrapper.get('[data-testid="order-adjust-submit"]').trigger('click')
    expect(order.adjustCharge).toHaveBeenCalledWith({ preset: 'FREE' }, 'Compensación por retraso')
  })

  it('«Envío gratis» keeps the insurance charged to the customer on top (owner option B)', async () => {
    const order = supportOrder(PER_PIECE, { insuranceCostCents: 4500 }, {
      insurance: { enabled: true, chargeToCustomer: true },
      declaredValueCents: 186700,
      selection: { ...SELECTION, shippingChargeComputedCents: 10180, shippingChargeCents: 10180, insurance: { enabled: true, chargeToCustomer: true, costCents: 4500 } },
    })
    const wrapper = await openAdjust(order)
    await wrapper.get('[data-testid="order-adjust-preset-FREE"]').trigger('click')
    const preview = wrapper.get('[data-testid="order-adjust-preview"]')
    expect(preview.text()).toContain('$101.80 → $45.00')
    expect(preview.text()).toContain('Seguro $45.00 a cargo del cliente')
  })

  it('«% de apoyo» validates 1–100 and previews the result', async () => {
    const order = supportOrder(PER_PIECE)
    const wrapper = await openAdjust(order)
    await wrapper.get('[data-testid="order-adjust-preset-PERCENT"]').trigger('click')
    await wrapper.get('[data-testid="order-adjust-reason"]').setValue('Cliente frecuente')
    await wrapper.get('[data-testid="order-adjust-percent"]').setValue('120')
    await wrapper.get('[data-testid="order-adjust-submit"]').trigger('click')
    expect(order.adjustCharge).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Escribe un porcentaje de 1 a 100.')
    await wrapper.get('[data-testid="order-adjust-percent"]').setValue('75')
    const preview = wrapper.get('[data-testid="order-adjust-preview"]')
    expect(preview.text()).toContain('$120.00 → $132.60')
    expect(preview.text()).toContain('$56.80 → $44.20')
    await wrapper.get('[data-testid="order-adjust-submit"]').trigger('click')
    expect(order.adjustCharge).toHaveBeenCalledWith({ preset: 'PERCENT', value: 75 }, 'Cliente frecuente')
  })

  it('«Monto de apoyo» sends the support amount in cents and refuses more than the shipping cost', async () => {
    const order = supportOrder(PER_PIECE)
    const wrapper = await openAdjust(order)
    await wrapper.get('[data-testid="order-adjust-preset-AMOUNT"]').trigger('click')
    await wrapper.get('[data-testid="order-adjust-reason"]').setValue('Cliente frecuente')
    await wrapper.get('[data-testid="order-adjust-support"]').setValue('220')
    await wrapper.get('[data-testid="order-adjust-submit"]').trigger('click')
    expect(order.adjustCharge).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('El apoyo no puede pasar del costo del envío ($176.80). Usa «Envío gratis».')
    await wrapper.get('[data-testid="order-adjust-support"]').setValue('150')
    expect(wrapper.get('[data-testid="order-adjust-preview"]').text()).toContain('$56.80 → $26.80')
    await wrapper.get('[data-testid="order-adjust-submit"]').trigger('click')
    expect(order.adjustCharge).toHaveBeenCalledWith({ preset: 'AMOUNT', value: 15000 }, 'Cliente frecuente')
  })

  it('«Volver al predeterminado» goes back to the computed charge once adjusted', async () => {
    const order = supportOrder(PER_PIECE, {}, { isChargeAdjusted: true, selection: { ...SELECTION, shippingChargeCents: 0, totalCents: 186700 }, shippingChargeCents: 0 })
    const wrapper = await openAdjust(order)
    const back = wrapper.get('[data-testid="order-adjust-preset-DEFAULT"]')
    expect(back.attributes('disabled')).toBeUndefined()
    await back.trigger('click')
    expect(wrapper.get('[data-testid="order-adjust-preview"]').text()).toContain('$0.00 → $56.80')
    await wrapper.get('[data-testid="order-adjust-reason"]').setValue('Se canceló la promoción')
    await wrapper.get('[data-testid="order-adjust-submit"]').trigger('click')
    expect(order.adjustCharge).toHaveBeenCalledWith({ preset: 'DEFAULT' }, 'Se canceló la promoción')
  })

  it('after saving shows the value the backend returned with the preset label', () => {
    const wrapper = mountSummary(
      supportOrder(PER_PIECE, {}, {
        isChargeAdjusted: true,
        // The backend answered 1 cent off the client preview: its value is the one shown.
        selection: { ...SELECTION, shippingChargeCents: 4421, totalCents: 191121, adjustment: { previousCents: 5680, newCents: 4421, computedCents: 5680, reason: 'x', userId: 'm1', preset: 'PERCENT', value: 75 } },
        shippingChargeCents: 4421,
        totalCents: 191121,
      }),
    )
    const row = wrapper.get('[data-testid="order-adjusted"]')
    expect(row.text()).toContain('Cobro ajustado por gerente · 75 % de apoyo')
    expect(row.text()).toContain('$44.21')
  })
})

describe('OrderSummaryPanel — «Cobrar pedido» (slice 3)', () => {
  it('is enabled when the order can be charged and asks to charge with the order total', async () => {
    const wrapper = mountSummary(selectedOrder({ canCharge: true }))
    const button = wrapper.get('[data-testid="order-charge"]')
    expect(button.text()).toContain('Cobrar pedido · $1,923.80')
    expect(button.attributes('disabled')).toBeUndefined()
    await button.trigger('click')
    expect(wrapper.emitted('charge')).toHaveLength(1)
    expect(wrapper.text()).not.toContain('Disponible pronto')
    expect(wrapper.find('[data-testid="order-charge-soon"]').exists()).toBe(false)
  })

  it('stays disabled while something is pending and the pending list explains why', async () => {
    const wrapper = mountSummary(makeOrder({ method: 'CARRIER', canCharge: false, pending: ['Elige una tarifa de envío.'] }))
    const button = wrapper.get('[data-testid="order-charge"]')
    expect(button.attributes('disabled')).toBeDefined()
    await button.trigger('click')
    expect(wrapper.emitted('charge')).toBeUndefined()
    expect(wrapper.get('[data-testid="order-pending"]').text()).toContain('Elige una tarifa de envío.')
  })

  it('paquetería: a balance may remain, but the label needs the order fully paid', () => {
    const wrapper = mountSummary(selectedOrder({ canCharge: true }))
    expect(wrapper.text()).toContain('Puede quedar saldo, pero la guía se genera solo con el pedido pagado completo.')
  })

  it('shows why the charge asked to choose the rate again', () => {
    const wrapper = mountSummary(selectedOrder({ chargeNotice: 'La cotización venció. Volvimos a cotizar: revisa la tarifa y cobra de nuevo.' }))
    expect(wrapper.get('[data-testid="order-charge-notice"]').text()).toContain('La cotización venció')
  })

  it('a reopened order (no quote yet) still shows its insurance and charges', () => {
    const option = makeOption('opt_1', { insuranceCostCents: 4500 })
    const wrapper = mountSummary(
      makeOrder({
        method: 'CARRIER',
        restored: true,
        selection: { ...SELECTION, insurance: { enabled: true, chargeToCustomer: true, costCents: 4500 } },
        selectedOption: option,
        insurance: { enabled: true, chargeToCustomer: true },
        declaredValueCents: 186700,
        shippingChargeCents: 5680,
        totalCents: 192380,
        canCharge: true,
      }),
    )
    expect(wrapper.get('[data-testid="order-charges"]').text()).toContain('Envío · Estafeta Terrestre')
    expect(wrapper.get('[data-testid="order-insurance"]').text()).toContain('$45.00')
  })
})
