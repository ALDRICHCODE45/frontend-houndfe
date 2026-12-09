import { existsSync, readFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'

/*
 * Source contracts for the sales cart composition adapter (T11 / unit B).
 *
 * `sales-pos-cart.css` is the cart-only composition adapter: it is imported
 * exclusively from `ActiveSalePanel.vue` (never from `SalesView.vue`, the
 * catalog, or the row/footer children) and every rule is governed by the new
 * exact-token root marker `.sales-pos-cart-composition`. That marker is added
 * to the panel root only when the forwarded `portalClass` carries the exact
 * `sales-entry-portal` token, so omitted and unrelated opt-ins keep the prior
 * presentation byte for byte.
 *
 * The adapter makes the cart panel the single 12px surface (the desktop pane
 * wrapper stays neutral), turns the item rows into divider-separated rows
 * instead of nested rounded cards, and keeps the scroll body bounded with the
 * totals/charge region available.
 *
 * These are source/CSSOM contracts. They do not prove browser fidelity,
 * measured contrast, media-query rendering or touch ergonomics. Visual smoke
 * remains user-owned.
 */
const path = 'src/features/POS/sales/styles/sales-pos-cart.css'
const css = existsSync(path) ? readFileSync(path, 'utf8') : ''
/** Declarations only: comments must not satisfy or defeat textual assertions. */
const declarations = css.replace(/\/\*[\s\S]*?\*\//g, '')
const root = 'sales-pos-cart-composition'

const components = [
  'ActiveSalePanel',
  'SaleItemRow',
  'SaleTotalsFooter',
  'PromocionesDisponiblesAccordion',
] as const
const componentSources = Object.fromEntries(
  components.map((name) => [
    name,
    readFileSync(`src/features/POS/sales/components/${name}.vue`, 'utf8'),
  ]),
) as Record<(typeof components)[number], string>
const view = readFileSync('src/features/POS/sales/views/SalesView.vue', 'utf8')

const styles: HTMLStyleElement[] = []

function styleRules(source: string): CSSStyleRule[] {
  const style = document.createElement('style')
  // Local rules only: `@import` must not trigger network requests in jsdom.
  style.textContent = source.replace(/^@import.*$/gm, '')
  document.head.append(style)
  styles.push(style)

  const collected: CSSStyleRule[] = []
  const walk = (list: CSSRuleList | undefined) => {
    if (!list) return
    Array.from(list).forEach((rule) => {
      if (rule.type === CSSRule.STYLE_RULE) {
        collected.push(rule as CSSStyleRule)
      } else {
        walk((rule as CSSGroupingRule).cssRules)
      }
    })
  }
  walk(style.sheet?.cssRules)
  return collected
}

function splitTopLevel(selectorText: string): string[] {
  const parts: string[] = []
  let depth = 0
  let current = ''
  for (const char of selectorText) {
    if (char === '(' || char === '[') depth += 1
    if (char === ')' || char === ']') depth -= 1
    if (char === ',' && depth === 0) {
      parts.push(current.trim())
      current = ''
      continue
    }
    current += char
  }
  if (current.trim()) parts.push(current.trim())
  return parts
}

/** CSSOM may normalize attribute-selector quoting, so compare without quotes. */
function normalize(selector: string): string {
  return selector.replace(/\s+/g, ' ').replace(/["']/g, '').trim()
}

function selectorsOf(source: string): string[] {
  return styleRules(source).flatMap((rule) => splitTopLevel(rule.selectorText))
}

function exactRule(source: string, selector: string, property?: string): CSSStyleRule | undefined {
  const expected = normalize(selector)
  const candidates = styleRules(source).filter((rule) =>
    splitTopLevel(rule.selectorText).some((part) => normalize(part) === expected),
  )
  if (!property) return candidates[0]
  return candidates.find((rule) => rule.style.getPropertyValue(property).trim() !== '')
}

function allDeclarations(source: string): Array<{ property: string; value: string }> {
  return styleRules(source).flatMap((rule) =>
    Array.from({ length: rule.style.length }, (_, index) => {
      const property = rule.style.item(index)
      return { property, value: rule.style.getPropertyValue(property).trim() }
    }),
  )
}

function remValue(value: string): number {
  const match = value.match(/^([\d.]+)rem$/)
  return match ? Number(match[1]) : Number.NaN
}

/** cssstyle normalizes zero lengths to `0px`/`0%`; treat them as zero. */
function isZero(value: string): boolean {
  return value === '0' || value === '0px' || value === '0%'
}

/**
 * The shorthand may be normalized into its longhands by the CSSOM, so read the
 * first non-empty declaration among the accepted spellings.
 */
function declared(rule: CSSStyleRule, ...properties: string[]): string {
  for (const property of properties) {
    const value = rule.style.getPropertyValue(property).trim()
    if (value) return value
  }
  return ''
}

afterEach(() => {
  styles.splice(0).forEach((style) => style.remove())
})

// ── R1 — one cart-owned adapter, owned boundary only ────────────────────────

describe('R1 — the cart adapter owns its boundary', () => {
  it('exists, imports the shared foundation, and is imported from ActiveSalePanel only', () => {
    expect(existsSync(path), `${path} must exist`).toBe(true)
    expect(css.length).toBeGreaterThan(0)
    expect(css).toMatch(/@import\s+['"][^'"]*houndfe-ui\.css['"]/)
    // Declarations only: the prose comment may mention a token it forbids.
    expect(declarations).not.toContain(':root')

    expect(componentSources.ActiveSalePanel).toContain("import '../styles/sales-pos-cart.css'")
    for (const name of ['SaleItemRow', 'SaleTotalsFooter', 'PromocionesDisponiblesAccordion'] as const) {
      expect(componentSources[name], `${name} must not import the cart adapter`).not.toContain(
        'sales-pos-cart.css',
      )
    }
    // The workspace/catalog writer owns SalesView; unit B must not import there.
    expect(view).not.toContain("sales-pos-cart.css'")
  })

  it('scopes every rule to the new exact-token composition root', () => {
    const selectors = selectorsOf(css)
    expect(selectors.length).toBeGreaterThan(0)
    for (const selector of selectors) {
      expect(selector, `unscoped selector: ${selector}`).toContain(root)
      expect(selector).not.toMatch(/^(?:\*|html|body|button|input|select|textarea|a|table)\b/)
      expect(selector.trim()).not.toBe('*')
    }
    // No universal selector and no forced declaration anywhere in the file.
    expect(declarations).not.toMatch(/(^|[{};\s,])\*\s*(?:[,{])/)
    expect(declarations).not.toContain('!important')
  })

  it('never repaints a foreign module or the protected entry/workspace adapters', () => {
    for (const foreign of [
      'sales-entry-visual',
      'sales-entry-portal',
      'sales-pos-workspace',
      'sales-detail',
      'sales-list',
      'quotations',
      'cash-visual',
      'products-visual',
      'clients-visual',
    ]) {
      expect(declarations, `must not target ${foreign}`).not.toContain(foreign)
    }
  })
})

// ── R2 — semantic roles only, no palette literals ───────────────────────────

describe('R2 — colour resolves through the foundation roles', () => {
  it('declares no raw colour literal', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}/)
    // T4a: check the values only (`white-space: nowrap` is not a colour).
    for (const { value } of allDeclarations(css)) {
      expect(value).not.toMatch(/\brgba?\(/i)
      expect(value).not.toMatch(/\bhsla?\(/i)
      expect(value).not.toMatch(/\boklch\(/i)
      expect(value).not.toMatch(/\b(?:white|black)\b/i)
    }
  })

  it('paints the reached surfaces with hf roles', () => {
    const painted = allDeclarations(css).filter(({ property }) =>
      /(background-color|border-color|border-top-color|border-bottom-color|color|box-shadow|border-block|border-bottom)$/.test(
        property,
      ),
    )
    expect(painted.length).toBeGreaterThan(0)
    for (const { value } of painted) {
      // `currentcolor`/fully transparent zeros come from the CSSOM expanding a
      // border shorthand reset; they are not palette literals.
      const semantic =
        value === 'transparent' ||
        value === 'rgba(0, 0, 0, 0)' ||
        value === 'currentcolor' ||
        value === 'none' ||
        isZero(value) ||
        value.includes('var(--hf-') ||
        value.startsWith('color-mix(in srgb, var(--hf-')
      expect(semantic, `unexpected colour value: ${value}`).toBe(true)
    }
  })
})

// ── R3 — the cart panel is the single bounded 12px surface ──────────────────

describe('R3 — the composition root is the sole cart surface', () => {
  // T4a (S1): the cart is a full-height, edge-to-edge column; the workspace pane
  // draws its left hairline, so the root no longer draws a 12px card.
  it('owns the surface as a full-height column without a card and never forces a fixed min-height', () => {
    const surface = exactRule(css, `.${root}`)!
    expect(surface, 'the composition root needs an owned surface rule').toBeDefined()
    expect(surface.style.getPropertyValue('background-color').trim()).toBe('var(--hf-surface)')
    expect(surface.style.getPropertyValue('flex-direction').trim()).toBe('column')
    expect(isZero(surface.style.getPropertyValue('border-width').trim())).toBe(true)
    expect(isZero(surface.style.getPropertyValue('border-radius').trim())).toBe(true)
    expect(surface.style.getPropertyValue('overflow').trim()).toBe('hidden')
    // A fixed min-height would break a short viewport; the cart fills its pane.
    for (const property of ['min-height', 'height']) {
      const value = surface.style.getPropertyValue(property).trim()
      expect(value, `the composition root must not fix ${property}`).toBe('')
    }
  })

  it('keeps the mobile drawer sheet free of a second card', () => {
    const sheet = exactRule(css, `.${root}.${root}-sheet`)!
    expect(sheet, 'the mobile sheet variant needs a reset rule').toBeDefined()
    expect(isZero(sheet.style.getPropertyValue('border-radius').trim())).toBe(true)
    expect(isZero(sheet.style.getPropertyValue('border-width').trim())).toBe(true)
  })
})

// ── R4 — rows are dividers, not nested rounded cards ────────────────────────

describe('R4 — cart rows read as divider-separated lines', () => {
  // T4a: the row is the compact line (`.sales-pos-line`).
  const rowSelector = `.${root} .sales-pos-cart-row.sales-pos-line`

  it('removes the nested card box and separates the rows with a divider', () => {
    const row = exactRule(css, rowSelector)!
    expect(row, 'the owned row rule is required').toBeDefined()
    expect(isZero(row.style.getPropertyValue('border-radius').trim())).toBe(true)
    expect(isZero(row.style.getPropertyValue('margin-inline').trim())).toBe(true)
    expect(declared(row, 'border-bottom', 'border-bottom-color')).toContain('var(--hf-border)')
  })

  it('keeps the line at 48 px (56 px in the sheet) with a readable line total, no thumbnail', () => {
    // T4a (S2): the 48px thumbnail is gone; the line itself is 3rem tall.
    expect(exactRule(css, `.${root} .sales-pos-cart-row .sales-pos-cart-row-media`)).toBeUndefined()
    const main = exactRule(css, `.${root} .sales-pos-line-main`)!
    expect(main).toBeDefined()
    expect(main.style.getPropertyValue('min-height').trim()).toBe('calc(3rem - 1px)')
    const sheet = exactRule(css, `.${root} .sales-pos-line-sheet .sales-pos-line-main`)!
    expect(sheet.style.getPropertyValue('min-height').trim()).toBe('calc(3.5rem - 1px)')

    const line = exactRule(css, `.${root} .sales-pos-cart-row-line`)!
    expect(line, 'the line total needs an owned rule').toBeDefined()
    expect(remValue(line.style.getPropertyValue('font-size').trim())).toBeGreaterThanOrEqual(0.875)
  })
})

// ── R5 — heading, price-list band and cart chrome ───────────────────────────

describe('R5 — one-row header follows the accepted composition (T4a S5)', () => {
  it('styles the one-row header (no «Tu venta» heading band any more)', () => {
    expect(componentSources.ActiveSalePanel).not.toContain('sales-pos-cart-heading')
    expect(componentSources.ActiveSalePanel).toContain('sales-pos-cart-bar')
    const bar = exactRule(css, `.${root} .sales-pos-cart-bar`)!
    expect(bar).toBeDefined()
    expect(bar.style.getPropertyValue('display').trim()).toBe('flex')
    expect(remValue(bar.style.getPropertyValue('min-height').trim())).toBe(3.5)
    expect(declared(bar, 'border-bottom', 'border-bottom-color')).toContain('var(--hf-border)')
  })

  // T4g (L13): the phone sheet keeps ONE header row (customer · list · ⋯) so 9 of 10 lines fit at 390.
  it('keeps the phone sheet header on one row', () => {
    const sheetBar = exactRule(css, `.${root}.${root}-sheet .sales-pos-cart-bar`)
    expect(sheetBar?.style.getPropertyValue('flex-wrap').trim() ?? '').not.toBe('wrap')
    const sheetCustomer = exactRule(css, `.${root}.${root}-sheet .sales-pos-cart-customer`)
    expect(sheetCustomer?.style.getPropertyValue('flex-basis').trim() ?? '').not.toBe('100%')
    // The avatar gives its width to the name in the sheet.
    const avatar = exactRule(css, `.${root}.${root}-sheet .sales-pos-cart-avatar`)
    expect(avatar?.style.getPropertyValue('display').trim()).toBe('none')
  })

  it('drops the separate price-list band: the list sits in the header row', () => {
    expect(componentSources.ActiveSalePanel).not.toContain('sales-pos-price-list-band')
    expect(exactRule(css, `.${root} .sales-pos-price-list-band`)).toBeUndefined()
    expect(exactRule(css, `.${root} .sales-pos-price-list-compact`)).toBeDefined()
  })

  it('keeps the customer a quiet control in the header, not another rounded card', () => {
    const customer = exactRule(css, `.${root} .sales-pos-cart-customer-button`)!
    expect(customer).toBeDefined()
    expect(customer.style.getPropertyValue('border-color').trim()).toBe('transparent')
    expect(['transparent', 'rgba(0, 0, 0, 0)']).toContain(
      customer.style.getPropertyValue('background-color').trim(),
    )
    expect(customer.style.getPropertyValue('min-height').trim()).toBe('var(--hf-control-height)')
  })
})

// ── R6 — bounded scroll body, available totals and full-width charge ────────

describe('R6 — the body scrolls and the actions stay available', () => {
  it('bounds the scrolling body without a fixed empty box', () => {
    const body = exactRule(css, `.sales-pos-cart-panel.${root} .sales-pos-cart-body`)!
    expect(body).toBeDefined()
    expect(isZero(body.style.getPropertyValue('min-height').trim())).toBe(true)
    // T4a: the compact lines run edge to edge (the line owns its 12px inset).
    expect(isZero(body.style.getPropertyValue('padding-left').trim())).toBe(true)

    const empty = exactRule(css, `.${root} .sales-pos-cart-empty`)!
    expect(empty, 'the empty state must not keep a full-height box').toBeDefined()
    const minHeight = empty.style.getPropertyValue('min-height').trim()
    expect(minHeight === '' || isZero(minHeight)).toBe(true)
  })

  it('keeps the totals region anchored and the charge action full width at 44px', () => {
    // S11 raised the owned totals rule to 0-3-0 so it outranks the workspace
    // adapter's divider in either stylesheet order.
    const totals = exactRule(css, `.sales-pos-cart-panel.${root} .sales-pos-totals`)!
    expect(totals).toBeDefined()

    const charge = exactRule(css, `.${root} .sales-pos-charge-button`)!
    expect(charge, 'the charge action needs an owned full-width rule').toBeDefined()
    expect(charge.style.getPropertyValue('width').trim()).toBe('100%')

    const control = allDeclarations(css).find(
      ({ property, value }) =>
        property === 'min-height' && value === 'var(--hf-control-height)',
    )
    expect(control, 'the cart must keep the shared 44px control height').toBeDefined()
  })
})

// Live bulk audit A1: «0.400 kg» never wraps out of the 32px quantity chip.
describe('bulk quantity chip (audit A1)', () => {
  it('a weight line sizes its chip to the content, on one line, at desktop and in the phone sheet', () => {
    const css = readFileSync('src/features/POS/sales/styles/sales-pos-cart.css', 'utf8')
    expect(css).toMatch(/\.sales-pos-line-bulk \.sales-pos-line-qty\s*\{[^}]*white-space:\s*nowrap/)
    expect(css).toMatch(/\.sales-pos-line-bulk \.sales-pos-line-qty\s*\{[^}]*width:\s*auto/)
    expect(css).toMatch(/\.sales-pos-line-bulk \.sales-pos-line-main\s*\{[^}]*grid-template-columns:\s*auto/)
  })
})
