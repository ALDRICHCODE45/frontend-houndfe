// T3 (direction B): the cart turned into the order summary — charges, insurance,
// manager adjustment (update:ShippingCharge), pendientes and «Cobrar pedido»
// (backend slice 3: charges merchandise + shipping through the shared payment sheet).
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mountWithUApp } from '@/test/mountWithUApp'
import OrderSummaryPanel from '../OrderSummaryPanel.vue'
import { makeDraft, makeOption, makeOrder, makeQuote } from './orderFixtures'
import type { PosOrderController } from '@/features/shipping/pos-order/composables/usePosOrder'
import type { SelectionResponse, ShippingSupport } from '@/features/shipping/pos-order/interfaces/pos-order.types'

const unmounts: Array<() => void> = []
afterEach(async () => {
  unmounts.splice(0).forEach((fn) => fn())
  await flushPromises()
  document.body.innerHTML = ''
})

function mountSummary(order: PosOrderController, props: Record<string, unknown> = {}) {
  const container = document.createElement('div')
  document.body.append(container)
  const wrapper = mountWithUApp(OrderSummaryPanel, {
    props: { order, draft: makeDraft(), canAdjustCharge: false, ...props },
    attachTo: container,
  })
  unmounts.push(() => wrapper.vm.$.appContext.app.unmount())
  return wrapper
}

async function settle() {
  await flushPromises()
  await new Promise((resolve) => setTimeout(resolve, 30))
  await flushPromises()
}

const dialog = () => document.body.querySelector<HTMLElement>('[role="dialog"]')
const dialogText = () => dialog()?.textContent ?? ''
const radio = (value: string) => dialog()!.querySelector<HTMLElement>(`[role="radio"][data-value="${value}"]`)!
const previewText = () => dialog()!.querySelector('[data-testid="order-adjust-preview"]')!.textContent!.replace(/\s+/g, '')

async function openAdjust(order: PosOrderController) {
  const wrapper = mountSummary(order, { canAdjustCharge: true })
  await wrapper.get('[data-testid="order-adjust-open"]').trigger('click')
  await settle()
  return wrapper
}

async function choose(value: string) {
  radio(value).click()
  await settle()
}

function fill(testId: string, value: string) {
  const el = dialog()!.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[data-testid="${testId}"]`)!
  el.value = value
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

/** «Otro» reveals the reason field (T4k, board 07: 4 chips). */
async function writeReason(value: string) {
  const other = Array.from(dialog()!.querySelectorAll<HTMLButtonElement>('.hf-toggle-chip')).find((b) => b.textContent?.trim() === 'Otro')!
  if (other.getAttribute('aria-pressed') !== 'true') {
    other.click()
    await settle()
  }
  fill('order-adjust-reason', value)
  await settle()
}

async function openInsurance(wrapper: { get: (selector: string) => { trigger: (event: string) => Promise<void> } }) {
  await wrapper.get('[data-testid="order-insurance-toggle"]').trigger('click')
}

function submit() {
  dialog()!.querySelector<HTMLButtonElement>('[data-testid="order-adjust-submit"]')!.click()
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
  it('lists the items read-only (T4k: the customer is in the workspace header, not here)', () => {
    const wrapper = mountSummary(selectedOrder())
    expect(wrapper.text()).toContain('Alimento seco 15 kg')
    expect(wrapper.text()).toContain('Arena aglomerante 10 kg × 2')
    expect(wrapper.text()).toContain('$578.00')
  })

  it('shows shipping cost, apoyo, charge to the customer and the order total', () => {
    const wrapper = mountSummary(selectedOrder())
    const charges = wrapper.get('[data-testid="order-charges"]')
    expect(charges.get('[data-testid="order-shipping-line"]').text()).toBe('EnvíoEstafeta · Terrestre · 5 días$176.80')
    expect(charges.text()).toContain('Apoyo de envío')
    expect(charges.text()).toContain('−$120.00')
    expect(charges.text()).toContain('Cobro de envío al cliente')
    expect(charges.get('[data-testid="order-charge-row"]').text()).toContain('$56.80')
    expect(wrapper.get('[data-testid="order-total"]').text()).toContain('$1,923.80')
  })

  it('hides the apoyo row when there is no shipping credit (never «−$0.00»)', () => {
    const quote = makeQuote({ options: [makeOption('opt_1', { creditCents: 0, customerChargeCents: 17680 })] })
    const wrapper = mountSummary(selectedOrder({ quote, selectedOption: quote.options[0]! }))
    const charges = wrapper.get('[data-testid="order-charges"]')
    expect(charges.text()).toContain('$176.80')
    expect(charges.text()).not.toContain('Apoyo de envío')
    expect(charges.text()).not.toContain('−$0.00')
    expect(charges.find('[data-kind="credit"]').exists()).toBe(false)
  })

  it('hides the own-route apoyo row when its credit is 0', () => {
    const quote = makeQuote({ ownRoute: { costCents: 15000, creditCents: 0, customerChargeCents: 15000 } })
    const wrapper = mountSummary(makeOrder({ method: 'OWN_ROUTE', quote, quoteStatus: 'ready' }))
    const charges = wrapper.get('[data-testid="order-charges"]')
    expect(charges.get('[data-testid="order-shipping-line"]').text()).toBe('EnvíoReparto propio$150.00')
    expect(charges.text()).not.toContain('Apoyo de envío')
  })

  // Live audit M2: the pickup note follows the branch's stock deduction mode.
  it.each([
    ['AT_DELIVERY', 'Recoger en tienda: el stock se aparta al cobrar y sale del inventario cuando el cliente recoge. El saldo se paga al recoger.'],
    ['AT_SALE', 'Recoger en tienda: el inventario se descuenta al cobrar. El saldo se paga al recoger.'],
    [null, 'Recoger en tienda: el saldo se paga al recoger.'],
  ])('store pickup under %s explains when the stock leaves', (stockMode, note) => {
    const wrapper = mountSummary(makeOrder({ method: 'STORE_PICKUP' }), { stockMode })
    expect(wrapper.text()).toContain(note)
    expect(wrapper.text()).not.toContain('al crear el pedido')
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
    await openInsurance(wrapper)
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
    expect(wrapper.get('[data-testid="order-insurance-toggle"]').text()).toContain('$45.00')
    await openInsurance(wrapper)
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
    expect(wrapper.get('[data-testid="order-insurance-toggle"]').text()).toContain('No disponible')
    await openInsurance(wrapper)
    const toggle = wrapper.get('[data-testid="order-insurance-switch"]')
    expect(toggle.attributes('aria-disabled')).toBe('true')
    expect(wrapper.get('[data-testid="order-insurance"]').text()).toContain('Seguro no disponible con esta paquetería')
    await toggle.trigger('click')
    expect(order.setInsuranceEnabled).not.toHaveBeenCalled()
  })

  it('a Skydropx option shows insurance off even when the cashier turned it on for another rate', async () => {
    const quote = makeQuote({ options: [makeOption('opt_3', { provider: 'SKYDROPX', insuranceCostCents: null })] })
    const wrapper = mountSummary(
      selectedOrder({ quote, selectedOption: quote.options[0]!, insurance: { enabled: true, chargeToCustomer: true }, declaredValueCents: 186700 }),
    )
    await openInsurance(wrapper)
    expect(wrapper.get('[data-testid="order-insurance-switch"]').attributes('aria-checked')).toBe('false')
    expect(wrapper.find('[data-testid="order-declared-value"]').exists()).toBe(false)
  })

  it('shows the insurance error (DECLARED_VALUE_REQUIRED / INSURANCE_NOT_AVAILABLE), opening the insurance row', () => {
    const wrapper = mountSummary(selectedOrder({ insuranceError: 'Skydropx no permite asegurar esta tarifa desde el punto de venta.' }))
    expect(wrapper.get('[data-testid="order-insurance"]').text()).toContain('Skydropx no permite asegurar')
  })
})

describe('OrderSummaryPanel — manager adjustment (update:ShippingCharge)', () => {
  it('a cashier sees the charge without the control and the lock reason', () => {
    const wrapper = mountSummary(selectedOrder())
    expect(wrapper.find('[data-testid="order-adjust-open"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="order-adjust-locked"]').text()).toContain('Solo un gerente puede ajustarlo.')
  })

  it('a manager sets the amount to charge in the modal with a mandatory reason', async () => {
    const order = selectedOrder()
    await openAdjust(order)
    await choose('MANUAL')
    fill('order-adjust-amount', '0')
    await writeReason('ok')
    submit()
    await settle()
    expect(order.adjustCharge).not.toHaveBeenCalled()
    expect(dialogText()).toContain('El motivo lleva de 3 a 200 caracteres.')
    await writeReason('Cliente frecuente')
    submit()
    await settle()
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
  it('names the policy rule that gave the apoyo and explains it under «Por qué este cobro»', async () => {
    const wrapper = mountSummary(supportOrder(PER_PIECE))
    const charges = wrapper.get('[data-testid="order-charges"]')
    expect(charges.get('[data-kind="credit"]').text()).toBe('Apoyo de envío Política v2 · Por pieza−$120.00')
    const toggle = wrapper.get('[data-testid="charge-why-toggle"]')
    expect(toggle.text()).toBe('Por qué este cobro')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(wrapper.find('[data-testid="charge-why"]').exists()).toBe(false)
    await toggle.trigger('click')
    expect(toggle.attributes('aria-expanded')).toBe('true')
    const rows = wrapper.findAll('[data-testid="charge-why"] li').map((li) => li.text())
    expect(rows).toEqual([
      'Por pieza — da $120.00 y es el que se aplica.',
      'Envío gratis por total del pedido — no aplica: te faltan $474.00.',
      'Política v2 · se da el apoyo más alto, no se suman.',
    ])
  })

  it('greys a rule that does not apply to this delivery', async () => {
    const support: ShippingSupport = { ...PER_PIECE, breakdown: [{ type: 'PER_PIECE', amountCents: 24000, applies: false }], winningRule: null, freeShippingRemainingCents: null }
    const wrapper = mountSummary(supportOrder(support, { creditCents: 0, customerChargeCents: 17680 }))
    await wrapper.get('[data-testid="charge-why-toggle"]').trigger('click')
    expect(wrapper.findAll('[data-testid="charge-why"] li')[0]!.text()).toBe('Por pieza — no aplica a esta entrega.')
  })

  it('says the policy does not apply when no rule gave anything (never a mute «−$0»)', () => {
    const support: ShippingSupport = { ...PER_PIECE, breakdown: [{ type: 'PER_PIECE', amountCents: 0, applies: true }], winningRule: null, freeShippingRemainingCents: null }
    const wrapper = mountSummary(supportOrder(support, { creditCents: 0, customerChargeCents: 17680 }))
    const row = wrapper.get('[data-testid="support-none"]')
    expect(row.text()).toBe('Apoyo de envío Política v2 · no aplica a este pedido$0.00')
    expect(wrapper.get('[data-testid="order-charges"]').text()).not.toContain('−$0.00')
  })

  it.each([
    ['COST', 'limitado al costo del envío'],
    ['MAX_PER_ORDER', 'limitado por el tope por pedido'],
  ] as const)('says when the apoyo was capped (%s)', (cappedBy, text) => {
    const wrapper = mountSummary(supportOrder({ ...PER_PIECE, cappedBy }))
    expect(wrapper.get('[data-testid="support-cap"]').text()).toContain(text)
  })

  it('shows «Te faltan $X en productos para envío gratis» only when something is missing', () => {
    const wrapper = mountSummary(supportOrder(PER_PIECE))
    const chip = wrapper.get('[data-testid="support-upsell"]')
    // No rule parameters in this quote: no «(desde $X)».
    expect(chip.text()).toBe('Te faltan $474.00 en productos para envío gratis')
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
    expect(wrapper.get('[data-testid="support-none"]').text()).toContain('Política v2 · no aplica a este pedido')
  })

  it('regression: an order without the support block renders as before', () => {
    const wrapper = mountSummary(selectedOrder())
    const charges = wrapper.get('[data-testid="order-charges"]')
    expect(charges.text()).toContain('Apoyo de envío')
    expect(charges.text()).toContain('−$120.00')
    expect(wrapper.find('[data-testid="charge-why-toggle"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="support-upsell"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="support-none"]').exists()).toBe(false)
  })
})

describe('OrderSummaryPanel — manager presets (S7, update:ShippingCharge)', () => {
  it('offers the four quick options plus the manual amount to charge', async () => {
    await openAdjust(supportOrder(PER_PIECE))
    const titles = Array.from(dialog()!.querySelectorAll('[role="radio"] .hf-radio-card__title')).map((el) => el.textContent?.trim())
    expect(titles).toEqual(['Envío gratis', 'Apoyo en porcentaje', 'Apoyo en monto', 'Cobrar un monto fijo', 'Volver al predeterminado'])
    // Nothing adjusted yet: «Volver al predeterminado» has nothing to undo.
    expect(radio('DEFAULT').getAttribute('aria-disabled')).toBe('true')
  })

  it('«Envío gratis» previews the charge and needs a reason', async () => {
    const order = supportOrder(PER_PIECE)
    await openAdjust(order)
    await choose('FREE')
    expect(radio('FREE').getAttribute('aria-checked')).toBe('true')
    const preview = previewText()
    // Apoyo $120.00 → $176.80, cobro $56.80 → $0.00.
    expect(preview).toMatch(/Apoyodelatienda\$120\.00a\$176\.80/)
    expect(preview).toMatch(/Cobrodeenvíoalcliente\$56\.80a\$0\.00/)
    submit()
    await settle()
    expect(order.adjustCharge).not.toHaveBeenCalled()
    expect(dialogText()).toContain('Elige el motivo del ajuste.')
    await writeReason('Compensación por retraso')
    submit()
    await settle()
    expect(order.adjustCharge).toHaveBeenCalledWith({ preset: 'FREE' }, 'Compensación por retraso')
  })

  it('a frequent reason chip fills the reason', async () => {
    const order = supportOrder(PER_PIECE)
    await openAdjust(order)
    await choose('FREE')
    const chip = Array.from(dialog()!.querySelectorAll<HTMLButtonElement>('.hf-toggle-chip')).find((b) => b.textContent?.trim() === 'Cliente frecuente')!
    chip.click()
    await settle()
    expect(chip.getAttribute('aria-pressed')).toBe('true')
    submit()
    await settle()
    expect(order.adjustCharge).toHaveBeenCalledWith({ preset: 'FREE' }, 'Cliente frecuente')
  })

  it('«Envío gratis» keeps the insurance charged to the customer on top (owner option B)', async () => {
    const order = supportOrder(PER_PIECE, { insuranceCostCents: 4500 }, {
      insurance: { enabled: true, chargeToCustomer: true },
      declaredValueCents: 186700,
      selection: { ...SELECTION, shippingChargeComputedCents: 10180, shippingChargeCents: 10180, insurance: { enabled: true, chargeToCustomer: true, costCents: 4500 } },
    })
    await openAdjust(order)
    await choose('FREE')
    const preview = previewText()
    // «Cobro de envío al cliente» is the shipping only; the insurance is its own line.
    expect(preview).toMatch(/Cobrodeenvíoalcliente\$56\.80a\$0\.00/)
    expect(preview).toMatch(/Segurodelenvío\$45\.00a\$45\.00/)
  })

  it('«% de apoyo» validates 1–100 and previews the result', async () => {
    const order = supportOrder(PER_PIECE)
    await openAdjust(order)
    await choose('PERCENT')
    await writeReason('Cliente frecuente')
    fill('order-adjust-percent', '120')
    await settle()
    submit()
    await settle()
    expect(order.adjustCharge).not.toHaveBeenCalled()
    expect(dialogText()).toContain('Escribe un porcentaje de 1 a 100.')
    fill('order-adjust-percent', '75')
    await settle()
    expect(previewText()).toMatch(/Apoyodelatienda\$120\.00a\$132\.60/)
    expect(previewText()).toMatch(/Cobrodeenvíoalcliente\$56\.80a\$44\.20/)
    submit()
    await settle()
    expect(order.adjustCharge).toHaveBeenCalledWith({ preset: 'PERCENT', value: 75 }, 'Cliente frecuente')
  })

  it('«Monto de apoyo» sends the support amount in cents and refuses more than the shipping cost', async () => {
    const order = supportOrder(PER_PIECE)
    await openAdjust(order)
    await choose('AMOUNT')
    await writeReason('Cliente frecuente')
    fill('order-adjust-support', '220')
    await settle()
    submit()
    await settle()
    expect(order.adjustCharge).not.toHaveBeenCalled()
    expect(dialogText()).toContain('El apoyo no puede pasar del costo del envío ($176.80). Usa «Envío gratis».')
    fill('order-adjust-support', '150')
    await settle()
    expect(previewText()).toMatch(/Cobrodeenvíoalcliente\$56\.80a\$26\.80/)
    submit()
    await settle()
    expect(order.adjustCharge).toHaveBeenCalledWith({ preset: 'AMOUNT', value: 15000 }, 'Cliente frecuente')
  })

  it('«Volver al predeterminado» goes back to the computed charge once adjusted', async () => {
    const order = supportOrder(PER_PIECE, {}, { isChargeAdjusted: true, selection: { ...SELECTION, shippingChargeCents: 0, totalCents: 186700 }, shippingChargeCents: 0 })
    await openAdjust(order)
    expect(radio('DEFAULT').getAttribute('aria-disabled')).toBeNull()
    await choose('DEFAULT')
    expect(previewText()).toMatch(/Cobrodeenvíoalcliente\$0\.00a\$56\.80/)
    await writeReason('Se canceló la promoción')
    submit()
    await settle()
    expect(order.adjustCharge).toHaveBeenCalledWith({ preset: 'DEFAULT' }, 'Se canceló la promoción')
  })

  it('a failed save keeps the modal open with the server error (sent once, never retried)', async () => {
    const order = supportOrder(PER_PIECE, {}, { adjustCharge: vi.fn(async () => false), chargeError: 'La cotización venció.' })
    await openAdjust(order)
    await choose('FREE')
    await writeReason('Cliente frecuente')
    submit()
    await settle()
    expect(order.adjustCharge).toHaveBeenCalledTimes(1)
    expect(dialog()).not.toBeNull()
    expect(dialogText()).toContain('La cotización venció.')
  })

  it('after saving shows the value the backend returned; the preset is explained under «Por qué»', () => {
    const wrapper = mountSummary(
      supportOrder(PER_PIECE, {}, {
        isChargeAdjusted: true,
        // The backend answered 1 cent off the client preview: its value is the one shown.
        selection: { ...SELECTION, shippingChargeCents: 4421, totalCents: 191121, adjustment: { previousCents: 5680, newCents: 4421, computedCents: 5680, reason: 'x', userId: 'm1', preset: 'PERCENT', value: 75 } },
        shippingChargeCents: 4421,
        totalCents: 191121,
      }),
    )
    expect(wrapper.get('[data-testid="order-adjusted"]').text()).toBe('Cobro ajustado por gerente')
    expect(wrapper.get('[data-testid="order-charge-row"]').text()).toContain('$44.21')
    expect(wrapper.get('[data-testid="charge-why"]').text()).toContain('Ajuste de gerente · la tienda paga el 75 % del envío.')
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

  it('paquetería: a balance may remain, but the label needs the order fully paid (footer note)', () => {
    const wrapper = mountSummary(selectedOrder({ canCharge: true }))
    expect(wrapper.get('[data-testid="order-summary-note"]').text()).toBe('Puede quedar saldo; la guía se genera cuando el pedido esté pagado completo.')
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
    expect(wrapper.get('[data-testid="order-shipping-line"]').text()).toContain('Estafeta · Terrestre')
    expect(wrapper.get('[data-testid="order-insurance-toggle"]').text()).toContain('$45.00')
  })
})

// ENVIOS-02: when the own-route quote failed, the summary no longer says «Calculando…» forever.
describe('OrderSummaryPanel — a failed own-route quote (ENVIOS-02)', () => {
  it('says the charge could not be calculated instead of «Calculando el cargo del reparto…»', () => {
    const order = makeOrder({
      method: 'OWN_ROUTE',
      quoteStatus: 'error',
      quoteError: { code: 'PACKAGING_DATA_MISSING' },
      quoteErrorMessage: 'Faltan medidas o peso en productos',
    } as Partial<PosOrderController>)
    const wrapper = mountSummary(order)

    expect(wrapper.text()).not.toContain('Calculando el cargo del reparto')
    expect(wrapper.text()).toContain('No se pudo calcular el cargo del reparto. Revisa el aviso del pedido.')
  })
})
