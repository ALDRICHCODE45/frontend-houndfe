import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'

/*
 * T4g live check (audit #3, 390×844): in the phone stack the order workspace must be as tall as
 * its content. With the desktop `flex-basis: 0` on the body, the workspace's grid row collapsed to
 * its header, the body overflowed onto the summary's bar spacer and «Paquetería» could not be
 * tapped (the spacer took the hit). jsdom has no layout, so this guards the CSS contract.
 */
const css = readFileSync('src/features/POS/sales/styles/sales-pos-order.css', 'utf8')
const styles: HTMLStyleElement[] = []

function rule(selector: string): CSSStyleRule | undefined {
  const style = document.createElement('style')
  style.textContent = css.replace(/@import[^;]+;/g, '')
  document.head.appendChild(style)
  styles.push(style)
  const rules = [...(style.sheet?.cssRules ?? [])].filter((r): r is CSSStyleRule => r instanceof CSSStyleRule)
  return rules.reverse().find((r) => r.selectorText.replace(/\s+/g, ' ').trim() === selector)
}

afterEach(() => {
  styles.splice(0).forEach((style) => style.remove())
})

describe('«Pasar a pedido» phone stack sizes the workspace to its content', () => {
  it('the workspace body does not keep the desktop zero flex-basis on phones', () => {
    const body = rule('.sales-pos-order-mobile .sales-pos-order__body')
    expect(body).toBeDefined()
    expect(body!.style.getPropertyValue('flex-basis').trim()).toBe('auto')
    expect(body!.style.getPropertyValue('overflow').trim()).toBe('visible')
  })

  it('the stack packs its rows at the top (no stretched or collapsed rows)', () => {
    const stack = rule('.sales-pos-order-mobile')
    expect(stack).toBeDefined()
    expect(stack!.style.getPropertyValue('align-content').trim()).toBe('start')
  })

  // T4g live check: at 390 «Usar caja automática» + «Cambiar paquete» pushed the second button
  // past the right edge. On phones the package actions wrap under the package text.
  it('lets the package actions wrap under the text on phones', () => {
    const line = rule('.sales-pos-order-mobile .sales-pos-order__line-actions')
    expect(line).toBeDefined()
    expect(line!.style.getPropertyValue('flex-wrap').trim()).toBe('wrap')
    const text = rule('.sales-pos-order-mobile .sales-pos-order__line-actions > .sales-pos-order__line-text')
    expect(text?.style.getPropertyValue('flex-basis').trim()).toBe('calc(100% - 32px)')
    const block = readFileSync('src/features/POS/sales/components/order/OrderPackageBlock.vue', 'utf8')
    expect(block).toContain('sales-pos-order__line sales-pos-order__line-actions')
    expect(block).toContain('sales-pos-order__line-text')
  })
})
