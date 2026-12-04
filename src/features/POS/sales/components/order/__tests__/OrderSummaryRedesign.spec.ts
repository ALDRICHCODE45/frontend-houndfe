// ODD pos-sale-ux-redesign T4f (S9, S10; design 07 + 08 «Pasar a pedido»; audit #3, #4, #9).
// The «Cobro de envío al cliente» row is the control; the adjustment lives in a modal with
// choice cards, before → after, a required reason and «Guardar ajuste» disabled when nothing
// changes. After saving, every line of the summary reads from the same state. On phones the
// summary is a bottom bar that opens as a sheet. Real Nuxt UI + Reka tree (no modal mocks).
import { readFileSync } from 'node:fs'
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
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

async function settle() {
  await flushPromises()
  await new Promise((resolve) => setTimeout(resolve, 30))
  await flushPromises()
}

function mountSummary(order: PosOrderController, props: Record<string, unknown> = {}) {
  const container = document.createElement('div')
  document.body.append(container)
  const wrapper = mountWithUApp(OrderSummaryPanel, {
    props: { order, draft: makeDraft(), canAdjustCharge: true, ...props },
    attachTo: container,
  })
  unmounts.push(() => wrapper.vm.$.appContext.app.unmount())
  return wrapper
}

const dialog = () => document.body.querySelector<HTMLElement>('[role="dialog"]')
const inDialog = (selector: string) => dialog()?.querySelector<HTMLElement>(selector) ?? null
const saveButton = () => inDialog('[data-testid="order-adjust-submit"]') as HTMLButtonElement | null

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

const NO_SUPPORT_UPSELL: ShippingSupport = {
  policyVersion: 3,
  breakdown: [
    { type: 'PER_PIECE', amountCents: 0, applies: true },
    { type: 'FREE_FROM_TOTAL', amountCents: 0, applies: true },
  ],
  winningRule: null,
  cappedBy: null,
  freeShippingRemainingCents: 85590,
}

function carrierOrder(extra: Partial<PosOrderController> = {}, support: ShippingSupport | null = null) {
  const quote = makeQuote({
    options: [makeOption('opt_1', { recommended: true, ...(support ? { support, creditCents: 0, customerChargeCents: 17680 } : {}) })],
  })
  const base = support
    ? { selection: { ...SELECTION, shippingChargeComputedCents: 17680, shippingChargeCents: 17680 }, shippingChargeCents: 17680, totalCents: 204380 }
    : { selection: SELECTION, shippingChargeCents: 5680, totalCents: 192380 }
  return makeOrder({
    method: 'CARRIER',
    quote,
    quoteStatus: 'ready',
    selectedOptionId: 'opt_1',
    selectedOption: quote.options[0]!,
    ...base,
    ...extra,
  })
}

async function openAdjust(order: PosOrderController) {
  const wrapper = mountSummary(order)
  const trigger = wrapper.get('[data-testid="order-adjust-open"]')
  ;(trigger.element as HTMLElement).focus()
  await trigger.trigger('click')
  await settle()
  return { wrapper, trigger: trigger.element as HTMLElement }
}

async function choose(value: string) {
  inDialog(`[role="radio"][data-value="${value}"]`)!.click()
  await settle()
}

/** «Otro» reveals the reason field (T4k, board 07: 4 chips). */
async function writeReason(value: string) {
  const other = Array.from(dialog()!.querySelectorAll<HTMLButtonElement>('.hf-toggle-chip')).find((b) => b.textContent?.trim() === 'Otro')!
  if (other.getAttribute('aria-pressed') !== 'true') {
    other.click()
    await settle()
  }
  const reason = inDialog('[data-testid="order-adjust-reason"]') as HTMLTextAreaElement
  reason.value = value
  reason.dispatchEvent(new Event('input'))
  await settle()
}

describe('T4f — the charge row is the control', () => {
  it('the «Cobro de envío al cliente» row is a button named with the amount and «Ajustar cobro»', () => {
    const wrapper = mountSummary(carrierOrder())
    const row = wrapper.get('[data-testid="order-adjust-open"]')
    expect(row.element.tagName).toBe('BUTTON')
    expect(row.attributes('aria-label')).toBe('Cobro de envío al cliente: $56.80. Ajustar cobro')
    expect(row.text()).toContain('Cobro de envío al cliente')
    expect(row.text()).toContain('$56.80')
    // No icon-free text button anywhere (owner: «nunca me han gustado los botones texto»).
    expect(wrapper.text()).not.toContain('Ajustar cobro\n')
    expect(wrapper.find('[data-testid="order-adjust-form"]').exists()).toBe(false)
  })

  it('without the permission the row is plain text with a lock reason (no button)', () => {
    const wrapper = mountSummary(carrierOrder(), { canAdjustCharge: false })
    expect(wrapper.find('[data-testid="order-adjust-open"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="order-charge-row"]').text()).toContain('$56.80')
    expect(wrapper.get('[data-testid="order-adjust-locked"]').text()).toContain('Solo un gerente')
  })
})

describe('T4f — adjust modal', () => {
  it('opens a modal with the presets as choice cards', async () => {
    await openAdjust(carrierOrder())
    expect(dialog()).not.toBeNull()
    expect(dialog()!.textContent).toContain('Ajustar cobro de envío')
    const labels = Array.from(dialog()!.querySelectorAll('[role="radio"]')).map((el) => el.querySelector('.hf-radio-card__title')?.textContent?.trim())
    expect(labels).toEqual(['Envío gratis', 'Apoyo en porcentaje', 'Apoyo en monto', 'Cobrar un monto fijo', 'Volver al predeterminado'])
    // Nothing to undo yet.
    expect(inDialog('[role="radio"][data-value="DEFAULT"]')!.getAttribute('aria-disabled')).toBe('true')
  })

  it('«Guardar ajuste» is disabled until the charge changes, with «Este ajuste no cambia el cobro»', async () => {
    const order = carrierOrder()
    await openAdjust(order)
    expect(saveButton()!.disabled).toBe(true)
    // «Monto a cobrar» starts at today's charge: same before and after.
    await choose('MANUAL')
    expect(saveButton()!.disabled).toBe(true)
    expect(inDialog('[data-testid="order-adjust-same"]')!.textContent).toContain('Este ajuste no cambia el cobro')
    await choose('FREE')
    expect(saveButton()!.disabled).toBe(false)
    expect(inDialog('[data-testid="order-adjust-same"]')).toBeNull()
    const preview = inDialog('[data-testid="order-adjust-preview"]')!.textContent!
    expect(preview).toContain('$56.80')
    expect(preview).toContain('$0.00')
    expect(preview).toContain('$176.80')
    // A free shipping that is already free does not change anything either.
    const free = carrierOrder({ selection: { ...SELECTION, shippingChargeCents: 0 }, isChargeAdjusted: true })
    unmounts.splice(0).forEach((fn) => fn())
    document.body.innerHTML = ''
    await openAdjust(free)
    await choose('FREE')
    expect(saveButton()!.disabled).toBe(true)
  })

  it('saves the preset with the reason and closes', async () => {
    const order = carrierOrder()
    await openAdjust(order)
    await choose('FREE')
    Array.from(dialog()!.querySelectorAll<HTMLButtonElement>('.hf-toggle-chip')).find((b) => b.textContent?.trim() === 'Cliente frecuente')!.click()
    await settle()
    saveButton()!.click()
    await settle()
    expect(order.adjustCharge).toHaveBeenCalledExactlyOnceWith({ preset: 'FREE' }, 'Cliente frecuente')
    expect(dialog()).toBeNull()
  })

  it('Esc closes the modal and returns the focus to the charge row', async () => {
    const order = carrierOrder()
    const { trigger } = await openAdjust(order)
    expect(dialog()!.contains(document.activeElement)).toBe(true)
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await settle()
    expect(dialog()).toBeNull()
    expect(document.activeElement).toBe(trigger)
    expect(order.adjustCharge).not.toHaveBeenCalled()
  })
})

describe('T4f — summary consistency after «Envío gratis» (audit #9)', () => {
  function freeAdjusted() {
    return carrierOrder(
      {
        isChargeAdjusted: true,
        selection: {
          ...SELECTION,
          shippingChargeComputedCents: 17680,
          shippingChargeCents: 0,
          totalCents: 186700,
          adjustment: { previousCents: 17680, newCents: 0, computedCents: 17680, reason: 'Cliente frecuente', userId: 'm1', preset: 'FREE', value: null },
        },
        shippingChargeCents: 0,
        totalCents: 186700,
      },
      NO_SUPPORT_UPSELL,
    )
  }

  it('support, charge, upsell and total all read the adjusted state', () => {
    const wrapper = mountSummary(freeAdjusted())
    const charges = wrapper.get('[data-testid="order-charges"]')
    expect(charges.text()).not.toContain('no aplica a este pedido')
    expect(charges.text()).not.toContain('$56.80')
    const support = wrapper.get('[data-testid="order-support-line"]')
    expect(support.text()).toContain('Ajuste de gerente')
    expect(support.text()).toContain('−$176.80')
    expect(wrapper.get('[data-testid="order-adjust-open"]').text()).toContain('$0.00')
    expect(wrapper.get('[data-testid="order-adjusted"]').text()).toBe('Cobro ajustado por gerente')
    expect(wrapper.get('[data-testid="charge-why"]').text()).toContain('el cliente no paga envío')
    expect(wrapper.find('[data-testid="support-upsell"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="order-total"]').text()).toContain('$1,867.00')
  })

  it('a no-op keeps the «Cobro ajustado por gerente» label and says nothing changed', () => {
    const order = freeAdjusted()
    Object.assign(order, { chargeUnchangedNotice: 'El cobro ya era $0.00; sin cambios.' })
    const wrapper = mountSummary(order)
    expect(wrapper.get('[data-testid="order-adjusted"]').text()).toBe('Cobro ajustado por gerente')
    expect(wrapper.get('[data-testid="order-charge-unchanged"]').text()).toContain('El cobro ya era $0.00; sin cambios.')
  })

  it('unadjusted: the upsell shows and the support line follows the policy', () => {
    const wrapper = mountSummary(carrierOrder({}, NO_SUPPORT_UPSELL))
    expect(wrapper.get('[data-testid="support-none"]').text()).toContain('Política v3 · no aplica a este pedido')
    expect(wrapper.get('[data-testid="support-upsell"]').text()).toContain('Te faltan $855.90 en productos para envío gratis')
    expect(wrapper.find('[data-testid="order-adjusted"]').exists()).toBe(false)
  })
})

describe('T4f — free-shipping notice wraps, never cut (S9)', () => {
  it('has no fixed width, nowrap, truncation or pill shape', () => {
    const wrapper = mountSummary(carrierOrder({}, NO_SUPPORT_UPSELL))
    const notice = wrapper.get('[data-testid="support-upsell"]')
    expect(notice.classes().join(' ')).not.toMatch(/(^|\s)(truncate|whitespace-nowrap|line-clamp-\S+|w-\S+|max-w-\S+)(\s|$)/)
    const sfc = readFileSync('src/features/POS/sales/components/order/OrderSummaryPanel.vue', 'utf8')
    const rule = sfc.match(/\.order-summary-upsell\s*\{([^}]*)\}/)
    expect(rule).not.toBeNull()
    expect(rule![1]).not.toMatch(/nowrap|ellipsis|(^|[^-])width\s*:|max-width|999px/)
    expect(rule![1]).toMatch(/overflow-wrap:\s*anywhere/)
  })
})

describe('T4f — merchandise discount is in the order summary (audit #4)', () => {
  it('lines add up to the products line minus the named order discount', () => {
    const draft = makeDraft({
      merchandiseTotalCents: 177365,
      appliedOrderPromotion: { promotionId: 'pr1', discountType: 'percentage', discountValue: 5, discountAmountCents: 9335, discountTitle: 'Regalo de bienvenida' },
    })
    const wrapper = mountSummary(carrierOrder({ merchandiseCents: 177365 }), { draft })
    expect(wrapper.get('[data-testid="order-products"]').text()).toContain('$1,867.00')
    const discount = wrapper.get('[data-testid="order-discount"]')
    expect(discount.text()).toContain('Regalo de bienvenida · 5 %')
    expect(discount.text()).toContain('−$93.35')
  })

  it('no discount row when the lines already equal the products total', () => {
    const wrapper = mountSummary(carrierOrder())
    expect(wrapper.find('[data-testid="order-discount"]').exists()).toBe(false)
  })
})

// Independent verify of 5e19f7cf / 80225be0 (T4f, S9, S12).
describe('T4f verify — follow-ups', () => {
  const flat = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, '')
  const previewFlat = () => flat(inDialog('[data-testid="order-adjust-preview"]')?.textContent)

  it('(a) «Volver al predeterminado» can be saved when a saved adjustment lands on the policy charge', async () => {
    const order = carrierOrder({
      isChargeAdjusted: true,
      selection: {
        ...SELECTION,
        adjustment: { previousCents: 0, newCents: 5680, computedCents: 5680, reason: 'Corrección', userId: 'm1' },
      },
    })
    await openAdjust(order)
    expect(inDialog('[role="radio"][data-value="DEFAULT"]')!.getAttribute('aria-disabled')).toBeNull()
    await choose('DEFAULT')
    expect(saveButton()!.disabled).toBe(false)
    expect(inDialog('[data-testid="order-adjust-same"]')).toBeNull()
    await writeReason('Quitar el ajuste')
    saveButton()!.click()
    await settle()
    expect(order.adjustCharge).toHaveBeenCalledExactlyOnceWith({ preset: 'DEFAULT' }, 'Quitar el ajuste')
  })

  it('(a) a no-op that is not DEFAULT stays disabled with a saved adjustment', async () => {
    const order = carrierOrder({
      isChargeAdjusted: true,
      selection: { ...SELECTION, adjustment: { previousCents: 0, newCents: 5680, computedCents: 5680, reason: 'x', userId: 'm1' } },
    })
    await openAdjust(order)
    await choose('MANUAL')
    expect(saveButton()!.disabled).toBe(true)
  })

  function insuredOrder() {
    const quote = makeQuote({ options: [makeOption('opt_1', { recommended: true, insuranceCostCents: 4500 })] })
    return makeOrder({
      method: 'CARRIER',
      quote,
      quoteStatus: 'ready',
      selectedOptionId: 'opt_1',
      selectedOption: quote.options[0]!,
      insurance: { enabled: true, chargeToCustomer: true },
      declaredValueCents: 186700,
      selection: { ...SELECTION, shippingChargeComputedCents: 10180, shippingChargeCents: 10180, totalCents: 196880, insurance: { enabled: true, chargeToCustomer: true, costCents: 4500 } },
      shippingChargeCents: 10180,
      totalCents: 196880,
    })
  }

  it('(b) summary: «Cobro de envío al cliente» excludes insurance; «Seguro del envío» is its own line', () => {
    const wrapper = mountSummary(insuredOrder())
    expect(wrapper.get('[data-testid="order-adjust-open"]').text()).toContain('$56.80')
    const line = wrapper.get('[data-testid="order-insurance-toggle"]')
    expect(line.text()).toContain('Seguro del envío')
    expect(line.text()).toContain('$45.00')
    expect(wrapper.get('[data-testid="order-total"]').text()).toContain('$1,968.80')
  })

  it('(b) modal: the same two lines before → after, insurance added to the total', async () => {
    await openAdjust(insuredOrder())
    await choose('FREE')
    const preview = previewFlat()
    expect(preview).toMatch(/Cobrodeenvíoalcliente\$56\.80a\$0\.00/)
    expect(preview).toMatch(/Segurodelenvío\$45\.00a\$45\.00/)
    expect(preview).toMatch(/Totaldelpedido\$1,968\.80a\$1,912\.00/)
  })

  // T4g (L11): «Monto a cobrar» is the shipping charge only; the insurance is shown apart and added.
  it('(T4g) «Cobrar un monto fijo» with insurance: the field is the shipping only; the PUT body adds the insurance', async () => {
    const order = insuredOrder()
    await openAdjust(order)
    await choose('MANUAL')
    const amount = inDialog('[data-testid="order-adjust-amount"]') as HTMLInputElement
    // Starts at today's shipping charge without insurance, and saving it would change nothing.
    expect(amount.value).toContain('56.80')
    expect(flat(inDialog('label[for="order-adjust-amount"]')?.textContent)).toBe('Montoquepagaelcliente(sinseguro)')
    expect(flat(inDialog('[data-testid="order-adjust-amount-insurance"]')?.textContent)).toBe('+$45.00deseguro')
    expect(saveButton()!.disabled).toBe(true)

    amount.value = '30'
    amount.dispatchEvent(new Event('input', { bubbles: true }))
    amount.dispatchEvent(new Event('change', { bubbles: true }))
    await settle()
    const preview = previewFlat()
    expect(preview).toMatch(/Cobrodeenvíoalcliente\$56\.80a\$30\.00/)
    expect(preview).toMatch(/Segurodelenvío\$45\.00a\$45\.00/)
    expect(preview).toMatch(/Totaldelpedido\$1,968\.80a\$1,942\.00/)

    await writeReason('Cliente frecuente')
    saveButton()!.click()
    await settle()
    // Same request as before: `chargeCents` is the whole selection charge (shipping + insurance).
    expect(order.adjustCharge).toHaveBeenCalledExactlyOnceWith(3000 + 4500, 'Cliente frecuente')
  })

  it('(c) the order promotion row shows its own amount; the rest is «Otros descuentos»', () => {
    const draft = makeDraft({
      merchandiseTotalCents: 172365,
      appliedOrderPromotion: { promotionId: 'pr1', discountType: 'percentage', discountValue: 5, discountAmountCents: 9335, discountTitle: 'Regalo de bienvenida' },
      unattributedDiscountCents: 5000,
    } as Partial<ReturnType<typeof makeDraft>>)
    const wrapper = mountSummary(carrierOrder({ merchandiseCents: 172365 }), { draft })
    const promo = wrapper.get('[data-testid="order-discount"]')
    expect(promo.text()).toContain('Regalo de bienvenida · 5 %')
    expect(promo.text()).toContain('−$93.35')
    const other = wrapper.get('[data-testid="order-discount-other"]')
    expect(other.text()).toContain('Otros descuentos')
    expect(other.text()).toContain('−$50.00')
  })

  it('(c) a manual sale discount next to the order promotion is split the same way', () => {
    const draft = makeDraft({
      merchandiseTotalCents: 167365,
      appliedOrderPromotion: { promotionId: 'pr1', discountType: 'amount', discountValue: 9335, discountAmountCents: 9335, discountTitle: 'Buen Fin' },
    })
    const wrapper = mountSummary(carrierOrder({ merchandiseCents: 167365 }), { draft })
    expect(wrapper.get('[data-testid="order-discount"]').text()).toContain('−$93.35')
    expect(wrapper.get('[data-testid="order-discount-other"]').text()).toContain('−$100.00')
  })

  it('(d) a selection of an older quote is not the one on screen (quoteId compared)', () => {
    const wrapper = mountSummary(
      carrierOrder({
        isChargeAdjusted: true,
        selection: {
          ...SELECTION,
          quoteId: 'shq_old',
          shippingChargeCents: 0,
          adjustment: { previousCents: 5680, newCents: 0, computedCents: 5680, reason: 'x', userId: 'm1', preset: 'FREE', value: null },
        },
      }),
    )
    const row = wrapper.get('[data-testid="order-adjust-open"]')
    expect(row.text()).toContain('$56.80')
    expect(wrapper.find('[data-testid="order-adjusted"]').exists()).toBe(false)
    expect((row.element as HTMLButtonElement).disabled).toBe(true)
  })

  it('(e) ✕ closes the modal without saving and returns the focus to the row', async () => {
    const order = carrierOrder()
    const { trigger } = await openAdjust(order)
    const close = inDialog('button[aria-label="Cerrar"]')
    expect(close).not.toBeNull()
    close!.click()
    await settle()
    expect(dialog()).toBeNull()
    expect(document.activeElement).toBe(trigger)
    expect(order.adjustCharge).not.toHaveBeenCalled()
  })
})

describe('T4f — phone: summary in a bottom bar that opens as a sheet (audit #3)', () => {
  it('compact renders only the bar in the flow; the sheet opens with the full summary', async () => {
    const order = carrierOrder({ canCharge: true })
    const wrapper = mountSummary(order, { compact: true })
    const bar = wrapper.get('[data-testid="order-summary-bar"]')
    const toggle = bar.get('[data-testid="order-summary-toggle"]')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(toggle.text()).toContain('$1,923.80')
    // The delivery options are not covered: no summary body in the page flow.
    expect(wrapper.find('[data-testid="order-charges"]').exists()).toBe(false)
    await toggle.trigger('click')
    await settle()
    expect(toggle.attributes('aria-expanded')).toBe('true')
    const sheet = dialog()
    expect(sheet).not.toBeNull()
    expect(sheet!.querySelector('[data-testid="order-charges"]')).not.toBeNull()
    await bar.get('[data-testid="order-charge"]').trigger('click')
    expect(wrapper.emitted('charge')).toHaveLength(1)
  })
})

// ── T4k (S9, S10; owner L22; board07-gap.md tables 1, 2, 5) ──────────────────
describe('T4k — summary as board 07', () => {
  const flatText = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim()
  const sfc = readFileSync('src/features/POS/sales/components/order/OrderSummaryPanel.vue', 'utf8')

  const POLICY: ShippingSupport = {
    policyVersion: 3,
    breakdown: [
      { type: 'PER_PIECE', amountCents: 0, applies: true, rule: { amountCents: 12000, minUnitPriceCents: 50000, qualifyingUnits: 0 } },
      { type: 'FREE_FROM_TOTAL', amountCents: 0, applies: true, rule: { minOrderTotalCents: 150000 } },
    ],
    winningRule: null,
    cappedBy: null,
    freeShippingRemainingCents: 85590,
  }

  function adjustedFree(extra: Partial<PosOrderController> = {}) {
    return carrierOrder(
      {
        isChargeAdjusted: true,
        selection: {
          ...SELECTION,
          shippingChargeComputedCents: 17680,
          shippingChargeCents: 0,
          totalCents: 186700,
          adjustment: { previousCents: 17680, newCents: 0, computedCents: 17680, reason: 'Cliente frecuente', userId: 'm1', preset: 'FREE', value: null },
        },
        shippingChargeCents: 0,
        totalCents: 186700,
        ...extra,
      },
      POLICY,
    )
  }

  /** The draft as the server reread it after the save: the adjustment row has who and when. */
  function adjustedDraft(createdAt: string) {
    return makeDraft({
      order: {
        deliveryMethod: 'CARRIER',
        shipping: {
          quoteId: 'shq_1',
          quoteExpiresAt: '2099-01-01T00:00:00.000Z',
          selectedOptionId: 'opt_1',
          provider: 'ENVIOS_PERROS',
          carrier: 'Estafeta',
          service: 'Terrestre',
          etaDays: 5,
          costCents: 17680,
          creditCents: 0,
          insuranceCostCents: null,
          insuranceChargedToCustomer: null,
          computedChargeCents: 17680,
          chargeCents: 0,
          adjustments: [
            { kind: 'CHARGE', previousCents: 17680, newCents: 0, reason: 'Cliente frecuente', userId: 'm1', userName: 'Patricia Gómez', createdAt, preset: 'FREE', value: null },
          ],
        },
      },
    } as unknown as Partial<ReturnType<typeof makeDraft>>)
  }

  it('header: «Resumen del pedido» with the delivery method badge, no customer subtitle', () => {
    const wrapper = mountSummary(carrierOrder({}, POLICY))
    const header = wrapper.get('[data-testid="order-summary"] > header')
    expect(header.get('[data-testid="order-summary-method"]').text()).toBe('Paquetería')
    expect(header.text()).not.toContain('Mariana')
    expect(header.text()).not.toContain('Pedido\n')
  })

  it('the items list is open, with each line total', () => {
    const wrapper = mountSummary(carrierOrder({}, POLICY))
    const toggle = wrapper.get('[data-testid="order-items-toggle"]')
    expect(toggle.attributes('aria-expanded')).toBe('true')
    expect(toggle.text()).toBe('2 productos · 3 unidades')
    const items = wrapper.get(`#${toggle.attributes('aria-controls')}`)
    expect((items.element as HTMLElement).style.display).not.toBe('none')
    expect(items.text()).toContain('Arena aglomerante 10 kg × 2')
    expect(items.text()).toContain('$578.00')
  })

  it('row order: Envío → Apoyo de envío → charge row → notice → «Por qué este cobro»', () => {
    const wrapper = mountSummary(carrierOrder({}, POLICY))
    const charges = wrapper.get('[data-testid="order-charges"]').element
    const order = Array.from(charges.querySelectorAll('[data-testid]'))
      .map((el) => el.getAttribute('data-testid'))
      .filter((id) => ['order-shipping-line', 'support-none', 'order-adjust-open', 'support-upsell', 'charge-why-toggle'].includes(id!))
    expect(order).toEqual(['order-shipping-line', 'support-none', 'order-adjust-open', 'support-upsell', 'charge-why-toggle'])
    expect(charges.textContent).not.toContain('Costo del envío')
    expect(charges.textContent).not.toContain('Por qué este apoyo')
  })

  it('«Envío» names the service and the delivery time; «Apoyo de envío» names the policy', () => {
    const wrapper = mountSummary(carrierOrder({}, POLICY))
    const shipping = wrapper.get('[data-testid="order-shipping-line"]')
    expect(shipping.text()).toBe('EnvíoEstafeta · Terrestre · 5 días$176.80')
    const support = wrapper.get('[data-testid="support-none"]')
    expect(support.text()).toBe('Apoyo de envío Política v3 · no aplica a este pedido$0.00')
  })

  it('charge row: «Toca para ajustar (gerente)», the amount in the accessible name, amount 16 px centred, 36 px pen', () => {
    const wrapper = mountSummary(carrierOrder({}, POLICY))
    const row = wrapper.get('[data-testid="order-adjust-open"]')
    expect(row.text()).toContain('Toca para ajustar (gerente)')
    expect(row.attributes('aria-label')).toBe('Cobro de envío al cliente: $176.80. Ajustar cobro')
    const amount = sfc.match(/\.order-charge-row__amount\s*\{([^}]*)\}/)![1]!
    expect(amount).toMatch(/font-size:\s*16px/)
    const grid = sfc.match(/\.order-charge-row\s*\{([^}]*)\}/)![1]!
    expect(grid).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)\s+auto\s+36px/)
    expect(grid).toMatch(/align-items:\s*center/)
  })

  it('free-shipping notice: gold, «en productos» and the threshold', () => {
    const wrapper = mountSummary(carrierOrder({}, POLICY))
    expect(wrapper.get('[data-testid="support-upsell"]').text()).toBe('Te faltan $855.90 en productos para envío gratis (desde $1,500.00)')
    const rule = sfc.match(/\.order-summary-upsell\s*\{([^}]*)\}/)![1]!
    expect(rule).toMatch(/background-color:\s*var\(--hf-gold-soft\)/)
    expect(rule).toMatch(/color:\s*var\(--hf-gold-ink\)/)
  })

  it('«Por qué este cobro» explains each rule in a sentence', async () => {
    const wrapper = mountSummary(carrierOrder({}, POLICY))
    const toggle = wrapper.get('[data-testid="charge-why-toggle"]')
    expect(toggle.text()).toBe('Por qué este cobro')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    await toggle.trigger('click')
    const lines = wrapper.findAll('[data-testid="charge-why"] li').map((li) => flatText(li.text()))
    expect(lines).toEqual([
      '$120 por pieza de más de $500 — no aplica: ninguna pieza pasa de $500.',
      'Envío gratis desde $1,500 — no aplica: te faltan $855.90.',
      'Política v3 · se da el apoyo más alto, no se suman.',
    ])
  })

  it('insurance is a compact «Seguro del envío» row under the charge row; its options open from it', async () => {
    const wrapper = mountSummary(carrierOrder({}, POLICY))
    const charges = wrapper.get('[data-testid="order-charges"]').element
    const ids = Array.from(charges.querySelectorAll('[data-testid]')).map((el) => el.getAttribute('data-testid'))
    expect(ids.indexOf('order-insurance')).toBe(ids.indexOf('order-adjust-open') + 1)
    const toggle = wrapper.get('[data-testid="order-insurance-toggle"]')
    expect(toggle.text()).toContain('Seguro del envío')
    expect(toggle.text()).toContain('Sin seguro')
    expect(wrapper.find('[data-testid="order-insurance-switch"]').exists()).toBe(false)
    await toggle.trigger('click')
    expect(wrapper.find('[data-testid="order-insurance-switch"]').exists()).toBe(true)
  })

  it('footer: total, «Puede quedar saldo…» note and «Cobrar pedido»; the note is not in the body', () => {
    const wrapper = mountSummary(carrierOrder({ canCharge: true }, POLICY))
    const foot = wrapper.get('.sales-pos-order-summary__foot')
    expect(foot.get('[data-testid="order-summary-note"]').text()).toBe('Puede quedar saldo; la guía se genera cuando el pedido esté pagado completo.')
    expect(wrapper.get('.sales-pos-order-summary__body').text()).not.toContain('Puede quedar saldo')
  })

  it('adjusted: who and when on the charge row, the plain tag, the apoyo reason and «Por qué» explaining it', () => {
    const at = new Date(2026, 11, 4, 13, 58).toISOString()
    const wrapper = mountSummary(adjustedFree(), { draft: adjustedDraft(at) })
    const row = wrapper.get('[data-testid="order-adjust-open"]')
    expect(row.get('[data-testid="order-adjusted-by"]').text()).toBe('Patricia Gómez · 13:58')
    expect(row.get('[data-testid="order-adjusted"]').text()).toBe('Cobro ajustado por gerente')
    expect(row.attributes('aria-label')).toBe('Cobro de envío al cliente: $0.00. Ajustar cobro')
    const support = wrapper.get('[data-testid="order-support-line"]')
    expect(support.text()).toBe('Apoyo de envío Ajuste de gerente · Cliente frecuente−$176.80')
    const why = wrapper.get('[data-testid="charge-why"]')
    expect(flatText(why.text())).toContain('Ajuste de gerente · el cliente no paga envío. Reemplaza la política de apoyo en este pedido.')
    expect(flatText(why.text())).toContain('Política v3 · se da el apoyo más alto, no se suman.')
  })

  it('«Por qué este cobro» opens on its own after an adjustment, even if it was closed by hand before', async () => {
    const order = carrierOrder({}, POLICY)
    const wrapper = mountSummary(order)
    const toggle = wrapper.get('[data-testid="charge-why-toggle"]')
    await toggle.trigger('click')
    await toggle.trigger('click')
    expect(wrapper.find('[data-testid="charge-why"]').exists()).toBe(false)
    Object.assign(order, {
      isChargeAdjusted: true,
      selection: { ...order.selection!, shippingChargeCents: 0, adjustment: { previousCents: 17680, newCents: 0, computedCents: 17680, reason: 'x', userId: 'm1', preset: 'FREE', value: null } },
    })
    await flushPromises()
    expect(wrapper.get('[data-testid="charge-why"]').text()).toContain('el cliente no paga envío')
  })

  it('adjusted: who and when straight from the save answer (handoff 41: userName, createdAt), before any reread', () => {
    const at = new Date(2026, 11, 4, 9, 7).toISOString()
    const order = adjustedFree()
    Object.assign(order, {
      selection: { ...order.selection!, adjustment: { ...order.selection!.adjustment!, userName: 'Luis Pérez', createdAt: at } },
    })
    const wrapper = mountSummary(order)
    expect(wrapper.get('[data-testid="order-adjusted-by"]').text()).toBe('Luis Pérez · 09:07')
  })

  it('adjusted without the reread yet: no who/when, the tag still shows', () => {
    const wrapper = mountSummary(adjustedFree())
    expect(wrapper.find('[data-testid="order-adjusted-by"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="order-adjusted"]').text()).toBe('Cobro ajustado por gerente')
  })

  it('phone sheet: the summary body gets a real height (never the 16 px flex-basis collapse)', async () => {
    const wrapper = mountSummary(carrierOrder({ canCharge: true }, POLICY), { compact: true })
    await wrapper.get('[data-testid="order-summary-toggle"]').trigger('click')
    await settle()
    const aside = dialog()!.querySelector('[data-testid="order-summary"]')!
    expect(aside.classList.contains('sales-pos-order-summary--sheet')).toBe(true)
    const body = aside.querySelector('.sales-pos-order-summary__body')!
    expect(body.classList.contains('order-summary-body--sheet')).toBe(true)
    const sheetBody = sfc.match(/\.order-summary-body--sheet\s*\{([^}]*)\}/)![1]!
    expect(sheetBody).toMatch(/flex:\s*0 1 auto/)
    expect(sheetBody).toMatch(/overflow-y:\s*auto/)
    const sheet = sfc.match(/\.sales-pos-order-summary--sheet\s*\{([^}]*)\}/)![1]!
    expect(sheet).toMatch(/height:\s*auto/)
    expect(aside.querySelector('[data-testid="order-summary-grab"]')).not.toBeNull()
  })
})
