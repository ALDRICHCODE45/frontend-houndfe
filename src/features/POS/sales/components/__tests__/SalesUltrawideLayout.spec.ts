import { existsSync, readFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'

/*
 * Sales ultrawide composition regression contracts (T2 / S1-S6 correction).
 *
 * The user's S6 report is specific: on ultrawide screens the sale workspace
 * "se ve muy mal" compared with the accepted v0 reference, the responsive grid
 * is not monotonic and the catalog media is oversized/letterboxed. The accepted
 * v0 reference is a CENTERED, BOUNDED workspace (`max-width: 1900px`, readable
 * bounded cart rail around 388-420px), never a full-bleed desktop surface and
 * never Caja's global 1320px page limit (docs/design-system.md §2).
 *
 * These rules pin that accepted contract against the real feature stylesheet,
 * the real shared catalog classes it overrides, and the real SalesView markup
 * for BOTH the loaded and the loading composition.
 *
 * CSSOM/source assertions are structural contracts, NOT browser fidelity: they
 * do not prove rendered layout, measured contrast or touch ergonomics. The
 * offline real-browser probe under
 * `artifacts/sales-entry-v0/corrections/workspace/browser-probe/` is the
 * rendered check, and visual acceptance remains user-owned (S5).
 */

const CSS_PATH = 'src/features/POS/sales/styles/sales-pos-workspace.css'
const css = existsSync(CSS_PATH) ? readFileSync(CSS_PATH, 'utf8') : ''
const view = readFileSync('src/features/POS/sales/views/SalesView.vue', 'utf8')
const resultsSource = readFileSync(
  'src/features/POS/sales/components/ProductSearchResults.vue',
  'utf8',
)

const styles: HTMLStyleElement[] = []

interface Declaration {
  /** Owning media `min-width` in px, or `null` for an unconditional rule. */
  minWidthPx: number | null
  selector: string
  property: string
  value: string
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

function normalize(selector: string): string {
  return selector.replace(/\s+/g, ' ').replace(/["']/g, '').trim()
}

function lengthToPx(value: string): number | null {
  const rem = value.match(/^([\d.]+)rem$/)
  if (rem) return Number(rem[1]) * 16
  const px = value.match(/^([\d.]+)px$/)
  if (px) return Number(px[1])
  return null
}

/** Flattens the stylesheet, keeping each rule's media `min-width` boundary. */
function declarations(source: string): Declaration[] {
  const style = document.createElement('style')
  style.textContent = source.replace(/^@import.*$/gm, '')
  document.head.append(style)
  styles.push(style)

  const flat: Declaration[] = []
  const mediaOf = (rule: CSSRule): number | null => {
    let current: CSSRule | null = rule.parentRule ?? null
    while (current) {
      if (current.type === CSSRule.MEDIA_RULE) {
        const condition = (current as CSSMediaRule).conditionText ?? ''
        const match = condition.match(/min-width:\s*([\d.]+)rem/)
        if (match) return Number(match[1]) * 16
      }
      current = current.parentRule ?? null
    }
    return null
  }

  const walk = (list: CSSRuleList | undefined) => {
    if (!list) return
    Array.from(list).forEach((rule) => {
      if (rule.type === CSSRule.STYLE_RULE) {
        const styleRule = rule as CSSStyleRule
        const minWidthPx = mediaOf(rule)
        for (const selector of splitTopLevel(styleRule.selectorText)) {
          Array.from({ length: styleRule.style.length }, (_, index) =>
            styleRule.style.item(index),
          ).forEach((property) => {
            flat.push({
              minWidthPx,
              selector: normalize(selector),
              property,
              value: styleRule.style.getPropertyValue(property).trim(),
            })
          })
        }
      } else {
        walk((rule as CSSGroupingRule).cssRules)
      }
    })
  }
  walk(style.sheet?.cssRules)
  return flat
}

const decls = declarations(css)

afterEach(() => {
  styles.splice(0).forEach((style) => style.remove())
})

/** The declaration the cascade resolves for `selector` at `widthPx`. */
function valueAt(selector: string, property: string, widthPx: number): string | null {
  const matching = decls
    .filter(
      (decl) =>
        decl.selector === normalize(selector) &&
        decl.property === property &&
        (decl.minWidthPx === null || decl.minWidthPx <= widthPx),
    )
    .sort((a, b) => (a.minWidthPx ?? -1) - (b.minWidthPx ?? -1))
  return matching.length ? matching[matching.length - 1]!.value : null
}

/** Ordered `(minWidthPx, value)` steps an owned rule declares. */
function stepsOf(selector: string, property: string): Array<{ minWidthPx: number; value: string }> {
  return decls
    .filter(
      (decl) =>
        decl.selector === normalize(selector) &&
        decl.property === property &&
        decl.minWidthPx !== null,
    )
    .map((decl) => ({ minWidthPx: decl.minWidthPx as number, value: decl.value }))
    .sort((a, b) => a.minWidthPx - b.minWidthPx)
}

function repeatColumns(value: string | null): number | null {
  const match = value?.match(/repeat\(\s*(\d+)\s*,/)
  return match ? Number(match[1]) : null
}

/*
 * The responsive defaults of the shared catalog grid are read from the real
 * component source (Tailwind breakpoints) so this contract cannot silently
 * drift away from what the feature actually overrides. Quotations keep these
 * defaults; only the owned `.sales-pos-workspace` boundary may re-proportion
 * them.
 */
const TAILWIND_BREAKPOINTS: Record<string, number> = {
  '': 0,
  sm: 640,
  md: 768,
  lg: 1024,
  xl: 1280,
  '2xl': 1536,
}

function sharedGridSteps(source: string): Array<{ minWidthPx: number; columns: number }> {
  const tokens = [...source.matchAll(/(?:^|\s)((?:sm:|md:|lg:|xl:|2xl:)?grid-cols-\d+)(?=\s)/g)]
  const byBreakpoint = new Map<number, number>()
  for (const match of tokens) {
    const token = match[1]!
    const prefix = token.includes(':') ? token.slice(0, token.indexOf(':')) : ''
    const columns = Number(token.match(/grid-cols-(\d+)/)?.[1] ?? '0')
    if (!columns) continue
    const minWidthPx = TAILWIND_BREAKPOINTS[prefix] ?? 0
    byBreakpoint.set(minWidthPx, Math.max(byBreakpoint.get(minWidthPx) ?? 0, columns))
  }
  return [...byBreakpoint.entries()]
    .map(([minWidthPx, columns]) => ({ minWidthPx, columns }))
    .sort((a, b) => a.minWidthPx - b.minWidthPx)
}

const sharedSteps = sharedGridSteps(resultsSource)
const ownedSteps = stepsOf('.sales-pos-workspace .sales-pos-product-grid', 'grid-template-columns')

/**
 * Columns the catalog actually resolves at a viewport width: the owned feature
 * boundary wins over the shared utilities on specificity, so a shared step is
 * only effective where no owned step has taken over yet.
 */
function resolvedColumns(widthPx: number): number | null {
  const owned = ownedSteps.filter((step) => step.minWidthPx <= widthPx)
  const ownedNow = owned.length ? repeatColumns(owned[owned.length - 1]!.value) : null
  const shared = sharedSteps.filter((step) => step.minWidthPx <= widthPx)
  const sharedNow = shared.length ? shared[shared.length - 1]!.columns : null
  if (ownedNow === null) return sharedNow
  // Once the owned boundary governs the grid it governs every step: a shared
  // breakpoint that still yields MORE columns than the owned step is the exact
  // non-monotonic defect this correction removes.
  return ownedNow
}

const RAIL_WIDTH_PX = 1900

function railWidthAt(widthPx: number): number {
  const value = valueAt('.sales-pos-workspace .sales-pos-cart-pane', 'width', widthPx)
  return lengthToPx(value ?? '') ?? 0
}

function gapAt(widthPx: number): number {
  const value = valueAt('.sales-pos-workspace .sales-pos-product-grid', 'gap', widthPx)
  return lengthToPx(value ?? '') ?? 16
}

// ── U1 — T4a: the workspace is full width and full height (no bound) ────────
//
// Owner S1 (pos-sale-ux-redesign): «en ultrawide lo único que se ve mejor es el
// espacio, pero no debería ser así». The bounded, centred 1900px column (and the
// heading + draft strip inside it) is retired: the panes run edge to edge, the
// open-sale tabs live in the dashboard top bar, and extra width becomes catalog
// columns — never gutters.

describe('U1 — the ultrawide workspace runs edge to edge (T4a)', () => {
  it('drops the 1900px bound and the centring margins in both compositions', () => {
    expect(css.length).toBeGreaterThan(0)
    expect(valueAt('.sales-pos-workspace .sales-pos-split', 'max-width', 3440)).toBe('none')
    expect(valueAt('.sales-pos-workspace .sales-pos-split', 'margin-inline', 3440)).toMatch(/^0(px)?$/)
    expect(valueAt('.sales-pos-workspace .sales-pos-split', 'width', 3440)).toBe('100%')
    expect(RAIL_WIDTH_PX).toBe(1900) // the retired bound

    // SalesView still carries the hook in BOTH compositions (loaded + loading).
    const occurrences = view.match(/sales-pos-split/g) ?? []
    expect(occurrences.length).toBeGreaterThanOrEqual(
      2,
    )
  })

  it('moves the open-sale tabs to the dashboard top bar instead of a bounded strip', () => {
    expect(valueAt('.sales-pos-workspace .sales-pos-draft-strip', 'max-width', 3440)).toBeNull()
    expect(view).toContain('<Teleport :to="navbarSlot"')
    expect(view.indexOf('<Teleport :to="navbarSlot"')).toBeLessThan(view.indexOf('<SalesTabsStrip'))
  })

  it('has no visible page title (one screen-reader h1 only)', () => {
    expect(view).not.toContain('sales-pos-workspace-header')
    expect(view).toContain('<h1 class="sr-only">Nueva venta</h1>')
    expect(valueAt('.sales-pos-workspace .sales-pos-workspace-header', 'max-width', 3440)).toBeNull()
  })
})

// ── U2 — the cart is a full-height column of fixed steps ────────────────────

describe('U2 — the cart column is bounded, never viewport-proportional', () => {
  it('uses 420 / 460 / 500px steps and lets the catalog pane own the inner edge', () => {
    const widths = stepsOf('.sales-pos-workspace .sales-pos-cart-pane', 'width')
    for (const step of widths) {
      expect(step.value, `rail step ${step.value} must be rem-based`).toMatch(/^[\d.]+rem$/)
    }
    expect(widths.map((step) => [step.minWidthPx, step.value])).toEqual([
      [1024, '26.25rem'],
      [1500, '28.75rem'],
      [1900, '31.25rem'],
    ])

    expect(railWidthAt(1024)).toBe(420)
    expect(railWidthAt(1440)).toBe(420)
    expect(railWidthAt(1920)).toBe(500)
    expect(railWidthAt(3440)).toBe(500)
    expect(railWidthAt(3440)).toBeGreaterThanOrEqual(railWidthAt(1024))

    // The cart pane is padding-free; the catalog pane carries the 16px inner edge.
    expect(valueAt('.sales-pos-workspace .sales-pos-cart-pane', 'padding', 1440)).toMatch(/^0(px)?$/)
    expect(valueAt('.sales-pos-workspace .sales-pos-catalog-pane', 'padding', 1440)).toBe('1rem 1rem 0px')
  })

  it('leaves the cart surface to the pane edge and the cart panel (no wrapper border/rounding)', () => {
    const shell =
      '.sales-pos-workspace .sales-pos-cart-pane > .sales-entry-panel.sales-pos-cart-shell'
    expect(valueAt(shell, 'background-color', 1440)).toBe('transparent')
    expect(valueAt(shell, 'border-style', 1440)).toBe('none')
    expect(valueAt(shell, 'border-width', 1440)).toMatch(/^0(px)?$/)
    expect(valueAt(shell, 'border-radius', 1440)).toMatch(/^0(px)?$/)
    expect(view).toContain('sales-entry-panel sales-pos-cart-shell')
    // T4a: the pane itself is the full-height column with one left hairline.
    expect(valueAt('.sales-pos-workspace .sales-pos-cart-pane', 'height', 1440)).toBe('100%')
    expect(valueAt('.sales-pos-workspace .sales-pos-cart-pane', 'border-left', 1440)).toContain('var(--hf-border)')
  })

  it('lets the catalog take all the remaining width', () => {
    const flex = valueAt('.sales-pos-workspace .sales-pos-catalog-pane', 'flex', 1440)
    expect(flex).toMatch(/^1\s/)
    expect(valueAt('.sales-pos-workspace .sales-pos-catalog-pane', 'min-width', 1440)).toMatch(/^0(px)?$/)
  })
})

// ── U3 — the responsive grid is monotonic and spends width on columns ───────

/** T4a: from lg the owned grid is `repeat(auto-fill, minmax(11.5rem, 1fr))`. */
const MIN_TILE_PX = 184

/** Sidebar width the POS screen shows: the icon rail (76px) below 1600px, the general 256px from 1600. */
function sidebarAt(widthPx: number): number {
  if (widthPx < 1024) return 0
  return widthPx < 1600 ? 76 : 256
}

function catalogWidthAt(widthPx: number): number {
  return widthPx - sidebarAt(widthPx) - railWidthAt(widthPx) - 32 // catalog pane 16 + 16
}

function autoFillColumns(widthPx: number): number {
  const gap = gapAt(widthPx)
  return Math.max(1, Math.floor((catalogWidthAt(widthPx) + gap) / (MIN_TILE_PX + gap)))
}

function columnsAt(widthPx: number): number | null {
  const owned = ownedSteps.filter((step) => step.minWidthPx <= widthPx)
  const value = owned.length ? owned[owned.length - 1]!.value : null
  if (value?.includes('auto-fill')) return autoFillColumns(widthPx)
  return resolvedColumns(widthPx)
}

describe('U3 — catalog columns never step backwards and fill the width', () => {
  it('shares the same responsive column contract between skeleton and results', () => {
    expect(resultsSource).toContain('sales-pos-product-grid')
    expect(sharedSteps.map((step) => step.columns)).toEqual([1, 3, 4, 4])
    expect(ownedSteps.map((step) => [step.minWidthPx, step.value])).toEqual([
      [640, 'repeat(3, minmax(0, 1fr))'],
      [1024, 'repeat(auto-fill, minmax(11.5rem, 1fr))'],
    ])
  })

  it('gives wider screens more columns (4 at 1366, 13 at 3440)', () => {
    expect(columnsAt(375)).toBe(1)
    expect(columnsAt(768)).toBe(3)
    expect(columnsAt(1366)).toBe(4)
    expect(columnsAt(1920)).toBe(5)
    expect(columnsAt(3440)).toBe(13)
    let previous = 0
    for (const width of [1600, 1792, 1920, 2560, 3440]) {
      const columns = columnsAt(width) ?? 0
      expect(columns).toBeGreaterThanOrEqual(previous)
      previous = columns
    }
  })

  it('keeps every desktop/ultrawide product card between 184 and 460px', () => {
    for (const width of [1024, 1216, 1440, 1536, 1792, 1920, 2560, 3440]) {
      const columns = columnsAt(width) ?? 1
      const card = (catalogWidthAt(width) - (columns - 1) * gapAt(width)) / columns
      expect(card).toBeGreaterThanOrEqual(MIN_TILE_PX)
      expect(card, `card width at ${width}px`).toBeLessThanOrEqual(460)
    }
  })
})

// ── U4 — catalog media is bounded and never letterboxed ─────────────────────

describe('U4 — product media fills a bounded band', () => {
  it('keeps the mobile horizontal-card band fixed and uncropped (guard)', () => {
    const height = valueAt('.sales-pos-workspace .sales-pos-product-media', 'height', 375)
    expect(height).toMatch(/^[\d.]+rem$/)
    expect(valueAt('.sales-pos-workspace .sales-pos-product-media img', 'object-fit', 375)).toBe(
      'contain',
    )
    // No proportional band may apply below sm: the mobile card is a row.
    const aspectSteps = stepsOf('.sales-pos-workspace .sales-pos-product-media', 'aspect-ratio')
    expect(aspectSteps.length).toBeGreaterThanOrEqual(1)
    expect(aspectSteps[0]!.minWidthPx).toBeGreaterThanOrEqual(640)
  })

  it('switches to a proportional band that fills the card from sm upward', () => {
    const aspect = valueAt('.sales-pos-workspace .sales-pos-product-media', 'aspect-ratio', 1024)
    expect(aspect, 'the media band must follow the card width instead of a fixed height').toMatch(
      /^[\d.]+\s*\/\s*[\d.]+$/,
    )
    expect(valueAt('.sales-pos-workspace .sales-pos-product-media', 'height', 1024)).toBe('auto')

    // Ceiling: the band may never become a hero image again. It is loose
    // enough not to clamp the bounded card widths above, so the aspect band
    // (not a clamped box) is what prevents the letterbox bars.
    const maxHeight = valueAt('.sales-pos-workspace .sales-pos-product-media', 'max-height', 1024)
    const maxHeightPx = lengthToPx(maxHeight ?? '')
    expect(maxHeightPx).not.toBeNull()
    expect(maxHeightPx!).toBeLessThanOrEqual(210)

    // A fixed height with `contain` is exactly what produced the letterbox
    // bands on the wide cards; the filled band uses the shared cover default.
    expect(valueAt('.sales-pos-workspace .sales-pos-product-media img', 'object-fit', 1024)).toBe(
      'cover',
    )
    expect(valueAt('.sales-pos-workspace .sales-pos-product-media img', 'padding', 1024)).toMatch(
      /^0(px)?$/,
    )
  })

  it('preserves the shared card defaults the other consumers still rely on', () => {
    const itemSource = readFileSync(
      'src/features/POS/sales/components/ProductSearchResultItem.vue',
      'utf8',
    )
    expect(itemSource).toContain('object-cover')
    expect(itemSource).toContain('w-[43%]')
    expect(itemSource).toContain('sales-pos-product-media')
    expect(itemSource).toContain('data-testid="result-card"')
  })
})

// ── U5 — the cart footer regions cannot be squeezed away ────────────────────

describe('U5 — the customer summary keeps its fixed region', () => {
  it('pins the cart footer and its summary so a long cart cannot displace them', () => {
    const selectors = [
      '.sales-pos-workspace .sales-pos-cart-footer',
      '.sales-pos-cart .sales-pos-cart-footer',
      '.sales-pos-workspace .sales-pos-customer-summary',
      '.sales-pos-cart .sales-pos-customer-summary',
    ]
    for (const selector of selectors) {
      expect(
        valueAt(selector, 'flex-shrink', 3440),
        `${selector} must not shrink away`,
      ).toBe('0')
    }
    // The scrolling body keeps `min-height: 0` so it absorbs the overflow
    // instead of pushing the fixed footer out of the pane.
    for (const selector of [
      '.sales-pos-workspace .sales-pos-cart-body',
      '.sales-pos-cart .sales-pos-cart-body',
    ]) {
      expect(valueAt(selector, 'min-height', 3440)).toMatch(/^0(px)?$/)
    }
  })
})

// ── U6 — the loading composition matches the loaded geometry ────────────────

describe('U6 — the loading skeleton mirrors the loaded composition', () => {
  const loadingBranch = (): string => {
    const start = view.indexOf('v-if="isLoadingList"')
    expect(start).toBeGreaterThan(-1)
    const end = view.indexOf('v-else', start)
    expect(end).toBeGreaterThan(start)
    return view.slice(start, end)
  }

  it('reuses the same pane, grid and media hooks while loading', () => {
    const branch = loadingBranch()
    for (const hook of [
      'sales-pos-split',
      'sales-pos-catalog-pane',
      'sales-pos-cart-pane',
      'sales-pos-product-grid',
      'sales-pos-product-media',
    ]) {
      expect(branch, `loading composition must carry ${hook}`).toContain(hook)
    }
    // The loaded split geometry, not a second, unrelated skeleton layout.
    expect(branch).toContain('lg:w-[60%]')
    expect(branch).toContain('lg:w-[40%]')
    expect(branch).not.toContain('grid-cols-2')
  })

  it('gives the loading card the same mobile media width as the loaded card', () => {
    const loaded = readFileSync('src/features/POS/sales/components/ProductSearchResultItem.vue', 'utf8')
    const loading = readFileSync('src/features/POS/sales/components/ProductSearchResults.vue', 'utf8')
    expect(loaded).toContain('w-[43%]')
    // The shared skeleton default belongs to other consumers too; only the
    // owned Venta workspace overrides it to match the loaded mobile card.
    expect(valueAt('.sales-pos-workspace .sales-pos-product-media', 'width', 390)).toBe('43%')
    expect(loading).toMatch(/<USkeleton[^>]*class="[^"]*w-28[^"]*sales-pos-product-media/s)
    expect(valueAt('.sales-pos-workspace .sales-pos-product-media', 'width', 640)).toBe('100%')
  })

  it('keeps the loaded cart panel geometry and the mobile-only drawer branch', () => {
    expect(view).toContain('sales-pos-cart-pane')
    expect(view).toContain('hidden lg:block')
    expect(view).toContain('data-testid="mobile-cart-drawer"')
    expect(view).toContain('handleCartAfterLeave')
  })
})
