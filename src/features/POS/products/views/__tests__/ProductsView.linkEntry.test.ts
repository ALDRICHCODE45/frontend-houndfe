/**
 * linked-products T5 (S1, S5): the entry «Vincular con otras sucursales» on the products page. Only
 * for who works in more than one branch AND has another branch from GET /product-links/branches.
 * A single-branch user sees the page exactly as before (no button, no extra request).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import ProductsView from '../ProductsView.vue'
import { productLinksApi } from '../../api/product-links.api'

const auth = {
  currentTenantId: 'centro',
  currentTenant: { id: 'centro', name: 'Sucursal Centro', slug: 'centro' },
  memberships: [{ tenantId: 'centro' }] as Array<{ tenantId: string }>,
  user: { id: 'u1' },
  userCan: () => true,
}

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useRoute: () => ({ query: {}, params: {} }),
  RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
}))

vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => auth }))

vi.mock('../../api/product-links.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/product-links.api')>()
  return { ...actual, productLinksApi: { ...actual.productLinksApi, listBranches: vi.fn() } }
})

vi.mock('../../api/product.api', () => ({
  productApi: {
    getPaginated: vi.fn(() =>
      Promise.resolve({ data: [], pagination: { pageIndex: 0, pageSize: 10, totalCount: 0, pageCount: 0 } }),
    ),
    getCategories: vi.fn(() => Promise.resolve([])),
    getBrands: vi.fn(() => Promise.resolve([])),
  },
}))

vi.stubGlobal('useToast', () => ({ add: vi.fn() }))

const buttonStub = {
  props: ['label', 'to'],
  template: '<a v-if="to" :href="to" v-bind="$attrs">{{ label }}</a><button v-else v-bind="$attrs">{{ label }}</button>',
}
const stubs = {
  Button: buttonStub,
  ProductList: { template: '<div />' },
  UCard: { template: '<div><slot /></div>' },
  UModal: { template: '<div />' },
  UButton: buttonStub,
  ConfirmModal: { template: '<div />' },
  ProductUpsertSlideover: { template: '<div />' },
  ProductCopyToBranchesDialog: { template: '<div />' },
  ProductLinkedApplyDialog: { template: '<div />' },
}

let wrapper: VueWrapper | null = null
async function mountView() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  wrapper = mount(ProductsView, { global: { plugins: [[VueQueryPlugin, { queryClient }]], stubs } })
  await flushPromises()
  return wrapper
}
const entry = () => wrapper!.find('[data-testid="product-links-entry"]')

beforeEach(() => {
  vi.mocked(productLinksApi.listBranches).mockReset()
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = null
})

describe('ProductsView — «Vincular con otras sucursales» entry', () => {
  it('a single-branch user: the page is as before, no button and no branches request', async () => {
    auth.memberships = [{ tenantId: 'centro' }]
    await mountView()
    expect(entry().exists()).toBe(false)
    expect(productLinksApi.listBranches).not.toHaveBeenCalled()
    expect(wrapper!.text()).toContain('Productos')
  })

  it('several branches with another one offered: a secondary link to the screen', async () => {
    auth.memberships = [{ tenantId: 'centro' }, { tenantId: 'norte' }]
    vi.mocked(productLinksApi.listBranches).mockResolvedValue([
      { tenantId: 'norte', name: 'Sucursal Norte', canRead: true, canCreate: true, canEdit: true },
    ])
    await mountView()
    expect(productLinksApi.listBranches).toHaveBeenCalledTimes(1)
    expect(entry().exists()).toBe(true)
    expect(entry().attributes('href')).toBe('/pos/products/vincular')
    expect(entry().text()).toBe('Vincular con otras sucursales')
  })

  it('memberships say several but the server offers none (inactive branch): no button', async () => {
    auth.memberships = [{ tenantId: 'centro' }, { tenantId: 'norte' }]
    vi.mocked(productLinksApi.listBranches).mockResolvedValue([])
    await mountView()
    expect(entry().exists()).toBe(false)
  })

  it('the branches request fails: no button, the list still works', async () => {
    auth.memberships = [{ tenantId: 'centro' }, { tenantId: 'norte' }]
    vi.mocked(productLinksApi.listBranches).mockRejectedValueOnce(new Error('offline'))
    await mountView()
    expect(entry().exists()).toBe(false)
  })
})
