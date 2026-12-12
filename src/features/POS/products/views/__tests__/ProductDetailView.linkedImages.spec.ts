/**
 * linked-products T6 (S4, owner L9 «Botón «Aplicar imágenes en…» (Recomendado)»): image changes
 * keep saving at once with no prompt; a linked product shows «Aplicar imágenes en…» in «Imágenes»
 * (only with a linked branch the user can edit), a hint after an image change in this session, and
 * the button runs preview → dialog → apply with only `images` («Ahora no» / «Aplicar en N
 * sucursales»). An unlinked product shows no button.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, type Component } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import UApp from '@nuxt/ui/runtime/components/App.vue'
import ProductDetailView from '../ProductDetailView.vue'
import { useConfirm } from '@/core/shared/composables/useConfirm'
import { productQueryKeys } from '@/core/shared/constants/query-keys'

vi.stubGlobal('useToast', () => ({ add: vi.fn() }))
if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {}

const route = vi.hoisted(() => vi.fn(() => ({ params: { id: 'prod-1' } as Record<string, string>, query: {} as Record<string, string> })))
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }))
vi.mock('vue-router', () => ({ useRoute: route, useRouter: () => router }))

const store = vi.hoisted(() => ({
  user: { id: 'user-1' },
  currentTenantId: 'centro',
  currentTenant: { id: 'centro', name: 'Sucursal Centro', slug: 'centro' },
  memberships: [
    { id: 'centro', name: 'Sucursal Centro', slug: 'centro' },
    { id: 'norte', name: 'Sucursal Norte', slug: 'norte' },
  ],
  permissionCodes: ['read:ProductCost'],
  switchTenant: vi.fn(),
  userCan: (_action: string, resource: string) => resource !== 'TenantCatalogSettings',
}))
vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => store }))

const links = vi.hoisted(() => ({
  getLinked: vi.fn(),
  listBranches: vi.fn(async () => []),
  copy: vi.fn(),
  preview: vi.fn(),
  apply: vi.fn(),
  getPreference: vi.fn(),
  setPreference: vi.fn(),
}))
vi.mock('../../api/product-links.api', () => ({ productLinksApi: links }))

const images = vi.hoisted(() => ({ list: [] as unknown[] }))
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
      getImages: vi.fn(async () => images.list),
    },
  }
})

const image = (id: string) => ({
  id,
  productId: 'prod-1',
  variantId: null,
  url: `https://img.test/${id}.jpg`,
  isMain: id === 'i1',
  sortOrder: 0,
  createdAt: '2026-04-23T00:00:00.000Z',
  fileId: `f-${id}`,
})
const fp = (sizeBytes: number) => ({ variant: false, variantLinkKey: null, isMain: true, file: { mimeType: 'image/jpeg', sizeBytes }, url: null })

const linkedWith = (access: 'EDIT' | 'READ') => ({
  groupId: 'g1',
  branches: [
    {
      tenantId: 'norte',
      name: 'Sucursal Norte',
      access,
      productId: 'p-norte',
      productName: 'Croquetas',
      archived: false,
      stock: null,
      differingFields: [],
      differingValues: {},
    },
  ],
})

let sourceImages: ReturnType<typeof fp>[] = []
let queryClient: QueryClient
let root: VueWrapper | undefined

async function mountView() {
  root = mount(
    defineComponent({ render: () => h(UApp, null, { default: () => h(ProductDetailView as Component) }) }),
    { attachTo: document.body, global: { plugins: [[VueQueryPlugin, { queryClient }]] } },
  )
  await flushPromises()
  await vi.waitFor(() => expect(document.querySelector('[data-task="presentations"]')).not.toBeNull())
  document.querySelector<HTMLElement>('[data-task="presentations"]')!.click()
  await flushPromises()
}

const applyButton = () => document.querySelector<HTMLButtonElement>('[data-testid="product-images-linked-apply"]')
const button = (text: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((el) => el.textContent?.trim() === text)

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } })
  images.list = [image('i1')]
  links.getLinked.mockReset().mockResolvedValue(linkedWith('EDIT'))
  links.getPreference.mockReset().mockResolvedValue({ applyMode: 'ASK' })
  links.setPreference.mockReset().mockImplementation(async (applyMode: string) => ({ applyMode }))
  // Before the change Centro and Norte both had one image (size 10); after it Centro has two.
  sourceImages = [fp(10)]
  links.preview.mockReset().mockImplementation(async () => ({
    groupId: 'g1',
    source: { values: { images: sourceImages }, redacted: [] },
    branches: [
      {
        tenantId: 'norte',
        name: 'Sucursal Norte',
        productId: 'p-norte',
        access: 'EDIT',
        token: 'v1.n',
        skipReason: null,
        fields: { images: { kind: 'value', value: [fp(10)], sameAsSource: sourceImages.length === 1 } },
      },
    ],
  }))
  links.apply.mockReset().mockResolvedValue([{ tenantId: 'norte', status: 'APPLIED', applied: ['images'], excluded: [], warnings: [] }])
})

afterEach(() => {
  useConfirm().cancelAll()
  root?.unmount()
  root = undefined
  queryClient.clear()
  document.body.innerHTML = ''
})

async function changeImages() {
  images.list = [image('i1'), image('i2')]
  sourceImages = [fp(10), fp(20)]
  await queryClient.invalidateQueries({ queryKey: productQueryKeys.images('centro', 'prod-1') })
  await flushPromises()
}

describe('ProductDetailView · «Aplicar imágenes en…»', () => {
  it('shows the button on a linked product; after an image change it hints, and applies only `images`', async () => {
    await mountView()
    await vi.waitFor(() => expect(applyButton()).not.toBeNull())
    expect(applyButton()!.textContent?.trim()).toBe('Aplicar imágenes en…')
    expect(document.body.textContent).not.toContain('Cambiaste imágenes')

    await changeImages()
    await vi.waitFor(() => expect(document.body.textContent).toContain('Cambiaste imágenes: aplícalas en otras sucursales'))
    // The image change itself never asks.
    expect(document.querySelector('[data-testid="linked-apply-dialog"]')).toBeNull()

    applyButton()!.click()
    await vi.waitFor(() => expect(document.querySelector('[data-testid="linked-apply-dialog"]')).not.toBeNull())
    expect(links.preview).toHaveBeenLastCalledWith('prod-1', ['images'])
    expect(button('Ahora no')).toBeDefined()
    // Norte still had the images Centro had before the change: not «own».
    expect(document.body.textContent).not.toContain('tiene imágenes propias')
    button('Aplicar en 1 sucursal')!.click()
    await vi.waitFor(() => expect(links.apply).toHaveBeenCalledTimes(1))
    expect(links.apply).toHaveBeenCalledWith('prod-1', { changes: ['images'], targets: [{ tenantId: 'norte', token: 'v1.n' }] })
  })

  it('with «No preguntar» the button still opens the dialog', async () => {
    links.getPreference.mockResolvedValue({ applyMode: 'NEVER' })
    await mountView()
    await vi.waitFor(() => expect(applyButton()).not.toBeNull())
    applyButton()!.click()
    await vi.waitFor(() => expect(document.querySelector('[data-testid="linked-apply-dialog"]')).not.toBeNull())
  })

  it('no button when the linked branches are read-only', async () => {
    links.getLinked.mockResolvedValue(linkedWith('READ'))
    await mountView()
    await vi.waitFor(() => expect(document.querySelector('[data-testid="product-images"]')).not.toBeNull())
    await flushPromises()
    expect(applyButton()).toBeNull()
  })

  it('an unlinked product: no button, no hint, image changes never preview', async () => {
    links.getLinked.mockResolvedValue({ groupId: null, branches: [] })
    await mountView()
    await vi.waitFor(() => expect(document.querySelector('[data-testid="product-images"]')).not.toBeNull())
    await changeImages()
    expect(applyButton()).toBeNull()
    expect(document.body.textContent).not.toContain('Cambiaste imágenes')
    expect(links.preview).not.toHaveBeenCalled()
    expect(links.getPreference).not.toHaveBeenCalled()
  })
})
