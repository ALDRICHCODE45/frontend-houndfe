import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// small-pending-2 T4: stylesheet rules behind the responsive conformance findings. jsdom has no
// layout, so the rules are pinned here and the geometry stays in e2e/responsive/specs/dt01-products.spec.ts.

const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '')
const ui = strip(readFileSync('src/core/shared/design-system/houndfe-ui.css', 'utf8'))
const mobileCss = strip(readFileSync('src/core/shared/components/DataTable/mobile-list.css', 'utf8'))

const block = (css: string, selector: string) => {
  const start = css.indexOf(`${selector} {`)
  return start < 0 ? '' : css.slice(start, css.indexOf('}', start))
}

describe('row actions ⋮ focus ring (P6)', () => {
  it('draws the shared focus ring on the keyboard-focused trigger (ghost buttons only tint on focus)', () => {
    const rule = block(ui, '.hf-ui .hf-row-actions-trigger:focus-visible')
    expect(rule).toMatch(/outline: 2px solid var\(--hf-focus\)/)
    // Inset, so the pinned Acciones cell never clips it.
    expect(rule).toMatch(/outline-offset: -2px/)
  })
})

describe('side-scroll hint (P4)', () => {
  it('is a quiet muted line with the side-scroll glyph', () => {
    const rule = block(ui, '.hf-ui .hf-table-scroll-hint')
    expect(rule).toMatch(/color: var\(--hf-muted\)/)
    expect(rule).toMatch(/font-size: 0\.8125rem/)
  })
})

describe('phone rows on the narrowest phones (P7)', () => {
  it('measure the rows as a container', () => {
    expect(block(mobileCss, '.hf-mrows')).toMatch(/container-type: inline-size/)
  })

  it('below 22rem the figure column drops under the name, so the name keeps the row width', () => {
    const start = mobileCss.indexOf('@container (max-width: 22rem)')
    expect(start).toBeGreaterThan(-1)
    const query = mobileCss.slice(start, mobileCss.indexOf('\n}\n', start))
    expect(query).toMatch(/\.hf-mrow\.has-lead \{\s*grid-template-columns: 44px minmax\(0, 1fr\);/)
    expect(query).toMatch(/\.hf-mrow \{\s*grid-template-columns: minmax\(0, 1fr\);/)
    // One line under the name: figure, note and badges side by side, wrapping if they must.
    expect(query).toMatch(/\.hf-mrow__fig \{[^}]*grid-column: -2 \/ -1;[^}]*display: flex;[^}]*flex-wrap: wrap;[^}]*max-width: none;[^}]*text-align: left;/)
  })
})
