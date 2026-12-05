/**
 * PRODUCTOS-08 (handoff 58): an archived product opens with an «Archivado» banner and, with
 * update:Product, a «Restaurar» action that calls POST /products/:id/restore.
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

const route = vi.hoisted(() => vi.fn(() => ({ params: { id: 'prod-1' } as Record<string, string> })))
const push = vi.hoisted(() => vi.fn())
vi.mock('vue-router', () => ({
  useRoute: route,
  useRouter: () => ({ push }),
}))

vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    user: { id: 'user-1' },
    currentTenantId: 'tenant-1',
    userCan: (action: string, resource: string) =>
      resource !== 'TenantCatalogSettings' && !(action === 'update' && resource === 'Product' && !canUpdate.value),
  }),
}))

const canUpdate = vi.hoisted(() => ({ value: true }))
const api = vi.hoisted(() => ({
  restore: vi.fn(),
  getById: vi.fn(),
  update: vi.fn(),
  create: vi.fn(),
  getCategories: vi.fn(),
}))

vi.mock('../../api/product.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/product.api')>()
  return {
    ...actual,
    productApi: {
      ...actual.productApi,
      ...api,
      getVariants: vi.fn(async () => []),
      getBrands: vi.fn(async () => []),
      getGlobalPriceLists: vi.fn(async () => []),
      getLots: vi.fn(async () => []),
      getPriceLists: vi.fn(async () => []),
      getImages: vi.fn(async () => []),
    },
  }
})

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

let queryClient: QueryClient
let root: VueWrapper | undefined

async function mountView(params: Record<string, string> = { id: 'prod-1' }) {
  route.mockReturnValue({ params })
  root = mount(
    defineComponent({
      render: () => h(UApp, null, { default: () => h(ProductDetailView as Component) }),
    }),
    { attachTo: document.body, global: { plugins: [[VueQueryPlugin, { queryClient }]] } },
  )
  await flushPromises()
  await vi.waitFor(() => expect(document.querySelector('input[name="name"]')).not.toBeNull())
  return root
}

const banner = () => document.querySelector<HTMLElement>('[data-testid="product-archived-banner"]')
const ARCHIVED = { ...product, archivedAt: '2026-12-01T10:00:00.000Z', archivedBy: 'user-9' }

beforeEach(() => {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  })
  canUpdate.value = true
  api.getById.mockReset().mockResolvedValue(ARCHIVED)
  api.restore.mockReset().mockResolvedValue({ ...product, archivedAt: null })
  api.update.mockReset().mockResolvedValue(product)
  api.create.mockReset()
  api.getCategories.mockReset().mockResolvedValue([])
})

afterEach(() => {
  useConfirm().cancelAll()
  root?.unmount()
  root = undefined
  queryClient.clear()
  document.body.innerHTML = ''
})

describe('ProductDetailView — archived product (PRODUCTOS-08, handoff 58)', () => {
  it('shows the «Archivado» banner and restores the product', async () => {
    await mountView()
    expect(banner()?.textContent).toContain('Archivado')
    const restore = [...banner()!.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Restaurar')!
    api.getById.mockResolvedValue({ ...product, archivedAt: null })
    restore.click()
    await flushPromises()
    expect(api.restore).toHaveBeenCalledWith('prod-1')
    await vi.waitFor(() => expect(banner()).toBeNull())
  })

  it('without update:Product the banner has no «Restaurar»', async () => {
    canUpdate.value = false
    route.mockReturnValue({ params: { id: 'prod-1' } })
    root = mount(
      defineComponent({ render: () => h(UApp, null, { default: () => h(ProductDetailView as Component) }) }),
      { attachTo: document.body, global: { plugins: [[VueQueryPlugin, { queryClient }]] } },
    )
    await vi.waitFor(() => expect(banner()).not.toBeNull())
    expect([...banner()!.querySelectorAll('button')].some((b) => b.textContent?.trim() === 'Restaurar')).toBe(false)
  })

  it('an active product shows no banner', async () => {
    api.getById.mockResolvedValue({ ...product, archivedAt: null })
    await mountView()
    expect(banner()).toBeNull()
  })
})
