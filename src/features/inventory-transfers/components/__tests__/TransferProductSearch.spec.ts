import { nextTick } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import TransferProductSearch from '../TransferProductSearch.vue'

// Live run (L3): the second «Agregar producto» typed «Alimento en hojuelas» and added «Collar Reflejante Mediano». The
// old picker selected reka's highlighted option over whatever list was on screen, and choosing reset the search to
// the cached unfiltered first page. The search must add only the product actually chosen, for the term typed.
const product = (id: string, name: string, extra: Record<string, unknown> = {}) => ({ id, name, type: 'PRODUCT', unit: 'UNIDAD', hasVariants: false, useStock: true, ...extra })
const catalog = {
  '': [product('collar', 'Collar Reflejante Mediano (demo reposición)'), product('acond', 'Acondicionador para perro')],
  Acondicionador: [product('acond', 'Acondicionador para perro')],
  'Alimento en hojuelas': [product('hojuelas', 'Alimento en hojuelas para peces')],
  Collar: [product('collar', 'Collar Reflejante Mediano (demo reposición)'), product('collar-g', 'Collar Reflejante Grande')],
  Baño: [product('svc', 'Baño y corte', { useStock: false })],
} as Record<string, ReturnType<typeof product>[]>
const state = vi.hoisted(() => ({ fetching: null as unknown as { value: boolean }, search: null as unknown as { value: string } }))
vi.mock('../../composables/useTransferProducts', async () => ({ useTransferProducts: (await import('@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts')).usePurchaseOrderProducts }))
vi.mock('@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts', async () => {
  const { shallowRef, computed } = await import('vue')
  return {
    usePurchaseOrderProducts: () => {
      const search = shallowRef('')
      const fetching = shallowRef(false)
      state.search = search
      state.fetching = fetching
      // While a term is in flight the list on screen is still the previous one (the bug's precondition).
      let shown: ReturnType<typeof product>[] = catalog['']!
      const items = computed(() => { if (!fetching.value) shown = catalog[search.value] ?? []; return shown })
      return { search, items, error: shallowRef(null), isFetching: fetching, hasNext: shallowRef(false), hasPrevious: shallowRef(false), next: vi.fn(), back: vi.fn(), refresh: vi.fn() }
    },
  }
})
const context = { userId: 'u', tenantId: 'cedis', ready: true, canReadProduct: true }
const mountSearch = () => mount(TransferProductSearch, { props: { context, label: 'Agregar producto', placeholder: 'Escanea o busca para agregar' }, global: { stubs: { Icon: true } }, attachTo: document.body })
async function type(wrapper: ReturnType<typeof mountSearch>, text: string, { resolve = true } = {}) {
  state.fetching.value = true
  await wrapper.get('[data-testid="product-search"]').setValue(text)
  if (resolve) { state.fetching.value = false; await nextTick() }
}
const picked = (wrapper: ReturnType<typeof mountSearch>) => (wrapper.emitted('pick') ?? []).map(([item]) => (item as { id: string }).id)
beforeEach(() => vi.clearAllMocks())

describe('transfer product search', () => {
  it('lists nothing until there is a term, and only the results of that term once it resolved', async () => {
    const wrapper = mountSearch()
    expect(wrapper.find('[data-testid="product-result"]').exists()).toBe(false)
    await type(wrapper, 'Alimento en hojuelas', { resolve: false })
    expect(wrapper.find('[data-testid="product-result"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="product-search-status"]').text()).toBe('Buscando «Alimento en hojuelas»…')
    state.fetching.value = false; await nextTick()
    expect(wrapper.findAll('[data-testid="product-result"]').map(item => item.text())).toEqual(['Alimento en hojuelas para peces'])
    wrapper.unmount()
  })
  it('adds the second product typed, never the first option of the previous list (live L3)', async () => {
    const wrapper = mountSearch()
    await type(wrapper, 'Acondicionador')
    await wrapper.get('[data-testid="product-result"]').trigger('click')
    expect(picked(wrapper)).toEqual(['acond'])
    expect((wrapper.get('[data-testid="product-search"]').element as HTMLInputElement).value).toBe('')
    expect(wrapper.get('[data-testid="product-search-status"]').text()).toBe('Se agregó Acondicionador para perro.')
    // Enter while the new term is still in flight: the stale list (Collar first) must not be used.
    await type(wrapper, 'Alimento en hojuelas', { resolve: false })
    await wrapper.get('[data-testid="product-search"]').trigger('keydown', { key: 'Enter' })
    expect(picked(wrapper)).toEqual(['acond'])
    state.fetching.value = false; await flushPromises()
    expect(picked(wrapper)).toEqual(['acond', 'hojuelas'])
    wrapper.unmount()
  })
  it('Enter adds only a single result; with several it asks to choose, and a click adds exactly the clicked one', async () => {
    const wrapper = mountSearch()
    await type(wrapper, 'Collar')
    await wrapper.get('[data-testid="product-search"]').trigger('keydown', { key: 'Enter' })
    expect(picked(wrapper)).toEqual([])
    expect(wrapper.get('[data-testid="product-search-status"]').text()).toBe('2 productos para «Collar». Elige uno de la lista.')
    await wrapper.findAll('[data-testid="product-result"]')[1]!.trigger('click')
    expect(picked(wrapper)).toEqual(['collar-g'])
    wrapper.unmount()
  })
  it('a pending Enter is dropped when the person keeps typing', async () => {
    const wrapper = mountSearch()
    await type(wrapper, 'Alimento en hojuelas', { resolve: false })
    await wrapper.get('[data-testid="product-search"]').trigger('keydown', { key: 'Enter' })
    await wrapper.get('[data-testid="product-search"]').setValue('Collar')
    state.fetching.value = false; await flushPromises()
    expect(picked(wrapper)).toEqual([])
    wrapper.unmount()
  })
  it('never offers products without stock control', async () => {
    const wrapper = mountSearch()
    await type(wrapper, 'Baño')
    expect(wrapper.find('[data-testid="product-result"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="product-search-status"]').text()).toBe('Ningún producto con stock coincide con «Baño».')
    wrapper.unmount()
  })
})
