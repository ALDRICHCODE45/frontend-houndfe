import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, VueWrapper } from '@vue/test-utils'
import { computed, nextTick, ref } from 'vue'
import ProductSearchPanel from '../ProductSearchPanel.vue'
import type { CategoryChip } from '../../composables/useProductSearch'
import type { PosCatalogItem } from '../../interfaces/sale.types'

// ProductSearchPanel owns its search state via `useProductSearch`; the
// composable is stubbed so category/query state is driven without network.
// The panel keeps writing the same `query` and `categoryId` refs it wrote
// before; T4j adds `inStockOnly` (sent as `inStock=true` by the composable).

const mockCategories = ref<CategoryChip[]>([])
const mockCategoryId = ref<string | undefined>(undefined)
const mockQuery = ref('')
const mockItems = ref<PosCatalogItem[]>([])
const mockIsLoading = ref(false)
const mockIsEmpty = ref(false)
const mockHasQuery = ref(false)
const mockTotalUnfiltered = ref(0)
const mockTotal = ref(0)
const mockInStockOnly = ref(false)
const mockAllCategoriesTotal = ref(0)

vi.mock('../../composables/useProductSearch', () => ({
  useProductSearch: () => ({
    query: mockQuery,
    items: computed(() => mockItems.value),
    total: computed(() => mockTotal.value),
    isLoading: computed(() => mockIsLoading.value),
    isEmpty: computed(() => mockIsEmpty.value),
    hasQuery: computed(() => mockHasQuery.value),
    isError: computed(() => false),
    refetch: vi.fn(),
    categoryId: mockCategoryId,
    categories: computed(() => mockCategories.value),
    totalUnfiltered: computed(() => mockTotalUnfiltered.value),
    inStockOnly: mockInStockOnly,
    allCategoriesTotal: computed(() => mockAllCategoriesTotal.value),
  }),
}))

const slideoverStub = {
  name: 'USlideover',
  props: ['open'],
  emits: ['update:open'],
  template: '<div v-if="open" data-testid="slideover-stub"><slot name="content" :close="() => $emit(\'update:open\', false)" /></div>',
}

// Results + variant picker are stubbed: only the panel chrome and the props it
// forwards are exercised. The sheet stub renders its content inline while open.
const globalStubs = {
  ProductSearchResults: {
    name: 'ProductSearchResults',
    props: ['items', 'isLoading', 'isEmpty', 'hasQuery', 'isError', 'composition', 'filtersActive'],
    emits: ['select', 'view-detail', 'retry', 'clear-filters'],
    template: '<div data-testid="results-stub"><button v-for="i in items" :key="i.id" type="button" :data-testid="`add-${i.id}`" @click="$emit(\'select\', i)">{{ i.name }}</button></div>',
  },
  VariantPickerModal: {
    name: 'VariantPickerModal',
    props: ['portalClass'],
    template: '<div data-testid="variant-modal-stub" :data-portal-class="portalClass" />',
  },
  ProductDetailModal: true,
  HfCombobox: {
    name: 'HfCombobox',
    props: ['items', 'modelValue', 'label', 'placeholder'],
    emits: ['update:modelValue'],
    template: '<div data-testid="combobox-stub" :data-label="label" :data-value="modelValue"><span v-for="i in items" :key="i.value" class="opt">{{ i.label }}</span></div>',
  },
  USlideover: slideoverStub,
  Slideover: slideoverStub,
}

function item(id: string, overrides: Partial<PosCatalogItem> = {}): PosCatalogItem {
  return {
    id,
    name: `Producto ${id}`,
    sku: null,
    barcode: null,
    unit: null,
    hasVariants: false,
    useStock: true,
    category: null,
    brand: null,
    mainImage: null,
    images: [],
    price: null,
    stock: { quantity: 5, minQuantity: 1 },
    variants: [],
    ...overrides,
  }
}

function resetMockState() {
  mockCategories.value = []
  mockCategoryId.value = undefined
  mockQuery.value = ''
  mockItems.value = []
  mockIsLoading.value = false
  mockIsEmpty.value = false
  mockHasQuery.value = false
  mockTotalUnfiltered.value = 0
  mockTotal.value = 0
  mockInStockOnly.value = false
  mockAllCategoriesTotal.value = 0
}

function mountPanel(props: Record<string, unknown> = {}, attachTo?: HTMLElement) {
  return mount(ProductSearchPanel, {
    props,
    attachTo,
    global: { stubs: globalStubs },
  })
}

const FOUR_CATEGORIES: CategoryChip[] = [
  { id: 'cat-dog', name: 'Alimento para perro', count: 14 },
  { id: 'cat-cat', name: 'Alimento para gato', count: 9 },
  { id: 'cat-acc', name: 'Accesorios', count: 6 },
  { id: 'cat-med', name: 'Medicamentos', count: 4 },
]

describe('ProductSearchPanel — T4e catalog filters (S3, S4, S7)', () => {
  let wrappers: VueWrapper[] = []

  beforeEach(() => {
    vi.clearAllMocks()
    resetMockState()
    wrappers = []
  })

  afterEach(() => {
    for (const w of wrappers) {
      try {
        w.unmount()
      } catch {
        // ignore
      }
    }
    document.body.innerHTML = ''
  })

  function mountWithCleanup(props: Record<string, unknown> = {}, attach = false) {
    const host = attach ? document.body.appendChild(document.createElement('div')) : undefined
    const w = mountPanel(props, host)
    wrappers.push(w)
    return w
  }

  it('S7 — shows no «CTRL K» hint (owner: «si no sirve hay que quitarlo»)', () => {
    mockCategories.value = FOUR_CATEGORIES
    const wrapper = mountWithCleanup({ portalClass: 'sales-entry-portal' })

    expect(wrapper.find('kbd').exists()).toBe(false)
    expect(wrapper.text()).not.toMatch(/Ctrl|⌘/)
    // The search input itself stays (the owner likes it).
    expect(wrapper.find('input[aria-label="Buscar producto"]').exists()).toBe(true)
  })

  it('S7 — the panel registers no Ctrl/⌘ K key handler of its own', async () => {
    const wrapper = mountWithCleanup({}, true)
    const input = wrapper.get('input[aria-label="Buscar producto"]').element as HTMLInputElement
    const ev = new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true })
    window.dispatchEvent(ev)
    await nextTick()
    expect(ev.defaultPrevented).toBe(false)
    expect(document.activeElement).not.toBe(input)
  })

  it('S3 — desktop «Categoría» lists every category with its count (combobox, not a native select)', () => {
    mockCategories.value = FOUR_CATEGORIES
    mockTotalUnfiltered.value = 99
    // T4j: «Todas» is the server total for the current search without the
    // category (uncategorized products are in it), not the sum of the chips (33).
    mockAllCategoriesTotal.value = 40
    const wrapper = mountWithCleanup()

    expect(wrapper.find('select').exists()).toBe(false)
    const combo = wrapper.get('[data-testid="combobox-stub"]')
    expect(combo.attributes('data-label')).toBe('Categoría')
    const options = combo.findAll('.opt').map((o) => o.text())
    expect(options).toContain('Todas las categorías · 40')
    expect(options).toContain('Alimento para perro · 14')
    expect(options).toContain('Medicamentos · 4')
  })

  it('S3 — choosing a category in «Categoría» writes the same categoryId as before; «Todas» clears it', async () => {
    mockCategories.value = FOUR_CATEGORIES
    const wrapper = mountWithCleanup()
    const combo = wrapper.findComponent({ name: 'HfCombobox' })

    combo.vm.$emit('update:modelValue', 'cat-med')
    await nextTick()
    expect(mockCategoryId.value).toBe('cat-med')

    combo.vm.$emit('update:modelValue', '__all__')
    await nextTick()
    expect(mockCategoryId.value).toBeUndefined()
  })

  it('S3 — shows up to 3 frequent category chips that toggle the same categoryId (aria-pressed)', async () => {
    mockCategories.value = FOUR_CATEGORIES
    const wrapper = mountWithCleanup()
    const group = wrapper.get('[data-testid="catalog-frequent-categories"]')
    const chips = group.findAll('button[aria-pressed]')
    expect(chips.map((c) => c.text())).toEqual(['Alimento para perro', 'Alimento para gato', 'Accesorios'])

    await chips[1]!.trigger('click')
    expect(mockCategoryId.value).toBe('cat-cat')
    expect(group.get('[data-value="cat-cat"]').attributes('aria-pressed')).toBe('true')

    // Pressing another frequent chip switches (single choice), pressing it again clears.
    await group.get('[data-value="cat-dog"]').trigger('click')
    expect(mockCategoryId.value).toBe('cat-dog')
    await group.get('[data-value="cat-dog"]').trigger('click')
    expect(mockCategoryId.value).toBeUndefined()
  })

  it('T4j — «Con existencias» turns on the server filter (inStockOnly) and shows the server page as-is', async () => {
    mockItems.value = [
      item('a'),
      item('b', { stock: { quantity: 0, minQuantity: 1 } }),
      item('c', { useStock: false, stock: null }),
    ]
    mockTotal.value = 3
    const wrapper = mountWithCleanup()
    const results = () => wrapper.findComponent({ name: 'ProductSearchResults' })

    const toggle = wrapper.get('[data-testid="catalog-stock-toggle"] button[aria-pressed]')
    expect(toggle.text()).toContain('Con existencias')
    await toggle.trigger('click')

    expect(mockInStockOnly.value).toBe(true)
    expect(toggle.attributes('aria-pressed')).toBe('true')
    // No client-side page filter: whatever the server returned is listed.
    expect(results().props('items').map((i: PosCatalogItem) => i.id)).toEqual(['a', 'b', 'c'])
    expect(results().props('filtersActive')).toBe(true)
    expect(mockCategoryId.value).toBeUndefined()
    expect(mockQuery.value).toBe('')

    await toggle.trigger('click')
    expect(mockInStockOnly.value).toBe(false)
  })

  it('T4j — with «Con existencias» the count is the server total, not the loaded page length', async () => {
    mockTotalUnfiltered.value = 103
    mockItems.value = [item('a'), item('b')]
    mockTotal.value = 57
    mockInStockOnly.value = true
    const wrapper = mountWithCleanup({ portalClass: 'sales-entry-portal' })
    expect(wrapper.get('.sales-pos-catalog-count').text()).toBe('57 de 103 productos')
  })


  it('S3 — «Limpiar» appears only with active filters and clears category and stock', async () => {
    mockCategories.value = FOUR_CATEGORIES
    const wrapper = mountWithCleanup()
    expect(wrapper.find('[data-testid="catalog-filters-clear"]').exists()).toBe(false)

    mockCategoryId.value = 'cat-acc'
    await wrapper.get('[data-testid="catalog-stock-toggle"] button[aria-pressed]').trigger('click')
    await wrapper.get('[data-testid="catalog-filters-clear"]').trigger('click')

    expect(mockCategoryId.value).toBeUndefined()
    expect(wrapper.findComponent({ name: 'ProductSearchResults' }).props('filtersActive')).toBe(false)
  })

  it('S3 — the sale count reads «N de M productos» while a filter is active', async () => {
    mockCategories.value = FOUR_CATEGORIES
    mockTotalUnfiltered.value = 103
    mockTotal.value = 14
    const wrapper = mountWithCleanup({ portalClass: 'sales-entry-portal' })
    const count = wrapper.get('.sales-pos-catalog-count')
    expect(count.text()).toBe('103 productos')
    expect(count.attributes('role')).toBe('status')

    mockCategoryId.value = 'cat-dog'
    await nextTick()
    expect(count.text()).toBe('14 de 103 productos')
  })

  // VENTAS-21: a search alone also narrows the catalog, so the count says «1 de 103».
  it('reads «N de M productos» while a search is typed', async () => {
    mockTotalUnfiltered.value = 103
    mockTotal.value = 1
    const wrapper = mountWithCleanup({ portalClass: 'sales-entry-portal' })
    mockHasQuery.value = true
    await nextTick()
    expect(wrapper.get('.sales-pos-catalog-count').text()).toBe('1 de 103 productos')
  })

  it('S4 — mobile: «Filtros» comes first in a horizontally scrollable chip row with an edge fade', () => {
    mockCategories.value = FOUR_CATEGORIES
    const wrapper = mountWithCleanup()
    const row = wrapper.get('[data-testid="catalog-mobile-chips"]')
    const first = row.find('button')
    expect(first.attributes('data-testid')).toBe('catalog-filters-trigger')
    expect(first.text()).toContain('Filtros')
    expect(first.attributes('aria-haspopup')).toBe('dialog')
    expect(row.classes()).toContain('sales-pos-chip-scroller')
    expect(wrapper.find('[data-testid="catalog-mobile-fade"]').exists()).toBe(true)
    // Every category is reachable from the row too.
    expect(row.findAll('button[aria-pressed]')).toHaveLength(FOUR_CATEGORIES.length)
  })

  it('S4 — mobile: «Filtros» opens the sheet with all categories and «Con existencias», and applies them', async () => {
    mockCategories.value = FOUR_CATEGORIES
    mockItems.value = [item('a'), item('b')]
    mockTotal.value = 2
    const wrapper = mountWithCleanup()
    expect(wrapper.find('[data-testid="catalog-filters-sheet"]').exists()).toBe(false)

    await wrapper.get('[data-testid="catalog-filters-trigger"]').trigger('click')
    const sheet = wrapper.get('[data-testid="catalog-filters-sheet"]')
    const sheetChips = sheet.findAll('[data-testid="catalog-sheet-categories"] button[aria-pressed]')
    expect(sheetChips).toHaveLength(4)

    await sheet.get('[data-testid="catalog-sheet-categories"] [data-value="cat-med"]').trigger('click')
    expect(mockCategoryId.value).toBe('cat-med')

    const sw = sheet.get('[data-testid="catalog-sheet-stock"]')
    expect(sw.text()).toContain('Solo con existencias')
    await sw.trigger('click')
    expect(sw.attributes('aria-checked')).toBe('true')
    expect(mockInStockOnly.value).toBe(true)
    // The server answers the in-stock query with its own total.
    mockTotal.value = 1
    await nextTick()

    // The trigger reports the active filters; «Ver N productos» closes the sheet.
    expect(wrapper.get('[data-testid="catalog-filters-trigger"]').text()).toContain('2')
    const apply = sheet.get('[data-testid="catalog-sheet-apply"]')
    expect(apply.text()).toContain('Ver 1 producto')
    await apply.trigger('click')
    expect(wrapper.find('[data-testid="catalog-filters-sheet"]').exists()).toBe(false)
  })

  it('S3/S4 — the empty filtered state «Quitar filtros» clears category and stock but keeps the search', async () => {
    mockCategories.value = FOUR_CATEGORIES
    mockCategoryId.value = 'cat-med'
    mockQuery.value = 'collar'
    mockIsEmpty.value = true
    const wrapper = mountWithCleanup()
    await wrapper.get('[data-testid="catalog-stock-toggle"] button[aria-pressed]').trigger('click')
    const results = wrapper.findComponent({ name: 'ProductSearchResults' })
    expect(results.props('filtersActive')).toBe(true)
    expect(results.props('isEmpty')).toBe(true)

    results.vm.$emit('clear-filters')
    await nextTick()

    expect(mockCategoryId.value).toBeUndefined()
    expect(mockInStockOnly.value).toBe(false)
    expect(results.props('filtersActive')).toBe(false)
    expect(mockQuery.value).toBe('collar')
  })

  it('search behavior unchanged — typing writes the same query ref, filters untouched', async () => {
    mockCategories.value = FOUR_CATEGORIES
    const wrapper = mountWithCleanup()
    const input = wrapper.get('input[aria-label="Buscar producto"]')
    expect(input.attributes('placeholder')).toBe('Nombre, SKU o código')

    await input.setValue('7501')
    expect(mockQuery.value).toBe('7501')
    expect(mockCategoryId.value).toBeUndefined()
    // The panel still exposes searchInputRef (page-level consumers keep working).
    expect((wrapper.vm as unknown as { searchInputRef: unknown }).searchInputRef).toBeTruthy()
  })

  it('scanner flow — search keeps focus after adding a product when it already had it', async () => {
    mockItems.value = [item('a')]
    const wrapper = mountWithCleanup({}, true)
    const input = wrapper.get('input[aria-label="Buscar producto"]').element as HTMLInputElement
    input.focus()
    expect(document.activeElement).toBe(input)

    const add = wrapper.get('[data-testid="add-a"]')
    await add.trigger('pointerdown')
    ;(add.element as HTMLButtonElement).focus()
    await add.trigger('click')
    await nextTick()

    expect(wrapper.emitted('add-product')).toEqual([['a', null, null]])
    expect(document.activeElement).toBe(input)
  })

  it('scanner flow — does not steal focus into the search when it did not have it', async () => {
    mockItems.value = [item('a')]
    const wrapper = mountWithCleanup({}, true)
    const input = wrapper.get('input[aria-label="Buscar producto"]').element as HTMLInputElement
    const add = wrapper.get('[data-testid="add-a"]')
    ;(add.element as HTMLButtonElement).focus()
    await add.trigger('pointerdown')
    await add.trigger('click')
    await nextTick()

    expect(document.activeElement).not.toBe(input)
  })
})

// T6 / S3,S4 — optional, inert portal opt-in forwarded to the nested variant
// modal (the teleport owner), not merely to the panel root/ancestor.
describe('ProductSearchPanel — optional portalClass forwarding', () => {
  const FORM_PORTAL = 'hf-theme hf-ui hf-form-overlay quotations-workspace-portal'

  it('forwards the marker to the nested VariantPickerModal', () => {
    const wrapper = mountPanel({ portalClass: FORM_PORTAL })

    const modal = wrapper.get('[data-testid="variant-modal-stub"]')
    expect(modal.attributes('data-portal-class')).toBe(FORM_PORTAL)

    wrapper.unmount()
  })

  it('forwards no marker when the prop is absent (defaults inert)', () => {
    const wrapper = mountPanel()

    const modal = wrapper.get('[data-testid="variant-modal-stub"]')
    expect(modal.attributes('data-portal-class')).toBeUndefined()

    wrapper.unmount()
  })

  it('keeps the variant selection path wired to add-product alongside the opt-in', () => {
    const wrapper = mountPanel({ portalClass: FORM_PORTAL })

    const modal = wrapper.findComponent({ name: 'VariantPickerModal' })
    modal.vm.$emit('add-variant', 'prod-1', 'var-1')

    expect(wrapper.emitted('add-product')).toEqual([['prod-1', 'var-1', null]])

    wrapper.unmount()
  })
})
