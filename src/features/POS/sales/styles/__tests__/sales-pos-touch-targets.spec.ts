import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Browser recheck N11 and N14: in a touch context the discounts toggle measured 32px, «Resolver» 36px
// and the tab ✕ 28×28; and a gift painted the discounts row in the success green (a gift is never a
// success). Touch gets 44px through `(pointer: coarse)`; a gift turns the row neutral.
const cart = readFileSync('src/features/POS/sales/styles/sales-pos-cart.css', 'utf8')
const topbar = readFileSync('src/features/POS/sales/styles/sales-pos-topbar.css', 'utf8')
const footer = readFileSync('src/features/POS/sales/components/SaleTotalsFooter.vue', 'utf8')

function coarseBlock(css: string): string {
  const start = css.indexOf('@media (pointer: coarse) {')
  if (start < 0) return ''
  let depth = 0
  for (let i = css.indexOf('{', start); i < css.length; i++) {
    if (css[i] === '{') depth++
    if (css[i] === '}' && --depth === 0) return css.slice(start, i)
  }
  return ''
}

describe('POS touch targets and the gift tone', () => {
  it('the discounts toggle is 44px on touch', () => {
    expect(coarseBlock(cart)).toMatch(/\.sales-pos-discount-toggle\s*\{[^}]*min-height:\s*var\(--hf-control-height\)/)
  })

  it('the tab ✕ is 44×44 on touch', () => {
    const block = coarseBlock(topbar)
    expect(block).toMatch(/\.sales-pos-tab-close\s*\{[^}]*width:\s*var\(--hf-control-height\)[^}]*height:\s*var\(--hf-control-height\)/)
  })

  it('«Resolver» is 44px on touch', () => {
    expect(footer).toMatch(/data-testid="zero-price-resolve"[\s\S]{0,200}pointer-coarse:min-h-11/)
  })

  it('a gift paints the discounts row neutral, never success', () => {
    expect(cart).toMatch(/\.sales-pos-totals-discount\[data-gift='true'\]\s*\{[^}]*color:\s*var\(--hf-ink\)/)
  })
})
