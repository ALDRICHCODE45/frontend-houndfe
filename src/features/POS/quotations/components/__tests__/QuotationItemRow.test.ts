import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { computed } from 'vue'
import QuotationItemRow from '../QuotationItemRow.vue'
import type { QuotationItemResponseDto } from '../../interfaces/quotation.types'

function makeItem(overrides: Partial<QuotationItemResponseDto> = {}): QuotationItemResponseDto {
  return {
    id: 'item-1',
    productId: 'product-1',
    variantId: null,
    productName: 'Playera M',
    variantName: null,
    quantity: 2,
    product: {
      id: 'product-1',
      name: 'Playera M',
      sku: 'SKU-1',
      imageUrl: null,
    },
    variant: null,
    unitPriceCents: 15000,
    priceSource: 'PRICE_LIST',
    discountType: null,
    discountValue: null,
    discountAmountCents: 0,
    discountTitle: null,
    promotionId: null,
    manuallyAdjusted: false,
    overrideNote: null,
    createdAt: '2026-08-01T00:00:00.000Z',
    updatedAt: '2026-08-01T00:00:00.000Z',
    ...overrides,
  }
}

const UInputNumberStub = {
  name: 'UInputNumber',
  inheritAttrs: false,
  props: ['modelValue', 'min', 'max', 'step', 'size', 'disabled', 'dataTestid', 'formatOptions'],
  emits: ['update:modelValue', 'blur', 'change'],
  template: `
    <div class="u-input-number">
      <button
        class="u-input-number__dec"
        data-testid="quantity-decrease"
        @click="$emit('update:modelValue', Number(modelValue) - 1); $emit('change', $event)"
      >-</button>
      <input
        :value="modelValue"
        :min="min"
        :data-testid="dataTestid"
        @input="$emit('update:modelValue', Number($event.target.value))"
        @blur="$emit('blur', $event)"
        @change="$emit('change', $event)"
      />
      <button
        class="u-input-number__inc"
        data-testid="quantity-increase"
        @click="$emit('update:modelValue', Number(modelValue) + 1); $emit('change', $event)"
      >+</button>
    </div>
  `,
}

const stubs = {
  StatusBadge: {
    props: ['label', 'tone'],
    template: '<span class="status-badge" :data-tone="tone">{{ label }}</span>',
  },
  RowActionsMenu: {
    name: 'RowActionsMenu',
    props: ['actions', 'rowLabel', 'portalClass'],
    emits: ['select'],
    template: `
      <div v-if="actions.length" :data-row-label="rowLabel">
        <button
          v-for="action in actions"
          :key="action.key"
          type="button"
          :data-action="action.key"
          :data-destructive="String(!!action.destructive)"
          @click="$emit('select', action.key)"
        >{{ action.label }}</button>
      </div>
    `,
  },
  UButton: {
    props: ['icon', 'color', 'variant', 'disabled'],
    emits: ['click'],
    template:
      '<button class="u-btn" :data-icon="icon" :data-color="color" :data-variant="variant" :disabled="disabled" @click="$emit(\'click\', $event)"><slot /></button>',
  },
  // Nuxt UI registers the component under both names; stub each so the
  // auto-imported InputNumber resolves to this deterministic stub.
  UInputNumber: UInputNumberStub,
  InputNumber: UInputNumberStub,
}

function mountRow(item: QuotationItemResponseDto, readonly = false, emitStub = false) {
  return mount(QuotationItemRow, {
    props: { item, readonly },
    global: {
      stubs,
      // Auto-imported globals (UButton) must be provided because
      // globalThis stubs don't override them in @vue/test-utils mount.
      components: {
        UButton: stubs.UButton,
        UInputNumber: stubs.UInputNumber,
        InputNumber: stubs.InputNumber,
      },
    },
  })
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('QuotationItemRow rendering', () => {
  it('renders the product name, SKU, quantity, unit price and line subtotal', () => {
    const wrapper = mountRow(makeItem({ quantity: 3, unitPriceCents: 15000 }))

    expect(wrapper.text()).toContain('Playera M')
    expect(wrapper.text()).toContain('SKU-1')
    // qty lives inside an <input> whose value attribute is a property — check
    // the visible side (line subtotal reflects quantity × unit price).
    expect(wrapper.text()).toMatch(/\$150\.00/)
    expect(wrapper.text()).toMatch(/\$450\.00/)
  })

  it('seeds the quantity input with the prop value', () => {
    const wrapper = mountRow(makeItem({ quantity: 5 }))
    const input = wrapper.find('[data-testid="quantity-input"]')
    // Either the real UInput (with an <input value="5"> child) or the stub
    // exposes the stringified value — accept either shape.
    const element = input.element as HTMLElement | undefined
    const realValue = element && 'value' in element ? (element as HTMLInputElement).value : null
    const value = input.attributes('value') ?? realValue ?? input.text()
    expect(String(value)).toContain('5')
  })

  it('shows the variant name when present', () => {
    const wrapper = mountRow(
      makeItem({
        variant: { id: 'v-1', name: 'Talla Mediana', sku: 'SKU-1-M' },
      }),
    )

    expect(wrapper.text()).toContain('Talla Mediana')
  })

  it('shows the product image alt text when imageUrl is set', () => {
    const wrapper = mountRow(
      makeItem({
        product: {
          id: 'product-1',
          name: 'Playera M',
          sku: 'SKU-1',
          imageUrl: 'https://example.com/img.png',
        },
      }),
    )
    expect(wrapper.html()).toContain('https://example.com/img.png')
  })
})

describe('QuotationItemRow price source indicator', () => {
  it('shows "Precio manual" badge when priceSource is CUSTOM', () => {
    const wrapper = mountRow(makeItem({ priceSource: 'CUSTOM', manuallyAdjusted: true }))

    const badge = wrapper.find('[data-testid="manual-price-badge"]')
    expect(badge.exists()).toBe(true)
    expect(badge.text()).toContain('Precio manual')
  })

  it('hides the manual price badge when priceSource is PRICE_LIST', () => {
    const wrapper = mountRow(makeItem({ priceSource: 'PRICE_LIST' }))
    expect(wrapper.find('[data-testid="manual-price-badge"]').exists()).toBe(false)
  })

  it('hides the manual price badge when priceSource is TIER_PRICE', () => {
    const wrapper = mountRow(makeItem({ priceSource: 'TIER_PRICE' }))
    expect(wrapper.find('[data-testid="manual-price-badge"]').exists()).toBe(false)
  })

  it('shows promotion title when priceSource is PROMOTION with a discountTitle', () => {
    const wrapper = mountRow(
      makeItem({
        priceSource: 'PROMOTION',
        promotionId: 'promo-1',
        discountTitle: '10% off',
      }),
    )

    expect(wrapper.find('[data-testid="promotion-badge"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('10% off')
  })
})

describe('QuotationItemRow discount info', () => {
  it('renders the discount amount when discountAmountCents > 0', () => {
    const wrapper = mountRow(
      makeItem({
        discountAmountCents: 1500,
        discountTitle: 'Cupón',
      }),
    )

    expect(wrapper.find('[data-testid="discount-info"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Cupón')
  })

  // COT-06 (handoff 56 §5): the line shows its whole saving and the promotion name.
  it('shows the whole-line saving with the promotion name (COT-06)', () => {
    const wrapper = mountRow(
      makeItem({ quantity: 2, discountAmountCents: 435, lineDiscountCents: 870, discountTitle: 'Semana del Paté' }),
    )
    expect(wrapper.get('[data-testid="discount-info"]').text()).toBe('Semana del Paté −$8.70')
  })

  it('derives the whole-line saving when an older payload lacks lineDiscountCents (COT-06)', () => {
    const wrapper = mountRow(makeItem({ quantity: 3, discountAmountCents: 100, discountTitle: 'Promo' }))
    expect(wrapper.get('[data-testid="discount-info"]').text()).toBe('Promo −$3.00')
  })

  // D16 (handoff 56 §12.1): a reward line carries the FULL unit price and the WHOLE-line saving.
  it('a reward line shows the net line subtotal and the whole saving once (D16)', () => {
    const wrapper = mountRow(
      makeItem({
        quantity: 1,
        unitPriceCents: 6900,
        discountAmountCents: 3450,
        lineDiscountCents: 3450,
        subtotalCents: 3450,
        rewardKind: 'ADVANCED',
        rewardDiscountPercent: 50,
        rewardUnitCount: 1,
        cappedUnits: null,
        discountTitle: 'Complemento al 50 %',
      }),
    )
    expect(wrapper.get('[data-testid="line-subtotal"]').text()).toContain('$34.50')
    expect(wrapper.get('[data-testid="discount-info"]').text()).toBe('Complemento al 50 % −$34.50')
  })

  it('a reward line without subtotalCents derives the net line from the whole saving (D16)', () => {
    const wrapper = mountRow(
      makeItem({ quantity: 2, unitPriceCents: 6900, discountAmountCents: 6900, rewardKind: 'BUY_X_GET_Y', rewardUnitCount: 1, discountTitle: '2x1' }),
    )
    expect(wrapper.get('[data-testid="line-subtotal"]').text()).toContain('$69.00')
    expect(wrapper.get('[data-testid="discount-info"]').text()).toBe('2x1 −$69.00')
  })

  it('a capped line says how many units got the discount (D18)', () => {
    const wrapper = mountRow(
      makeItem({
        quantity: 5,
        unitPriceCents: 6900,
        discountAmountCents: 4140,
        lineDiscountCents: 4140,
        subtotalCents: 30360,
        rewardKind: 'CAPPED_DISCOUNT',
        rewardDiscountPercent: 20,
        rewardUnitCount: 3,
        cappedUnits: 2,
        discountTitle: 'Promo 20 %',
      }),
    )
    expect(wrapper.get('[data-testid="line-subtotal"]').text()).toContain('$303.60')
    expect(wrapper.get('[data-testid="discount-units"]').text()).toBe('Descuento en 3 de 5 unidades')
  })

  it('hides the discount info when no discount was applied', () => {
    const wrapper = mountRow(makeItem({ discountAmountCents: 0, discountTitle: null }))
    expect(wrapper.find('[data-testid="discount-info"]').exists()).toBe(false)
  })
})

describe('QuotationItemRow quantity controls', () => {
  it('renders the quantity input and stepper buttons in DRAFT mode', () => {
    const wrapper = mountRow(makeItem({ quantity: 2 }), false)

    expect(wrapper.find('[data-testid="quantity-input"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="quantity-increase"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="quantity-decrease"]').exists()).toBe(true)
    // UInputNumber enforces a floor of 1 so the decrement button stops there.
    expect(wrapper.find('[data-testid="quantity-input"]').attributes('min')).toBe('1')
  })

  it('hides the quantity controls when readonly is true', () => {
    const wrapper = mountRow(makeItem({ quantity: 2 }), true)

    expect(wrapper.find('[data-testid="quantity-input"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="quantity-increase"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="quantity-decrease"]').exists()).toBe(false)
  })

  it('emits update-quantity with the new quantity when the increase button is clicked', async () => {
    const wrapper = mountRow(makeItem({ quantity: 2 }), false)

    await wrapper.get('[data-testid="quantity-increase"]').trigger('click')
    expect(wrapper.emitted('update-quantity')).toEqual([['item-1', 3]])
  })

  it('emits update-quantity with qty-1 when the decrease button is clicked', async () => {
    const wrapper = mountRow(makeItem({ quantity: 2 }), false)

    await wrapper.get('[data-testid="quantity-decrease"]').trigger('click')
    expect(wrapper.emitted('update-quantity')).toEqual([['item-1', 1]])
  })

  it('emits update-quantity from the manual quantity input commit', async () => {
    const wrapper = mountRow(makeItem({ quantity: 2 }), false)
    const input = wrapper.find('[data-testid="quantity-input"]')

    await input.setValue('5')
    await input.trigger('blur')

    expect(wrapper.emitted('update-quantity')).toEqual([['item-1', 5]])
  })

  // T22/S18: quantities are whole units; under es-MX a grouping comma made «1,5» read as 15.
  it('reads the quantity as a whole number with no grouping', () => {
    const wrapper = mountRow(makeItem({ quantity: 2 }), false)

    expect(wrapper.findComponent({ name: 'UInputNumber' }).props('formatOptions')).toEqual({
      maximumFractionDigits: 0,
      useGrouping: false,
    })
  })

  it('does not emit update-quantity for a fractional quantity', async () => {
    const wrapper = mountRow(makeItem({ quantity: 2 }), false)
    const input = wrapper.find('[data-testid="quantity-input"]')

    await input.setValue('1.5')
    await input.trigger('blur')

    expect(wrapper.emitted('update-quantity')).toBeUndefined()
  })

  it('does not emit update-quantity when value did not change', async () => {
    const wrapper = mountRow(makeItem({ quantity: 2 }), false)
    const input = wrapper.find('[data-testid="quantity-input"]')

    await input.setValue('2')
    await input.trigger('blur')

    expect(wrapper.emitted('update-quantity')).toBeUndefined()
  })

  it('does not emit update-quantity when value is less than 1', async () => {
    const wrapper = mountRow(makeItem({ quantity: 2 }), false)
    const input = wrapper.find('[data-testid="quantity-input"]')

    await input.setValue('0')
    await input.trigger('blur')

    expect(wrapper.emitted('update-quantity')).toBeUndefined()
  })
})

describe('QuotationItemRow actions dropdown', () => {
  it('renders the actions dropdown trigger in DRAFT mode', () => {
    const wrapper = mountRow(makeItem(), false)
    expect(wrapper.find('[data-testid="item-actions-menu"]').exists()).toBe(true)
  })

  it('names the ⋮ menu after the product and keeps the workspace portal boundary', () => {
    const wrapper = mountRow(makeItem(), false)
    const menu = wrapper.findComponent({ name: 'RowActionsMenu' })
    expect(menu.exists()).toBe(true)
    expect(menu.props('rowLabel')).toBe(makeItem().productName)
    expect(menu.props('portalClass')).toBe('quotations-workspace-portal')
  })

  it('lists Cambiar precio… first and the destructive Quitar producto… last', () => {
    const wrapper = mountRow(makeItem(), false)
    const items = wrapper.findAll('[data-testid="item-actions-menu"] button')
    expect(items.map((item) => item.attributes('data-action'))).toEqual(['override', 'remove'])
    expect(items[1]!.attributes('data-destructive')).toBe('true')
  })

  it('hides the actions menu in readonly mode', () => {
    const wrapper = mountRow(makeItem(), true)
    expect(wrapper.find('[data-testid="item-actions-menu"]').exists()).toBe(false)
  })

  it('emits request-remove when the remove action is selected', async () => {
    const wrapper = mountRow(makeItem(), false)
    await wrapper.get('[data-action="remove"]').trigger('click')
    expect(wrapper.emitted('request-remove')).toEqual([['item-1']])
  })
})

describe('QuotationItemRow price override', () => {
  it('exposes a Cambiar precio action in the menu', async () => {
    const wrapper = mountRow(makeItem({ unitPriceCents: 15000 }), false)
    await wrapper.get('[data-action="override"]').trigger('click')
    expect(wrapper.emitted('request-price-override')).toEqual([['item-1']])
  })

  it('hides the price override action when readonly is true', () => {
    const wrapper = mountRow(makeItem(), true)
    expect(wrapper.find('[data-action="override"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="item-actions-menu"]').exists()).toBe(false)
  })
})

// ─── S8: stock badges (REQ-QTN-013) ─────────────────────────────────────────
// Stock data is fetched lazily via `useQuotationItemStock(item.productId)`.
// The composable is mocked at the module level here so we can drive the
// rendered badge from the composable's return shape. The composable itself
// has its own dedicated test file.

const stockApiMock = vi.hoisted(() => ({
  // Mutable in each test via setStock()/clearStock().
  current: { stock: null, isAvailable: false, isError: false } as {
    stock: null | { quantity: number; minQuantity: number; isLow: boolean; isOut: boolean }
    isAvailable: boolean
    isError: boolean
  },
}))

vi.mock('../../composables/useQuotationItemStock', () => ({
  useQuotationItemStock: () => ({
    stock: computed(() => stockApiMock.current.stock),
    isAvailable: computed(() => stockApiMock.current.isAvailable),
    isError: computed(() => stockApiMock.current.isError),
  }),
}))

function setStock(quantity: number, minQuantity = 0): void {
  stockApiMock.current = {
    stock: {
      quantity,
      minQuantity,
      isLow: quantity <= minQuantity && quantity > 0,
      isOut: quantity <= 0,
    },
    isAvailable: true,
    isError: false,
  }
}

function setUseStockFalse(): void {
  stockApiMock.current = { stock: null, isAvailable: false, isError: false }
}

function setStockError(): void {
  stockApiMock.current = { stock: null, isAvailable: false, isError: true }
}

describe('QuotationItemRow stock badge (REQ-QTN-013 / S8.2)', () => {
  beforeEach(() => {
    setStockError() // default: nothing on the wire yet → no badge
  })

  it('does not render a stock badge when no stock data is hydrated yet', () => {
    const wrapper = mountRow(makeItem())
    expect(wrapper.find('[data-testid="stock-badge"]').exists()).toBe(false)
  })

  it('does not render a stock badge when useStock is false (informational only)', () => {
    setUseStockFalse()
    const wrapper = mountRow(makeItem())
    expect(wrapper.find('[data-testid="stock-badge"]').exists()).toBe(false)
  })

  it('renders a "Stock: 12" badge when stock data is available and quantity > 0', () => {
    setStock(12, 3)
    const wrapper = mountRow(makeItem())

    const badge = wrapper.find('[data-testid="stock-badge"]')
    expect(badge.exists()).toBe(true)
    expect(badge.text()).toContain('Stock: 12')
    // Neutral / muted tone — never blocks actions
    expect(badge.attributes('data-tone')).not.toBe('danger')
    expect(badge.attributes('data-tone')).not.toBe('warning')
  })

  it('renders "Agotado" when stock quantity is zero', () => {
    setStock(0, 0)
    const wrapper = mountRow(makeItem())

    const badge = wrapper.find('[data-testid="stock-badge"]')
    expect(badge.exists()).toBe(true)
    expect(badge.text()).toContain('Agotado')
  })

  it('renders the stock badge with warning tone when stock is low but not zero', () => {
    setStock(2, 5)
    const wrapper = mountRow(makeItem())

    const badge = wrapper.find('[data-testid="stock-badge"]')
    expect(badge.exists()).toBe(true)
    expect(badge.text()).toContain('Stock: 2')
    expect(badge.attributes('data-tone')).toBe('warning')
  })

  it('renders the stock badge with danger tone when stock is zero', () => {
    setStock(0, 1)
    const wrapper = mountRow(makeItem())

    const badge = wrapper.find('[data-testid="stock-badge"]')
    expect(badge.exists()).toBe(true)
    expect(badge.attributes('data-tone')).toBe('danger')
  })

  it('renders the stock badge even in readonly mode (purely informational)', () => {
    setStock(7, 1)
    const wrapper = mountRow(makeItem(), true)
    expect(wrapper.find('[data-testid="stock-badge"]').exists()).toBe(true)
  })

  it('does NOT disable any control when stock is zero (badge never gates actions)', () => {
    setStock(0, 0)
    const wrapper = mountRow(makeItem({ quantity: 2 }), false)

    expect(wrapper.find('[data-testid="quantity-increase"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="quantity-decrease"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="item-actions-menu"]').exists()).toBe(true)
  })
})

// COT-08: a read-only quotation showed «$24.65 c/u · −$4.35» twice and the
// amount, but never the quantity.
describe('QuotationItemRow — read-only quantity (COT-08)', () => {
  it('reads «2 × $24.65 = $49.30» once, like the draft and the PDF', () => {
    const wrapper = mountRow(
      makeItem({ quantity: 2, unitPriceCents: 2465, discountAmountCents: 435 }),
      true,
    )
    const line = wrapper.get('[data-testid="readonly-line"]')
    expect(line.text().replace(/\s+/g, ' ')).toBe('2 × $24.65 = $49.30')
  })

  it('does not repeat the unit price on the right in read-only', () => {
    const wrapper = mountRow(makeItem({ quantity: 2, unitPriceCents: 2465 }), true)
    expect(wrapper.text().match(/\$24\.65 c\/u/g)).toHaveLength(1)
  })
})

// bulk-selling verify item 3: a weight line never reads «Descuento en 1 de 400 unidades».
describe('QuotationItemRow — bulk discount units', () => {
  it('a weight line with a partial reward shows no unit count', () => {
    const wrapper = mountRow(makeItem({
      quantity: 400,
      quantityScale: 1000,
      displayUnit: 'kg',
      quantityDisplay: '0.400',
      presentation: null,
      rewardKind: 'CAPPED_DISCOUNT',
      rewardUnitCount: 1,
      discountAmountCents: 500,
      lineDiscountCents: 500,
    }))
    expect(wrapper.find('[data-testid="discount-units"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('de 400 unidades')
  })
})

// bulk-selling verify L3: the quotation weight-line dialog waits for the request too.
describe('QuotationItemRow — weight-line change waits for the server', () => {
  it('awaits onUpdateQuantity and rethrows its refusal for the dialog', async () => {
    const onUpdateQuantity = vi.fn().mockRejectedValue(new Error('Escribe un peso mayor que 0 con hasta 3 decimales.'))
    const wrapper = mount(QuotationItemRow, {
      props: {
        item: makeItem({ quantity: 400, quantityScale: 1000, displayUnit: 'kg', quantityDisplay: '0.400', presentation: null }),
        onUpdateQuantity,
      },
      global: {
        stubs: {
          ...stubs,
          BulkQuantityDialog: {
            name: 'BulkQuantityDialog',
            props: ['onSubmit', 'open', 'mode', 'target', 'initialKg', 'initialAmountCents', 'portalClass'],
            template: '<div />',
          },
        },
        components: { UButton: stubs.UButton, UInputNumber: stubs.UInputNumber, InputNumber: stubs.InputNumber },
      },
    })
    await wrapper.get('[data-testid="bulk-quantity-change"]').trigger('click')
    const dialog = wrapper.getComponent({ name: 'BulkQuantityDialog' })
    await expect((dialog.props('onSubmit') as (c: unknown) => Promise<void>)({ mode: 'weight', quantityKg: '1' })).rejects.toThrow('hasta 3 decimales')
    expect(onUpdateQuantity).toHaveBeenCalledWith('item-1', { quantityKg: '1' })
  })
})
