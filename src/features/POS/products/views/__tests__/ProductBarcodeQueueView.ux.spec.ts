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

describe('ProductBarcodeQueueView — UX audit 2026-12-09 (section 1)', () => {
  beforeEach(() => {
    queue.mockReset()
    assign.mockReset()
    wrappers = []
  })

  afterEach(() => {
    for (const w of wrappers) w.unmount()
  })

  it('1.1 — the capture field has the focus once the queue is loaded', async () => {
    queue.mockResolvedValue(page([line('p1', { name: 'Arena' })]))
    const wrapper = await mountView()
    await flushPromises()

    expect(document.activeElement).toBe(capture(wrapper).element)
  })

  it('1.8 — the count reads «N productos sin código», singular for one', async () => {
    queue.mockResolvedValue(page([line('p1'), line('p2')], 132))
    const wrapper = await mountView()
    expect(wrapper.get('[data-testid="barcode-queue-progress"]').text()).toContain('132 productos sin código')

    queue.mockResolvedValue(page([line('p1')], 1))
    const one = await mountView()
    expect(one.get('[data-testid="barcode-queue-progress"]').text()).toContain('1 producto sin código')
  })

  it('1.2 — with an active search the count says what matches and the overall total', async () => {
    queue.mockImplementation((params) =>
      Promise.resolve(params.search ? page([], 0) : page([line('p1'), line('p2')], 132)),
    )
    const wrapper = await mountView()

    await wrapper.get('input[aria-label="Buscar producto sin código"]').setValue('zzzqqq')
    await new Promise((resolve) => setTimeout(resolve, 350))
    await flushPromises()

    const progress = wrapper.get('[data-testid="barcode-queue-progress"]').text()
    expect(progress).toContain('0 coinciden con los filtros')
    expect(progress).toContain('faltan 132 en total')
    expect(progress).not.toContain('Faltan 0')
  })

  it('1.3 — a truncated list says how many it shows of the total', async () => {
    queue.mockResolvedValue(page([line('p1'), line('p2')], 132))
    const wrapper = await mountView()

    expect(wrapper.text()).toContain('Mostrando 2 de 132')
  })

  it('1.4 — a disabled capture explains why', async () => {
    queue.mockImplementation((params) =>
      Promise.resolve(params.search ? page([], 0) : page([line('p1')], 1)),
    )
    const wrapper = await mountView()
    await wrapper.get('input[aria-label="Buscar producto sin código"]').setValue('zzz')
    await new Promise((resolve) => setTimeout(resolve, 350))
    await flushPromises()

    expect(capture(wrapper).attributes('disabled')).toBeDefined()
    expect(wrapper.get('[data-testid="barcode-capture-feedback"]').text()).toContain(
      'No hay producto resaltado: limpia la búsqueda',
    )
  })

  it('1.5 — the feedback lives under the field: error marks the field invalid, «Saltar» clears it', async () => {
    queue.mockResolvedValue(page([line('p1', { name: 'Arena' }), line('p2', { name: 'Collar' })]))
    assign.mockRejectedValueOnce(apiError(400, { code: 'BARCODE_INVALID', reason: 'CHECKSUM' }))
    const wrapper = await mountView()

    await scan(wrapper, '7501')
    const feedback = wrapper.get('[data-testid="barcode-capture-feedback"]')
    expect(feedback.attributes('data-tone')).toBe('danger')
    expect(feedback.text()).toContain('el último dígito no coincide')
    expect(capture(wrapper).attributes('aria-invalid')).toBe('true')

    await button(wrapper, 'Saltar').trigger('click')
    expect(wrapper.get('[data-testid="barcode-capture-feedback"]').text()).toBe('')
    expect(capture(wrapper).attributes('aria-invalid')).toBeUndefined()
  })

  it('1.5 — a saved code shows the success tone and is cleared when another row is chosen', async () => {
    queue.mockResolvedValue(page([line('p1', { name: 'Arena' }), line('p2', { name: 'Collar' }), line('p3', { name: 'Correa' })]))
    assign.mockResolvedValue({})
    const wrapper = await mountView()

    await scan(wrapper, 'A1')
    const feedback = wrapper.get('[data-testid="barcode-capture-feedback"]')
    expect(feedback.attributes('data-tone')).toBe('success')
    expect(feedback.text()).toContain('Código «A1» guardado en «Arena».')

    await rows(wrapper)[1]!.trigger('click')
    expect(wrapper.get('[data-testid="barcode-capture-feedback"]').text()).toBe('')
  })

  it('1.8 — the duplicate message ends with a period', async () => {
    queue.mockResolvedValue(page([line('p1', { name: 'Arena' })]))
    assign.mockRejectedValue(
      apiError(409, { code: 'BARCODE_IN_USE', owner: { productId: 'p9', variantId: null, name: 'Domo', variantName: null } }),
    )
    const wrapper = await mountView()
    await scan(wrapper, '7501')

    expect(wrapper.get('[role="alert"]').text()).toContain('Este código ya es de «Domo».')
  })

  // Recheck N9: the shell body pads 16px (24px from sm); a sticky top of 0 left that gap above the
  // field with rows showing through. The offset cancels the padding, and below sm the two actions are
  // 44px icon buttons on the field's row (their names stay for screen readers).
  it('N9 — the capture block sticks flush to the scroll edge and keeps a compact phone row', async () => {
    queue.mockResolvedValue(page([line('p1'), line('p2')]))
    const wrapper = await mountView()
    const block = wrapper.get('[data-testid="barcode-capture-block"]')
    expect(block.classes()).toEqual(expect.arrayContaining(['sticky', '-top-4', 'sm:-top-6']))
    expect(button(wrapper, 'Saltar').find('.max-sm\\:sr-only').exists()).toBe(true)
  })
})

