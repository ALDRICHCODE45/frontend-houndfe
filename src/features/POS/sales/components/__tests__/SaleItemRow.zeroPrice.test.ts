// zero-price-lines T2 (S3, S6) + T3 (S4): what a line without price, an approved one and a gift show
// in the cart, and the actions they offer. SalesView provides the context; the row only renders it.
import { describe, expect, it, vi } from 'vitest'
import { mount, type ComponentMountingOptions } from '@vue/test-utils'
import SaleItemRow from '../SaleItemRow.vue'
import type { SaleItem } from '../../interfaces/sale.types'
import { SALE_LINE_ZERO_PRICE_KEY, type SaleLineZeroPriceContext } from '../zeroPrice/saleLineZeroPrice'
import { zeroPriceLineState } from '../../utils/zeroPrice.utils'

type Stubs = NonNullable<NonNullable<ComponentMountingOptions<typeof SaleItemRow>['global']>['stubs']>
const stubs: Record<string, Exclude<Stubs, string[]>[string]> = {
  UInputNumber: {
    name: 'UInputNumber',
    props: ['modelValue', 'min', 'max', 'disabled', 'increment', 'decrement', 'ui'],
    template: '<input data-testid="qty-stepper" :data-max="max" :disabled="disabled" />',
  },
  UIcon: { template: '<i />' },
  UButton: {
    props: ['label', 'disabled'],
    emits: ['click'],
    template: '<button :disabled="disabled" @click="$emit(\'click\', $event)"><slot />{{ label }}</button>',
  },
  UTooltip: { template: '<div><slot /></div>' },
  Tooltip: { template: '<div><slot /></div>' },
  PriceOverrideModal: { name: 'PriceOverrideModal', props: ['open', 'itemId'], template: '<div data-testid="price-modal" />' },
  ItemDiscountModal: true,
  ProductDetailModal: true,
  StatusBadge: { props: ['label'], template: '<span>{{ label }}</span>' },
}

stubs.InputNumber = stubs.UInputNumber!

function line(overrides: Partial<SaleItem> = {}): SaleItem {
  return {
    id: 'item-1',
    productId: 'prod-1',
    variantId: 'var-1',
    productName: 'Arnés Acolchado para Paseo',
    variantName: 'Mediano',
    quantity: 1,
    unitPriceCents: 0,
    unitPriceCurrency: 'MXN',
    ...overrides,
  }
}

function context(overrides: Partial<SaleLineZeroPriceContext> = {}, held: Record<string, string> = {}) {
  const ctx: SaleLineZeroPriceContext = {
    lineState: (_saleId, item) => zeroPriceLineState(item, { heldApproverName: held[item.id] ?? null }),
    requestApproval: vi.fn(),
    withdrawApproval: vi.fn(),
    canGift: () => true,
    requestGift: vi.fn(),
    removeGift: vi.fn(),
    ...overrides,
  }
  return ctx
}

function mountRow(item: SaleItem, ctx: SaleLineZeroPriceContext | null) {
  return mount(SaleItemRow, {
    props: {
      item,
      saleId: 'sale-1',
      expanded: true,
      onSubmitPriceOverride: async () => undefined,
      onApplyDiscount: async () => undefined,
      onRemoveDiscount: async () => undefined,
    },
    global: { stubs, provide: ctx ? { [SALE_LINE_ZERO_PRICE_KEY as symbol]: ctx } : {} },
  })
}

describe('SaleItemRow — a line without price (S3, S6)', () => {
  it('says the line has no price and offers «Pedir autorización» and «Cambiar precio»', async () => {
    const ctx = context()
    const wrapper = mountRow(line(), ctx)

    const note = wrapper.get('[data-testid="sale-item-unpriced"]')
    expect(note.text()).toContain('Sin precio en catálogo')
    await note.get('[data-testid="sale-item-request-approval"]').trigger('click')
    expect(ctx.requestApproval).toHaveBeenCalledWith('sale-1', expect.objectContaining({ id: 'item-1' }))

    expect(wrapper.find('[data-testid="price-modal"]').exists()).toBe(false)
    await note.get('[data-testid="sale-item-unpriced-change-price"]').trigger('click')
    expect(wrapper.find('[data-testid="price-modal"]').exists()).toBe(true)
  })

  it('without the POS context it still offers «Cambiar precio» and never «Pedir autorización»', () => {
    const wrapper = mountRow(line(), null)
    const note = wrapper.get('[data-testid="sale-item-unpriced"]')
    expect(note.find('[data-testid="sale-item-request-approval"]').exists()).toBe(false)
    expect(note.find('[data-testid="sale-item-unpriced-change-price"]').exists()).toBe(true)
  })

  it('an approval held for the charge shows who approved instead of the warning, and can be withdrawn', async () => {
    const ctx = context({}, { 'item-1': 'Gerente Uno' })
    const wrapper = mountRow(line(), ctx)

    expect(wrapper.find('[data-testid="sale-item-unpriced"]').exists()).toBe(false)
    const approved = wrapper.get('[data-testid="sale-item-zero-approval"]')
    // UX audit 3.2: the PIN is checked at the charge, so the held state reads as pending (warning).
    expect(approved.text()).toContain('Autorización pendiente de cobro · Autorizó: Gerente Uno')
    expect(approved.attributes('data-tone')).toBe('warning')
    await approved.get('[data-testid="sale-item-withdraw-approval"]').trigger('click')
    expect(ctx.withdrawApproval).toHaveBeenCalledWith('sale-1', 'item-1')
  })

  it('a line the backend already approved shows who approved and offers no withdraw', () => {
    const wrapper = mountRow(
      line({ zeroPriceApproval: { kind: 'unpriced_approved', approverUserId: 'm', approverName: 'Gerente Uno', reason: null } }),
      context(),
    )
    const approved = wrapper.get('[data-testid="sale-item-zero-approval"]')
    expect(approved.text()).toContain('Sin precio · Autorizó: Gerente Uno')
    expect(approved.attributes('data-tone')).toBe('neutral')
    expect(approved.find('[data-testid="sale-item-withdraw-approval"]').exists()).toBe(false)
  })

  it('a priced line shows none of it', () => {
    const wrapper = mountRow(line({ unitPriceCents: 38900 }), context())
    expect(wrapper.find('[data-testid="sale-item-unpriced"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="sale-item-zero-approval"]').exists()).toBe(false)
  })
})

describe('SaleItemRow — «Regalar» (S4)', () => {
  const priced = line({ unitPriceCents: 38900 })
  const gifted = line({
    unitPriceCents: 0,
    prePriceCentsBeforeDiscount: 38900,
    discountType: 'percentage',
    discountValue: 100,
    discountAmountCents: 38900,
    discountTitle: 'Regalo',
    subtotalCents: 0,
    zeroPriceApproval: { kind: 'gift', approverUserId: 'm', approverName: 'Gerente Uno', reason: 'Cliente frecuente' },
  })

  it('offers «Regalar» on a priced line to whoever may edit the sale', async () => {
    const ctx = context()
    const wrapper = mountRow(priced, ctx)
    await wrapper.get('[data-testid="sale-item-gift"]').trigger('click')
    expect(ctx.requestGift).toHaveBeenCalledWith('sale-1', expect.objectContaining({ id: 'item-1' }))
  })

  it('hides «Regalar» without the permission, on a line without price and without the context', () => {
    expect(mountRow(priced, context({ canGift: () => false })).find('[data-testid="sale-item-gift"]').exists()).toBe(false)
    expect(mountRow(line(), context()).find('[data-testid="sale-item-gift"]').exists()).toBe(false)
    expect(mountRow(priced, null).find('[data-testid="sale-item-gift"]').exists()).toBe(false)
  })

  it('a gift shows «Regalo · Autorizó: …», «Quitar regalo», no discount action and a locked quantity', async () => {
    const ctx = context()
    const wrapper = mountRow(gifted, ctx)

    const note = wrapper.get('[data-testid="sale-item-zero-approval"]')
    expect(note.text()).toContain('Regalo −$389.00 · Autorizó: Gerente Uno')
    expect(wrapper.find('[data-testid="sale-item-unpriced"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="sale-item-gift"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="sale-item-discount"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="qty-stepper"]').attributes('data-max')).toBe('1')

    await note.get('[data-testid="sale-item-remove-gift"]').trigger('click')
    expect(ctx.removeGift).toHaveBeenCalledWith('sale-1', 'item-1')
  })
})

describe('SaleItemRow — UX audit 2026-12-09 (3.3, 3.4, 3.5)', () => {
  // The draft line carries `appliedPromotion` (handoff 43), read leniently by readLineDiscount.
  const gifted = {
    ...line({
      unitPriceCents: 0,
      prePriceCentsBeforeDiscount: 38900,
      discountType: 'percentage',
      discountValue: 100,
      discountAmountCents: 38900,
      discountTitle: 'Regalo',
      subtotalCents: 0,
      zeroPriceApproval: { kind: 'gift', approverUserId: 'm', approverName: 'Gerente Uno', reason: null },
    }),
    appliedPromotion: { promotionId: null, title: 'Regalo', discountCents: 38900 },
  } as SaleItem

  it('3.3 — the cart never says «Aprobó»', () => {
    const wrapper = mountRow(gifted, context())
    expect(wrapper.text()).not.toContain('Aprobó')
  })

  it('3.4 — a gift says it once, with the amount, and offers no «Cambiar precio»', () => {
    const wrapper = mountRow(gifted, context())
    const note = wrapper.get('[data-testid="sale-item-zero-approval"]')
    expect(note.text()).toContain('Regalo −$389.00 · Autorizó: Gerente Uno')
    expect(wrapper.find('[data-testid="sale-item-discount-badge"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="sale-item-change-price"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Manual')
  })

  it('3.5 — the line actions sit in one row-actions group', () => {
    const unpriced = mountRow(line(), context())
    const group = unpriced.get('[data-testid="sale-item-unpriced"] .hf-line-actions')
    expect(group.find('[data-testid="sale-item-request-approval"]').exists()).toBe(true)
    expect(group.find('[data-testid="sale-item-unpriced-change-price"]').exists()).toBe(true)

    const held = mountRow(line(), context({}, { 'item-1': 'Gerente Uno' }))
    expect(held.find('[data-testid="sale-item-zero-approval"] .hf-line-actions [data-testid="sale-item-withdraw-approval"]').exists()).toBe(true)
  })
})

describe('SaleItemRow — browser recheck (3.2, R1)', () => {
  it('3.2 — the line without price and the held approval carry the warning tone attribute', () => {
    expect(mountRow(line(), context()).get('[data-testid="sale-item-unpriced"]').attributes('data-tone')).toBe('warning')
    const held = mountRow(line(), context({}, { 'item-1': 'Gerente Uno' }))
    expect(held.get('[data-testid="sale-item-zero-approval"]').attributes('data-tone')).toBe('warning')
  })

  it('R1 — the note text shrinks beside its icon instead of wrapping under it', () => {
    const held = mountRow(line(), context({}, { 'item-1': 'Gerente Uno' }))
    const text = held.get('[data-testid="sale-item-zero-approval-text"]')
    expect(text.classes()).toEqual(expect.arrayContaining(['min-w-0', 'flex-1']))
    expect(text.text()).toContain('Autorización pendiente de cobro')
  })
})

describe('SaleItemRow — an approval lost on reload (recheck N8)', () => {
  it('the line without price says the authorization was lost and must be asked again', () => {
    const wrapper = mountRow(line(), context({ approvalLost: () => true }))
    const note = wrapper.get('[data-testid="sale-item-approval-lost"]')
    expect(note.text()).toBe('La autorización se perdió al recargar: pídela de nuevo.')
    expect(note.attributes('role')).toBe('status')
  })

  it('says nothing when nothing was lost', () => {
    expect(mountRow(line(), context()).find('[data-testid="sale-item-approval-lost"]').exists()).toBe(false)
  })
})

// Recheck N17 (system «Quantity stepper in the cart»): the − and + inside the 44px field were 28×28;
// they are 44×44 targets now, with the number padded clear of them.
describe('SaleItemRow — quantity stepper targets (recheck N17)', () => {
  it('gives − and + a 44px square and pads the number between them', () => {
    const stepper = mountRow(line({ unitPriceCents: 1000 }), context()).findComponent({ name: 'UInputNumber' })
    expect(stepper.props('increment')).toEqual(expect.objectContaining({ class: expect.stringContaining('size-11') }))
    expect(stepper.props('decrement')).toEqual(expect.objectContaining({ class: expect.stringContaining('size-11') }))
    expect(stepper.props('ui')).toEqual(expect.objectContaining({ base: expect.stringContaining('px-12') }))
  })
})

// Live audit M5: the add-time stock warning, inline on its line.
describe('SaleItemRow — line stock notice', () => {
  it('renders the notice provided for the line, as a warning status', async () => {
    const { SALE_LINE_STOCK_NOTICE_KEY } = await import('../saleLineStockNotice')
    const wrapper = mount(SaleItemRow, {
      props: { item: line({ unitPriceCents: 159900 }), saleId: 'sale-1', isDraft: true } as never,
      global: {
        stubs,
        provide: { [SALE_LINE_STOCK_NOTICE_KEY as symbol]: (_s: string, id: string) => (id === 'item-1' ? '1 disponible · 1 apartado para ventas por entregar' : null) },
      },
    })
    const notice = wrapper.get('[data-testid="sale-item-stock-notice"]')
    expect(notice.text()).toBe('1 disponible · 1 apartado para ventas por entregar')
    expect(notice.attributes('role')).toBe('status')
  })

  it('renders nothing without a notice', () => {
    const wrapper = mount(SaleItemRow, { props: { item: line({ unitPriceCents: 159900 }), saleId: 'sale-1', isDraft: true } as never, global: { stubs } })
    expect(wrapper.find('[data-testid="sale-item-stock-notice"]').exists()).toBe(false)
  })
})
