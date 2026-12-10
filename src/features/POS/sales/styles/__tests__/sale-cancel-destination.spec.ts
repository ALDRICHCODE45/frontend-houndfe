// Live check (Norte) #3: the refund destination segments of the POS cancel dialog wrap their label
// instead of cutting it with an ellipsis at 390px, and keep the 44px target (design/system.md
// «Segmented control»: labels wrap, never ellipsis).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync('src/features/POS/sales/styles/sale-cancel-destination.css', 'utf8')
const rule = (selector: string) => {
  const start = css.indexOf(selector)
  return start < 0 ? '' : css.slice(start, css.indexOf('}', start))
}

describe('sale-cancel-destination.css', () => {
  it('wraps each segment label and never cuts it', () => {
    const segment = rule('.sale-cancel-destination-choices .hf-segmented__segment {')
    expect(segment).toMatch(/white-space:\s*normal/)
    expect(segment).toMatch(/text-overflow:\s*clip/)
    expect(segment).toMatch(/min-height:\s*44px/)
  })
})
