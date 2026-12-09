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

async function scan(wrapper: VueWrapper, code: string) {
  await capture(wrapper).setValue(code)
  await capture(wrapper).trigger('keydown', { key: 'Enter' })
  await flushPromises()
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

describe('ProductBarcodeQueueView — quick load mode (barcode-assignment T3)', () => {
  beforeEach(() => {
    queue.mockReset()
    assign.mockReset()
    wrappers = []
  })

  afterEach(() => {
    for (const w of wrappers) w.unmount()
  })

  it('S3 — lists the lines without a code with photo, name, variant and SKU; the first is highlighted', async () => {
    queue.mockResolvedValue(
      page([
        line('p1', { variantId: 'v1', name: 'Arena', variantName: 'Chico', imageUrl: 'arena.jpg' }),
        line('p2', { name: 'Collar Gato', sku: 'COL-1' }),
      ]),
    )
    const wrapper = await mountView()

    expect(queue).toHaveBeenCalledWith(expect.objectContaining({ page: 1, search: '', categoryId: null }))
    expect(rows(wrapper)).toHaveLength(2)
    expect(rows(wrapper)[0]!.text()).toContain('Arena')
    expect(rows(wrapper)[0]!.text()).toContain('Chico')
    expect(rows(wrapper)[0]!.find('img').attributes('src')).toBe('arena.jpg')
    expect(rows(wrapper)[1]!.text()).toContain('COL-1')
    expect(highlighted(wrapper)).toHaveLength(1)
    expect(highlighted(wrapper)[0]!.text()).toContain('Arena')
    expect(wrapper.text()).toContain('2 productos sin código')
  })

  it('S3 — a scan assigns the code to the highlighted row, removes it and highlights the next', async () => {
    queue.mockResolvedValue(page([line('p1', { variantId: 'v1', name: 'Arena' }), line('p2', { name: 'Collar' })], 10))
    assign.mockResolvedValue({})
    const wrapper = await mountView()

    await scan(wrapper, ' 7501000000012 ')

    expect(assign).toHaveBeenCalledWith({ productId: 'p1', variantId: 'v1' }, '7501000000012')
    expect(rows(wrapper)).toHaveLength(1)
    expect(highlighted(wrapper)[0]!.text()).toContain('Collar')
    expect((capture(wrapper).element as HTMLInputElement).value).toBe('')
    expect(wrapper.text()).toContain('9 productos sin código')
    expect(wrapper.text()).toContain('1 asignado')
  })

  it('S3 — «Saltar» moves the highlight to the next row without assigning', async () => {
    queue.mockResolvedValue(page([line('p1', { name: 'Arena' }), line('p2', { name: 'Collar' })]))
    assign.mockResolvedValue({})
    const wrapper = await mountView()

    await button(wrapper, 'Saltar').trigger('click')
    expect(highlighted(wrapper)[0]!.text()).toContain('Collar')
    expect(assign).not.toHaveBeenCalled()

    await scan(wrapper, 'COL-CODE')
    expect(assign).toHaveBeenCalledWith({ productId: 'p2', variantId: null }, 'COL-CODE')
    expect(rows(wrapper)).toHaveLength(1)
    expect(rows(wrapper)[0]!.text()).toContain('Arena')
  })

  it('S3 — clicking a row highlights it for the next scan', async () => {
    queue.mockResolvedValue(page([line('p1', { name: 'Arena' }), line('p2', { name: 'Collar' })]))
    assign.mockResolvedValue({})
    const wrapper = await mountView()

    await rows(wrapper)[1]!.trigger('click')
    await scan(wrapper, 'X1')

    expect(assign).toHaveBeenCalledWith({ productId: 'p2', variantId: null }, 'X1')
  })

  it('S3 — «Deshacer» removes the last code (PATCH null) and brings the row back highlighted', async () => {
    queue.mockResolvedValue(page([line('p1', { variantId: 'v1', name: 'Arena' }), line('p2', { name: 'Collar' })]))
    assign.mockResolvedValue({})
    const wrapper = await mountView()

    expect(button(wrapper, 'Deshacer').attributes('disabled')).toBeDefined()
    await scan(wrapper, 'ARENA-1')
    await button(wrapper, 'Deshacer').trigger('click')
    await flushPromises()

    expect(assign).toHaveBeenLastCalledWith({ productId: 'p1', variantId: 'v1' }, null)
    expect(rows(wrapper)).toHaveLength(2)
    expect(highlighted(wrapper)[0]!.text()).toContain('Arena')
    expect(wrapper.text()).toContain('2 productos sin código')
  })

  it('S3 — 409 BARCODE_IN_USE names the owner; the row stays highlighted and nothing changes', async () => {
    queue.mockResolvedValue(page([line('p1', { name: 'Arena' }), line('p2', { name: 'Collar' })]))
    assign.mockRejectedValue(
      apiError(409, { code: 'BARCODE_IN_USE', owner: { productId: 'p9', variantId: null, name: 'Croquetas Perro', variantName: null } }),
    )
    const wrapper = await mountView()

    await scan(wrapper, '7501')

    expect(wrapper.get('[role="alert"]').text()).toContain('Este código ya es de «Croquetas Perro»')
    expect(rows(wrapper)).toHaveLength(2)
    expect(highlighted(wrapper)[0]!.text()).toContain('Arena')
    expect(wrapper.text()).toContain('2 productos sin código')
  })

  it('S3 — 409 with owner null gives the generic message', async () => {
    queue.mockResolvedValue(page([line('p1', { name: 'Arena' })]))
    assign.mockRejectedValue(apiError(409, { code: 'BARCODE_IN_USE', owner: null }))
    const wrapper = await mountView()

    await scan(wrapper, '7501')

    expect(wrapper.get('[role="alert"]').text()).toContain(
      'Este código ya es de otro producto. Intenta de nuevo en un momento.',
    )
    expect(rows(wrapper)).toHaveLength(1)
  })

  it('S3 — a format error is explained and the row stays', async () => {
    queue.mockResolvedValue(page([line('p1', { name: 'Arena' })]))
    assign.mockRejectedValue(apiError(400, { code: 'BARCODE_INVALID', reason: 'NON_ASCII' }))
    const wrapper = await mountView()

    await scan(wrapper, 'CAÑA')

    expect(wrapper.get('[role="alert"]').text()).toContain(
      'El código solo puede llevar letras sin acento, números y signos (sin ñ ni acentos).',
    )
    expect(rows(wrapper)).toHaveLength(1)
  })

  it('S3 — empty state when no product is missing a code', async () => {
    queue.mockResolvedValue(page([]))
    const wrapper = await mountView()

    expect(rows(wrapper)).toHaveLength(0)
    expect(wrapper.text()).toContain('Todos los productos tienen código de barras')
  })

  it('S3 — search and category filter go to the queue request', async () => {
    queue.mockResolvedValue(page([line('p1')]))
    const wrapper = await mountView()

    await wrapper.get('input[aria-label="Buscar producto sin código"]').setValue('arena')
    await new Promise((resolve) => setTimeout(resolve, 350))
    await flushPromises()
    expect(queue).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'arena', categoryId: null }))

    await wrapper.get('select[aria-label="Categoría"]').setValue('c1')
    await flushPromises()
    expect(queue).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'arena', categoryId: 'c1' }))
  })

  it('S3 — after the last loaded row is assigned it asks the server for the rest', async () => {
    queue.mockResolvedValueOnce(page([line('p1', { name: 'Arena' })], 3))
    queue.mockResolvedValueOnce(page([line('p2', { name: 'Collar' }), line('p3', { name: 'Correa' })], 2))
    assign.mockResolvedValue({})
    const wrapper = await mountView()

    await scan(wrapper, 'A1')
    await flushPromises()

    expect(queue).toHaveBeenCalledTimes(2)
    expect(rows(wrapper)).toHaveLength(2)
    expect(highlighted(wrapper)[0]!.text()).toContain('Collar')
  })
})
