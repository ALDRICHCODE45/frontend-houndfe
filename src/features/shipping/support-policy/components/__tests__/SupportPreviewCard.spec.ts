import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import SupportPreviewCard from '../SupportPreviewCard.vue'
import { defaultSample } from '../../utils/previewSample'
import type { SupportPolicyBody, SupportPreviewResult } from '../../interfaces/support-policy.types'

const policy: SupportPolicyBody = {
  rules: [
    { type: 'PER_PIECE', amountCents: 12000, minUnitPriceCents: 50000 },
    { type: 'FREE_FROM_TOTAL', minOrderTotalCents: 250000 },
    { type: 'PERCENT_OF_COST', percent: 50 },
  ],
  appliesTo: { carrier: true, ownRouteSurcharge: false },
  maxPerOrderCents: 10000,
  botEscalation: { orderTotalAboveCents: null, supportAboveCents: null },
}

const result: SupportPreviewResult = {
  supportCents: 12000,
  customerChargeCents: 5680,
  winningRule: 'PER_PIECE',
  breakdown: [
    { type: 'PER_PIECE', amountCents: 12000, applies: true },
    { type: 'FREE_FROM_TOTAL', amountCents: 0, applies: true },
    { type: 'PERCENT_OF_COST', amountCents: 8840, applies: true },
  ],
  cappedBy: null,
  freeShippingRemainingCents: 47400,
  wouldEscalateBot: { escalate: false, reasonCode: null },
  policyVersion: null,
}

function mountCard(props: Record<string, unknown> = {}) {
  return mount(SupportPreviewCard, {
    attachTo: document.body,
    props: { sample: defaultSample(), result, policy, loading: false, error: false, blocked: false, ...props },
  })
}

afterEach(() => { document.body.innerHTML = '' })

function lastSample(wrapper: ReturnType<typeof mountCard>) {
  const calls = wrapper.emitted<[ReturnType<typeof defaultSample>]>('update:sample') ?? []
  return calls[calls.length - 1]![0]
}

describe('SupportPreviewCard — «Prueba con un pedido» (S3, S8, S10)', () => {
  it('shows the support per rule with the winner marked «Gana», the charge and the upsell', () => {
    const wrapper = mountCard()
    const rows = wrapper.findAll('[data-testid="preview-row"]')
    expect(rows).toHaveLength(3)
    expect(rows[0]!.text()).toContain('Por pieza')
    expect(rows[0]!.text()).toContain('Gana')
    expect(rows[0]!.text()).toContain('$120.00')
    expect(rows[1]!.text()).not.toContain('Gana')
    expect(rows[1]!.text()).toContain('No aplica: te faltan $474')
    expect(rows[2]!.text()).toContain('$88.40')
    expect(wrapper.get('[data-testid="preview-charge"]').text()).toContain('$56.80')
    expect(wrapper.get('[data-testid="preview-support"]').text()).toContain('−$120.00')
    expect(wrapper.get('[data-testid="preview-upsell"]').text()).toBe('Te faltan $474.00 para envío gratis')
    expect(wrapper.get('[data-testid="preview-bot"]').text()).toContain('El chatbot lo resolvería solo')
    expect(wrapper.get('[data-testid="preview-total"]').text()).toContain('$2,026.00')
  })

  it('greys out a rule that does not apply and explains it', () => {
    const wrapper = mountCard({
      result: { ...result, supportCents: 0, customerChargeCents: 17680, winningRule: null, freeShippingRemainingCents: null, breakdown: [{ type: 'PER_PIECE', amountCents: 0, applies: false }] },
    })
    const row = wrapper.get('[data-testid="preview-row"]')
    expect(row.attributes('data-applies')).toBe('false')
    expect(row.text()).toContain('No aplica a este tipo de envío')
    expect(wrapper.find('[data-testid="preview-upsell"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="preview-support"]').text()).toContain('Sin apoyo')
  })

  it('winningRule null (FREE zone): «Sin apoyo», no «Gana» and no upsell', () => {
    const wrapper = mountCard({
      result: { ...result, supportCents: 0, customerChargeCents: 0, winningRule: null, freeShippingRemainingCents: null },
    })
    expect(wrapper.text()).not.toContain('Gana')
    expect(wrapper.get('[data-testid="preview-support"]').text()).toContain('Sin apoyo')
    expect(wrapper.find('[data-testid="preview-upsell"]').exists()).toBe(false)
  })

  it('a draft error from the preview is shown in words', () => {
    const wrapper = mountCard({ result: null, error: true, errorMessage: 'Por pieza: el valor está fuera del rango permitido.' })
    expect(wrapper.get('[role="alert"]').text()).toContain('Por pieza: el valor está fuera del rango permitido.')
  })

  it('says when the support was capped by the cost or by the max per order', () => {
    expect(mountCard({ result: { ...result, cappedBy: 'COST' } }).get('[data-testid="preview-capped"]').text())
      .toBe('El apoyo se limitó al costo del envío.')
    document.body.innerHTML = ''
    expect(mountCard({ result: { ...result, cappedBy: 'MAX_PER_ORDER' } }).get('[data-testid="preview-capped"]').text())
      .toBe('El apoyo se limitó al tope por pedido ($100).')
  })

  it('says when the chatbot would hand the order to a person', () => {
    const order = mountCard({ result: { ...result, wouldEscalateBot: { escalate: true, reasonCode: 'ORDER_OVER_LIMIT' } } })
    expect(order.get('[data-testid="preview-bot"]').text()).toBe('El chatbot lo pasaría a una persona: el pedido supera el límite.')
    document.body.innerHTML = ''
    const support = mountCard({ result: { ...result, wouldEscalateBot: { escalate: true, reasonCode: 'SUPPORT_OVER_LIMIT' } } })
    expect(support.get('[data-testid="preview-bot"]').text()).toBe('El chatbot lo pasaría a una persona: el apoyo supera el límite.')
  })

  it('error: keeps the sample and offers a safe retry; blocked: asks to fix the draft first', async () => {
    const failed = mountCard({ result: null, error: true })
    expect(failed.get('[role="alert"]').text()).toContain('No pudimos calcular la prueba')
    await failed.get('[data-testid="empty-state-action"]').trigger('click')
    expect(failed.emitted('retry')).toHaveLength(1)
    document.body.innerHTML = ''
    const blocked = mountCard({ result: null, blocked: true })
    expect(blocked.text()).toContain('Corrige los campos marcados para ver la prueba.')
  })

  it('edits the sample: quantity, price, cost, add and remove a line', async () => {
    const wrapper = mountCard()
    await wrapper.get('[data-testid="sample-qty-0"]').setValue('3')
    let sample = lastSample(wrapper)
    expect(sample.lines[0]!.quantity).toBe(3)
    await wrapper.setProps({ sample })
    await wrapper.get('[data-testid="sample-cost"]').setValue('200')
    sample = lastSample(wrapper)
    expect(sample.shippingCostCents).toBe(20000)
    await wrapper.setProps({ sample })
    await wrapper.get('[data-testid="sample-add-line"]').trigger('click')
    sample = lastSample(wrapper)
    expect(sample.lines).toHaveLength(4)
    await wrapper.setProps({ sample })
    await wrapper.get('[data-testid="sample-remove-0"]').trigger('click')
    sample = lastSample(wrapper)
    expect(sample.lines).toHaveLength(3)
  })
})
