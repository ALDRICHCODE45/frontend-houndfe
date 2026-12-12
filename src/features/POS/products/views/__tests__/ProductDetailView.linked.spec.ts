/**
 * linked-products T3 (S5, artboard 05 «Detalle con indicador y Varía por sucursal», «Después de
 * Abrir en Norte»): the detail header says «En N sucursales», a field whose value differs in a
 * linked branch says «Varía por sucursal» (only those), and after a jump the page says which
 * branch you are in now, with «Volver a …».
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
vi.mock('../../api/product-links.api', () => ({
  productLinksApi: { getLinked, listBranches: vi.fn(async () => []), copy: vi.fn() },
}))

const product = {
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
      getVariants: vi.fn(async () => []),
      getBrands: vi.fn(async () => []),
      getGlobalPriceLists: vi.fn(async () => []),
      getLots: vi.fn(async () => []),
      getPriceLists: vi.fn(async () => []),
      getImages: vi.fn(async () => []),
    },
  }
})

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

const markers = () => [...document.querySelectorAll<HTMLElement>('[data-testid="linked-varies"]')]

beforeEach(() => {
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
        stock: null,
        differingFields: ['sku', 'sellInPos'],
      },
      { tenantId: 'sur', name: 'Sucursal Sur', access: 'NONE', productId: null, productName: null, archived: null, stock: null, differingFields: [] },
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

describe('ProductDetailView · linked branches', () => {
  it('says «En N sucursales» in the header and marks only the fields that differ', async () => {
    await mountView()
    expect(getLinked).toHaveBeenCalledWith('prod-1')
    expect(document.querySelector('[data-testid="linked-branches-badge"]')?.textContent?.trim()).toBe('En 3 sucursales')
    expect(markers().map((marker) => marker.dataset.field).sort()).toEqual(['sellInPos', 'sku'])
    expect(markers()[0]!.textContent).toContain('Varía por sucursal')
  })

  it('shows nothing linked for a product without a group', async () => {
    getLinked.mockResolvedValue({ groupId: null, branches: [] })
    await mountView()
    expect(document.querySelector('[data-testid="linked-branches-badge"]')).toBeNull()
    expect(markers()).toHaveLength(0)
  })

  it('after a jump says where you are now and goes back to the product in the first branch', async () => {
    await mountView({ desde: 'centro', desdeProducto: 'p-centro' })
    const notice = document.querySelector<HTMLElement>('[data-testid="linked-jump-notice"]')!
    expect(notice.textContent).toContain('Ahora estás en Sucursal Norte')
    expect(notice.textContent).toContain('Abriste este producto desde Sucursal Centro')
    const back = [...notice.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Volver a Sucursal Centro')!
    back.click()
    await flushPromises()
    expect(store.switchTenant).toHaveBeenCalledWith('centro')
    expect(router.replace).toHaveBeenCalledWith({ name: 'pos-product-detail', params: { id: 'p-centro' }, query: {} })
  })
})
