// ODD pos-sale-ux-redesign T4k (S9, S10; owner L22; gap list board07-gap.md table 3).
// «Ajustar cobro de envío» as board 07 frame 2 and «Sin cambio»: 620 px, cards in 2 columns with
// the board's titles and the live result inside each card, editable values (50 % / $100 by
// default), preview Cobro → Apoyo → Total, the reason as 4 chips where «Otro» reveals the text
// field, and the plain «Este ajuste no cambia el cobro.» in the footer. Request bodies unchanged.
import { readFileSync } from 'node:fs'
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { mountWithUApp } from '@/test/mountWithUApp'
import OrderSummaryPanel from '../OrderSummaryPanel.vue'
import { makeDraft, makeOption, makeOrder, makeQuote } from './orderFixtures'
import type { PosOrderController } from '@/features/shipping/pos-order/composables/usePosOrder'
import type { SelectionResponse } from '@/features/shipping/pos-order/interfaces/pos-order.types'

const sfc = readFileSync('src/features/POS/sales/components/order/OrderChargeAdjustModal.vue', 'utf8')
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

function carrierOrder(extra: Partial<PosOrderController> = {}) {
  const quote = makeQuote({ options: [makeOption('opt_1', { recommended: true })] })
  return makeOrder({
    method: 'CARRIER',
    quote,
    quoteStatus: 'ready',
    selectedOptionId: 'opt_1',
    selectedOption: quote.options[0]!,
    selection: SELECTION,
    shippingChargeCents: 5680,
    totalCents: 192380,
    ...extra,
  })
}

const dialog = () => document.body.querySelector<HTMLElement>('[role="dialog"]')
const inDialog = (selector: string) => dialog()?.querySelector<HTMLElement>(selector) ?? null
const card = (value: string) => inDialog(`[role="radio"][data-value="${value}"]`)!
const flat = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim()
const saveButton = () => inDialog('[data-testid="order-adjust-submit"]') as HTMLButtonElement

async function openAdjust(order: PosOrderController) {
  const container = document.createElement('div')
  document.body.append(container)
  const wrapper = mountWithUApp(OrderSummaryPanel, {
    props: { order, draft: makeDraft(), canAdjustCharge: true },
    attachTo: container,
  })
  unmounts.push(() => wrapper.vm.$.appContext.app.unmount())
  await wrapper.get('[data-testid="order-adjust-open"]').trigger('click')
  await settle()
  return wrapper
}

async function choose(value: string) {
  card(value).click()
  await settle()
}

function fill(testId: string, value: string) {
  const el = inDialog(`[data-testid="${testId}"]`) as HTMLInputElement | HTMLTextAreaElement
  el.value = value
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

describe('T4k — adjust modal as board 07', () => {
  it('is 620 px wide and says what the service costs, what the customer pays and «solo gerentes»', async () => {
    await openAdjust(carrierOrder())
    expect(dialog()!.className).toContain('sm:max-w-[620px]')
    expect(flat(dialog()!.textContent)).toContain('Estafeta · Terrestre cuesta $176.80 · hoy el cliente paga $56.80 · solo gerentes')
  })

  it('cards carry the board titles in a 2-column grid', async () => {
    await openAdjust(carrierOrder())
    const titles = Array.from(dialog()!.querySelectorAll('[role="radio"] .hf-radio-card__title')).map((el) => el.textContent?.trim())
    expect(titles).toEqual(['Envío gratis', 'Apoyo en porcentaje', 'Apoyo en monto', 'Cobrar un monto fijo', 'Volver al predeterminado'])
    expect(inDialog('[role="radiogroup"]')!.classList.contains('order-adjust-cards')).toBe(true)
    const rule = sfc.match(/\.order-adjust-cards\s*\{([^}]*)\}/)
    expect(rule?.[1]).toMatch(/grid-template-columns:\s*repeat\(2,/)
  })

  it('each card shows its live result (50 % / $100 by default, as the board)', async () => {
    await openAdjust(carrierOrder())
    const desc = (value: string) => flat(card(value).querySelector('.hf-radio-card__desc')?.textContent)
    expect(desc('FREE')).toBe('El cliente no paga envío')
    expect(desc('PERCENT')).toBe('50 % del envío → cobra $88.40')
    expect(desc('AMOUNT')).toBe('$100.00 de apoyo → cobra $76.80')
    expect(desc('MANUAL')).toBe('Escribe cuánto paga el cliente')
    expect(desc('DEFAULT')).toBe('No hay ajuste guardado')
  })

  it('the value stays editable inside the selected card and the card result follows it', async () => {
    const order = carrierOrder()
    await openAdjust(order)
    await choose('PERCENT')
    const percent = card('PERCENT').closest('.hf-radio-card')!.querySelector<HTMLInputElement>('[data-testid="order-adjust-percent"]')!
    expect(percent.value).toBe('50')
    fill('order-adjust-percent', '25')
    await settle()
    expect(flat(card('PERCENT').querySelector('.hf-radio-card__desc')?.textContent)).toBe('25 % del envío → cobra $132.60')
    await choose('AMOUNT')
    const amount = card('AMOUNT').closest('.hf-radio-card')!.querySelector<HTMLInputElement>('[data-testid="order-adjust-support"]')!
    expect(amount.value).toContain('100.00')
    await choose('MANUAL')
    const fixed = card('MANUAL').closest('.hf-radio-card')!.querySelector('label[for="order-adjust-amount"]')
    expect(flat(fixed?.textContent)).toBe('Monto que paga el cliente')
  })

  it('opens on «Cobrar un monto fijo» at today\'s charge: «Después» has values and Guardar is disabled', async () => {
    await openAdjust(carrierOrder())
    expect(card('MANUAL').getAttribute('aria-checked')).toBe('true')
    expect(saveButton().disabled).toBe(true)
    expect(flat(inDialog('[data-testid="order-adjust-same"]')?.textContent)).toBe('Este ajuste no cambia el cobro.')
    expect(flat(inDialog('[data-testid="order-adjust-preview"]')?.textContent)).not.toContain('—')
    // Plain muted text, not a soft pill (gap 3.11).
    const rule = sfc.match(/\.order-adjust__same\s*\{([^}]*)\}/)
    expect(rule?.[1] ?? '').not.toMatch(/background/)
  })

  it('preview rows read Cobro → Apoyo → Total', async () => {
    await openAdjust(carrierOrder())
    await choose('FREE')
    const labels = Array.from(dialog()!.querySelectorAll('[data-testid="order-adjust-preview"] [data-row]')).map((el) => el.getAttribute('data-row'))
    expect(labels).toEqual(['charge', 'support', 'total'])
    const text = flat(inDialog('[data-testid="order-adjust-preview"]')?.textContent).replace(/\s+/g, '')
    expect(text).toMatch(/Cobrodeenvíoalcliente\$56\.80a\$0\.00Apoyodelatienda\$120\.00a\$176\.80Totaldelpedido\$1,923\.80a\$1,867\.00/)
  })

  it('the reason is 4 chips; «Otro» reveals the text field and its text is sent', async () => {
    const order = carrierOrder()
    await openAdjust(order)
    await choose('FREE')
    const chips = Array.from(dialog()!.querySelectorAll<HTMLButtonElement>('[aria-label="Motivo"] .hf-toggle-chip'))
    expect(chips.map((chip) => chip.textContent?.trim())).toEqual(['Cliente frecuente', 'Compensación por retraso', 'Error en la cotización', 'Otro'])
    expect(inDialog('[data-testid="order-adjust-reason"]')).toBeNull()
    chips[3]!.click()
    await settle()
    expect(chips[3]!.getAttribute('aria-pressed')).toBe('true')
    expect(inDialog('[data-testid="order-adjust-reason"]')).not.toBeNull()
    fill('order-adjust-reason', 'Lo pidió el dueño')
    await settle()
    saveButton().click()
    await settle()
    expect(order.adjustCharge).toHaveBeenCalledExactlyOnceWith({ preset: 'FREE' }, 'Lo pidió el dueño')
  })

  it('without a reason it asks to choose one and sends nothing', async () => {
    const order = carrierOrder()
    await openAdjust(order)
    await choose('FREE')
    saveButton().click()
    await settle()
    expect(order.adjustCharge).not.toHaveBeenCalled()
    expect(flat(dialog()!.textContent)).toContain('Elige el motivo del ajuste.')
  })

  it('the default 50 % is sent as is (body unchanged)', async () => {
    const order = carrierOrder()
    await openAdjust(order)
    await choose('PERCENT')
    Array.from(dialog()!.querySelectorAll<HTMLButtonElement>('.hf-toggle-chip')).find((b) => b.textContent?.trim() === 'Error en la cotización')!.click()
    await settle()
    saveButton().click()
    await settle()
    expect(order.adjustCharge).toHaveBeenCalledExactlyOnceWith({ preset: 'PERCENT', value: 50 }, 'Error en la cotización')
  })
})
