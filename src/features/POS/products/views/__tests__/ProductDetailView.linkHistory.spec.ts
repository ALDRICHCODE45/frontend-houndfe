/**
 * linked-products T7 (S1, S5, S6; handoff 75 §8.1): «Historial de sucursales» from the product
 * detail. Linked product: «Ver historial» in the «En N sucursales» panel. Unlinked product with
 * history: a «Historial de sucursales» link in the header meta. Unlinked without history: nothing.
 * A single-branch user makes no history request at all (S1).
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
const linkHistory = vi.hoisted(() => vi.fn())
vi.mock('../../api/product-links.api', () => ({
  productLinksApi: {
    getLinked,
    listBranches: vi.fn(async () => []),
    copy: vi.fn(),
    unlink,
    listDismissals,
    undoDismissal: vi.fn(),
    pairVariants,
    linkHistory,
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

const historyEvent = {
  id: 'e1',
  at: '2026-12-12T14:20:22.000Z',
  op: 'APPLY',
  status: 'APPLIED',
  reason: null,
  code: null,
  by: { userId: 'u1', name: 'Ana López' },
  source: { tenantId: 'norte', name: 'Sucursal Norte', productId: 'prod-1', productName: 'Croquetas' },
  target: { tenantId: 'centro', name: 'Sucursal Centro', productId: 'p-centro', productName: 'Croquetas' },
  keys: { applied: ['priceCents', 'description'], excluded: ['purchaseCost'] },
  warnings: [],
}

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
  linkHistory.mockReset().mockResolvedValue({ items: [historyEvent], nextCursor: null })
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

describe('ProductDetailView · «Historial de sucursales» (T7)', () => {
  const entry = () => document.querySelector<HTMLButtonElement>('[data-testid="link-history-entry"]')
  const titles = () => [...document.querySelectorAll('[data-testid="link-history-title"]')].map((el) => el.textContent?.trim())

  it('linked product: «Ver historial» in the «En N sucursales» panel opens the history', async () => {
    await mountView()
    await openPanel()
    button('Ver historial')!.click()
    await flushPromises()
    expect(text()).toContain('Historial de sucursales')
    expect(linkHistory).toHaveBeenCalledWith('prod-1', null)
    expect(titles()).toEqual(['Aplicó Precio de venta y Descripción en Sucursal Centro'])
    expect(text()).toContain('Sin aplicar: Costo')
    expect(text()).toContain('por Ana López')
  })

  it('unlinked product with history: a «Historial de sucursales» link in the header opens it', async () => {
    getLinked.mockResolvedValue({ groupId: null, branches: [] })
    linkHistory.mockResolvedValue({ items: [{ ...historyEvent, op: 'UNLINK', status: 'UNLINKED', target: historyEvent.source, keys: { applied: [], excluded: [] } }], nextCursor: null })
    await mountView()
    expect(document.querySelector('[data-testid="linked-branches-badge"]')).toBeNull()
    await vi.waitFor(() => expect(entry()).not.toBeNull())
    entry()!.click()
    await flushPromises()
    expect(titles()).toEqual(['Desvinculó este producto'])
  })

  it('unlinked product without history: no entry point', async () => {
    getLinked.mockResolvedValue({ groupId: null, branches: [] })
    linkHistory.mockResolvedValue({ items: [], nextCursor: null })
    await mountView()
    expect(linkHistory).toHaveBeenCalledTimes(1)
    expect(entry()).toBeNull()
    expect(text()).not.toContain('Historial de sucursales')
  })

  it('linked product: no header link (the panel has «Ver historial»)', async () => {
    await mountView()
    expect(document.querySelector('[data-testid="linked-branches-badge"]')).not.toBeNull()
    expect(entry()).toBeNull()
  })

  it('linked product while /linked is still loading: no header link flash (T7 verify L1)', async () => {
    getLinked.mockReturnValue(new Promise(() => {}))
    linkHistory.mockResolvedValue({ items: [historyEvent], nextCursor: null })
    await mountView()
    expect(linkHistory).toHaveBeenCalled()
    expect(entry()).toBeNull()
  })

  it('a single-branch user makes no history request and sees no entry (S1)', async () => {
    store.memberships = [{ id: 'norte', name: 'Sucursal Norte', slug: 'norte' }]
    getLinked.mockResolvedValue({ groupId: null, branches: [] })
    await mountView()
    await flushPromises()
    expect(linkHistory).not.toHaveBeenCalled()
    expect(entry()).toBeNull()
    expect(text()).not.toContain('Historial de sucursales')
  })

  it('unlinking refreshes the history, so the header link appears', async () => {
    linkHistory.mockResolvedValue({ items: [], nextCursor: null })
    unlink.mockResolvedValue(undefined)
    await mountView()
    expect(entry()).toBeNull()
    await openPanel()
    button('Desvincular de las demás sucursales…')!.click()
    await flushPromises()
    getLinked.mockResolvedValue({ groupId: null, branches: [] })
    linkHistory.mockResolvedValue({ items: [{ ...historyEvent, op: 'UNLINK', status: 'UNLINKED', target: historyEvent.source }], nextCursor: null })
    button('Desvincular de las demás')!.click()
    await flushPromises()
    await vi.waitFor(() => expect(entry()).not.toBeNull())
  })
})
