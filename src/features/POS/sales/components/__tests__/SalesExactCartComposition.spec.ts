import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { readFileSync } from 'node:fs'
// eslint-disable-next-line @typescript-eslint/ban-ts-comment -- Vue SFCs resolve through Vite.
// @ts-ignore -- standalone TypeScript does not load the Vue transform.
import ActiveSalePanel from '../ActiveSalePanel.vue'
// eslint-disable-next-line @typescript-eslint/ban-ts-comment -- Vue SFCs resolve through Vite.
// @ts-ignore -- standalone TypeScript does not load the Vue transform.
import SaleItemRow from '../SaleItemRow.vue'
// eslint-disable-next-line @typescript-eslint/ban-ts-comment -- Vue SFCs resolve through Vite.
// @ts-ignore -- standalone TypeScript does not load the Vue transform.
import SaleTotalsFooter from '../SaleTotalsFooter.vue'
import type { ApplicablePromotion, Sale, SaleItem } from '../../interfaces/sale.types'

/*
 * Exact cart composition contracts (T11 / unit B, S1-S5 + S8 + S10).
 *
 * The accepted v0 cart is a single 12px surface whose heading reads
 * `Tu venta` + the real count above a supporting line, whose price-list band is
 * its own divider band, whose rows are divider-separated lines (image, clean
 * name + menu, details, original/current unit price, quantity controls and the
 * actual line total) and whose totals + full-width `Cobrar` close the column.
 *
 * This spec proves the PUBLIC DOM contract of that composition and, in the same
 * file, that an omitted or unrelated `portalClass` keeps the previous
 * presentation and behavior. Mounts use stubs for the native primitives only;
 * the layout contract is asserted on the real component DOM.
 *
 * jsdom has no layout engine: rendered layout, measured contrast and touch
 * ergonomics are NOT proven here. Visual smoke remains user-owned.
 */
const ENTRY = 'hf-theme hf-ui sales-entry-portal'
const MOBILE_ENTRY = `${ENTRY} sales-pos-cart`
const UNRELATED = 'hf-theme hf-ui quotations-portal'

const callbacks = {
  onSubmitPriceOverride: vi.fn(async () => undefined),
  onApplyDiscount: vi.fn(async () => undefined),
  onRemoveDiscount: vi.fn(async () => undefined),
  onRemoveItem: vi.fn(async () => undefined),
  onApplyGlobalDiscount: vi.fn(async () => undefined),
  onRemoveGlobalDiscount: vi.fn(async () => undefined),
}

function makeItem(overrides: Partial<SaleItem> = {}): SaleItem {
  return {
    id: 'item-1',
    productId: 'prod-1',
    variantId: null,
    productName: 'Aspirina 100mg',
    variantName: null,
    quantity: 2,
    unitPriceCents: 5000,
    unitPriceCurrency: 'MXN',
    ...overrides,
  }
}

const TOTALS: Pick<Sale, 'subtotalCents' | 'discountCents' | 'totalCents'> = {
  subtotalCents: 10000,
  discountCents: 1500,
  totalCents: 8500,
}

function makeDraft(overrides: Partial<Sale> = {}): Sale {
  return {
    id: 'sale-1',
    userId: 'user-1',
    status: 'DRAFT',
    items: [],
    customer: null,
    shippingAddress: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

// ── Panel harness ───────────────────────────────────────────────────────────

function mountPanel(options: {
  portalClass?: string
  mobileSheet?: boolean
  items?: SaleItem[]
  promotions?: ApplicablePromotion[]
  appliedIds?: string[]
} = {}) {
  const { portalClass, mobileSheet = false, items = [], promotions = [], appliedIds = [] } = options
  const draft = makeDraft({ items, ...TOTALS })
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })

  return mount(ActiveSalePanel, {
    props: {
      drafts: [draft],
      activeDraft: draft,
      activeTabId: draft.id,
      isLoadingList: false,
      isMutating: false,
      portalClass,
      mobileSheet,
      applicablePromotions: promotions,
      isLoadingPromotions: false,
      appliedManualPromotionIds: appliedIds,
      ...callbacks,
    },
    global: {
      plugins: [[VueQueryPlugin, { queryClient }]],
      stubs: {
        SalesTabsStrip: { template: '<div />' },
        SaleItemRow: {
          name: 'SaleItemRow',
          props: ['mobileSheet'],
          template: '<div data-testid="row-stub" />',
        },
        SaleTotalsFooter: {
          name: 'SaleTotalsFooter',
          props: ['sale', 'isChargePending'],
          emits: ['charge-click', 'clear-click', 'remove-order-promo'],
          template: '<div data-testid="footer-stub" @click="$emit(\'charge-click\')"><button data-testid="summary-clear-stub" @click.stop="$emit(\'clear-click\')">Vaciar</button></div>',
        },
        GlobalDiscountModal: { template: '<div />' },
        ConfirmModal: {
          props: ['open', 'title', 'confirmLabel'],
          emits: ['confirm', 'update:open'],
          template: '<div v-if="open" role="dialog"><p>{{ title }}</p><button @click="$emit(\'update:open\', false)">Cancelar</button><button @click="$emit(\'confirm\')">{{ confirmLabel }}</button></div>',
        },
        PriceListSelector: {
          name: 'PriceListSelector',
          props: ['activeDraft', 'isMutating', 'portalClass'],
          template: '<div data-testid="price-list-selector-stub" />',
        },
        UAccordion: {
          props: ['items'],
          template: '<section><h3>{{ items[0]?.label }}</h3><slot name="body" /></section>',
        },
        Accordion: {
          props: ['items'],
          template: '<section><h3>{{ items[0]?.label }}</h3><slot name="body" /></section>',
        },
        UTabs: { template: '<div />' },
        UTooltip: { template: '<div><slot /></div>' },
        UDropdownMenu: { template: '<div><slot /></div>' },
        // Nuxt UI resolves the prefixed tags to components named `Tooltip` /
        // `DropdownMenu`, so the working stub keys are the unprefixed names.
        Tooltip: { template: '<div><slot /></div>' },
        // T4a: the ⋯ sale menu items are read from the stub's `items` prop.
        DropdownMenu: { name: 'DropdownMenu', props: ['items', 'ui', 'content'], template: '<div><slot /></div>' },
        UButton: {
          inheritAttrs: false,
          props: ['label', 'disabled'],
          emits: ['click'],
          template: '<button v-bind="$attrs" :disabled="disabled" @click="$emit(\'click\')"><slot />{{ label }}</button>',
        },
        USkeleton: { template: '<div />' },
        UIcon: { template: '<i />' },
      },
    },
  })
}

describe('Exact cart composition — promotions placement and callbacks', () => {
  const promotion: ApplicablePromotion = { id: 'manual-1', title: 'Oferta real', type: 'ORDER_DISCOUNT' }

  it.each([
    { label: 'desktop', portalClass: ENTRY, mobileSheet: false },
    { label: 'mobile', portalClass: MOBILE_ENTRY, mobileSheet: true },
  ])('puts eligible promotions in the scrolling body after the customer header on $label', (options) => {
    // T4a (S5): the customer moved from above the totals into the one-row header.
    const wrapper = mountPanel({ ...options, items: [makeItem()], promotions: [promotion] })
    const body = wrapper.get('[data-testid="cart-body"]')
    const promos = body.get('[data-testid="promociones-disponibles-accordion"]')
    const customer = wrapper.get('[data-testid="cart-header"] .sales-pos-customer-state')
    expect(wrapper.findAll('[data-testid="promociones-disponibles-accordion"]')).toHaveLength(1)
    expect(wrapper.get('[data-testid="cart-footer"]').find('[data-testid="promociones-disponibles-accordion"]').exists()).toBe(false)
    expect(customer.element.compareDocumentPosition(promos.element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(body.classes()).toContain('overflow-y-auto')
  })

  it('preserves real apply/remove, eligibility and loading without changing sale data', async () => {
    const wrapper = mountPanel({
      portalClass: ENTRY,
      items: [makeItem()],
      promotions: [promotion, { ...promotion, id: 'ineligible', eligible: false }],
    })
    const before = JSON.parse(JSON.stringify(wrapper.props('activeDraft')))
    const body = wrapper.get('[data-testid="cart-body"]')
    await body.get('[data-testid="promo-apply-manual-1"]').trigger('click')
    expect(wrapper.emitted('apply-manual-promo')).toEqual([['manual-1']])
    expect(wrapper.props('activeDraft')).toEqual(before)
    expect(body.get('[data-testid="promo-apply-ineligible"]').attributes('disabled')).toBeDefined()
    await body.get('[data-testid="promo-apply-ineligible"]').trigger('click')
    expect(wrapper.emitted('apply-manual-promo')).toEqual([['manual-1']])
    expect(wrapper.props('activeDraft')).toEqual(before)

    await wrapper.setProps({ appliedManualPromotionIds: ['manual-1'] })
    await body.get('[data-testid="promo-remove-manual-1"]').trigger('click')
    expect(wrapper.emitted('remove-manual-promo')).toEqual([['manual-1']])
    expect(wrapper.props('activeDraft')).toEqual(before)
    await wrapper.setProps({ isLoadingPromotions: true })
    expect(body.find('[data-testid="promociones-loading"]').exists()).toBe(true)
    expect(body.find('[data-testid="promo-apply-ineligible"]').exists()).toBe(false)
    expect(wrapper.props('activeDraft')).toEqual(before)
    await wrapper.setProps({ applicablePromotions: [] })
    expect(wrapper.find('[data-testid="promociones-disponibles-accordion"]').exists()).toBe(false)
    expect(wrapper.props('activeDraft')).toEqual(before)
  })
})

describe('Exact cart composition — root marker is exact-token only', () => {
  it('marks the panel and renders the one-row header (no «Tu venta» heading) when opted in', () => {
    // T4a (S5): the counts moved to the totals («Subtotal · 2 productos · 5
    // unidades», SaleTotalsFooter spec) and the header is one row.
    const wrapper = mountPanel({
      portalClass: ENTRY,
      items: [makeItem({ quantity: 2 }), makeItem({ id: 'item-2', quantity: 3 })],
    })

    expect(wrapper.get('.sales-pos-cart-panel').classes()).toContain('sales-pos-cart-composition')
    expect(wrapper.find('[data-testid="cart-heading"]').exists()).toBe(false)
    const header = wrapper.get('[data-testid="cart-header"]')
    expect(header.classes()).toContain('sales-pos-cart-bar')
    expect(header.find('[data-testid="assign-customer-trigger"]').exists()).toBe(true)
    expect(header.find('[data-testid="price-list-selector-stub"]').exists()).toBe(true)
    // The full sale (both lines) still reaches the totals footer.
    expect((wrapper.findComponent({ name: 'SaleTotalsFooter' }).props('sale') as Sale).items).toHaveLength(2)
  })

  // style-cleanup U3: SalesView (the only caller) always passes the sales entry portal, so the
  // composition is no longer gated on the token and the legacy cart branch is gone.
  it.each([undefined, UNRELATED])('renders the Venta composition whatever the portal class (%s)', (portalClass) => {
    const wrapper = mountPanel({ portalClass, items: [makeItem()] })

    expect(wrapper.get('.sales-pos-cart-panel').classes()).toContain('sales-pos-cart-composition')
    expect(wrapper.find('[data-testid="cart-heading"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="cart-header"]').classes()).toContain('sales-pos-cart-bar')
    expect(wrapper.findComponent({ name: 'SaleItemRow' }).exists()).toBe(true)
  })

  it('marks the mobile sheet instance too, with its own modifier', () => {
    const wrapper = mountPanel({ portalClass: MOBILE_ENTRY, mobileSheet: true, items: [makeItem()] })

    const root = wrapper.get('.sales-pos-cart-panel')
    expect(root.classes()).toContain('sales-pos-cart-composition')
    expect(root.classes()).toContain('sales-pos-cart-composition-sheet')
    expect(wrapper.get('[data-testid="cart-header"]').classes()).toContain('sales-pos-cart-bar')
    // The redundant Venta/Pedido toggle stays hidden inside the mobile sheet.
    expect(wrapper.find('[data-testid="cart-type-toggle"]').exists()).toBe(false)
  })
})

describe('Exact cart composition — bands, bands order and forwarded props', () => {
  it('renders the one-row header, then the scroll body and footer', () => {
    const wrapper = mountPanel({ portalClass: ENTRY, items: [makeItem()] })

    const header = wrapper.get('[data-testid="cart-header"]').element
    const body = wrapper.get('[data-testid="cart-body"]').element
    const footer = wrapper.get('[data-testid="cart-footer"]').element

    // DOM order contract (T4a): header → rows → footer.
    expect(header.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(body.compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    // The price-list control and the ⋯ sale menu stay reachable in the header.
    expect(wrapper.find('[data-testid="cart-header"] [data-testid="price-list-selector-stub"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="cart-header"] [data-testid="sale-options-trigger"]').exists()).toBe(true)
  })

  it('renders the row and the totals footer without composition opt-ins (their only markup)', () => {
    const wrapper = mountPanel({ portalClass: ENTRY, items: [makeItem()] })

    // SaleItemRow no longer takes a `composition` opt-in (small-pending S4).
    expect(wrapper.findComponent({ name: 'SaleItemRow' }).attributes()).not.toHaveProperty('composition')
    // SaleTotalsFooter no longer takes `themed` / `composition` opt-ins (style-cleanup U3).
    const footerAttrs = wrapper.findComponent({ name: 'SaleTotalsFooter' }).attributes()
    expect(footerAttrs).not.toHaveProperty('themed')
    expect(footerAttrs).not.toHaveProperty('composition')
  })

  it('keeps the real payload and public events wired in the composition variant', async () => {
    const wrapper = mountPanel({ portalClass: ENTRY, items: [makeItem()] })

    // The footers still receive the full backend sale, not a demo total.
    const footer = wrapper.findComponent({ name: 'SaleTotalsFooter' })
    const passedSale = footer.props('sale') as Sale
    expect(passedSale.totalCents).toBe(8500)

    footer.vm.$emit('charge-click')
    await wrapper.vm.$nextTick()
    expect(wrapper.emitted('charge-click')).toHaveLength(1)

    await wrapper.get('[data-testid="assign-customer-trigger"]').trigger('click')
    expect(wrapper.emitted('open-customer-assignment')).toHaveLength(1)
  })
})

describe('Exact cart composition — cart-only adapter ownership', () => {
  const panelSource = readFileSync('src/features/POS/sales/components/ActiveSalePanel.vue', 'utf8')

  it('imports the new cart adapter from ActiveSalePanel and nowhere else', () => {
    expect(panelSource).toContain("import '../styles/sales-pos-cart.css'")
    for (const name of ['SaleItemRow', 'SaleTotalsFooter']) {
      const source = readFileSync(`src/features/POS/sales/components/${name}.vue`, 'utf8')
      expect(source, `${name} must not import the cart adapter`).not.toContain('sales-pos-cart.css')
    }
    const view = readFileSync('src/features/POS/sales/views/SalesView.vue', 'utf8')
    expect(view).not.toContain("sales-pos-cart.css'")
  })
})

// ── Cart row composition ────────────────────────────────────────────────────

const rowStubs = {
  UInputNumber: {
    name: 'UInputNumber',
    props: ['modelValue', 'min', 'disabled', 'size'],
    emits: ['update:modelValue', 'blur', 'change'],
    template:
      '<input role="spinbutton" :value="modelValue" :disabled="disabled" @input="$emit(\'update:modelValue\', Number($event.target.value))" @blur="$emit(\'blur\')" />',
  },
  UIcon: { template: '<i />' },
  UButton: {
    props: ['label', 'disabled', 'icon', 'size', 'color', 'variant'],
    emits: ['click'],
    template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot />{{ label }}</button>',
  },
  UBadge: { props: ['label'], template: '<span>{{ label }}</span>' },
  UDropdownMenu: {
    name: 'UDropdownMenu',
    props: ['items', 'ui'],
    template: '<div><slot /></div>',
  },
  // The panel/resolved component name for the prefixed tag is `DropdownMenu`.
  DropdownMenu: {
    name: 'DropdownMenu',
    props: ['items', 'ui'],
    template: '<div><slot /></div>',
  },
  UTooltip: { props: ['text'], template: '<div><slot />{{ text }}</div>' },
  Tooltip: { props: ['text'], template: '<div><slot />{{ text }}</div>' },
  PriceOverrideModal: true,
  ItemDiscountModal: true,
  ProductDetailModal: true,
  USeparator: true,
}

function mountRow(extra: Partial<InstanceType<typeof SaleItemRow>['$props']> = {}, item = makeItem()) {
  return mount(SaleItemRow, {
    props: { item, saleId: 'sale-1', ...callbacks, ...extra },
    global: { stubs: rowStubs },
  })
}

/** T4a: the row ⋮ menu became the in-place line actions; read their labels. */
function lineActionLabels(wrapper: ReturnType<typeof mountRow>): string[] {
  return wrapper
    .get('[data-testid="sale-item-expanded"]')
    .findAll('.sales-pos-line-actions button')
    .map((button) => button.text())
}

describe('Exact cart composition — row hierarchy', () => {
  it('turns the row into a compact divider line with a clean name toggle and a «qty × unit» line', () => {
    const wrapper = mountRow(
      {},
      makeItem({
        variantName: '500mg',
        priceSource: 'price_list',
        originalPriceCents: 7000,
      }),
    )

    const card = wrapper.get('[data-testid="sale-item-card"]')
    expect(card.classes()).toContain('sales-pos-cart-row')
    expect(card.classes()).toContain('sales-pos-cart-row-composition')
    expect(card.classes()).not.toContain('rounded-xl')

    // T4a: clean name inside the line toggle (the whole line opens the detail),
    // no ⋮ item menu any more.
    expect(card.classes()).toContain('sales-pos-line')
    const head = wrapper.get('[data-testid="sale-item-head"]')
    expect(head.get('[data-testid="sale-item-toggle"] [data-testid="sale-item-name"]').text()).toContain('Aspirina 100mg')
    expect(head.findAll('[data-testid="sale-item-menu"]').length).toBe(0)
    expect(wrapper.findAllComponents({ name: 'DropdownMenu' })).toHaveLength(0)

    // Available identity only: the variant, never an invented description.
    expect(wrapper.get('[data-testid="sale-item-detail"]').text()).toContain('500mg')

    // Original + current unit price context.
    const unit = wrapper.get('[data-testid="sale-item-unit"]')
    expect(unit.get('[data-testid="sale-item-unit-strike-original"]').text()).toContain('$70.00')
    expect(unit.text()).toContain('2 × $50.00')
  })

  it('keeps quantity controls in the open detail and the actual line total on the line', () => {
    const wrapper = mountRow(
      {},
      makeItem({ quantity: 2, unitPriceCents: 5000, subtotalCents: 9500 }),
    )

    const detail = wrapper.get('[data-testid="sale-item-expanded"]')
    const qtyRow = detail.get('[data-testid="sale-item-qty-row"]')
    expect(qtyRow.find('input[role="spinbutton"]').exists()).toBe(true)
    expect(detail.find('[data-testid="sale-item-remove"]').exists()).toBe(true)
    // Line total reads the backend subtotal, not a local recompute (visible while collapsed).
    expect(wrapper.get('[data-testid="sale-item-head"] [data-testid="sale-item-line-net"]').text()).toContain('$95.00')
  })
})

describe('Exact cart composition — row behavior is preserved', () => {
  it('emits update-qty from the public quantity control', async () => {
    const wrapper = mountRow()

    const input = wrapper.get('input[role="spinbutton"]')
    await input.setValue('5')
    await input.trigger('blur')

    expect(wrapper.emitted('update-qty')).toEqual([['item-1', 5]])
  })

  it('keeps the remove, details, price and discount actions in the open line', () => {
    const wrapper = mountRow()

    const labels = lineActionLabels(wrapper)
    expect(labels).toContain('Ver detalles')
    expect(labels).toContain('Cambiar precio')
    expect(labels).toContain('Descuento')
    expect(labels).toContain('Quitar')
  })

  it('calls the real remove callback from the row control', async () => {
    const onRemoveItem = vi.fn(async () => undefined)
    const wrapper = mountRow({ onRemoveItem })

    await wrapper.get('[data-testid="sale-item-remove"]').trigger('click')
    expect(onRemoveItem).toHaveBeenCalledWith('item-1')
  })

  it('keeps promotion controls and emits the public remove-promo event', async () => {
    // T4g: the ✕ of a promotion without `method` needs the real gate (the default allows none).
    const wrapper = mountRow(
      { promotionRemoval: { canRemoveAutomatic: true } },
      makeItem({ promotionId: 'promo-1', discountTitle: 'Descuento local' }),
    )

    const removePromo = wrapper.get('[data-testid="sale-item-remove-promo"]')
    await removePromo.trigger('click')
    expect(wrapper.emitted('remove-promo')).toEqual([['promo-1']])
  })
})

// ── Totals footer composition ───────────────────────────────────────────────

const footerStubs = {
  UButton: {
    props: ['disabled', 'loading'],
    emits: ['click'],
    template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
  },
  USeparator: true,
  UTooltip: { props: ['text'], template: '<span>{{ text }}<slot /></span>' },
  UIcon: true,
  UKbd: true,
  Tooltip: { props: ['text'], template: '<span><slot /></span>' },
}

function mountFooter(overrides: Partial<Sale> = {}) {
  const sale = makeDraft({
    items: [makeItem({ quantity: 2 }), makeItem({ id: 'item-2', quantity: 3 })],
    ...TOTALS,
    ...overrides,
  })
  return mount(SaleTotalsFooter, {
    props: { sale },
    global: { stubs: footerStubs },
  })
}

describe('Exact cart composition — «Vaciar venta…» (T4a: moved from the totals to the ⋯ menu)', () => {
  type MenuItem = { label: string; color?: string; disabled?: boolean; onSelect?: () => void }
  function vaciar(wrapper: ReturnType<typeof mountPanel>) {
    const menus = wrapper.get('[data-testid="cart-header"]').findAllComponents({ name: 'DropdownMenu' })
    return ((menus[menus.length - 1]!.props('items') ?? []) as MenuItem[][])
      .flat()
      .find((item) => item.label === 'Vaciar venta…')!
  }

  it('keeps the real count beside the Subtotal and no clear control in the totals', async () => {
    const wrapper = mountFooter()
    const before = JSON.parse(JSON.stringify(wrapper.props('sale')))
    const summary = wrapper.get('[data-testid="totals-summary"]')
    const count = summary.get('[data-testid="totals-count"]')

    expect(summary.find('[data-testid="totals-clear"]').exists()).toBe(false)
    expect(summary.text()).toContain('Subtotal')
    expect(count.text()).toContain('2 productos')
    expect(count.text()).toContain('5 unidades')
    expect(wrapper.emitted('charge-click')).toBeUndefined()
    expect(wrapper.props('sale')).toEqual(before)
  })

  it('prevents clear while the sale is mutating or empty', async () => {
    const busy = mountPanel({ portalClass: ENTRY, items: [makeItem()] })
    await busy.setProps({ isMutating: true })
    expect(vaciar(busy).disabled).toBe(true)

    const empty = mountPanel({ portalClass: ENTRY, items: [] })
    expect(vaciar(empty).disabled).toBe(true)
    expect(vaciar(empty).color).toBe('error')
  })

  it('uses the existing panel confirmation and does not clear on cancel', async () => {
    const wrapper = mountPanel({ portalClass: ENTRY, items: [makeItem()] })
    const before = JSON.parse(JSON.stringify(wrapper.props('activeDraft')))
    vaciar(wrapper).onSelect!()
    await wrapper.vm.$nextTick()
    expect(wrapper.get('[role="dialog"]').text()).toContain('Quitar todos los productos')
    expect(wrapper.emitted('clear-items')).toBeUndefined()
    expect(wrapper.props('activeDraft')).toEqual(before)

    await wrapper.get('[role="dialog"]').findAll('button')[0]!.trigger('click')
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(wrapper.emitted('clear-items')).toBeUndefined()
    expect(wrapper.props('activeDraft')).toEqual(before)

    vaciar(wrapper).onSelect!()
    await wrapper.vm.$nextTick()
    const confirm = wrapper.get('[role="dialog"]').findAll('button')[1]!
    expect(confirm.text()).toBe('Quitar todos')
    await confirm.trigger('click')
    expect(wrapper.emitted('clear-items')).toEqual([[]])
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(wrapper.props('activeDraft')).toEqual(before)
  })
})

describe('Exact cart composition — totals footer', () => {
  it('reads the count line in the «productos / unidades» wording, without a currency caption', () => {
    const sale = makeDraft({
      items: [makeItem({ quantity: 2 }), makeItem({ id: 'item-2', quantity: 3 })],
      ...TOTALS,
    })
    const wrapper = mount(SaleTotalsFooter, {
      props: { sale },
      global: { stubs: footerStubs },
    })
    expect(wrapper.get('.sales-pos-totals').classes()).toContain('sales-pos-totals-composition')
    const count = wrapper.get('[data-testid="totals-count"]').text()
    expect(count).toContain('2 productos')
    expect(count).toContain('5 unidades')
    // T4a: «Moneda MXN» dropped (height for lines); the total sits in a status region.
    expect(wrapper.find('[data-testid="totals-currency"]').exists()).toBe(false)
    expect(wrapper.get('[role="status"]').text()).toContain('$85.00')
  })

  it('still renders the backend totals and emits charge-click in the composition variant', async () => {
    const wrapper = mountFooter()

    expect(wrapper.get('[data-testid="total-amount"]').text()).toContain('$85.00')
    expect(wrapper.html()).not.toContain('$340.00')

    const charge = wrapper.findAll('button').find((button) => button.text().includes('Cobrar'))!
    await charge.trigger('click')
    expect(wrapper.emitted('charge-click')).toHaveLength(1)
  })

  it('keeps Cobrar disabled without items in the composition variant', () => {
    const sale = makeDraft({ items: [], ...TOTALS })
    const wrapper = mount(SaleTotalsFooter, {
      props: { sale },
      global: { stubs: footerStubs },
    })

    const charge = wrapper.findAll('button').find((button) => button.text().includes('Cobrar'))!
    expect(charge.attributes('disabled')).toBeDefined()
  })
})

describe('Exact cart composition — sale options live in the one-row header (T4a, was S11 heading)', () => {
  it('places the ⋯ sale menu in the header, with no toolbar and no clear in the totals', () => {
    const wrapper = mountPanel({ portalClass: ENTRY, items: [makeItem()] })

    const header = wrapper.get('[data-testid="cart-header"]')
    const trigger = header.get('[data-testid="sale-options-trigger"]')
    expect(trigger.attributes('aria-label')).toBe('Más opciones de la venta')
    expect(wrapper.find('[data-testid="cart-actions-toolbar"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="cart-footer"]').find('[data-testid="sale-options-trigger"]').exists()).toBe(false)
    // «Vaciar venta…» is the single clear action, last in the menu.
    const menus = header.findAllComponents({ name: 'DropdownMenu' })
    const labels = ((menus[menus.length - 1]!.props('items') ?? []) as Array<Array<{ label: string }>>)
      .flat()
      .map((item) => item.label)
    expect(labels.filter((label) => label === 'Vaciar venta…')).toHaveLength(1)
    expect(labels[labels.length - 1]).toBe('Vaciar venta…')
  })

  it('keeps the header options on an empty cart, with the actions disabled', () => {
    const wrapper = mountPanel({ portalClass: ENTRY, items: [] })

    const header = wrapper.get('[data-testid="cart-header"]')
    expect(header.find('[data-testid="sale-options-trigger"]').exists()).toBe(true)
    const menus = header.findAllComponents({ name: 'DropdownMenu' })
    const items = ((menus[menus.length - 1]!.props('items') ?? []) as Array<Array<{ disabled?: boolean }>>).flat()
    expect(items.every((item) => item.disabled === true)).toBe(true)
  })
})
