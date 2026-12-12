/**
 * linked-products fix unit (risk item 3; S1, S4): the product detail of a single-branch user, or of
 * an unlinked product, behaves exactly as on origin/main — no GET /products/:id/linked for a
 * single-branch user, no /product-links/branches on create, and every save path (list price and
 * tiers, variant prices, add / delete variant, restore, a variant's public price) sends the same
 * request as before with no preview and no preference read. For a multi-branch user the ask is
 * never skipped silently: a save waits for /linked, and when it cannot be checked says so.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, type Component } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import UApp from '@nuxt/ui/runtime/components/App.vue'
import ProductDetailView from '../ProductDetailView.vue'
import PriceListSection from '../../components/PriceListSection.vue'
import ProductVariantsTable from '../../components/ProductVariantsTable.vue'
import VariantDetailModal from '../../components/VariantDetailModal.vue'
import VariantPricingTable from '../../components/VariantPricingTable.vue'
import InlinePriceInput from '../../components/InlinePriceInput.vue'
import RowActionsMenu from '@/core/shared/components/RowActionsMenu.vue'
import { useConfirm } from '@/core/shared/composables/useConfirm'
import ConfirmModal from '@/core/shared/components/ConfirmModal.vue'

const toast = vi.hoisted(() => vi.fn())
vi.stubGlobal('useToast', () => ({ add: toast }))
vi.mock('@nuxt/ui/composables/useToast', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@nuxt/ui/composables/useToast')>()
  return { ...actual, useToast: () => ({ ...actual.useToast(), add: toast }) }
})
if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {}

const route = vi.hoisted(() => vi.fn(() => ({ params: { id: 'prod-1' } as Record<string, string>, query: {} as Record<string, string> })))
vi.mock('vue-router', () => ({ useRoute: route, useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))

const SINGLE = [{ id: 'centro', name: 'Sucursal Centro', slug: 'centro' }]
const SEVERAL = [...SINGLE, { id: 'norte', name: 'Sucursal Norte', slug: 'norte' }]
const store = vi.hoisted(() => ({
  user: { id: 'user-1' },
  currentTenantId: 'centro',
  currentTenant: { id: 'centro', name: 'Sucursal Centro', slug: 'centro' },
  memberships: [] as Array<{ id: string; name: string; slug: string }>,
  permissionCodes: ['read:ProductCost'],
  switchTenant: vi.fn(),
  userCan: (_action: string, resource: string) => resource !== 'TenantCatalogSettings',
}))
vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => store }))

const links = vi.hoisted(() => ({
  getLinked: vi.fn(),
  listBranches: vi.fn(),
  copy: vi.fn(),
  preview: vi.fn(),
  apply: vi.fn(),
  getPreference: vi.fn(),
  setPreference: vi.fn(),
  listDismissals: vi.fn(),
  linkHistory: vi.fn(),
}))
vi.mock('../../api/product-links.api', () => ({ productLinksApi: links }))

const api = vi.hoisted(() => ({
  getById: vi.fn(),
  getVariants: vi.fn(),
  update: vi.fn(),
  restore: vi.fn(),
  getPriceLists: vi.fn(),
  getGlobalPriceLists: vi.fn(),
  updatePriceList: vi.fn(),
  upsertVariantPrice: vi.fn(),
  createVariant: vi.fn(),
  removeVariant: vi.fn(),
}))
vi.mock('../../api/product.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/product.api')>()
  return {
    ...actual,
    productApi: {
      ...actual.productApi,
      ...api,
      getCategories: vi.fn(async () => []),
      getBrands: vi.fn(async () => []),
      getLots: vi.fn(async () => []),
      getImages: vi.fn(async () => []),
    },
  }
})

const baseProduct = {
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
const publicList = {
  id: 'pl-publico',
  productId: 'prod-1',
  globalPriceListId: 'gpl-publico',
  name: 'PUBLICO',
  priceCents: 1000,
  tierPrices: [],
  createdAt: '2026-04-23T00:00:00.000Z',
  updatedAt: '2026-04-23T00:00:00.000Z',
}
const globalPublic = { id: 'gpl-publico', name: 'PUBLICO', isDefault: true, customerFacingName: null }

function variant(id: string, name: string, value: string) {
  return {
    id,
    productId: 'prod-1',
    name,
    option: 'Tamaño',
    value,
    options: [{ axis: 'Tamaño', value }],
    sku: null,
    barcode: null,
    priceCents: 1000,
    quantity: 0,
    minQuantity: 0,
    purchaseNetCostCents: null,
    purchaseNetCostDecimal: null,
    variantPrices: [
      { id: `vp-${id}`, variantId: id, priceListId: 'gpl-publico', priceListName: 'PUBLICO', priceCents: 1000, tierPrices: [] },
    ],
    createdAt: '2026-04-23T00:00:00.000Z',
    updatedAt: '2026-04-23T00:00:00.000Z',
  }
}
const variants = [variant('v1', 'Chico', 'Chico'), variant('v2', 'Grande', 'Grande')]
const variantProduct = { ...baseProduct, hasVariants: true, axes: [{ id: 'a1', name: 'Tamaño', position: 0 }] }

let queryClient: QueryClient
let root: VueWrapper | undefined

async function mountView(params: Record<string, string> = { id: 'prod-1' }) {
  route.mockReturnValue({ params, query: {} })
  root = mount(
    defineComponent({ render: () => h(UApp, null, { default: () => h(ProductDetailView as Component) }) }),
    { attachTo: document.body, global: { plugins: [[VueQueryPlugin, { queryClient }]] } },
  )
  await flushPromises()
  await vi.waitFor(() => expect(document.querySelector('input[name="name"]')).not.toBeNull())
  await flushPromises()
  return root
}

const buttons = (scope: ParentNode = document) => [...scope.querySelectorAll<HTMLButtonElement>('button')]
const byText = (text: string, scope: ParentNode = document) => buttons(scope).find((el) => el.textContent?.trim() === text)

function expectNoLinkedFlow() {
  expect(links.preview).not.toHaveBeenCalled()
  expect(links.getPreference).not.toHaveBeenCalled()
  expect(links.apply).not.toHaveBeenCalled()
  expect(document.body.textContent).not.toContain('también en otras sucursales')
}

async function renameAndSave() {
  await root!.get('input[name="name"]').setValue('Croquetas premium')
  await flushPromises()
  ;(document.getElementById('product-detail-form') as HTMLFormElement).requestSubmit()
  await flushPromises()
}

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } })
  toast.mockReset()
  store.memberships = SINGLE
  for (const fn of Object.values(links)) fn.mockReset()
  links.getLinked.mockResolvedValue({ groupId: null, branches: [] })
  links.listBranches.mockResolvedValue([{ tenantId: 'norte', name: 'Sucursal Norte', canRead: true, canCreate: true, canEdit: true }])
  links.listDismissals.mockResolvedValue([])
  links.linkHistory.mockResolvedValue({ items: [], nextCursor: null })
  links.getPreference.mockResolvedValue({ applyMode: 'ASK' })
  for (const fn of Object.values(api)) fn.mockReset()
  api.getById.mockResolvedValue(baseProduct)
  api.getVariants.mockResolvedValue([])
  api.update.mockResolvedValue(baseProduct)
  api.restore.mockResolvedValue(baseProduct)
  api.getPriceLists.mockResolvedValue([publicList])
  api.getGlobalPriceLists.mockResolvedValue([globalPublic])
  api.updatePriceList.mockResolvedValue(publicList)
  api.upsertVariantPrice.mockResolvedValue({})
  api.createVariant.mockResolvedValue(variant('v3', 'Mediano', 'Mediano'))
  api.removeVariant.mockResolvedValue(undefined)
})

afterEach(() => {
  useConfirm().cancelAll()
  root?.unmount()
  root = undefined
  queryClient.clear()
  document.body.innerHTML = ''
})

describe('ProductDetailView — single-branch user (S1: as on origin/main)', () => {
  it('opening a product makes no GET /products/:id/linked and reads no preference', async () => {
    await mountView()
    await flushPromises()
    expect(links.getLinked).not.toHaveBeenCalled()
    expect(links.getPreference).not.toHaveBeenCalled()
    expect(links.listBranches).not.toHaveBeenCalled()
    // linked-products T7: nor GET /products/:id/link-history.
    expect(links.linkHistory).not.toHaveBeenCalled()
  })

  it('the full editor alta makes no /product-links/branches request and shows no section', async () => {
    await mountView({})
    await flushPromises()
    expect(links.listBranches).not.toHaveBeenCalled()
    expect(document.querySelector('[data-testid="also-create-in"]')).toBeNull()
  })

  it('saving the form saves as before (no /linked, no preview)', async () => {
    await mountView()
    await renameAndSave()
    await vi.waitFor(() => expect(api.update).toHaveBeenCalledTimes(1))
    expect(links.getLinked).not.toHaveBeenCalled()
    expectNoLinkedFlow()
  })
})

describe.each([
  ['a single-branch user', SINGLE],
  ['a multi-branch user with an unlinked product', SEVERAL],
])('ProductDetailView — %s: every save path sends the same request as before', (_label, memberships) => {
  beforeEach(() => {
    store.memberships = memberships
  })

  it('inline price in «Precios de venta»', async () => {
    await mountView()
    const section = document.getElementById('product-price-lists')!
    const input = new DOMWrapper(section.querySelector<HTMLInputElement>('input[aria-label^="Precio de venta de PUBLICO"]')!)
    await input.setValue('12.50')
    await input.trigger('blur')
    await flushPromises()
    await vi.waitFor(() => expect(api.updatePriceList).toHaveBeenCalledWith('prod-1', 'pl-publico', { priceCents: 1250 }))
    expectNoLinkedFlow()
  })

  it('tier prices in «Precios de venta» save and the modal closes', async () => {
    await mountView()
    const section = root!.findComponent(PriceListSection)
    section.findComponent(RowActionsMenu).vm.$emit('select', 'tiers')
    await flushPromises()
    const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')
    await vi.waitFor(() => expect(dialog() && byText('Guardar', dialog()!)).toBeDefined())
    byText('Guardar', dialog()!)!.click()
    await flushPromises()
    await vi.waitFor(() => expect(api.updatePriceList).toHaveBeenCalledTimes(1))
    expect(api.updatePriceList.mock.calls[0]![2]).toEqual({ priceCents: 1000, tierPrices: [{ minQuantity: 0, priceCents: 1000 }] })
    await vi.waitFor(() => expect(dialog()).toBeNull())
    expectNoLinkedFlow()
  })

  it('restore from the detail', async () => {
    api.getById.mockResolvedValue({ ...baseProduct, archivedAt: '2026-12-01T00:00:00.000Z', archivedBy: 'u' })
    await mountView()
    const banner = document.querySelector<HTMLElement>('[data-testid="product-archived-banner"]')!
    byText('Restaurar', banner)!.click()
    await flushPromises()
    await vi.waitFor(() => expect(api.restore).toHaveBeenCalledWith('prod-1'))
    expectNoLinkedFlow()
  })

  describe('a product with variants', () => {
    beforeEach(() => {
      api.getById.mockResolvedValue(variantProduct)
      api.getVariants.mockResolvedValue(variants)
    })

    it("a variant's public price, inline in the variants table", async () => {
      await mountView()
      await vi.waitFor(() => expect(root!.findComponent(ProductVariantsTable).exists()).toBe(true))
      root!.findComponent(ProductVariantsTable).vm.$emit('commit-price', 'v1', 1500)
      await flushPromises()
      await vi.waitFor(() => expect(api.upsertVariantPrice).toHaveBeenCalledWith('prod-1', 'v1', 'gpl-publico', { priceCents: 1500 }))
      expectNoLinkedFlow()
    })

    it('the price table inside the variant modal (and closing the modal asks nothing)', async () => {
      await mountView()
      await vi.waitFor(() => expect(root!.findComponent(ProductVariantsTable).exists()).toBe(true))
      root!.findComponent(ProductVariantsTable).vm.$emit('action', 'details', 'v1')
      await flushPromises()
      await vi.waitFor(() => expect(root!.findComponent(VariantPricingTable).exists()).toBe(true))
      root!.findComponent(VariantPricingTable).findComponent(InlinePriceInput).vm.$emit('commit', 1700)
      await flushPromises()
      await vi.waitFor(() => expect(api.upsertVariantPrice).toHaveBeenCalledWith('prod-1', 'v1', 'gpl-publico', { priceCents: 1700 }))
      root!.findComponent(VariantDetailModal).vm.$emit('update:open', false)
      await flushPromises()
      expectNoLinkedFlow()
    })

    it('add a variant', async () => {
      await mountView()
      const card = document.getElementById('product-variants')!
      byText('Agregar variante', card)!.click()
      await flushPromises()
      const form = document.getElementById('variant-modal-form')!
      const input = form.querySelector<HTMLInputElement>('input[name="axisValues.0"]')!
      input.value = 'Mediano'
      input.dispatchEvent(new Event('input', { bubbles: true }))
      await flushPromises()
      document.querySelector<HTMLButtonElement>('[role="dialog"] button[type="submit"]')!.click()
      await flushPromises()
      await vi.waitFor(() => expect(api.createVariant).toHaveBeenCalledTimes(1))
      await flushPromises()
      expectNoLinkedFlow()
    })

    it('delete a variant: only the existing confirm', async () => {
      await mountView()
      await vi.waitFor(() => expect(root!.findComponent(ProductVariantsTable).exists()).toBe(true))
      root!.findComponent(ProductVariantsTable).vm.$emit('action', 'delete', 'v2')
      await flushPromises()
      const confirm = root!.findAllComponents(ConfirmModal).find((modal) => modal.props('open') === true)!
      expect(confirm.props('description')).toBe('¿Quieres eliminar la variante Grande?')
      confirm.vm.$emit('confirm')
      await flushPromises()
      await vi.waitFor(() => expect(api.removeVariant).toHaveBeenCalledWith('prod-1', 'v2'))
      expectNoLinkedFlow()
    })
  })
})

describe('ProductDetailView — multi-branch user: the S4 ask is never skipped silently', () => {
  beforeEach(() => {
    store.memberships = SEVERAL
    links.preview.mockResolvedValue({
      groupId: 'g1',
      source: { values: { name: 'Croquetas' }, redacted: [] },
      branches: [
        {
          tenantId: 'norte',
          name: 'Sucursal Norte',
          productId: 'p-norte',
          access: 'EDIT',
          token: 'v1.n',
          skipReason: null,
          fields: { name: { kind: 'value', value: 'Croquetas', sameAsSource: true } },
        },
      ],
    })
  })

  it('a save while /linked is still loading waits for it, then asks', async () => {
    let answer!: (value: unknown) => void
    links.getLinked.mockImplementation(() => new Promise((resolve) => (answer = resolve)))
    await mountView()
    await renameAndSave()
    expect(api.update).not.toHaveBeenCalled()
    expect(links.preview).not.toHaveBeenCalled()
    answer({
      groupId: 'g1',
      branches: [
        { tenantId: 'norte', name: 'Sucursal Norte', access: 'EDIT', productId: 'p-norte', productName: 'Croquetas', archived: false, stock: null, differingFields: [], differingValues: {} },
      ],
    })
    await flushPromises()
    await vi.waitFor(() => expect(links.preview).toHaveBeenCalledWith('prod-1', ['name']))
    await vi.waitFor(() => expect(document.body.textContent).toContain('¿Aplicar también en otras sucursales?'))
    expect(api.update).not.toHaveBeenCalled()
  })

  it('/linked failed: saves here and says it could not check the linked branches', async () => {
    links.getLinked.mockRejectedValue(new Error('offline'))
    await mountView()
    await renameAndSave()
    await vi.waitFor(() => expect(api.update).toHaveBeenCalledTimes(1))
    await vi.waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Se guardó solo en Sucursal Centro: no se pudo revisar las sucursales vinculadas.' }),
      ),
    )
    expect(links.preview).not.toHaveBeenCalled()
  })
})
