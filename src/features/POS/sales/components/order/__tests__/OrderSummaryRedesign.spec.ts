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

describe('T4f — the charge row is the control', () => {
  it('the «Cobro de envío al cliente» row is a button named «Ajustar cobro de envío» with the amount', () => {
    const wrapper = mountSummary(carrierOrder())
    const row = wrapper.get('[data-testid="order-adjust-open"]')
    expect(row.element.tagName).toBe('BUTTON')
    expect(row.attributes('aria-label')).toBe('Ajustar cobro de envío')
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
    expect(labels).toEqual(['Envío gratis', '% de apoyo', 'Monto de apoyo', 'Monto a cobrar', 'Volver al predeterminado'])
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
    const reason = inDialog('[data-testid="order-adjust-reason"]') as HTMLTextAreaElement
    reason.value = 'Cliente frecuente'
    reason.dispatchEvent(new Event('input'))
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
    expect(charges.text()).not.toContain('Sin apoyo')
    expect(charges.text()).not.toContain('$56.80')
    const support = wrapper.get('[data-testid="order-support-line"]')
    expect(support.text()).toContain('Ajuste de gerente')
    expect(support.text()).toContain('−$176.80')
    expect(wrapper.get('[data-testid="order-adjust-open"]').text()).toContain('$0.00')
    expect(wrapper.get('[data-testid="order-adjusted"]').text()).toContain('Cobro ajustado por gerente · Envío gratis')
    expect(wrapper.find('[data-testid="support-upsell"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="order-total"]').text()).toContain('$1,867.00')
  })

  it('a no-op keeps the «Cobro ajustado por gerente · …» label and says nothing changed', () => {
    const order = freeAdjusted()
    Object.assign(order, { chargeUnchangedNotice: 'El cobro ya era $0.00; sin cambios.' })
    const wrapper = mountSummary(order)
    expect(wrapper.get('[data-testid="order-adjusted"]').text()).toContain('Cobro ajustado por gerente · Envío gratis')
    expect(wrapper.get('[data-testid="order-charge-unchanged"]').text()).toContain('El cobro ya era $0.00; sin cambios.')
  })

  it('unadjusted: the upsell shows and the support line follows the policy', () => {
    const wrapper = mountSummary(carrierOrder({}, NO_SUPPORT_UPSELL))
    expect(wrapper.get('[data-testid="support-none"]').text()).toContain('Sin apoyo')
    expect(wrapper.get('[data-testid="support-upsell"]').text()).toContain('Te faltan $855.90 para envío gratis')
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
    const reason = inDialog('[data-testid="order-adjust-reason"]') as HTMLTextAreaElement
    reason.value = 'Quitar el ajuste'
    reason.dispatchEvent(new Event('input'))
    await settle()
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
    const line = wrapper.get('[data-testid="order-insurance-line"]')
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
  it('(T4g) «Monto a cobrar» with insurance: the field is the shipping only; the PUT body adds the insurance', async () => {
    const order = insuredOrder()
    await openAdjust(order)
    await choose('MANUAL')
    const amount = inDialog('[data-testid="order-adjust-amount"]') as HTMLInputElement
    // Starts at today's shipping charge without insurance, and saving it would change nothing.
    expect(amount.value).toContain('56.80')
    expect(flat(inDialog('label[for="order-adjust-amount"]')?.textContent)).toBe('Cobrodeenvíoalcliente(sinseguro)')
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

    const reason = inDialog('[data-testid="order-adjust-reason"]') as HTMLTextAreaElement
    reason.value = 'Cliente frecuente'
    reason.dispatchEvent(new Event('input'))
    await settle()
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
