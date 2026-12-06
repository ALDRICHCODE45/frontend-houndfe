/**
 * SMOKE-01 (browser smoke after the audit fixes): «Eliminar…» on a product's price list row deletes
 * the GLOBAL list (DELETE /price-lists/:id), so it must send the global list id — never the
 * product's price row id — and warn that the list goes away for every product.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, type Component } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import UApp from '@nuxt/ui/runtime/components/App.vue'
import PriceListSection from '../PriceListSection.vue'
import RowActionsMenu from '@/core/shared/components/RowActionsMenu.vue'
import ConfirmModal from '@/core/shared/components/ConfirmModal.vue'
import type { GlobalPriceList, PriceList } from '../../interfaces/product.types'

const mockToast = { add: vi.fn() }
vi.stubGlobal('useToast', () => mockToast)

vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: vi.fn(() => ({ currentTenantId: 'tenant-1' })),
}))

const row = (id: string, name: string, globalPriceListId: string): PriceList => ({
  id, productId: 'p1', name, globalPriceListId, priceCents: 10000, tierPrices: [],
  createdAt: '2026-04-23T00:00:00.000Z', updatedAt: '2026-04-23T00:00:00.000Z',
})
const lists: PriceList[] = [row('pl-publico', 'PUBLICO', 'gl-publico'), row('pl-mayoreo', 'Mayoreo', 'gl-mayoreo')]
const globals: GlobalPriceList[] = [
  { id: 'gl-publico', name: 'PUBLICO', isDefault: true, customerFacingName: null, createdAt: '', updatedAt: '' },
  { id: 'gl-mayoreo', name: 'Mayoreo', isDefault: false, customerFacingName: null, createdAt: '', updatedAt: '' },
]

const apiMocks = vi.hoisted(() => ({
  getPriceLists: vi.fn(),
  getGlobalPriceLists: vi.fn(),
  removeGlobalPriceList: vi.fn(),
}))
vi.mock('../../api/product.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/product.api')>()
  return { ...actual, productApi: { ...actual.productApi, ...apiMocks } }
})

let queryClient: QueryClient
let root: VueWrapper | undefined

async function mountSection() {
  root = mount(
    defineComponent({
      render: () =>
        h(UApp, null, {
          default: () => h(PriceListSection as Component, { productId: 'p1', canUpdate: true, canDelete: true }),
        }),
    }),
    { global: { plugins: [[VueQueryPlugin, { queryClient }]] }, attachTo: document.body },
  )
  await flushPromises()
}

const menuOf = (name: string) =>
  root!.findAllComponents(RowActionsMenu).find((menu) => menu.props('rowLabel') === `la lista ${name}`)!

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  apiMocks.getPriceLists.mockReset().mockResolvedValue(lists)
  apiMocks.getGlobalPriceLists.mockReset().mockResolvedValue(globals)
  apiMocks.removeGlobalPriceList.mockReset().mockResolvedValue(undefined)
  mockToast.add.mockClear()
})

afterEach(() => {
  root?.unmount()
  root = undefined
  document.body.innerHTML = ''
  queryClient.clear()
})

describe('PriceListSection — delete a price list (SMOKE-01)', () => {
  it('deletes the global list by its global id, not the product price row id', async () => {
    await mountSection()
    menuOf('Mayoreo').vm.$emit('select', 'delete')
    await flushPromises()
    root!.findComponent(ConfirmModal).vm.$emit('confirm')
    await flushPromises()

    expect(apiMocks.removeGlobalPriceList).toHaveBeenCalledTimes(1)
    expect(apiMocks.removeGlobalPriceList).toHaveBeenCalledWith('gl-mayoreo')
  })

  it('warns that the list is removed for every product', async () => {
    await mountSection()
    menuOf('Mayoreo').vm.$emit('select', 'delete')
    await flushPromises()

    expect(document.body.textContent).toContain('se quitará de todos los productos')
  })

  it('shows a Spanish error instead of an uncaught failure when the delete is refused', async () => {
    apiMocks.removeGlobalPriceList.mockRejectedValueOnce({ response: { status: 409, data: { message: 'Conflict' } } })
    await mountSection()
    menuOf('Mayoreo').vm.$emit('select', 'delete')
    await flushPromises()
    root!.findComponent(ConfirmModal).vm.$emit('confirm')
    await flushPromises()

    expect(apiMocks.removeGlobalPriceList).toHaveBeenCalledWith('gl-mayoreo')
    const toastCalls = mockToast.add.mock.calls.map(([arg]) => arg as { title?: string })
    const shown = toastCalls.some((t) => t.title === 'Error al eliminar lista') || document.body.textContent?.includes('Error al eliminar lista')
    expect(shown).toBe(true)
  })
})
