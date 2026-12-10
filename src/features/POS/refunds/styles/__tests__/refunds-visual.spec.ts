import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync('src/features/POS/refunds/styles/refunds-visual.css', 'utf8')

/** Declarations of the first rule whose selector list is exactly `selector`. */
function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = css.match(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`))
  if (!match) throw new Error(`Missing rule ${selector}`)
  return match[1]!.replace(/\s+/g, ' ')
}

// Source contracts, not rendered fidelity (jsdom has no layout).
describe('refunds presentation', () => {
  it('keeps the settle sheet inside its gutter at 390: the grid tracks can shrink', () => {
    expect(rule('.hf-ui .refund-settle__body')).toContain('grid-template-columns: minmax(0, 1fr)')
    expect(rule('.hf-ui .refund-settle__form')).toContain('grid-template-columns: minmax(0, 1fr)')
    expect(rule('.hf-ui .refund-settle__body')).toContain('padding: 1.25rem 1rem 1.5rem')
  })

  it('fits «Monto a devolver» with «Devolver todo» inside: the box is the content width', () => {
    const box = rule('.hf-ui .refund-amount')
    expect(box).toContain('width: 100%')
    expect(box).toContain('min-width: 0')
    expect(box).toContain('box-sizing: border-box')
    const input = rule('.hf-ui .refund-amount__input')
    expect(input).toContain('min-width: 0')
    expect(input).toContain('width: 0')
    expect(input).toContain('flex: 1 1 0')
    expect(rule('.hf-ui .refund-amount__all')).toContain('flex-shrink: 0')
  })

  // Handoff 74 §5.7: the masked destination («•••• 7891 · banco · titular») has a 15rem default
  // column (resizable) and stays on one line with an ellipsis; the column order is the contract's.
  // Live check T3 #1 replaced the one-line ellipsis («•••• 6788 · BANA…»): two lines in a 15rem column.
  // Live check T4 D3: 216px (140px floor; the 12px went to «Antigüedad», recheck T4) so the whole table fits 1022px at 1440 with the sidebar open.
  it('puts the masked destination in a 13.5rem column (8.75rem floor), on two lines', () => {
    const view = readFileSync('src/features/POS/refunds/views/PendingRefundsView.vue', 'utf8')
    expect(view).toMatch(/id: 'destination',[^}]*size: 216, minSize: 140/)
    const cell = rule('.hf-ui .refund-destination-cell')
    expect(cell).toContain('flex-direction: column')
    expect(cell).toContain('min-width: 0')
  })

  it('declares no palette of its own', () => {
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i)
    expect(css).not.toContain('!important')
  })

  // Live check T3 #1: folio whole; badges move under it instead of being cut; the destination wraps.
  it('keeps the folio whole and lets the badges and the destination wrap', () => {
    expect(rule('.hf-ui .refund-folio')).toContain('white-space: nowrap')
    expect(rule('.hf-ui .refund-primary-line--wrap')).toContain('flex-wrap: wrap')
    const cell = rule('.hf-ui .refund-destination-cell')
    expect(cell).toContain('white-space: normal')
    expect(cell).not.toContain('text-overflow: ellipsis')
    expect(rule('.hf-ui .refund-destination-cell__number')).toContain('white-space: nowrap')
    expect(rule('.hf-ui .refund-destination-cell__owner')).toContain('overflow-wrap: anywhere')
  })

  // Live check T3 #3: the detail's inline actions keep their own width and a 44px target at 390.
  it('sizes the detail inline actions alike: auto width, 44px', () => {
    const action = rule('.hf-ui .refund-detail__inline-action')
    expect(action).toContain('justify-self: start')
    expect(action).toContain('min-height: 44px')
  })
})
