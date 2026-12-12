/**
 * linked-products T5 (S5; artboard 06 «Desvincular»; handoff 75 §6.3–§6.5): from the detail of a
 * linked product, «Desvincular de las demás sucursales…» and «Emparejar variantes…» in the «En N
 * sucursales» panel, and the «No son el mismo» decisions of the product with «Deshacer».
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, type Component } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import UApp from '@nuxt/ui/runtime/components/App.vue'
import ProductDetailView from '../ProductDetailView.vue'
import { useConfirm } from '@/core/shared/composables/useConfirm'

vi.stubGlobal('useToast', () => ({ add: vi.fn() }))
if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {}

const route = vi.hoisted(() =>
  vi.fn(() => ({ params: { id: 'prod-1' } as Record<string, string>, query: {} as Record<string, string> })),
)
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }))
vi.mock('vue-router', () => ({ useRoute: route, useRouter: () => router }))

const store = vi.hoisted(() => ({
  user: { id: 'user-1' },
  currentTenantId: 'norte',
  currentTenant: { id: 'norte', name: 'Sucursal Norte', slug: 'norte' },
  memberships: [
    { id: 'centro', name: 'Sucursal Centro', slug: 'centro' },
    { id: 'norte', name: 'Sucursal Norte', slug: 'norte' },
  ],
  switchTenant: vi.fn(),
  userCan: (_action: string, resource: string) => resource !== 'TenantCatalogSettings',
}))
vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => store }))

const getLinked = vi.hoisted(() => vi.fn())
const unlink = vi.hoisted(() => vi.fn())
const listDismissals = vi.hoisted(() => vi.fn())
const pairVariants = vi.hoisted(() => vi.fn())
vi.mock('../../api/product-links.api', () => ({
  productLinksApi: {
    getLinked,
    listBranches: vi.fn(async () => []),
    copy: vi.fn(),
    unlink,
    listDismissals,
    undoDismissal: vi.fn(),
    pairVariants,
    getPreference: vi.fn(async () => ({ applyMode: 'ASK' })),
  },
}))

const product: Record<string, unknown> = {
  id: 'prod-1',
  name: 'Croquetas',
  type: 'PRODUCT',
  sku: 'CRO-1',
  barcode: '',
  categoryId: '',
  brandId: '',
  description: '',
  location: '',
  satKey: '',
  unit: 'UNIDAD',
  priceCents: 1000,
  quantity: 0,
  minQuantity: 2,
  useStock: true,
  useLotsAndExpirations: false,
  hasVariants: false,
  sellInPos: true,
  includeInOnlineCatalog: true,
  requiresPrescription: false,
  chargeProductTaxes: true,
  ivaRate: 'IVA_16',
  iepsRate: 'NO_APLICA',
  purchaseCostMode: 'NET',
  purchaseNetCostCents: 0,
  purchaseGrossCostCents: 0,
  status: 'active',
  createdAt: '2026-04-23T00:00:00.000Z',
  updatedAt: '2026-04-23T00:00:00.000Z',
}

vi.mock('../../api/product.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/product.api')>()
  return {
    ...actual,
    productApi: {
      ...actual.productApi,
      getById: vi.fn(async () => product),
      getCategories: vi.fn(async () => []),
      getVariants: vi.fn(async () => variants.value),
      getBrands: vi.fn(async () => []),
      getGlobalPriceLists: vi.fn(async () => []),
      getLots: vi.fn(async () => []),
      getPriceLists: vi.fn(async () => []),
      getImages: vi.fn(async () => []),
    },
  }
})

const variants = vi.hoisted(() => ({ value: [] as unknown[] }))
let queryClient: QueryClient
let root: VueWrapper | undefined

async function mountView(query: Record<string, string> = {}) {
  route.mockReturnValue({ params: { id: 'prod-1' }, query })
  root = mount(
    defineComponent({ render: () => h(UApp, null, { default: () => h(ProductDetailView as Component) }) }),
    { attachTo: document.body, global: { plugins: [[VueQueryPlugin, { queryClient }]] } },
  )
  await flushPromises()
  await vi.waitFor(() => expect(document.querySelector('input[name="name"]')).not.toBeNull())
  await flushPromises()
  return root
}

const text = () => document.body.textContent ?? ''
const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find((el) => el.textContent?.replace(/\s+/g, ' ').trim() === label)
async function openPanel() {
  document.querySelector<HTMLElement>('[data-testid="linked-branches-badge"]')!.click()
  await flushPromises()
}

beforeEach(() => {
  unlink.mockReset()
  listDismissals.mockReset().mockResolvedValue([])
  pairVariants.mockReset()
  variants.value = []
  product.hasVariants = false
  delete product.variantLinkKeys
  store.memberships = [
    { id: 'centro', name: 'Sucursal Centro', slug: 'centro' },
    { id: 'norte', name: 'Sucursal Norte', slug: 'norte' },
  ]
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } })
  getLinked.mockReset().mockResolvedValue({
    groupId: 'g1',
    branches: [
      {
        tenantId: 'centro',
        name: 'Sucursal Centro',
        access: 'EDIT',
        productId: 'p-centro',
        productName: 'Croquetas',
        archived: false,
        stock: {
          stockOnHand: 3, availableToSell: 3, stockOnHandDisplay: '3', availableToSellDisplay: '3', displayUnit: null,
          variants: [
            { variantLinkKey: 'k1', variantId: 'w1', name: 'Chico', sku: 'CRO-S', barcode: null, stockOnHand: 1, availableToSell: 1, stockOnHandDisplay: '1', availableToSellDisplay: '1' },
            { variantLinkKey: null, variantId: 'w2', name: 'Grande', sku: null, barcode: null, stockOnHand: 2, availableToSell: 2, stockOnHandDisplay: '2', availableToSellDisplay: '2' },
          ],
        },
        differingFields: [],
        differingValues: {},
      },
      { tenantId: 'sur', name: 'Sucursal Sur', access: 'NONE', productId: null, productName: null, archived: null, stock: null, differingFields: [], differingValues: {} },
    ],
  })
  store.switchTenant.mockReset().mockResolvedValue(undefined)
  router.push.mockReset()
  router.replace.mockReset()
})

afterEach(() => {
  useConfirm().cancelAll()
  root?.unmount()
  root = undefined
  queryClient.clear()
  document.body.innerHTML = ''
})

describe('ProductDetailView · link existing (T5)', () => {
  it('«Desvincular de las demás sucursales…» confirms that nothing changes and refreshes after 204', async () => {
    unlink.mockResolvedValue(undefined)
    await mountView()
    await openPanel()
    button('Desvincular de las demás sucursales…')!.click()
    await flushPromises()
    expect(text()).toContain('¿Desvincular este producto?')
    expect(text()).toContain('No se borra ni cambia nada.')
    expect(text()).toContain('Sucursal Centro y Sucursal Sur siguen vinculadas entre sí.')
    const calls = getLinked.mock.calls.length
    getLinked.mockResolvedValue({ groupId: null, branches: [] })
    button('Desvincular de las demás')!.click()
    await flushPromises()
    expect(unlink).toHaveBeenCalledWith('prod-1')
    expect(getLinked.mock.calls.length).toBeGreaterThan(calls)
    await vi.waitFor(() => expect(document.querySelector('[data-testid="linked-branches-badge"]')).toBeNull())
  })

  it('«Emparejar variantes…» lists the variants here with their pair in the other branch', async () => {
    product.hasVariants = true
    product.variantLinkKeys = { v1: 'k1' }
    variants.value = [
      { id: 'v1', productId: 'prod-1', name: 'Chico', option: null, value: null, sku: 'CRO-S', barcode: null, priceCents: 1000, quantity: 1, minQuantity: 0, purchaseNetCostCents: null, purchaseNetCostDecimal: null, variantPrices: [] },
      { id: 'v2', productId: 'prod-1', name: 'Grande', option: null, value: null, sku: null, barcode: null, priceCents: 1000, quantity: 1, minQuantity: 0, purchaseNetCostCents: null, purchaseNetCostDecimal: null, variantPrices: [] },
    ]
    await mountView()
    await openPanel()
    button('Emparejar variantes…')!.click()
    await flushPromises()
    expect(text()).toContain('Emparejar variantes con Sucursal Centro')
    expect([...document.querySelectorAll('[data-testid="pairing-row"]')].map((row) => row.querySelector('p')?.textContent?.trim())).toEqual(['Chico', 'Grande'])
  })

  it('no «Emparejar variantes…» for a product without variants', async () => {
    await mountView()
    await openPanel()
    expect(button('Desvincular de las demás sucursales…')).toBeDefined()
    expect(button('Emparejar variantes…')).toBeUndefined()
  })

  it('shows the «No son el mismo» decisions of the product', async () => {
    listDismissals.mockResolvedValue([
      { id: 'd1', other: { tenantId: 'centro', branchName: 'Sucursal Centro', productId: 'x', productName: 'Croquetas viejas' }, byName: 'Laura', at: null },
    ])
    await mountView()
    expect(listDismissals).toHaveBeenCalledWith('prod-1')
    expect(document.querySelector('[data-testid="link-dismissals"]')?.textContent).toContain('Croquetas viejas de Sucursal Centro')
  })

  it('a single-branch user: no dismissals request, the detail is as before', async () => {
    store.memberships = [{ id: 'norte', name: 'Sucursal Norte', slug: 'norte' }]
    getLinked.mockResolvedValue({ groupId: null, branches: [] })
    await mountView()
    expect(listDismissals).not.toHaveBeenCalled()
    expect(document.querySelector('[data-testid="link-dismissals"]')).toBeNull()
  })
})
