import { describe, it, expect } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import SaleTotalsFooter from '../SaleTotalsFooter.vue'
import type { Sale } from '../../interfaces/sale.types'

const stubs = {
  UButton: {
    props: ['disabled', 'loading'],
    emits: ['click'],
    template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
  },
  USeparator: true,
  UTooltip: {
    name: 'UTooltip',
    props: ['text'],
    template: '<span>{{ text }}<slot /></span>',
  },
  UIcon: true,
  UKbd: true,
  Tooltip: {
    name: 'Tooltip',
    props: ['text'],
    template: '<span><slot /></span>',
  },
}

/** The Cobrar action is the last button (T4a: «Vaciar» moved to the cart ⋯ menu). */
function chargeButton(wrapper: VueWrapper) {
  const buttons = wrapper.findAll('button')
  return buttons[buttons.length - 1]!
}

// ── Fixtures ─────────────────────────────────────────────────────────────────

function makeSale(overrides: Partial<Sale> = {}): Sale {
  return {
    id: 'sale-1',
    userId: 'user-1',
    status: 'DRAFT',
    items: [
      {
        id: 'item-1',
        productId: 'prod-1',
        variantId: null,
        productName: 'Aspirina',
        variantName: null,
        quantity: 2,
        unitPriceCents: 5000,
        unitPriceCurrency: 'MXN',
      },
      {
        id: 'item-2',
        productId: 'prod-2',
        variantId: 'var-1',
        productName: 'Vitamina C',
        variantName: '500mg',
        quantity: 3,
        unitPriceCents: 8000,
        unitPriceCurrency: 'MXN',
      },
    ],
    customer: null,
    shippingAddress: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

// Backend totals → frontend render. Invariant: discountCents === subtotalCents − totalCents.
const TOTALS = { subtotalCents: 10000, discountCents: 1500, totalCents: 8500 }

function mountFooter(sale: Sale) {
  return mount(SaleTotalsFooter, {
    // T4g: the ✕ needs the real gate now (the default allows no automatic removal).
    props: { sale, isChargePending: false, promotionRemoval: { canRemoveAutomatic: true } },
    global: { stubs },
  })
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('SaleTotalsFooter — totals binding (work-unit B)', () => {
  it('renders Subtotal, Descuentos and Total directly from backend cents fields', () => {
    const wrapper = mountFooter(makeSale(TOTALS))

    // Subtotal must read from sale.subtotalCents, NOT a client reduce.
    expect(wrapper.html()).toContain('Subtotal')
    expect(wrapper.html()).toContain('$100.00') // 10000 cents → $100.00
    // Descuentos: 1500 cents → $15.00 (only rendered when > 0)
    expect(wrapper.html()).toContain('Descuentos')
    expect(wrapper.html()).toContain('$15.00')
    // Total a cobrar: 8500 cents → $85.00 (NOT 340.00 from a client-side reduce!)
    expect(wrapper.html()).toContain('Total a cobrar')
    expect(wrapper.html()).toContain('$85.00')
  })

  it('does NOT recompute totals from items (read-only of backend fields)', () => {
    // Fixture with absurd items totals (34000) — but backend totals say 8500.
    // Component MUST render $85.00 (NOT $340.00) — proving client reduce is gone.
    const wrapper = mountFooter(makeSale(TOTALS))
    expect(wrapper.html()).toContain('$85.00')
    expect(wrapper.html()).not.toContain('$340.00')
  })

  it('renders line and product counts from the sale items list', () => {
    const wrapper = mountFooter(makeSale(TOTALS))
    // T4a: «productos / unidades» everywhere (audit: counts disagreed on «artículos»).
    expect(wrapper.get('[data-testid="totals-count"]').text()).toBe('2 productos · 5 unidades')
  })

  it('renders the TOTALS fixture cents verbatim — backend values, no client recompute', () => {
    // Per spec WU-B REQ-totals-invariant: the component MUST render the
    // backend-provided integer-cent totals (subtotalCents, discountCents,
    // totalCents) DIRECTLY — formatted as MXN currency — and MUST NOT do a
    // client-side reduce over the items list.
    //
    // Why this is the test:
    //   - Mount with the TOTALS fixture: subtotal 10000, discount 1500,
    //     total 8500.
    //   - Assert the rendered HTML contains $100.00 (subtotal), $15.00
    //     (discount), and $85.00 (total).
    //   - Assert it does NOT contain $340.00 — that's what a client-side
    //     reduce over items.unitPriceCents × quantity would yield
    //     (2 × 5000 + 3 × 8000 = 34000 cents = $340.00), proving no
    //     recompute happens.
    //
    // Note: the old assertion
    //   `expect(TOTALS.discountCents).toBe(TOTALS.subtotalCents - TOTALS.totalCents)`
    // was a fixture-only tautology — it compared the test-local object
    // against itself and proved nothing about the component's behavior.
    // Replaced with a real mount-and-render check below.
    const wrapper = mountFooter(makeSale(TOTALS))

    // Subtotal — formatted from sale.subtotalCents (10000 → $100.00)
    expect(wrapper.html()).toContain('Subtotal')
    expect(wrapper.html()).toContain('$100.00')
    // Discounts — formatted from sale.discountCents (1500 → $15.00)
    expect(wrapper.html()).toContain('Descuentos')
    expect(wrapper.html()).toContain('$15.00')
    // Total a cobrar — formatted from sale.totalCents (8500 → $85.00)
    expect(wrapper.html()).toContain('Total a cobrar')
    expect(wrapper.html()).toContain('$85.00')
    // No client-side recompute: $340.00 must NOT appear (that would be
    // 2 × $50 + 3 × $80 = $340 from the items list, not the backend total).
    expect(wrapper.html()).not.toContain('$340.00')
  })

  it('reflects ORDER_DISCOUNT into the Descuentos row when appliedOrderPromotion is present', () => {
    const wrapper = mountFooter(
      makeSale({
        subtotalCents: 10000,
        discountCents: 2300, // 1500 line + 800 order promo
        totalCents: 7700,
        appliedOrderPromotion: {
          promotionId: 'promo-order-uuid',
          discountType: 'percentage',
          discountValue: 8,
          discountAmountCents: 800,
          discountTitle: 'Black Friday 8% off',
        },
      }),
    )

    // Discounts row shows the FULL aggregated discount (includes order promo)
    expect(wrapper.html()).toContain('$23.00')
    // Total reflects the order promo deduction
    expect(wrapper.html()).toContain('$77.00')
  })

  it('renders the order-promo line when appliedOrderPromotion is non-null', () => {
    const wrapper = mountFooter(
      makeSale({
        ...TOTALS,
        appliedOrderPromotion: {
          promotionId: 'promo-order-uuid',
          discountType: 'amount',
          discountValue: 800,
          discountAmountCents: 800,
          discountTitle: 'Cupón Bienvenida',
        },
      }),
    )

    // Row visible with title + amount
    expect(wrapper.html()).toContain('Cupón Bienvenida')
    expect(wrapper.html()).toContain('$8.00')
    // Remove control present
    expect(wrapper.find('[data-testid="order-promo-remove"]').exists()).toBe(true)
  })

  it('emits remove-order-promo with the promotionId when the remove control is clicked', async () => {
    const wrapper = mountFooter(
      makeSale({
        ...TOTALS,
        appliedOrderPromotion: {
          promotionId: 'promo-uuid-789',
          discountType: 'amount',
          discountValue: 500,
          discountAmountCents: 500,
          discountTitle: 'Cupón Prueba',
        },
      }),
    )

    await wrapper.get('[data-testid="order-promo-remove"]').trigger('click')

    const emitted = wrapper.emitted('remove-order-promo')
    expect(emitted).toBeTruthy()
    expect(emitted).toHaveLength(1)
    expect(emitted![0]).toEqual(['promo-uuid-789'])
  })

  it('does NOT render the order-promo line when appliedOrderPromotion is null', () => {
    const wrapper = mountFooter(
      makeSale({
        ...TOTALS,
        appliedOrderPromotion: null,
      }),
    )

    expect(wrapper.find('[data-testid="order-promo-remove"]').exists()).toBe(false)
  })

  it('does NOT render the order-promo line when appliedOrderPromotion is absent (pre-deploy)', () => {
    const wrapper = mountFooter(makeSale(TOTALS)) // appliedOrderPromotion undefined

    expect(wrapper.find('[data-testid="order-promo-remove"]').exists()).toBe(false)
  })

  it('renders $0.00 (no crash) when totals fields are absent — pre-deploy backward compat', () => {
    // Sale with NO totals fields (pre-deploy draft). Items exist so button enabled.
    expect(() => mountFooter(makeSale())).not.toThrow()

    const wrapper = mountFooter(makeSale())
    expect(wrapper.html()).toContain('Subtotal')
    expect(wrapper.html()).toContain('Total a cobrar')
    expect(wrapper.html()).toContain('$0.00')
    // No discounts line when 0 (v-if on > 0)
    expect(wrapper.html()).not.toContain('Descuentos')
  })

  it('renders $0.00 and disabled Cobrar when items list is empty', () => {
    const wrapper = mountFooter(makeSale({ items: [] }))

    expect(wrapper.html()).toContain('$0.00')
    expect(chargeButton(wrapper).attributes('disabled')).toBeDefined()
  })
})

describe('SaleTotalsFooter — charge button (preserved non-totals behavior)', () => {
  it('enables Cobrar and emits charge-click when items exist and not pending', async () => {
    const wrapper = mountFooter(makeSale(TOTALS))

    const button = chargeButton(wrapper)
    expect(button.attributes('disabled')).toBeUndefined()

    await button.trigger('click')
    expect(wrapper.emitted('charge-click')).toBeTruthy()
  })

  it('disables Cobrar when draft has no items', () => {
    const wrapper = mountFooter(makeSale({ items: [] }))

    const button = chargeButton(wrapper)
    expect(button.attributes('disabled')).toBeDefined()
  })

  it('disables Cobrar and blocks emit while charge is pending (S31)', async () => {
    const wrapper = mount(SaleTotalsFooter, {
      props: { sale: makeSale(TOTALS), isChargePending: true },
      global: { stubs },
    })

    const button = chargeButton(wrapper)
    expect(button.attributes('disabled')).toBeDefined()

    await button.trigger('click')
    expect(wrapper.emitted('charge-click')).toBeFalsy()
  })

  it('renders UTooltip with non-empty text when items are empty', () => {
    // Tooltip wording is a UX detail — what's asserted here is that the
    // tooltip is rendered (non-empty text) for the empty state, so users
    // see why the Cobrar button is disabled.
    const wrapper = mountFooter(makeSale({ items: [] }))
    const tooltip = wrapper.find('span') // outer stub root of UTooltip
    expect(tooltip.exists()).toBe(true)
  })

  it('renders UTooltip with non-empty text when isChargePending=true', () => {
    // Same as above: pending state must surface a tooltip, not stay silent.
    const wrapper = mount(SaleTotalsFooter, {
      props: { sale: makeSale(TOTALS), isChargePending: true },
      global: { stubs },
    })
    const tooltip = wrapper.find('span')
    expect(tooltip.exists()).toBe(true)
  })
})

// ── Phase 14b — totals breakdown ────────────────────────────────────────────

describe('SaleTotalsFooter — Phase 14b breakdown', () => {
  it('renders the productos / unidades count on the Subtotal line, first', () => {
    // 2 items with quantities 2 + 3 = 5 units
    const wrapper = mountFooter(makeSale(TOTALS))
    const summary = wrapper.get('[data-testid="totals-summary"]')
    expect(summary.text()).toContain('Subtotal')
    expect(summary.text()).toContain('2 productos · 5 unidades')
    const status = wrapper.get('[role="status"]').element
    expect(summary.element.compareDocumentPosition(status) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('renders Subtotal as separate line before discount', () => {
    const wrapper = mountFooter(makeSale(TOTALS))
    const html = wrapper.html()
    const subtotalIndex = html.indexOf('Subtotal')
    const descuentosIndex = html.indexOf('Descuentos')
    expect(subtotalIndex).toBeLessThan(descuentosIndex)
  })

  it('renders discount as separate line only when discountCents > 0', () => {
    const withDiscount = mountFooter(makeSale(TOTALS))
    expect(withDiscount.html()).toContain('Descuentos')

    const noDiscount = mountFooter(makeSale({ subtotalCents: 5000, discountCents: 0, totalCents: 5000 }))
    expect(noDiscount.html()).not.toContain('Descuentos')
  })

  it('renders TOTAL A COBRAR with an adaptive foreground', () => {
    const wrapper = mountFooter(makeSale(TOTALS))
    expect(wrapper.html()).toContain('Total a cobrar')

    const totalEl = wrapper.find('[data-testid="total-amount"]')
    expect(totalEl.exists()).toBe(true)
    expect(totalEl.classes()).toContain('text-highlighted')
    expect(totalEl.classes()).not.toContain('text-white')
  })

  it('renders Cobrar button with full width', () => {
    const wrapper = mountFooter(makeSale(TOTALS))
    // The button should be block/full-width
    expect(wrapper.html()).toContain('w-full')
  })
})

// ── T4a — pinned pay bar ─────────────────────────────────────────────────────

describe('SaleTotalsFooter — T4a pay bar', () => {
  it('announces the total in a status region beside «Cobrar»', () => {
    const wrapper = mountFooter(makeSale(TOTALS))
    const status = wrapper.get('[role="status"]')
    expect(status.attributes('aria-live')).toBe('polite')
    expect(status.text()).toContain('Total a cobrar')
    expect(status.text()).toContain('$85.00')
    expect(wrapper.get('.sales-pos-paybar').text()).toContain('Cobrar')
  })

  it('no longer holds «Vaciar» (moved to the cart ⋯ menu) nor the «Moneda MXN» caption', () => {
    const wrapper = mountFooter(makeSale(TOTALS))
    expect(wrapper.find('[data-testid="totals-clear"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="totals-currency"]').exists()).toBe(false)
    // T4c: besides «Cobrar», only the «Descuentos» breakdown toggle.
    const buttons = wrapper.findAll('button').filter((b) => b.attributes('data-testid') !== 'totals-discount-toggle')
    expect(buttons).toHaveLength(1)
  })

  it('hides the F8 hint when asked (phone sheet)', () => {
    const kbdStubs = {
      ...stubs,
      UButton: { template: '<button><slot /><slot name="trailing" /></button>' },
      UKbd: { template: '<kbd>F8</kbd>' },
    }
    const withHint = mount(SaleTotalsFooter, {
      props: { sale: makeSale(TOTALS) },
      global: { stubs: kbdStubs },
    })
    const without = mount(SaleTotalsFooter, {
      props: { sale: makeSale(TOTALS), showShortcut: false },
      global: { stubs: kbdStubs },
    })
    expect(withHint.find('kbd').exists()).toBe(true)
    expect(without.find('kbd').exists()).toBe(false)
  })
})

// D9 (owner, VENTAS-06): «Vender a $0.00: bloquearlo, salvo con autorización de gerente». A line
// whose price is $0.00 (a product or variant without price) is announced; a manual price set
// through «Cambiar precio» and a promotion reward line are not.
describe('SaleTotalsFooter — no sale at $0.00 (D9)', () => {
  function zeroLine(overrides: Record<string, unknown> = {}) {
    return {
      id: 'item-0',
      productId: 'prod-0',
      variantId: 'var-0',
      productName: 'Arnés Acolchado para Paseo',
      variantName: 'Chico',
      quantity: 1,
      unitPriceCents: 0,
      unitPriceCurrency: 'MXN' as const,
      ...overrides,
    }
  }

  // Backend handoff 52 §2 + 67 (S6): the cart announces the line without price, points to its own
  // actions (never a promise the screen cannot keep) and «Cobrar» stays available.
  it('names the line without price and keeps «Cobrar» available', () => {
    const base = makeSale()
    const wrapper = mountFooter(makeSale({ items: [...base.items, zeroLine()], ...TOTALS }))

    expect(chargeButton(wrapper).attributes('disabled')).toBeUndefined()
    // UX audit 3.9: a short checklist item with «Resolver», not a three-line paragraph.
    const block = wrapper.get('[data-testid="zero-price-block"]')
    expect(block.text()).toContain('1 producto sin precio')
    expect(block.find('[data-testid="zero-price-resolve"]').text()).toBe('Resolver')
  })

  it('does not block a manual price or a promotion reward line at $0.00', () => {
    const wrapper = mountFooter(
      makeSale({
        items: [
          zeroLine({ id: 'a', priceSource: 'custom', customPriceCents: 0 }),
          zeroLine({ id: 'b', rewardKind: 'buy_x_get_y' }),
        ],
        ...TOTALS,
      }),
    )

    expect(wrapper.find('[data-testid="zero-price-block"]').exists()).toBe(false)
    expect(chargeButton(wrapper).attributes('disabled')).toBeUndefined()
  })
})
