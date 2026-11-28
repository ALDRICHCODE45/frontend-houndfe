import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// small-pending-2 T5 (Playwright visual pass): stylesheet rules of the customer page. jsdom has no
// layout, so the rules are pinned here; the geometry is checked by e2e/responsive/specs/night-visual.spec.ts.
const css = readFileSync('src/features/POS/customers/styles/customer-detail.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

const block = (source: string, selector: string) => {
  const start = source.indexOf(`${selector} {`)
  return start < 0 ? '' : source.slice(start, source.indexOf('}', start))
}

function media(source: string, query: string) {
  const start = source.indexOf(`@media ${query} {`)
  if (start < 0) return ''
  let depth = 0
  for (let index = source.indexOf('{', start); index < source.length; index++) {
    if (source[index] === '{') depth++
    if (source[index] === '}' && --depth === 0) return source.slice(source.indexOf('{', start) + 1, index)
  }
  return ''
}

describe('KPI strip note', () => {
  it('wraps inside its 160px cell instead of painting over the next KPI', () => {
    // «1 vencida · desde 12/08/2026» is wider than a phone cell; with `nowrap` it ran under «Total comprado».
    const note = block(css, '.customer-kpi-note')
    expect(note).not.toMatch(/white-space: nowrap/)
    expect(note).toMatch(/white-space: normal/)
  })

  it('keeps the value on one line', () => {
    expect(block(css, '.customer-kpi-value')).toMatch(/white-space: nowrap/)
  })
})

describe('section head action on phones', () => {
  it('gives «Ver mascotas» the 44px touch target below md', () => {
    const phone = media(css, '(max-width: 767px)')
    expect(block(phone, '.customer-section-head > button')).toMatch(/min-height: var\(--hf-control-height\)/)
  })
})
