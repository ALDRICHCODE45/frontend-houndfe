import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, VueWrapper } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import ProductBarcodeQueueView from '../ProductBarcodeQueueView.vue'
import type {
  BarcodeQueueItem,
  BarcodeQueuePage,
  BarcodeQueueParams,
  BarcodeTarget,
} from '../../api/product-barcode.api'

// ODD barcode-assignment T3 review (R3-001..R3-004): the async paths of «Cargar códigos de barras»,
// with no flush between scans. Shared setup mirrors ProductBarcodeQueueView.spec.ts.
// ODD barcode-assignment T3 (S3, S4): «Cargar códigos de barras». GET /products/barcode-queue lists
// the lines without a code; the highlighted row receives the next scan (capture field + Enter),
// the row leaves and the highlight moves on. «Saltar», «Deshacer» (PATCH null) and the remaining
// count. Same duplicate and error copy as the sale.

const queue = vi.fn<(params: BarcodeQueueParams) => Promise<BarcodeQueuePage>>()
const assign = vi.fn<(target: BarcodeTarget, barcode: string | null) => Promise<unknown>>()

vi.mock('../../api/product-barcode.api', () => ({
  productBarcodeApi: {
    queue: (params: BarcodeQueueParams) => queue(params),
    assign: (target: BarcodeTarget, barcode: string | null) => assign(target, barcode),
  },
}))

vi.mock('../../api/product.api', () => ({
  productApi: { getCategories: vi.fn().mockResolvedValue([{ id: 'c1', name: 'Gatos' }]) },
}))

vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ currentTenantId: 'tenant-1', userCan: () => true }),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useRoute: () => ({ path: '/pos/products/barcodes', query: {}, params: {} }),
  RouterLink: { props: ['to'], template: '<a><slot /></a>' },
}))

const selectStub = {
  name: 'USelect',
  props: ['modelValue', 'items'],
  emits: ['update:modelValue'],
  template:
    '<select v-bind="$attrs" :value="modelValue" @change="$emit(\'update:modelValue\', $event.target.value)"><option v-for="i in items" :key="i.value" :value="i.value">{{ i.label }}</option></select>',
}

function line(id: string, overrides: Partial<BarcodeQueueItem> = {}): BarcodeQueueItem {
  return {
    productId: id,
    variantId: null,
    name: `Producto ${id}`,
    variantName: null,
    sku: null,
    imageUrl: null,
    categoryId: null,
    categoryName: null,
    ...overrides,
  }
}

function page(items: BarcodeQueueItem[], total = items.length): BarcodeQueuePage {
  return { items, total, page: 1, limit: 50 }
}

function apiError(status: number, data: Record<string, unknown>) {
  return Object.assign(new Error('api'), { response: { status, data: { statusCode: status, ...data } } })
}

let wrappers: VueWrapper[] = []

async function mountView() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = mount(ProductBarcodeQueueView, {
    attachTo: document.body,
    global: { plugins: [[VueQueryPlugin, { queryClient: client }]], stubs: { USelect: selectStub, Select: selectStub } },
  })
  wrappers.push(wrapper)
  await flushPromises()
  return wrapper
}

function capture(wrapper: VueWrapper) {
  return wrapper.get('input[aria-label="Código escaneado"]')
}

function rows(wrapper: VueWrapper) {
  return wrapper.findAll('[data-testid="barcode-queue-row"]')
}

function highlighted(wrapper: VueWrapper) {
  return rows(wrapper).filter((r) => r.attributes('aria-pressed') === 'true')
}

function button(wrapper: VueWrapper, label: string) {
  const found = wrapper.findAll('button').find((b) => b.text() === label)
  if (!found) throw new Error(`button «${label}» not found`)
  return found
}


function deferred<T = unknown>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

/** Type a code and press Enter without flushing pending promises. */
async function scanNow(wrapper: VueWrapper, code: string) {
  await capture(wrapper).setValue(code)
  await capture(wrapper).trigger('keydown', { key: 'Enter' })
}

function rowNamed(wrapper: VueWrapper, name: string) {
  return rows(wrapper).find((r) => r.text().includes(name))
}

const A = line('pa', { name: 'Arena' })
const B = line('pb', { variantId: 'vb', name: 'Collar', variantName: 'Rojo' })
const C = line('pc', { name: 'Correa' })
const D = line('pd', { name: 'Domo' })

describe('ProductBarcodeQueueView — async reliability (barcode-assignment T3 review)', () => {
  beforeEach(() => {
    queue.mockReset()
    assign.mockReset()
    wrappers = []
  })

  afterEach(() => {
    for (const w of wrappers) w.unmount()
  })

  it('R3-004 — two scans before the first PATCH resolves: each binds to its row, in order, both pending', async () => {
    queue.mockResolvedValue(page([A, B, C]))
    const first = deferred()
    const second = deferred()
    assign.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const wrapper = await mountView()

    await scanNow(wrapper, 'CODE-A')
    await scanNow(wrapper, 'CODE-B')

    // Serialized: only the first PATCH is out; the second waits for it.
    expect(assign).toHaveBeenCalledTimes(1)
    expect(assign).toHaveBeenNthCalledWith(1, { productId: 'pa', variantId: null }, 'CODE-A')
    expect(rowNamed(wrapper, 'Arena')!.attributes('aria-busy')).toBe('true')
    expect(rowNamed(wrapper, 'Collar')!.attributes('aria-busy')).toBe('true')
    expect(highlighted(wrapper)[0]!.text()).toContain('Correa')

    first.resolve({})
    await flushPromises()
    expect(assign).toHaveBeenNthCalledWith(2, { productId: 'pb', variantId: 'vb' }, 'CODE-B')
    second.resolve({})
    await flushPromises()

    expect(rows(wrapper)).toHaveLength(1)
    expect(highlighted(wrapper)[0]!.text()).toContain('Correa')
    expect(wrapper.text()).toContain('1 producto sin código')
    expect(wrapper.text()).toContain('2 asignados')
  })

  it('R3-004 — an earlier scan fails while a later one is queued: the later one still saves on its own row', async () => {
    queue.mockResolvedValue(page([A, B, C]))
    const first = deferred()
    assign.mockReturnValueOnce(first.promise).mockResolvedValueOnce({})
    const wrapper = await mountView()

    await scanNow(wrapper, 'DUP')
    await scanNow(wrapper, 'CODE-B')
    first.reject(apiError(409, { code: 'BARCODE_IN_USE', owner: { name: 'Domo', variantName: null } }))
    await flushPromises()

    expect(assign).toHaveBeenNthCalledWith(2, { productId: 'pb', variantId: 'vb' }, 'CODE-B')
    expect(wrapper.get('[role="alert"]').text()).toContain('Arena: Este código ya es de «Domo»')
    expect(rows(wrapper).map((r) => r.text().includes('Collar'))).not.toContain(true)
    expect(rowNamed(wrapper, 'Arena')!.attributes('aria-busy')).toBeUndefined()
    expect(highlighted(wrapper)[0]!.text()).toContain('Arena')
    expect(wrapper.text()).toContain('2 productos sin código')
  })

  it('R3-001 — undo while a scan is in flight reverts that newest scan once, never the older one', async () => {
    queue.mockResolvedValue(page([A, B, C]))
    assign.mockResolvedValueOnce({}) // A
    const inFlight = deferred()
    assign.mockReturnValueOnce(inFlight.promise) // B
    assign.mockResolvedValue({}) // undo PATCH null
    const wrapper = await mountView()

    await scanNow(wrapper, 'CODE-A')
    await flushPromises()
    await scanNow(wrapper, 'CODE-B')
    await button(wrapper, 'Deshacer').trigger('click')

    // The capture is locked while the undo waits and runs.
    expect(capture(wrapper).attributes('disabled')).toBeDefined()
    inFlight.resolve({})
    await flushPromises()

    expect(assign).toHaveBeenCalledTimes(3)
    expect(assign).toHaveBeenNthCalledWith(3, { productId: 'pb', variantId: 'vb' }, null)
    expect(rows(wrapper)).toHaveLength(2)
    expect(rowNamed(wrapper, 'Arena')).toBeUndefined()
    expect(highlighted(wrapper)[0]!.text()).toContain('Collar')
    expect(wrapper.text()).toContain('1 asignado')

    // The next undo reverts the older A exactly once; nothing duplicates.
    await button(wrapper, 'Deshacer').trigger('click')
    await flushPromises()
    expect(assign).toHaveBeenNthCalledWith(4, { productId: 'pa', variantId: null }, null)
    expect(rows(wrapper)).toHaveLength(3)
    expect(rows(wrapper).filter((r) => r.text().includes('Collar'))).toHaveLength(1)
    expect(button(wrapper, 'Deshacer').attributes('disabled')).toBeDefined()
  })

  it('R3-001 — a scan typed while an undo runs is refused (capture locked), nothing is queued', async () => {
    queue.mockResolvedValue(page([A, B]))
    assign.mockResolvedValueOnce({})
    const undoCall = deferred()
    assign.mockReturnValueOnce(undoCall.promise)
    const wrapper = await mountView()

    await scanNow(wrapper, 'CODE-A')
    await flushPromises()
    await button(wrapper, 'Deshacer').trigger('click')
    await scanNow(wrapper, 'CODE-X')
    undoCall.resolve({})
    await flushPromises()

    expect(assign).toHaveBeenCalledTimes(2)
    expect(assign.mock.calls.map((c) => c[1])).toEqual(['CODE-A', null])
  })

  it('R3-004 — an undo failure keeps the assignment, its history and the counts', async () => {
    queue.mockResolvedValue(page([A, B]))
    assign.mockResolvedValueOnce({})
    assign.mockRejectedValueOnce(new Error('network'))
    const wrapper = await mountView()

    await scanNow(wrapper, 'CODE-A')
    await flushPromises()
    await button(wrapper, 'Deshacer').trigger('click')
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toContain('Arena: No se pudo guardar el código. Intenta de nuevo.')
    expect(rows(wrapper)).toHaveLength(1)
    expect(wrapper.text()).toContain('1 asignado')
    expect(button(wrapper, 'Deshacer').attributes('disabled')).toBeUndefined()
    expect(capture(wrapper).attributes('disabled')).toBeUndefined()
  })

  it('R3-003 — a scan from the previous filter that resolves after a filter change does not touch the new list', async () => {
    queue.mockImplementation(async (params) =>
      params.categoryId === 'c1' ? page([C, D], 7) : page([A, B], 2),
    )
    const inFlight = deferred()
    assign.mockReturnValueOnce(inFlight.promise)
    const wrapper = await mountView()

    await scanNow(wrapper, 'CODE-A')
    await wrapper.get('select[aria-label="Categoría"]').setValue('c1')
    await flushPromises()
    expect(rows(wrapper)).toHaveLength(2)
    expect(wrapper.text()).toContain('7 coinciden con los filtros')

    inFlight.resolve({})
    await flushPromises()

    expect(rows(wrapper)).toHaveLength(2)
    expect(highlighted(wrapper)[0]!.text()).toContain('Correa')
    expect(wrapper.text()).toContain('7 coinciden con los filtros')
    expect(wrapper.text()).not.toContain('asignado')
    expect(button(wrapper, 'Deshacer').attributes('disabled')).toBeDefined()
  })

  it('R3-001 — a scan that fails after a filter change still shows its error', async () => {
    queue.mockImplementation(async (params) => (params.categoryId === 'c1' ? page([C, D]) : page([A, B])))
    const inFlight = deferred()
    assign.mockReturnValueOnce(inFlight.promise)
    const wrapper = await mountView()

    await scanNow(wrapper, 'DUP')
    await wrapper.get('select[aria-label="Categoría"]').setValue('c1')
    await flushPromises()
    inFlight.reject(apiError(409, { code: 'BARCODE_IN_USE', owner: { name: 'Domo', variantName: null } }))
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toContain('Arena: Este código ya es de «Domo»')
    expect(rows(wrapper)).toHaveLength(2)
    expect(highlighted(wrapper)[0]!.text()).toContain('Correa')
  })

  it('R4-001 — a success after a filter change to an overlapping list removes the row, counts it and can be undone', async () => {
    queue.mockImplementation(async (params) => (params.categoryId === 'c1' ? page([A, C], 5) : page([A, B])))
    const inFlight = deferred()
    assign.mockReturnValueOnce(inFlight.promise).mockResolvedValue({})
    const wrapper = await mountView()

    await scanNow(wrapper, 'CODE-A')
    await wrapper.get('select[aria-label="Categoría"]').setValue('c1')
    await flushPromises()
    expect(rowNamed(wrapper, 'Arena')!.attributes('aria-busy')).toBe('true')
    inFlight.resolve({})
    await flushPromises()

    expect(rowNamed(wrapper, 'Arena')).toBeUndefined()
    expect(wrapper.text()).toContain('4 coinciden con los filtros')
    expect(wrapper.text()).toContain('1 asignado')

    await button(wrapper, 'Deshacer').trigger('click')
    await flushPromises()
    expect(assign).toHaveBeenLastCalledWith({ productId: 'pa', variantId: null }, null)
    expect(rows(wrapper)).toHaveLength(2)
    expect(wrapper.text()).toContain('5 coinciden con los filtros')
    expect(highlighted(wrapper)[0]!.text()).toContain('Arena')
  })

  it('R3-002 — returning to a cached filter never re-lists a line assigned this session', async () => {
    // The server (and the vue-query cache) still list A for «Todas»: a stale page.
    queue.mockImplementation(async (params) => (params.categoryId === 'c1' ? page([C]) : page([A, B])))
    assign.mockResolvedValue({})
    const wrapper = await mountView()

    await scanNow(wrapper, 'CODE-A')
    await flushPromises()
    await wrapper.get('select[aria-label="Categoría"]').setValue('c1')
    await flushPromises()
    await wrapper.get('select[aria-label="Categoría"]').setValue('all')
    await flushPromises()

    expect(rowNamed(wrapper, 'Arena')).toBeUndefined()
    expect(rows(wrapper)).toHaveLength(1)
    expect(highlighted(wrapper)[0]!.text()).toContain('Collar')
    expect(wrapper.text()).toContain('1 producto sin código')

    await scanNow(wrapper, 'CODE-B')
    await flushPromises()
    expect(assign.mock.calls.filter((c) => c[0].productId === 'pa')).toHaveLength(1)
  })

  it('R3-002 — a page arriving while a scan is in flight keeps that row marked busy', async () => {
    queue.mockResolvedValue(page([A, B, C]))
    const inFlight = deferred()
    assign.mockReturnValueOnce(inFlight.promise)
    const wrapper = await mountView()

    await scanNow(wrapper, 'CODE-A')
    // A refetch of the same filter (search typed then cleared) delivers a fresh page mid-flight.
    await wrapper.get('input[aria-label="Buscar producto sin código"]').setValue('x')
    await new Promise((resolve) => setTimeout(resolve, 350))
    await wrapper.get('input[aria-label="Buscar producto sin código"]').setValue('')
    await new Promise((resolve) => setTimeout(resolve, 350))
    await flushPromises()

    expect(rowNamed(wrapper, 'Arena')!.attributes('aria-busy')).toBe('true')
    expect(highlighted(wrapper)[0]!.text()).not.toContain('Arena')
    inFlight.resolve({})
    await flushPromises()
  })

  it('R5-001 — a filter change to an uncached list hides the old rows and refuses scans until its page arrives', async () => {
    const c1Page = deferred<BarcodeQueuePage>()
    queue.mockImplementation((params) =>
      params.categoryId === 'c1' ? c1Page.promise : Promise.resolve(page([A, B], 2)),
    )
    assign.mockResolvedValue({})
    const wrapper = await mountView()
    expect(wrapper.text()).toContain('2 productos sin código')

    // No flush: the c1 page is still on its way.
    await wrapper.get('select[aria-label="Categoría"]').setValue('c1')
    expect(rows(wrapper)).toHaveLength(0)
    expect(wrapper.text()).not.toContain('2 productos sin código')
    expect(capture(wrapper).attributes('disabled')).toBeDefined()

    await scanNow(wrapper, 'CODE-OLD')
    expect(assign).not.toHaveBeenCalled()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('guardado')

    c1Page.resolve(page([C, D], 7))
    await flushPromises()
    expect(rows(wrapper)).toHaveLength(2)
    expect(highlighted(wrapper)[0]!.text()).toContain('Correa')
    expect(wrapper.text()).toContain('7 coinciden con los filtros')
    expect(capture(wrapper).attributes('disabled')).toBeUndefined()

    await scanNow(wrapper, 'CODE-C')
    await flushPromises()
    expect(assign).toHaveBeenCalledTimes(1)
    expect(assign).toHaveBeenCalledWith({ productId: 'pc', variantId: null }, 'CODE-C')
    expect(wrapper.text()).toContain('6 coinciden con los filtros')
  })

  it('Bug B — one row left: a second scan while it saves is ignored with a notice, never a second code', async () => {
    queue.mockResolvedValue(page([A], 1))
    const inFlight = deferred()
    assign.mockReturnValueOnce(inFlight.promise)
    const wrapper = await mountView()

    await scanNow(wrapper, 'CODE-1')
    await scanNow(wrapper, 'CODE-2')

    expect(wrapper.text()).toContain('Espera a que se guarde el código anterior')
    // The ignored code does not stay in the field to be glued to the next scan.
    expect((capture(wrapper).element as HTMLInputElement).value).toBe('')

    inFlight.resolve({})
    await flushPromises()

    expect(assign).toHaveBeenCalledTimes(1)
    expect(assign).toHaveBeenCalledWith({ productId: 'pa', variantId: null }, 'CODE-1')
    expect(wrapper.text()).toContain('1 asignado')
    expect(wrapper.text()).toContain('0 productos sin código')

    await button(wrapper, 'Deshacer').trigger('click')
    await flushPromises()
    expect(rows(wrapper)).toHaveLength(1)
    expect(button(wrapper, 'Deshacer').attributes('disabled')).toBeDefined()
  })
})
