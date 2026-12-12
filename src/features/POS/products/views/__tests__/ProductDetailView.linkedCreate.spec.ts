/**
 * linked-products T2 (S3) in the full editor's alta: the source is created first (no
 * `alsoCreateIn`: this editor writes variant prices after POST /products), then the chosen
 * branches are copied with POST /product-links/copies and their results open in a dialog.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h, nextTick, type Component } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import UApp from '@nuxt/ui/runtime/components/App.vue'
import ProductDetailView from '../ProductDetailView.vue'

const mockToast = { add: vi.fn() }
vi.stubGlobal('useToast', () => mockToast)

const push = vi.hoisted(() => vi.fn())
vi.mock('vue-router', () => ({
  useRoute: vi.fn(() => ({ params: {} })),
  useRouter: vi.fn(() => ({ push })),
}))

vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: vi.fn(() => ({
    user: { id: 'user-1', email: 'test@test.com' },
    userCan: (action: string, resource: string) => !(resource === 'TenantCatalogSettings' && action === 'read'),
    currentTenantId: 'tenant-1',
    currentTenant: { id: 'tenant-1', name: 'Sucursal Centro', slug: 'centro' },
    // «También crear en» is only for who works in more than one branch (risk item 3).
    memberships: [{ id: 'tenant-1' }, { id: 'norte' }],
  })),
}))

const api = vi.hoisted(() => ({ create: vi.fn(), listBranches: vi.fn(), copy: vi.fn() }))

vi.mock('../../api/product.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/product.api')>()
  return {
    ...actual,
    productApi: {
      ...actual.productApi,
      getCategories: vi.fn(() => Promise.resolve([])),
      getBrands: vi.fn(() => Promise.resolve([])),
      getGlobalPriceLists: vi.fn(() => Promise.resolve([])),
      create: api.create,
    },
  }
})
vi.mock('../../api/product-links.api', () => ({
  productLinksApi: { listBranches: api.listBranches, copy: api.copy },
}))

let queryClient: QueryClient
let root: ReturnType<typeof mount> | undefined

async function mountCreate() {
  const Root = defineComponent({
    setup: () => () => h(UApp, null, { default: () => h(ProductDetailView as Component) }),
  })
  root = mount(Root, { global: { plugins: [[VueQueryPlugin, { queryClient }]] }, attachTo: document.body })
  await flushPromises()
  return root.findComponent(ProductDetailView as Component)
}

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  api.create.mockReset().mockResolvedValue({ id: 'new-product-id', name: 'Croqueta', sku: null, barcode: null, linkedCopies: null })
  api.listBranches.mockReset().mockResolvedValue([
    { tenantId: 't-norte', name: 'Sucursal Norte', canRead: true, canCreate: true, canEdit: true },
  ])
  api.copy.mockReset().mockResolvedValue([
    {
      sourceProductId: 'new-product-id',
      groupId: 'g1',
      error: null,
      results: [{ tenantId: 't-norte', status: 'CREATED', productId: 'p-norte', warnings: [] }],
    },
  ])
  push.mockReset()
  mockToast.add.mockClear()
})

afterEach(() => {
  root?.unmount()
  root = undefined
  document.body.innerHTML = ''
  queryClient.clear()
})

describe('ProductDetailView · «También crear en» (alta)', () => {
  it('creates here first, then copies only the chosen branch with its stock, and shows the results', async () => {
    const view = await mountCreate()
    expect(api.listBranches).toHaveBeenCalledTimes(1)
    await view.find('input[name="name"]').setValue('Croqueta')
    const chip = [...document.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')].find((el) =>
      el.textContent?.includes('Sucursal Norte'),
    )!
    chip.click()
    await flushPromises()
    const stock = document.querySelector<HTMLInputElement>('input[aria-label="Stock inicial en Sucursal Norte"]')!
    stock.value = '4'
    stock.dispatchEvent(new Event('input'))
    await nextTick()

    const submit = view
      .findAll('[data-testid="identity-save-bar"] button')
      .find((button) => button.text() === 'Crear en 2 sucursales')
    expect(submit).toBeDefined()
    await submit!.trigger('click')
    await flushPromises()
    await flushPromises()

    expect(api.create).toHaveBeenCalledTimes(1)
    expect(api.create.mock.calls[0]![0]).not.toHaveProperty('alsoCreateIn')
    expect(api.copy).toHaveBeenCalledWith([
      { sourceProductId: 'new-product-id', targets: [{ tenantId: 't-norte', mode: 'SAME', initialStock: 4 }] },
    ])
    expect(document.body.textContent).toContain('Producto creado')
    expect(document.body.textContent).toContain('Se creó en Sucursal Norte y quedó vinculado.')
    expect(push).not.toHaveBeenCalled()
  })

  it('without a chosen branch creates as before and opens the product', async () => {
    const view = await mountCreate()
    await view.find('input[name="name"]').setValue('Croqueta')
    const submit = view
      .findAll('[data-testid="identity-save-bar"] button')
      .find((button) => button.text() === 'Crear producto')
    await submit!.trigger('click')
    await flushPromises()
    await flushPromises()
    expect(api.create).toHaveBeenCalledTimes(1)
    expect(api.copy).not.toHaveBeenCalled()
    expect(push).toHaveBeenCalledWith('/pos/products/new-product-id')
  })
})
