import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Recheck 3.2 / N1: `.sales-pos-cart-composition .sales-pos-line-note` (0,2,0) paints `--hf-muted`
// and beats a `text-(--hf-warning)` utility, so a held approval looked confirmed in the browser. A
// tone rule with the same scope plus the attribute wins by specificity, not by source order luck.
const css = readFileSync('src/features/POS/sales/styles/sales-pos-cart.css', 'utf8')

function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`))?.[1] ?? ''
}

describe('cart line note tones', () => {
  it('a warning note paints --hf-warning at 500 over the muted base', () => {
    const body = rule(".sales-pos-cart-composition .sales-pos-line-note[data-tone='warning']")
    expect(body).toContain('color: var(--hf-warning)')
    expect(body).toContain('font-weight: 500')
  })
})
