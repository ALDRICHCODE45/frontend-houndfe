/**
 * bulk-selling T5 (S7, handoff 73 §9.5.1): picking packs of a bulk product as promotion targets.
 *
 * - The product list marks a bulk product (`soldInBulk`) only when the promotion can take packs.
 * - Under the list, each chosen bulk product offers its packs (GET /products/:id/presentations);
 *   a chosen pack replaces the bare product and names itself «Croqueta a granel · Bolsa 400 g».
 * - «Lleva X paga Y» needs a pack: a bare bulk product shows an inline hint before saving.
 * - ADVANCED takes the bare product (all its packs count) and says so.
 * - Discount promotions never offer packs.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import PromotionTargetItemsSection from '../PromotionTargetItemsSection.vue'
import PromotionPackGroup from '../PromotionTargetSelection/PromotionPackGroup.vue'
import FlatChecklistPanel from '../PromotionTargetSelection/FlatChecklistPanel.vue'
import type { PromotionTargetItemFormEntry } from '../../interfaces/promotion.types'

const listPresentations = vi.fn()
const getPaginated = vi.fn()

vi.mock('@/features/POS/products/api/product-bulk.api', () => ({
  productBulkApi: { listPresentations: (...args: unknown[]) => listPresentations(...args) },
}))
vi.mock('@/features/POS/products/api/product.api', () => ({
  productApi: {
    getPaginated: (...args: unknown[]) => getPaginated(...args),
    getCategories: vi.fn().mockResolvedValue([]),
    getBrands: vi.fn().mockResolvedValue([]),
  },
}))

const STUBS = {
  UInput: {
    inheritAttrs: false,
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<input v-bind="$attrs" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
  UIcon: { template: '<span />' },
  UButton: { template: '<button type="button" v-bind="$attrs"><slot /></button>' },
  UModal: { template: '<div><slot name="body" /><slot name="footer" /></div>' },
}

function plugins() {
  return [[VueQueryPlugin, { queryClient: new QueryClient({ defaultOptions: { queries: { retry: false } } }) }]] as never
}

const pack = (id: string, name: string, priceSource: 'FIXED' | 'COMPUTED' = 'COMPUTED') => ({
  id,
  productId: 'g1',
  variantId: null,
  name,
  baseQuantity: 400,
  baseQuantityDisplay: '0.400',
  displayUnit: 'kg',
  fixedPriceCents: null,
  priceCents: 4000,
  priceSource,
  sku: null,
  barcode: null,
  position: 0,
  archivedAt: null,
  createdAt: 'x',
  updatedAt: 'x',
})

const bare: PromotionTargetItemFormEntry = { targetId: 'g1', name: 'Croqueta a granel', soldInBulk: true }
const bolsa: PromotionTargetItemFormEntry = {
  targetId: 'g1',
  name: 'Bolsa 400 g',
  productName: 'Croqueta a granel',
  presentationId: 'pr-400',
  soldInBulk: true,
}
/** The payload of the last emit of `event`. */
function lastEmit(wrapper: { emitted: (event: string) => unknown[][] | undefined }, event: string): unknown {
  const calls = wrapper.emitted(event)!
  return calls[calls.length - 1]![0]
}

const costal: PromotionTargetItemFormEntry = { ...bolsa, name: 'Costal 1 kg', presentationId: 'pr-1kg' }

beforeEach(() => {
  vi.clearAllMocks()
})

describe('PromotionTargetItemsSection with packs', () => {
  function mountSection(selectedItems: PromotionTargetItemFormEntry[], packMode?: 'none' | 'required' | 'optional') {
    return mount(PromotionTargetItemsSection, {
      props: { targetType: 'PRODUCTS', selectedItems, allowVariants: true, ...(packMode ? { packMode } : {}) },
      global: { plugins: plugins(), stubs: STUBS },
    })
  }

  it('«Lleva X paga Y»: a bulk product without a pack shows an inline hint', () => {
    const wrapper = mountSection([bare], 'required')
    const hint = wrapper.get('[data-testid="pack-required-hint"]')
    expect(hint.text()).toContain('Elige un paquete de «Croqueta a granel»')
    expect(hint.text()).toContain('cuenta paquetes, no kilos')
  })

  it('a pack names itself and clears the hint', () => {
    const wrapper = mountSection([bolsa], 'required')
    expect(wrapper.find('[data-testid="pack-required-hint"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="selected-items"]').text()).toContain('Croqueta a granel · Bolsa 400 g')
  })

  it('ADVANCED: the bare bulk product counts all its packs, never weight', () => {
    const wrapper = mountSection([bare], 'optional')
    expect(wrapper.find('[data-testid="pack-required-hint"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="pack-all-note"]').text()).toContain('cuentan todos sus paquetes')
  })

  it('discount promotions never talk about packs', () => {
    const wrapper = mountSection([bare])
    expect(wrapper.find('[data-testid="pack-required-hint"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="pack-all-note"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('paquete')
  })

  it('two packs of the same product are two chips; removing one keeps the other', async () => {
    const wrapper = mountSection([bolsa, costal], 'required')
    const chips = wrapper.findAll('.promotions-chip')
    expect(chips).toHaveLength(2)
    await chips[0]!.get('[data-testid="remove-chip"]').trigger('click')
    expect(lastEmit(wrapper, 'update:selectedItems')).toEqual([costal])
  })

  // F2: the modal is seeded with the chosen items, so its confirmed packs of a product are that
  // product's selection: a swap replaces, an unticked pack goes away.
  function confirmWith(wrapper: ReturnType<typeof mountSection>, items: PromotionTargetItemFormEntry[]) {
    ;(wrapper.vm as unknown as { onModalConfirm: (items: PromotionTargetItemFormEntry[]) => void }).onModalConfirm(items)
    return lastEmit(wrapper, 'update:selectedItems')
  }

  it('swapping pack A for pack B ends with B only', () => {
    const wrapper = mountSection([bolsa], 'required')
    expect(confirmWith(wrapper, [costal])).toEqual([costal])
  })

  it('unticking one of two packs removes it', () => {
    const wrapper = mountSection([bolsa, costal], 'required')
    expect(confirmWith(wrapper, [costal])).toEqual([costal])
  })

  it('confirming a second pack when the product already has one keeps both', () => {
    const wrapper = mountSection([bolsa], 'required')
    expect(confirmWith(wrapper, [bolsa, costal])).toEqual([bolsa, costal])
  })

  it('packs of other products and plain products the modal did not change stay', () => {
    const collar = { targetId: 'c1', name: 'Collar' }
    const otherPack = { targetId: 'g2', name: 'Bolsa 1 kg', productName: 'Arena a granel', presentationId: 'pr-g2', soldInBulk: true }
    const wrapper = mountSection([collar, otherPack, bolsa], 'required')
    expect(confirmWith(wrapper, [costal])).toEqual([collar, otherPack, costal])
  })

  it('confirming a pack drops the bare product it replaces', () => {
    const wrapper = mountSection([bare], 'required')
    ;(wrapper.vm as unknown as { onModalConfirm: (items: PromotionTargetItemFormEntry[]) => void }).onModalConfirm([bolsa])
    expect(lastEmit(wrapper, 'update:selectedItems')).toEqual([bolsa])
  })
})

describe('PromotionPackGroup', () => {
  function mountGroup(staged: PromotionTargetItemFormEntry[], packMode: 'required' | 'optional' = 'required') {
    return mount(PromotionPackGroup, {
      props: { productId: 'g1', productName: 'Croqueta a granel', staged, packMode },
      global: { plugins: plugins(), stubs: STUBS },
    })
  }

  it('lists the product packs from the presentations API, without prices (the sale list decides)', async () => {
    listPresentations.mockResolvedValue([pack('pr-400', 'Bolsa 400 g'), pack('pr-1kg', 'Costal 1 kg')])
    const wrapper = mountGroup([bare])
    await flushPromises()
    expect(listPresentations).toHaveBeenCalledWith('g1')
    const options = wrapper.findAll('[role="option"]')
    expect(options.map((o) => o.text())).toEqual([
      expect.stringContaining('Bolsa 400 g'),
      expect.stringContaining('Costal 1 kg'),
    ])
    expect(wrapper.text()).not.toContain('$')
    expect(wrapper.text()).toContain('Paquetes de Croqueta a granel')
  })

  it('choosing a pack replaces the bare product with the named pack', async () => {
    listPresentations.mockResolvedValue([pack('pr-400', 'Bolsa 400 g'), pack('pr-1kg', 'Costal 1 kg')])
    const other = { targetId: 'c1', name: 'Collar' }
    const wrapper = mountGroup([other, bare])
    await flushPromises()
    await wrapper.get('[role="option"][data-value="pr-400"]').trigger('click')
    expect(lastEmit(wrapper, 'update:staged')).toEqual([
      other,
      { targetId: 'g1', name: 'Bolsa 400 g', productName: 'Croqueta a granel', presentationId: 'pr-400', soldInBulk: true },
    ])
  })

  it('unchoosing the last pack brings the bare product back (so the hint shows)', async () => {
    listPresentations.mockResolvedValue([pack('pr-400', 'Bolsa 400 g')])
    const wrapper = mountGroup([bolsa])
    await flushPromises()
    expect(wrapper.get('[role="option"][data-value="pr-400"]').attributes('aria-selected')).toBe('true')
    await wrapper.get('[role="option"][data-value="pr-400"]').trigger('click')
    expect(lastEmit(wrapper, 'update:staged')).toEqual([
      { targetId: 'g1', name: 'Croqueta a granel', soldInBulk: true },
    ])
  })

  it('an archived pack already chosen stays chosen while other packs are toggled', async () => {
    listPresentations.mockResolvedValue([pack('pr-400', 'Bolsa 400 g')])
    const archived = { ...bolsa, name: 'Bolsa vieja', presentationId: 'pr-old' }
    const wrapper = mountGroup([archived])
    await flushPromises()
    await wrapper.get('[role="option"][data-value="pr-400"]').trigger('click')
    expect(lastEmit(wrapper, 'update:staged')).toEqual([
      archived,
      { targetId: 'g1', name: 'Bolsa 400 g', productName: 'Croqueta a granel', presentationId: 'pr-400', soldInBulk: true },
    ])
  })

  it('says when the product has no packs yet', async () => {
    listPresentations.mockResolvedValue([])
    const wrapper = mountGroup([bare])
    await flushPromises()
    expect(wrapper.get('[data-testid="pack-group-empty"]').text()).toContain('no tiene paquetes')
  })
})

describe('FlatChecklistPanel marks bulk products only when packs are allowed', () => {
  const products = [
    { id: 'g1', name: 'Croqueta a granel', soldInBulk: true },
    { id: 'c1', name: 'Collar', soldInBulk: false },
  ]

  function mountPanel(markBulk?: boolean) {
    getPaginated.mockResolvedValue({ data: products })
    return mount(FlatChecklistPanel, {
      props: { dataSource: 'PRODUCTS', staged: [], ...(markBulk ? { markBulk } : {}) },
      global: { plugins: plugins(), stubs: STUBS },
    })
  }

  it('with packs: a bulk product is staged as bulk and its row says to pick a pack', async () => {
    const wrapper = mountPanel(true)
    await flushPromises()
    expect(wrapper.get('[role="option"][data-value="g1"]').text()).toContain('A granel: elige un paquete')
    await wrapper.get('[role="option"][data-value="g1"]').trigger('click')
    expect(lastEmit(wrapper, 'update:staged')).toEqual([
      { targetId: 'g1', name: 'Croqueta a granel', soldInBulk: true },
    ])
  })

  it('counts products, and says how many packs (F3)', async () => {
    getPaginated.mockResolvedValue({ data: products })
    const wrapper = mount(FlatChecklistPanel, {
      props: { dataSource: 'PRODUCTS', staged: [bolsa, costal], markBulk: true },
      global: { plugins: plugins(), stubs: STUBS },
    })
    await flushPromises()
    expect(wrapper.text()).toContain('1 producto seleccionado · 2 paquetes')
    expect(wrapper.text()).not.toContain('2 productos seleccionados')
    await wrapper.setProps({ staged: [bolsa, { targetId: 'c1', name: 'Collar' }] })
    expect(wrapper.text()).toContain('2 productos seleccionados · 1 paquete')
  })

  it('without packs (discounts): the staged entry keeps its plain shape', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    expect(wrapper.text()).not.toContain('A granel')
    await wrapper.get('[role="option"][data-value="g1"]').trigger('click')
    expect(lastEmit(wrapper, 'update:staged')).toEqual([{ targetId: 'g1', name: 'Croqueta a granel' }])
  })
})
