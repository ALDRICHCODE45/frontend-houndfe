/**
 * linked-products T3 (S5, artboards 05 and 06): the list says where else a product exists
 * («En N sucursales», only when it is linked) and copies the selection to other branches
 * («Copiar a sucursales…» in the bulk bar and in the row menu). The other row actions keep working.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import ProductList from '../ProductList.vue'
import type { Product } from '../../interfaces/product.types'

const isMobile = ref(false)
vi.mock('@vueuse/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vueuse/core')>()
  return { ...actual, useBreakpoints: () => ({ smaller: () => isMobile }) }
})
vi.stubGlobal('useToast', () => ({ add: vi.fn() }))
vi.mock('vue-router', () => ({
  useRoute: () => ({ params: {}, query: {} }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ currentTenantId: 'centro', switchTenant: vi.fn() }),
}))
const getLinked = vi.hoisted(() => vi.fn())
vi.mock('../../api/product-links.api', () => ({ productLinksApi: { getLinked } }))

const base: Product = {
  id: 'prod-1',
  name: 'Collar ajustable',
  type: 'PRODUCT',
  sku: 'COL-001',
  barcode: null,
  categoryId: 'cat-1',
  categoryName: 'Accesorios',
  brandId: 'brand-1',
  brandName: 'Pawly',
  priceCents: 129900,
  quantity: 25,
  minQuantity: 5,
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
  linkedBranchCount: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}
const linked: Product = { ...base, id: 'prod-2', name: 'Croqueta 2 kg', linkedBranchCount: 2 }

const ROW_MENU = 'button[aria-haspopup="menu"]:not([aria-label^="Opciones de la columna"])'
const tick = () => new Promise((resolve) => setTimeout(resolve, 50))

let queryClient: QueryClient
function mountList(props: Record<string, unknown> = {}) {
  return mount(ProductList, {
    attachTo: document.body,
    props: {
      items: [base, linked],
      totalCount: 2,
      pageCount: 1,
      canRead: true,
      canUpdate: true,
      canDelete: true,
      canCreate: true,
      canCopy: true,
      currentBranchName: 'Sucursal Centro',
      ...props,
    },
    global: {
      plugins: [[VueQueryPlugin, { queryClient }]],
      stubs: {
        DataTableToolbar: { template: '<div data-testid="toolbar" />' },
        DataTablePagination: { template: '<div data-testid="pagination" />' },
      },
    },
  })
}

beforeEach(() => {
  isMobile.value = false
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  getLinked.mockReset().mockResolvedValue({ groupId: 'g', branches: [] })
})
afterEach(() => {
  document.body.innerHTML = ''
})

const badges = () => [...document.querySelectorAll<HTMLElement>('[data-testid="linked-branches-badge"]')]

describe('ProductList · «En N sucursales»', () => {
  it('shows the badge only on linked rows, counting this branch', () => {
    const wrapper = mountList()
    expect(badges().map((badge) => badge.textContent?.trim())).toEqual(['En 3 sucursales'])
    const rows = wrapper.findAll('tbody tr')
    expect(rows[0]!.find('[data-testid="linked-branches-badge"]').exists()).toBe(false)
    expect(rows[1]!.find('[data-testid="linked-branches-badge"]').exists()).toBe(true)
    // Loaded only when opened.
    expect(getLinked).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('keeps the badge on the phone list, only on linked rows', () => {
    isMobile.value = true
    const wrapper = mountList()
    expect(badges().map((badge) => badge.textContent?.trim())).toEqual(['En 3 sucursales'])
    wrapper.unmount()
  })

  it('opening the badge loads the linked branches without opening the product', async () => {
    const wrapper = mountList()
    badges()[0]!.click()
    await flushPromises()
    await tick()
    expect(getLinked).toHaveBeenCalledWith('prod-2')
    expect(wrapper.emitted('open')).toBeUndefined()
    wrapper.unmount()
  })
})

describe('ProductList · «Copiar a sucursales…»', () => {
  it('the bulk bar copies the selected products', async () => {
    const wrapper = mountList({ rowSelection: { '0': true, '1': true } })
    await flushPromises()
    const button = [...document.querySelectorAll<HTMLButtonElement>('.hf-bulk-bar button')].find((el) =>
      el.textContent?.includes('Copiar a sucursales…'),
    )
    expect(button).toBeDefined()
    button!.click()
    await flushPromises()
    expect(wrapper.emitted('copy')?.[0]?.[0]).toEqual([base, linked])
    wrapper.unmount()
  })

  it('without the copy permission there is no selection and no copy action', async () => {
    const wrapper = mountList({ canCopy: false })
    expect(wrapper.find('[data-testid="row-mark"], button[aria-label^="Seleccionar"]').exists()).toBe(false)
    await wrapper.findAll(ROW_MENU)[0]!.trigger('click')
    await tick()
    const labels = [...document.querySelectorAll('[role="menuitem"]')].map((item) => item.textContent?.trim())
    expect(labels).not.toContain('Copiar a sucursales…')
    wrapper.unmount()
  })

  it('the row menu copies that product, and «Archivar» still archives it', async () => {
    const wrapper = mountList()
    await wrapper.findAll(ROW_MENU)[0]!.trigger('click')
    await tick()
    const item = (label: string) =>
      [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((el) => el.textContent?.trim() === label)
    expect(item('Copiar a sucursales…')).toBeDefined()
    item('Copiar a sucursales…')!.click()
    await tick()
    expect(wrapper.emitted('copy')?.[0]?.[0]).toEqual([base])

    await wrapper.findAll(ROW_MENU)[0]!.trigger('click')
    await tick()
    item('Archivar')!.click()
    await tick()
    expect(wrapper.emitted('archive')?.[0]?.[0]).toEqual(base)
    wrapper.unmount()
  })
})
