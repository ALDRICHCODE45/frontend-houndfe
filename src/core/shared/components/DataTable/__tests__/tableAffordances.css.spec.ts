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

describe('plain-text header labels (small-pending-2 T5)', () => {
  it('end in an ellipsis at a narrow width instead of a hard cut', () => {
    // `.hf-th-target` is a flex box, and text-overflow never reaches a bare text node there (an
    // anonymous flex item): «Lista de precios» at the 96px shrink floor read «Lista de pre».
    // A header made of text only (no SortableHeader element) becomes a one-line block.
    const rule = block(ui, '.hf-ui .hf-th-target:not(:has(> *))')
    expect(rule).toMatch(/display: block/)
    expect(rule).toMatch(/line-height: 2rem/)
    // The shared target keeps the clip + ellipsis the block now honours.
    const target = block(ui, '.hf-ui .hf-th-target')
    expect(target).toMatch(/overflow: hidden/)
    expect(target).toMatch(/text-overflow: ellipsis/)
    expect(target).toMatch(/white-space: nowrap/)
  })
})

describe('saved-view tabs strip edge fade (small-pending-2 T6)', () => {
  it('fades the last 24px of a side with more tabs, like the table side scroll', () => {
    expect(block(ui, '.hf-ui .hf-views__tabs--fade-right')).toMatch(
      /mask-image: linear-gradient\(to left, transparent, black 1\.5rem\)/,
    )
    expect(block(ui, '.hf-ui .hf-views__tabs--fade-left')).toMatch(
      /mask-image: linear-gradient\(to right, transparent, black 1\.5rem\)/,
    )
    expect(block(ui, '.hf-ui .hf-views__tabs--fade-left.hf-views__tabs--fade-right')).toMatch(
      /mask-image: linear-gradient\(to right, transparent, black 1\.5rem, black calc\(100% - 1\.5rem\), transparent\)/,
    )
  })
})
