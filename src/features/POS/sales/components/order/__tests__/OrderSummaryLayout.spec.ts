// T3 live fix (owner's first quote, ~1900px, 2 items): the insurance block was
// cut off under the totals / «Cobrar pedido» footer. The summary is a flex
// column — header, ONE scrolling body, footer — and the fixed regions must
// never squeeze the body to nothing. These are DOM order + CSSOM contracts;
// browser rendering is verified separately (they do not measure layout).
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { mountWithUApp } from '@/test/mountWithUApp'
import OrderSummaryPanel from '../OrderSummaryPanel.vue'
import { makeDraft, makeOrder, makeQuote } from './orderFixtures'

const css = readFileSync('src/features/POS/sales/styles/sales-pos-order.css', 'utf8')
const styles: HTMLStyleElement[] = []

afterEach(() => {
  document.body.innerHTML = ''
  styles.splice(0).forEach((style) => style.remove())
})

/** Merged declarations of every top-level rule whose selector is exactly `selector`. */
function rule(selector: string): (property: string) => string {
  const style = document.createElement('style')
  style.textContent = css.replace(/^@import.*$/gm, '')
  document.head.append(style)
  styles.push(style)
  const matches = Array.from(style.sheet!.cssRules).filter(
    (r): r is CSSStyleRule => r.type === CSSRule.STYLE_RULE && (r as CSSStyleRule).selectorText === selector,
  )
  return (property) =>
    matches.reduce((value, r) => r.style.getPropertyValue(property).trim() || value, '')
}

describe('OrderSummaryPanel — layout (insurance never hidden under the footer)', () => {
  it('renders header, scrolling body and footer as the only, ordered children; insurance lives in the body', () => {
    const quote = makeQuote()
    const wrapper = mountWithUApp(OrderSummaryPanel, {
      props: {
        order: makeOrder({ method: 'CARRIER', quote, quoteStatus: 'ready', selectedOption: quote.options[0]!, selectedOptionId: 'opt_1' }),
        draft: makeDraft(),
        canAdjustCharge: false,
      },
      attachTo: document.body,
    })
    const aside = wrapper.get('[data-testid="order-summary"]').element
    const children = Array.from(aside.children)
    expect(children).toHaveLength(3)
    expect(children[0]!.classList.contains('sales-pos-order__header')).toBe(true)
    expect(children[1]!.classList.contains('sales-pos-order__body')).toBe(true)
    expect(children[1]!.classList.contains('sales-pos-order-summary__body')).toBe(true)
    expect(children[2]!.classList.contains('sales-pos-order-summary__foot')).toBe(true)
    const body = aside.querySelector('.sales-pos-order-summary__body')!
    expect(body.querySelector('[data-testid="order-insurance"]')).not.toBeNull()
    expect(aside.querySelector('.sales-pos-order-summary__foot [data-testid="order-insurance"]')).toBeNull()
  })

  it('bounds the column: the body is the only flexible, scrolling region', () => {
    const root = rule('.sales-pos-order')
    expect(root('display')).toBe('flex')
    expect(root('flex-direction')).toBe('column')
    expect(root('min-height')).toMatch(/^0(px)?$/)

    const body = rule('.sales-pos-order__body')
    expect(body('flex-grow')).toBe('1')
    expect(body('flex-shrink')).toBe('1')
    expect(body('min-height')).toMatch(/^0(px)?$/)
    expect(body('overflow-y')).toBe('auto')

    // Header and footer keep their height instead of collapsing into the body…
    expect(rule('.sales-pos-order__header')('flex-shrink')).toBe('0')
    const foot = rule('.sales-pos-order-summary__foot')
    expect(foot('flex-shrink')).toBe('0')
    expect(foot('position')).toBe('')
    // …but a tall footer (pendientes, notes) can never take the whole column.
    expect(foot('max-height')).not.toBe('')
    expect(foot('overflow-y')).toBe('auto')
  })

  it('leaves room under the last block of the scrolling summary body', () => {
    expect(rule('.sales-pos-order-summary__body')('padding-bottom')).not.toMatch(/^(0(px)?)?$/)
  })
})
