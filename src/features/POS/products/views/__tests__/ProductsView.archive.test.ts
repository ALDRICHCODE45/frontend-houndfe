/**
 * PRODUCTOS-08 (handoff 58): «Archivar» / «Restaurar» from the products list, the «Archivados» filter
 * and «Archivar» as the way out of a delete refused because history points at the product.
 * Real TanStack Query; the api, router, auth store and server table are mocked.
 */
import { defineComponent, h, ref } from 'vue'
import { flushPromises, shallowMount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ProductsView from '../ProductsView.vue'
import type { Product } from '../../interfaces/product.types'

const replace = vi.fn()
const currentRoute = { value: { query: {} as Record<string, string> } }
const toastAdd = vi.hoisted(() => vi.fn())
vi.mock('@nuxt/ui/runtime/composables/useToast', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useToast: () => ({ add: toastAdd }),
}))
const userCan = vi.fn((_action: string, _subject: string) => true)

const tableOptions = vi.hoisted(() => ({
  current: null as null | { queryKey: () => unknown[]; queryFn: (params: Record<string, unknown>) => unknown },
}))

const api = vi.hoisted(() => ({
  archive: vi.fn(),
  restore: vi.fn(),
  remove: vi.fn(),
  update: vi.fn(),
  getPaginated: vi.fn(),
}))

// linked-products T4: archiving a linked product asks like an edit (`archiveProduct`).
const links = vi.hoisted(() => ({
  preview: vi.fn(),
  apply: vi.fn(),
  getPreference: vi.fn(),
  setPreference: vi.fn(),
  listBranches: vi.fn(async () => []),
  copy: vi.fn(),
  getLinked: vi.fn(),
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
  useLotsAndExpirations: false,
  sellInPos: true,
  includeInOnlineCatalog: true,
  requiresPrescription: false,
  chargeProductTaxes: true,
  variantStockTotal: null,
  variantCount: null,
  status: 'active',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn(), replace, currentRoute }) }))

vi.mock('@/core/shared/composables/useServerTable', () => ({
  useServerTable: (options: { queryKey: () => unknown[]; queryFn: (params: Record<string, unknown>) => unknown }) => {
    tableOptions.current = options
    return {
      pagination: ref({ pageIndex: 0, pageSize: 10 }),
      sorting: ref([]),
      globalFilter: ref(''),
      rowSelection: ref({}),
      columnPinning: ref({ left: [], right: ['actions'] }),
      columnVisibility: ref({}),
      columnOrder: ref([]),
      columnSizing: ref({}),
      density: ref('comfortable'),
      resetLayout: vi.fn(),
      data: ref([]),
      totalCount: ref(0),
      pageCount: ref(1),
      isLoading: ref(false),
      isFetching: ref(false),
      isError: ref(false),
      refresh: vi.fn(),
      pageSizeOptions: [10],
      showingFrom: ref(0),
      showingTo: ref(0),
    }
  },
}))

vi.mock('@/features/auth/stores/useAuthStore', () => ({
  // Linked products ask only for who works in more than one branch (risk item 3).
  useAuthStore: () => ({ currentTenantId: 'tenant-1', userCan, memberships: [{ id: 'tenant-1' }, { id: 'norte' }] }),
}))

vi.mock('../../api/product.api', () => ({
  productApi: {
    ...api,
    create: vi.fn(),
    createBrand: vi.fn(),
    createCategory: vi.fn(),
    getById: vi.fn(),
    getCategories: vi.fn(() => Promise.resolve([])),
    getBrands: vi.fn(() => Promise.resolve([])),
  },
}))

vi.stubGlobal('useToast', () => ({ add: toastAdd }))

const ProductListStub = defineComponent({
  name: 'ProductList',
  props: ['items', 'canUpdate', 'activeFilterCount', 'filtered'],
  emits: ['archive', 'restore', 'delete'],
  setup(_props, { slots }) {
    return () => h('div', { 'data-testid': 'product-list' }, [slots.filters?.()])
  },
})

const ToolbarSelectFilterStub = defineComponent({
  name: 'ToolbarSelectFilter',
  props: ['modelValue', 'items', 'label', 'portalClass', 'testId'],
  emits: ['update:modelValue'],
  template: `<select :aria-label="label" :data-testid="testId" :value="modelValue"
    @change="$emit('update:modelValue', $event.target.value)"><option v-for="item in items" :key="item.value" :value="item.value">{{ item.label }}</option></select>`,
})

const ConfirmModalStub = defineComponent({
  name: 'ConfirmModal',
  props: ['open', 'title', 'description', 'confirmLabel', 'confirmColor', 'loading', 'ui'],
  emits: ['confirm', 'update:open'],
  template: `<div v-if="open" data-testid="confirm"><h2>{{ title }}</h2><p>{{ description }}</p>
    <button data-testid="confirm-button" @click="$emit('confirm')">{{ confirmLabel }}</button></div>`,
})

function mountView() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return shallowMount(ProductsView, {
    global: {
      plugins: [[VueQueryPlugin, { queryClient }]],
      stubs: {
        ProductList: ProductListStub,
        ToolbarSelectFilter: ToolbarSelectFilterStub,
        ConfirmModal: ConfirmModalStub,
        UCard: { template: '<div><slot /></div>' },
        Card: { template: '<div><slot /></div>' },
        UModal: { template: '<div />' },
        ProductUpsertSlideover: { template: '<div />' },
      },
    },
  })
}

beforeEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset())
  Object.values(links).forEach((fn) => fn.mockReset())
  replace.mockReset()
  toastAdd.mockReset()
  userCan.mockReset()
  userCan.mockImplementation(() => true)
  currentRoute.value = { query: {} }
})

describe('ProductsView — archive (PRODUCTOS-08, handoff 58)', () => {
  it('archives a product from the row menu and says so', async () => {
    api.archive.mockResolvedValue({ ...product, archivedAt: '2026-12-01T10:00:00.000Z' })
    const wrapper = mountView()
    wrapper.getComponent(ProductListStub).vm.$emit('archive', product)
    await flushPromises()
    expect(api.archive).toHaveBeenCalledWith('prod-1')
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ title: 'Producto archivado', color: 'success' }))
  })

  it('restores an archived product from the row menu', async () => {
    api.restore.mockResolvedValue({ ...product, archivedAt: null })
    const wrapper = mountView()
    wrapper.getComponent(ProductListStub).vm.$emit('restore', { ...product, archivedAt: '2026-12-01T10:00:00.000Z' })
    await flushPromises()
    expect(api.restore).toHaveBeenCalledWith('prod-1')
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ title: 'Producto restaurado', color: 'success' }))
  })

  it('a linked product archives here first, then in the other branches (preference ALL, no dialog)', async () => {
    const order: string[] = []
    links.getPreference.mockResolvedValue({ applyMode: 'ALL' })
    links.preview.mockImplementation(async () => {
      order.push('preview')
      return {
        groupId: 'g1',
        source: { values: { archiveProduct: true }, redacted: [] },
        branches: [
          {
            tenantId: 'n',
            name: 'Norte',
            productId: 'p-n',
            access: 'EDIT',
            token: 't-n',
            skipReason: null,
            fields: { archiveProduct: { kind: 'value', value: false, sameAsSource: false } },
          },
        ],
      }
    })
    links.apply.mockImplementation(async () => {
      order.push('apply')
      return [{ tenantId: 'n', status: 'APPLIED', applied: ['archiveProduct'], excluded: [], warnings: [] }]
    })
    api.archive.mockImplementation(async () => {
      order.push('archive')
      return { ...product, archivedAt: '2026-12-01T10:00:00.000Z' }
    })
    const wrapper = mountView()
    wrapper.getComponent(ProductListStub).vm.$emit('archive', { ...product, linkedBranchCount: 1 })
    await flushPromises()
    expect(order).toEqual(['preview', 'archive', 'apply'])
    expect(links.preview).toHaveBeenCalledWith('prod-1', ['archiveProduct'])
    expect(links.apply).toHaveBeenCalledWith('prod-1', { changes: ['archiveProduct'], targets: [{ tenantId: 'n', token: 't-n' }] })
  })

  it('a product that is not linked archives exactly as before (no preview)', async () => {
    api.archive.mockResolvedValue({ ...product, archivedAt: '2026-12-01T10:00:00.000Z' })
    const wrapper = mountView()
    wrapper.getComponent(ProductListStub).vm.$emit('archive', product)
    await flushPromises()
    expect(api.archive).toHaveBeenCalledWith('prod-1')
    expect(links.preview).not.toHaveBeenCalled()
    expect(links.getPreference).not.toHaveBeenCalled()
  })

  it('offers «Archivar» when the delete is refused because the product has sales', async () => {
    api.remove.mockRejectedValue({ response: { status: 409, data: { statusCode: 409, error: 'PRODUCT_HAS_SALES', message: 'x' } } })
    api.archive.mockResolvedValue({ ...product, archivedAt: '2026-12-01T10:00:00.000Z' })
    const wrapper = mountView()
    wrapper.getComponent(ProductListStub).vm.$emit('delete', product)
    await flushPromises()
    await wrapper.get('[data-testid="confirm-button"]').trigger('click') // «Eliminar»
    await flushPromises()
    const refusal = wrapper.get('[data-testid="confirm"]')
    expect(refusal.text()).toContain('No se puede eliminar')
    expect(refusal.get('[data-testid="confirm-button"]').text()).toBe('Archivar')
    await refusal.get('[data-testid="confirm-button"]').trigger('click')
    await flushPromises()
    expect(api.archive).toHaveBeenCalledWith('prod-1')
    expect(api.update).not.toHaveBeenCalled()
  })

  it('the «Archivados» filter lists only archived products and keeps it in the URL', async () => {
    const wrapper = mountView()
    const filter = wrapper.get('[data-testid="product-archived-filter"]')
    expect(filter.findAll('option').map((o) => o.text())).toEqual(['Activos', 'Archivados', 'Todos'])
    await filter.setValue('only')
    await flushPromises()
    tableOptions.current!.queryFn({ pageIndex: 0, pageSize: 10 })
    expect(api.getPaginated).toHaveBeenLastCalledWith(expect.objectContaining({ archived: 'only' }))
    expect(JSON.stringify(tableOptions.current!.queryKey())).toContain('only')
    expect(replace).toHaveBeenLastCalledWith({ query: { archived: 'only' } })
    expect(wrapper.getComponent(ProductListStub).props('activeFilterCount')).toBe(1)
  })

  it('by default asks for active products only (no archived param)', () => {
    mountView()
    tableOptions.current!.queryFn({ pageIndex: 0, pageSize: 10 })
    expect(api.getPaginated.mock.calls[0]![0]).not.toHaveProperty('archived', expect.anything())
  })
})
