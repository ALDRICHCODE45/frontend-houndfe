/**
 * linked-products fix unit (risk item 3): the products page for a single-branch user, or for an
 * unlinked product, behaves exactly as on origin/main — no /product-links/branches on create, no
 * preview / preference read on edit, the original header markup and the plain «Producto creado» toast.
 * And when `alsoCreateIn` was sent but the server confirms nothing, the page says so.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent } from 'vue'
import ProductsView from '../ProductsView.vue'
import type { Product } from '../../interfaces/product.types'

const auth = vi.hoisted(() => ({
  currentTenantId: 'centro',
  currentTenant: { id: 'centro', name: 'Sucursal Centro', slug: 'centro' },
  memberships: [{ id: 'centro' }] as Array<{ id: string }>,
  user: { id: 'u1' },
  permissionCodes: ['read:ProductCost'],
  userCan: () => true,
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useRoute: () => ({ query: {}, params: {} }),
  RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
}))
vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => auth }))

const links = vi.hoisted(() => ({
  listBranches: vi.fn(),
  getLinked: vi.fn(),
  preview: vi.fn(),
  apply: vi.fn(),
  getPreference: vi.fn(),
  setPreference: vi.fn(),
  copy: vi.fn(),
}))
vi.mock('../../api/product-links.api', () => ({ productLinksApi: links }))

const product: Product = {
  id: 'prod-1',
  name: 'Croquetas',
  type: 'PRODUCT',
  sku: 'CRO',
  barcode: null,
  categoryId: null,
  categoryName: 'Sin categoría',
  brandId: null,
  brandName: 'Sin marca',
  priceCents: 1299,
  quantity: 0,
  minQuantity: 0,
  useStock: true,
  hasVariants: false,
  status: 'active',
  linkedBranchCount: 0,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
} as unknown as Product

const api = vi.hoisted(() => ({
  getPaginated: vi.fn(),
  getCategories: vi.fn(async () => []),
  getBrands: vi.fn(async () => []),
  getById: vi.fn(),
  update: vi.fn(),
  create: vi.fn(),
}))
vi.mock('../../api/product.api', () => ({ productApi: api }))

const toast = vi.hoisted(() => vi.fn())
vi.stubGlobal('useToast', () => ({ add: toast }))
vi.mock('@nuxt/ui/runtime/composables/useToast', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useToast: () => ({ add: toast }),
}))

const buttonStub = {
  props: ['label', 'to'],
  template: '<a v-if="to" :href="to" v-bind="$attrs">{{ label }}</a><button v-else v-bind="$attrs">{{ label }}</button>',
}
const ProductListStub = defineComponent({ name: 'ProductList', emits: ['add', 'edit'], template: '<div />' })
const SlideoverStub = defineComponent({
  name: 'ProductUpsertSlideover',
  props: ['mode', 'linkedBranches', 'currentBranchName', 'linkedResult', 'open', 'product'],
  emits: ['create', 'edit', 'close', 'update:open'],
  template: '<div />',
})
const stubs = {
  ProductList: ProductListStub,
  UCard: { template: '<div><slot /></div>' },
  UModal: { template: '<div />' },
  UButton: buttonStub,
  ConfirmModal: { template: '<div />' },
  ProductUpsertSlideover: SlideoverStub,
  ProductCopyToBranchesDialog: { template: '<div />' },
  ProductLinkedApplyDialog: { template: '<div />' },
}

let wrapper: VueWrapper | null = null
async function mountView() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  wrapper = mount(ProductsView, { global: { plugins: [[VueQueryPlugin, { queryClient }]], stubs } })
  await flushPromises()
  return wrapper
}
const slideovers = () => wrapper!.findAllComponents(SlideoverStub)
const createSlideover = () => slideovers().find((item) => item.props('mode') === 'create')!
const editSlideover = () => slideovers().find((item) => item.props('mode') === 'edit')!

beforeEach(() => {
  auth.memberships = [{ id: 'centro' }]
  for (const fn of Object.values(links)) fn.mockReset()
  links.listBranches.mockResolvedValue([])
  api.getPaginated.mockReset().mockResolvedValue({
    data: [product],
    pagination: { pageIndex: 0, pageSize: 10, totalCount: 1, pageCount: 1 },
  })
  api.getById.mockReset().mockResolvedValue({ ...product })
  api.update.mockReset().mockResolvedValue({ ...product })
  api.create.mockReset().mockResolvedValue({ ...product, id: 'new-1', linkedCopies: null })
  toast.mockReset()
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = null
})

describe('ProductsView — single-branch user, as on origin/main', () => {
  it('opening the alta makes no /product-links/branches request', async () => {
    await mountView()
    wrapper!.findComponent(ProductListStub).vm.$emit('add')
    await flushPromises()
    expect(createSlideover().props('open')).toBe(true)
    expect(links.listBranches).not.toHaveBeenCalled()
    expect(createSlideover().props('linkedBranches')).toBeNull()
  })

  it('the «Cargar códigos de barras» button keeps its origin/main place (no full-width wrapper)', async () => {
    await mountView()
    const barcodes = wrapper!.get('[data-testid="product-barcodes-entry"]')
    const parent = barcodes.element.closest('div')!
    expect(parent.querySelector('h1.hf-page-title')).not.toBeNull()
    expect(parent.className).toBe('flex flex-wrap items-center justify-between gap-3')
  })

  it('edit from the slideover (handleEditSubmit) saves as before: no preview, no preference', async () => {
    await mountView()
    wrapper!.findComponent(ProductListStub).vm.$emit('edit', product)
    await flushPromises()
    editSlideover().vm.$emit('edit', { name: 'Croquetas premium' }, { changes: ['name'], after: { name: 'Croquetas premium' } })
    await flushPromises()
    expect(api.update).toHaveBeenCalledWith('prod-1', { name: 'Croquetas premium' })
    expect(links.preview).not.toHaveBeenCalled()
    expect(links.getPreference).not.toHaveBeenCalled()
    expect(links.getLinked).not.toHaveBeenCalled()
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Producto actualizado' }))
  })

  it('a create without alsoCreateIn closes with the plain «Producto creado» toast', async () => {
    await mountView()
    wrapper!.findComponent(ProductListStub).vm.$emit('add')
    await flushPromises()
    createSlideover().vm.$emit('create', { name: 'Nuevo', type: 'PRODUCT' })
    await flushPromises()
    expect(api.create).toHaveBeenCalledWith({ name: 'Nuevo', type: 'PRODUCT' })
    expect(toast).toHaveBeenCalledWith({ title: 'Producto creado', description: 'El producto se creó correctamente.', color: 'success' })
    expect(createSlideover().props('open')).toBe(false)
  })
})

describe('ProductsView — several branches', () => {
  beforeEach(() => {
    auth.memberships = [{ id: 'centro' }, { id: 'norte' }]
    links.listBranches.mockResolvedValue([{ tenantId: 'norte', name: 'Sucursal Norte', canRead: true, canCreate: true, canEdit: true }])
  })

  it('an unlinked product (linkedBranchCount 0) edits as before: no preview, no preference', async () => {
    await mountView()
    wrapper!.findComponent(ProductListStub).vm.$emit('edit', product)
    await flushPromises()
    editSlideover().vm.$emit('edit', { name: 'Croquetas premium' }, { changes: ['name'], after: { name: 'Croquetas premium' } })
    await flushPromises()
    expect(api.update).toHaveBeenCalledWith('prod-1', { name: 'Croquetas premium' })
    expect(links.preview).not.toHaveBeenCalled()
    expect(links.getPreference).not.toHaveBeenCalled()
  })

  it('the barcodes and link entries share the wrapper only when the link entry shows', async () => {
    await mountView()
    const barcodes = wrapper!.get('[data-testid="product-barcodes-entry"]')
    const linkEntry = wrapper!.get('[data-testid="product-links-entry"]')
    expect(barcodes.element.closest('div')).toBe(linkEntry.element.closest('div'))
  })

  it('alsoCreateIn sent but no linkedCopies back: says the copy could not be confirmed', async () => {
    await mountView()
    wrapper!.findComponent(ProductListStub).vm.$emit('add')
    await flushPromises()
    createSlideover().vm.$emit('create', {
      name: 'Nuevo',
      type: 'PRODUCT',
      alsoCreateIn: [{ tenantId: 'norte', mode: 'SAME', initialStock: 0 }],
    })
    await flushPromises()
    expect(toast).not.toHaveBeenCalledWith(expect.objectContaining({ description: 'El producto se creó correctamente.' }))
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Producto creado',
        description: 'No se pudo confirmar la copia en otras sucursales: revisa en «En 2 sucursales».',
        color: 'warning',
      }),
    )
  })
})
