import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, VueWrapper } from '@vue/test-utils'
import { computed, ref } from 'vue'
import ProductSearchPanel from '../ProductSearchPanel.vue'
import type { PosCatalogItem } from '../../interfaces/sale.types'
import type { RemoteSearchResponse, RemoteSearchScope } from '@/features/global-search/remote/remote.types'
import type { BarcodeTarget } from '@/features/POS/products/api/product-barcode.api'

// ODD barcode-assignment T2 (S2, S4): when a scanned code is not found and the user may assign
// barcodes (read:Product AND (update:ProductBarcode OR update:Product)), the notice offers
// «Asignar a un producto»: search, pick the product or its variant, confirm → PATCH the code →
// the product is added with the same add-product event → focus back in «Buscar producto».

const mockQuery = ref('')

vi.mock('../../composables/useProductSearch', () => ({
  useProductSearch: () => ({
    query: mockQuery,
    items: computed(() => []),
    total: computed(() => 0),
    isLoading: computed(() => false),
    isEmpty: computed(() => true),
    hasQuery: computed(() => mockQuery.value.length > 0),
    isError: computed(() => false),
    refetch: vi.fn(),
    categoryId: ref<string | undefined>(undefined),
    categories: computed(() => []),
    totalUnfiltered: computed(() => 0),
    inStockOnly: ref(false),
    allCategoriesTotal: computed(() => 0),
  }),
}))

type SearchRemote = (
  q: string,
  scopes: RemoteSearchScope[],
  options?: { signal?: AbortSignal; limit?: number },
) => Promise<RemoteSearchResponse>
const searchRemote = vi.fn<SearchRemote>()

vi.mock('@/features/global-search/remote/httpRemoteSource', () => ({
  createHttpSearchSources: () => ({
    remote: { available: true, searchRemote: (...args: Parameters<SearchRemote>) => searchRemote(...args) },
    recents: { list: vi.fn(), add: vi.fn(), clear: vi.fn() },
  }),
}))

// bulk-selling: a scanned product off the visible cards is looked up to know if it is bulk (a failed
// lookup never adds); here every lookup answers a unit product.
vi.mock('../../api/sale.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/sale.api')>()
  return {
    ...actual,
    saleApi: {
      ...actual.saleApi,
      getProductDetail: (id: string) =>
        Promise.resolve({ id, name: 'Croquetas', soldInBulk: false, price: null, mainImage: null, variants: [] }),
    },
  }
})

const fetchPosCatalog = vi.fn()
vi.mock('../../api/posCatalog', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/posCatalog')>()
  return { ...actual, fetchPosCatalog: (...args: unknown[]) => fetchPosCatalog(...args) }
})

const assign = vi.fn<(target: BarcodeTarget, barcode: string | null) => Promise<unknown>>()
vi.mock('@/features/POS/products/api/product-barcode.api', () => ({
  productBarcodeApi: { assign: (target: BarcodeTarget, barcode: string | null) => assign(target, barcode) },
}))

let granted: string[] = []
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    userCan: (action: string, subject: string) => granted.includes(`${action}:${subject}`),
  }),
}))

const modalStub = {
  name: 'UModal',
  props: ['open', 'title', 'description'],
  emits: ['update:open'],
  template:
    '<div v-if="open" data-testid="assign-modal"><h2>{{ title }}</h2><p>{{ description }}</p><slot name="body" /><slot name="footer" /></div>',
}

const globalStubs = {
  ProductSearchResults: true,
  VariantPickerModal: true,
  ProductDetailModal: true,
  CatalogFilterBar: true,
  UModal: modalStub,
  Modal: modalStub,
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

const NO_EXACT: RemoteSearchResponse = { groups: [], exact: null }

function apiError(status: number, data: Record<string, unknown>) {
  return Object.assign(new Error('api'), { response: { status, data: { statusCode: status, ...data } } })
}

let wrappers: VueWrapper[] = []

function mountPanel() {
  const wrapper = mount(ProductSearchPanel, { attachTo: document.body, global: { stubs: globalStubs } })
  wrappers.push(wrapper)
  return wrapper
}

function searchInput(wrapper: VueWrapper) {
  return wrapper.get('input[aria-label="Buscar producto"]')
}

async function scanUnknown(wrapper: VueWrapper, code = '7501000000012') {
  searchRemote.mockResolvedValue(NO_EXACT)
  const input = searchInput(wrapper)
  ;(input.element as HTMLInputElement).focus()
  await input.setValue(code)
  await input.trigger('keydown', { key: 'Enter' })
  await flushPromises()
}

function assignButton(wrapper: VueWrapper) {
  return wrapper.findAll('button').find((b) => b.text() === 'Asignar a un producto')
}

async function openPicker(wrapper: VueWrapper, term: string) {
  await assignButton(wrapper)!.trigger('click')
  await wrapper.get('input[aria-label="Buscar el producto del código"]').setValue(term)
  await new Promise((resolve) => setTimeout(resolve, 300))
  await flushPromises()
}

function radio(wrapper: VueWrapper, label: string) {
  const found = wrapper.findAll('[role="radio"]').find((r) => r.text().includes(label))
  if (!found) throw new Error(`radio «${label}» not found`)
  return found
}

function confirmButton(wrapper: VueWrapper) {
  return wrapper.get('[data-testid="barcode-assign-confirm"]')
}

describe('ProductSearchPanel — assign an unknown code while selling (barcode-assignment T2)', () => {
  beforeEach(() => {
    searchRemote.mockReset()
    fetchPosCatalog.mockReset()
    assign.mockReset()
    mockQuery.value = ''
    granted = []
    wrappers = []
  })

  afterEach(() => {
    for (const w of wrappers) w.unmount()
  })

  it('S4 — without the permission the notice stays as before, with no assign action', async () => {
    granted = ['read:Product', 'create:Sale']
    const wrapper = mountPanel()

    await scanUnknown(wrapper)

    expect(wrapper.text()).toContain('no está en ningún producto')
    expect(assignButton(wrapper)).toBeUndefined()
  })

  it('S4 — update:ProductBarcode without read:Product does not offer it', async () => {
    granted = ['update:ProductBarcode']
    const wrapper = mountPanel()

    await scanUnknown(wrapper)

    expect(assignButton(wrapper)).toBeUndefined()
  })

  it.each([
    [['read:Product', 'update:ProductBarcode']],
    [['read:Product', 'update:Product']],
  ])('S4 — %j offers «Asignar a un producto» on a not-found code', async (codes) => {
    granted = codes
    const wrapper = mountPanel()

    await scanUnknown(wrapper)

    expect(wrapper.text()).toContain('no está en ningún producto')
    expect(assignButton(wrapper)).toBeDefined()
  })

  it('S2 — assigns the code to a product, adds it to the sale and focuses the search again', async () => {
    granted = ['read:Product', 'update:ProductBarcode']
    fetchPosCatalog.mockResolvedValue({
      items: [item('p1', { name: 'Croquetas Gato', sku: 'CRQ-1', mainImage: 'crq.webp' })],
      total: 1,
      limit: 6,
      offset: 0,
    })
    assign.mockResolvedValue({ productId: 'p1', variantId: null, barcode: '7501000000012' })
    const wrapper = mountPanel()

    await scanUnknown(wrapper)
    await openPicker(wrapper, 'croq')

    expect(fetchPosCatalog).toHaveBeenCalledWith(expect.objectContaining({ q: 'croq' }))
    expect(confirmButton(wrapper).attributes('disabled')).toBeDefined()

    await radio(wrapper, 'Croquetas Gato').trigger('click')
    await confirmButton(wrapper).trigger('click')
    await flushPromises()

    expect(assign).toHaveBeenCalledWith({ productId: 'p1', variantId: null }, '7501000000012')
    expect(wrapper.emitted('add-product')).toEqual([['p1', null, 'crq.webp']])
    expect(wrapper.text()).not.toContain('no está en ningún producto')
    expect(wrapper.find('[data-testid="assign-modal"]').exists()).toBe(false)
    expect(mockQuery.value).toBe('')
    expect(document.activeElement).toBe(searchInput(wrapper).element)
  })

  it('S2 — a product with variants asks for the variant and assigns the code to it', async () => {
    granted = ['read:Product', 'update:Product']
    fetchPosCatalog.mockResolvedValue({
      items: [
        item('p2', {
          name: 'Arena',
          hasVariants: true,
          mainImage: 'arena.webp',
          variants: [
            { id: 'v1', name: 'Chico', sku: null, barcode: null, mainImage: null, price: null, stock: null },
            { id: 'v2', name: 'Grande', sku: 'AR-10', barcode: null, mainImage: 'grande.webp', price: null, stock: null },
          ],
        }),
      ],
      total: 1,
      limit: 6,
      offset: 0,
    })
    assign.mockResolvedValue({ productId: 'p2', variantId: 'v2', barcode: 'ARENA-10KG' })
    const wrapper = mountPanel()

    await scanUnknown(wrapper, 'ARENA-10KG')
    await openPicker(wrapper, 'arena')
    await radio(wrapper, 'Arena').trigger('click')

    // Picking the parent is not enough: the code goes to one variant.
    expect(confirmButton(wrapper).attributes('disabled')).toBeDefined()
    await radio(wrapper, 'Grande').trigger('click')
    await confirmButton(wrapper).trigger('click')
    await flushPromises()

    expect(assign).toHaveBeenCalledWith({ productId: 'p2', variantId: 'v2' }, 'ARENA-10KG')
    expect(wrapper.emitted('add-product')).toEqual([['p2', 'v2', 'grande.webp']])
  })

  it('S2 — warns when the chosen line already has a code (it gets replaced)', async () => {
    granted = ['read:Product', 'update:ProductBarcode']
    fetchPosCatalog.mockResolvedValue({
      items: [item('p1', { name: 'Collar', barcode: 'OLD-1' })],
      total: 1,
      limit: 6,
      offset: 0,
    })
    const wrapper = mountPanel()

    await scanUnknown(wrapper)
    await openPicker(wrapper, 'collar')
    await radio(wrapper, 'Collar').trigger('click')

    expect(wrapper.text()).toContain('Reemplaza su código actual «OLD-1»')
  })

  it('S2 — 409 BARCODE_IN_USE names the owner and changes nothing', async () => {
    granted = ['read:Product', 'update:ProductBarcode']
    fetchPosCatalog.mockResolvedValue({ items: [item('p1', { name: 'Collar' })], total: 1, limit: 6, offset: 0 })
    assign.mockRejectedValue(
      apiError(409, {
        code: 'BARCODE_IN_USE',
        owner: { productId: 'p9', variantId: 'v9', name: 'Arena', variantName: 'Grande' },
      }),
    )
    const wrapper = mountPanel()

    await scanUnknown(wrapper)
    await openPicker(wrapper, 'collar')
    await radio(wrapper, 'Collar').trigger('click')
    await confirmButton(wrapper).trigger('click')
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toBe('Este código ya es de «Arena Grande».')
    expect(wrapper.emitted('add-product')).toBeUndefined()
    expect(wrapper.find('[data-testid="assign-modal"]').exists()).toBe(true)
  })

  it('S2 — 409 BARCODE_IN_USE with owner null gives the generic message', async () => {
    granted = ['read:Product', 'update:ProductBarcode']
    fetchPosCatalog.mockResolvedValue({ items: [item('p1', { name: 'Collar' })], total: 1, limit: 6, offset: 0 })
    assign.mockRejectedValue(apiError(409, { code: 'BARCODE_IN_USE', owner: null }))
    const wrapper = mountPanel()

    await scanUnknown(wrapper)
    await openPicker(wrapper, 'collar')
    await radio(wrapper, 'Collar').trigger('click')
    await confirmButton(wrapper).trigger('click')
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toBe(
      'Este código ya es de otro producto. Intenta de nuevo en un momento.',
    )
    expect(wrapper.emitted('add-product')).toBeUndefined()
  })

  it('S2 — a format error (400 CHECKSUM) is explained in Spanish and adds nothing', async () => {
    granted = ['read:Product', 'update:ProductBarcode']
    fetchPosCatalog.mockResolvedValue({ items: [item('p1', { name: 'Collar' })], total: 1, limit: 6, offset: 0 })
    assign.mockRejectedValue(apiError(400, { code: 'BARCODE_INVALID', reason: 'CHECKSUM' }))
    const wrapper = mountPanel()

    await scanUnknown(wrapper, '7501000000013')
    await openPicker(wrapper, 'collar')
    await radio(wrapper, 'Collar').trigger('click')
    await confirmButton(wrapper).trigger('click')
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toBe(
      'El código no es válido: el último dígito no coincide. Revisa que se haya leído bien.',
    )
    expect(wrapper.emitted('add-product')).toBeUndefined()
  })

  it('a known code still adds directly, with no assign action', async () => {
    granted = ['read:Product', 'update:ProductBarcode']
    searchRemote.mockResolvedValue({
      groups: [],
      exact: {
        scope: 'products',
        item: { id: 'p1', title: 'Croquetas', meta: { productId: 'p1', variantId: null, hasVariants: false, addable: true } },
      },
    })
    const wrapper = mountPanel()
    const input = searchInput(wrapper)
    await input.setValue('7501')
    await input.trigger('keydown', { key: 'Enter' })
    await flushPromises()

    expect(wrapper.emitted('add-product')).toEqual([['p1', null, null]])
    expect(assignButton(wrapper)).toBeUndefined()
  })

  it('UX audit 2.1 — one code-specific message naming the code, with a full-size assign button', async () => {
    granted = ['read:Product', 'update:ProductBarcode']
    const wrapper = mountPanel()

    await scanUnknown(wrapper, '7509990002221')

    const notice = wrapper.get('[data-testid="pos-code-not-found"]')
    expect(notice.text()).toContain('El código «7509990002221» no está en ningún producto.')
    expect(wrapper.find('.text-error').exists()).toBe(false)
    expect(assignButton(wrapper)!.classes()).toContain('min-h-(--hf-control-height)')
    expect(wrapper.findComponent({ name: 'ProductSearchResults' }).props('codeNotFound')).toBe(true)
  })

  it('UX audit 2.2 — the picker search has a visible «Producto» label, a hint and an outline «Cancelar»', async () => {
    granted = ['read:Product', 'update:ProductBarcode']
    const wrapper = mountPanel()
    await scanUnknown(wrapper)
    await assignButton(wrapper)!.trigger('click')

    const label = wrapper.get('label[for="barcode-assign-search"]')
    expect(label.text()).toBe('Producto')
    expect(wrapper.get('[data-testid="barcode-assign-hint"]').text()).toContain('Escribe el nombre o el SKU')
    const cancel = wrapper.findAll('button').find((b) => b.text() === 'Cancelar')!
    expect(cancel.classes().join(' ')).toMatch(/ring|outline/)
  })
})
