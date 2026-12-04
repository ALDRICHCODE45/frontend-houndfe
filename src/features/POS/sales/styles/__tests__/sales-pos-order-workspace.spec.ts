import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/*
 * T4k-B (board 07 frame 1, board 08 frame 3): layout contract of the order workspace that jsdom
 * cannot measure. Methods are three cards in one row and stack only on a phone-wide column; the
 * workspace is no longer one white card (header on the page, body in separate cards); the rate
 * table is Servicio | Entrega | Precio | ✓. Every rule stays under `.sales-pos-order-workspace`
 * so the summary (shared `.sales-pos-order` classes) is untouched.
 */
const css = readFileSync('src/features/POS/sales/styles/sales-pos-order.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const flat = css.replace(/\s+/g, ' ')

/** Declarations of the first block whose selector list is exactly `selector` (outside or inside an at-rule). */
function block(selector: string, source = flat): string | null {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = new RegExp(`(?:^|[}{;])\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(source)
  return match ? match[1]!.trim() : null
}

function containerBlock(condition: RegExp): string {
  const start = flat.search(condition)
  if (start < 0) throw new Error(`missing ${String(condition)}`)
  let depth = 0
  let i = flat.indexOf('{', start)
  const open = i
  for (; i < flat.length; i++) {
    if (flat[i] === '{') depth++
    else if (flat[i] === '}' && --depth === 0) break
  }
  return flat.slice(open + 1, i)
}

describe('order workspace layout (board 07)', () => {
  it('the workspace root is not a card: no surface, no border, no radius', () => {
    const root = block('.sales-pos-order.sales-pos-order-workspace')
    expect(root).not.toBeNull()
    expect(root).toMatch(/background-color: transparent/)
    expect(root).toMatch(/border: 0/)
    expect(root).toMatch(/border-radius: 0/)
    expect(root).toMatch(/container: order-workspace \/ inline-size/)
  })

  // Live check 1366: with a definite body height, auto grid rows were capped to the free space and
  // the clipped «Tarifa» card hid its rows instead of letting the body scroll.
  it('the body rows keep their content height so the body scrolls instead of clipping a card', () => {
    const body = block('.sales-pos-order-workspace > .sales-pos-order__body')
    expect(body).toMatch(/grid-auto-rows: max-content/)
    expect(body).toMatch(/align-content: start/)
  })

  it('body sections are separate 12px cards on --hf-border', () => {
    const card = block('.sales-pos-order-workspace .sales-pos-order__card')
    expect(card).toMatch(/background-color: var\(--hf-surface\)/)
    expect(card).toMatch(/border: 1px solid var\(--hf-border\)/)
    expect(card).toMatch(/border-radius: var\(--hf-radius-card\)/)
  })

  it('delivery methods are three cards in one row', () => {
    const grid = block('.sales-pos-order-methods')
    expect(grid).toMatch(/display: grid/)
    expect(grid).toMatch(/grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/)
    const card = block('.sales-pos-order-method')
    expect(card).toMatch(/border: 1px solid var\(--hf-border\)/)
    expect(card).toMatch(/border-radius: var\(--hf-radius-card\)/)
    expect(block('.sales-pos-order-method[aria-checked=\'true\']')).toMatch(/border-color: var\(--hf-active\)/)
  })

  it('the methods stack (and the address button shrinks to a 44px icon) only on a phone-wide column', () => {
    const narrow = containerBlock(/@container order-workspace \(max-width: 559px\)/)
    expect(block('.sales-pos-order-methods', narrow)).toMatch(/grid-template-columns: minmax\(0, 1fr\)/)
    expect(narrow).toMatch(/\.sales-pos-order-workspace \.sales-pos-order__exit-long \{ display: none; \}/)
  })

  it('the rate table has the Servicio | Entrega | Precio | ✓ grid and a narrow two-column form', () => {
    const grid = block('.sales-pos-order-workspace .sales-pos-order-rates__head, .sales-pos-order-workspace .sales-pos-order-rate')
    expect(grid).toMatch(/grid-template-columns: minmax\(0, 1fr\) 96px 112px 24px/)
    const narrow = containerBlock(/@container order-workspace \(max-width: 639px\)/)
    expect(narrow).toMatch(/grid-template-columns: minmax\(0, 1fr\) auto 24px/)
    expect(block('.sales-pos-order-workspace .sales-pos-order-rate[aria-selected=\'true\']')).toMatch(
      /box-shadow: inset 0 0 0 1px var\(--hf-active\)/,
    )
  })
})
