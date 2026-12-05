/**
 * ProductDetailView — cost and margin.
 * D7 (PRODUCTOS-02): the summary margin and the «Precios de venta» table are computed
 * without IVA. D3 (PRODUCTOS-12): cost, margin and gain are visible only with
 * read:InventoryJournal (inventory) or with the permission to edit the product
 * (update:Product), never to a read-only role such as Vendedor.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, type Component } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import UApp from '@nuxt/ui/runtime/components/App.vue'
import ProductDetailView from '../ProductDetailView.vue'

vi.stubGlobal('useToast', () => ({ add: vi.fn() }))

const route = vi.hoisted(() => vi.fn(() => ({ params: { id: 'prod-1' } as Record<string, string> })))
vi.mock('vue-router', () => ({
  useRoute: route,
  useRouter: () => ({ push: vi.fn() }),
}))

const grants = vi.hoisted(() => ({ codes: new Set<string>() }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    user: { id: 'user-1' },
    currentTenantId: 'tenant-1',
    permissionCodes: [...grants.codes],
    userCan: (action: string, resource: string) => grants.codes.has(`${action}:${resource}`),
  }),
}))

const product = {
  id: 'prod-1', name: 'Croquetas', type: 'PRODUCT', sku: 'CRO-1', barcode: '', categoryId: '', brandId: '',
  description: '', location: '', satKey: '', unit: 'UNIDAD', priceCents: 19990, quantity: 5, minQuantity: 0,
  useStock: true, useLotsAndExpirations: false, hasVariants: false, sellInPos: true, includeInOnlineCatalog: true,
  requiresPrescription: false, chargeProductTaxes: true, ivaRate: 'IVA_16', iepsRate: 'NO_APLICA',
  purchaseCostMode: 'NET', purchaseNetCostCents: 10000, purchaseGrossCostCents: 11600, status: 'active',
  createdAt: '2026-04-23T00:00:00.000Z', updatedAt: '2026-04-23T00:00:00.000Z',
}
const priceLists = [{
  id: 'pl-publico', productId: 'prod-1', name: 'PUBLICO', priceCents: 19990, tierPrices: [],
  margin: { amountCents: 9990, amountDecimal: 99.9, percent: 50 },
  createdAt: '2026-04-23T00:00:00.000Z', updatedAt: '2026-04-23T00:00:00.000Z',
}]

vi.mock('../../api/product.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/product.api')>()
  return {
    ...actual,
    productApi: {
      ...actual.productApi,
      getById: vi.fn(async () => product),
      getVariants: vi.fn(async () => []),
      getCategories: vi.fn(async () => []),
      getBrands: vi.fn(async () => []),
      getGlobalPriceLists: vi.fn(async () => []),
      getLots: vi.fn(async () => []),
      getPriceLists: vi.fn(async () => priceLists),
      getImages: vi.fn(async () => []),
    },
  }
})

let queryClient: QueryClient
let root: VueWrapper | undefined

async function mountView() {
  root = mount(
    defineComponent({ render: () => h(UApp, null, { default: () => h(ProductDetailView as Component) }) }),
    { attachTo: document.body, global: { plugins: [[VueQueryPlugin, { queryClient }]] } },
  )
  await flushPromises()
  await vi.waitFor(() => expect(document.querySelector('input[name="name"]')).not.toBeNull())
  await vi.waitFor(() => expect(document.body.textContent).toContain('PUBLICO'))
}

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
})

afterEach(() => {
  root?.unmount()
  root = undefined
  queryClient.clear()
  document.body.innerHTML = ''
})

const summary = (key: string) => document.querySelector(`[data-summary="${key}"]`)
const priceTable = () => document.querySelector('#product-price-lists')!

describe('ProductDetailView — cost and margin', () => {
  it('shows the margin without IVA in the summary and the price table', async () => {
    grants.codes = new Set(['read:Product', 'update:Product'])
    await mountView()
    expect(summary('cost')?.textContent?.trim()).toBe('$100.00')
    expect(summary('margin')?.textContent?.trim()).toBe('42%')
    expect(priceTable().querySelector('[data-area="margin"]')?.textContent?.trim()).toBe('42%')
    expect(priceTable().querySelector('[data-area="gain"]')?.textContent?.trim()).toBe('$72.33 por Unidad')
  })

  it('shows the cost to who reads the inventory without editing the product', async () => {
    grants.codes = new Set(['read:Product', 'read:InventoryJournal'])
    await mountView()
    expect(summary('cost')).not.toBeNull()
    expect(document.querySelector('#product-purchase-cost')).not.toBeNull()
  })

  it('hides cost, margin and gain from a read-only role without inventory access', async () => {
    grants.codes = new Set(['read:Product'])
    await mountView()
    expect(document.querySelector('#product-purchase-cost')).toBeNull()
    expect(summary('cost')).toBeNull()
    expect(summary('margin')).toBeNull()
    expect(priceTable().textContent).not.toContain('Margen')
    expect(priceTable().textContent).not.toContain('Ganancia')
    expect(document.body.textContent).not.toContain('$100.00')
  })
})
