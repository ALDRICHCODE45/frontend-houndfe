/**
 * Multi-axis variants in the product editor (handoff 68, odd/tasks/multi-axis-variants T1/T3):
 * free-named axes with suggestions, one column per axis, POST /products with axes + options,
 * the four axes endpoints for a saved product (the detail they answer replaces the cached
 * product), the recomposition warning, client and server duplicate checks, and the legacy
 * product without axes still editing as before.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, type Component } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import UApp from '@nuxt/ui/runtime/components/App.vue'
import ProductDetailView from '../ProductDetailView.vue'
import { useConfirm } from '@/core/shared/composables/useConfirm'
import { productQueryKeys } from '@/core/shared/constants/query-keys'

const toast = vi.hoisted(() => vi.fn())
vi.stubGlobal('useToast', () => ({ add: toast }))
vi.mock('@nuxt/ui/composables/useToast', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@nuxt/ui/composables/useToast')>()
  return { ...actual, useToast: () => ({ ...actual.useToast(), add: toast }) }
})
if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {}

const route = vi.hoisted(() => vi.fn(() => ({ params: { id: 'product-1' } as Record<string, string> })))
vi.mock('vue-router', () => ({ useRoute: route, useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    user: { id: 'user-1' },
    currentTenantId: 'tenant-1',
    userCan: (_action: string, resource: string) => resource !== 'TenantCatalogSettings',
  }),
}))

const api = vi.hoisted(() => ({
  getById: vi.fn(),
  getVariants: vi.fn(),
  create: vi.fn(),
  createVariant: vi.fn(),
  updateVariant: vi.fn(),
  addAxis: vi.fn(),
  renameAxis: vi.fn(),
  reorderAxes: vi.fn(),
  removeAxis: vi.fn(),
}))
vi.mock('../../api/product.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/product.api')>()
  return {
    ...actual,
    productApi: {
      ...actual.productApi,
      ...api,
      getCategories: vi.fn(async () => []),
      getBrands: vi.fn(async () => []),
      getGlobalPriceLists: vi.fn(async () => []),
      getLots: vi.fn(async () => []),
      getPriceLists: vi.fn(async () => []),
      getImages: vi.fn(async () => []),
    },
  }
})

const baseProduct = {
  id: 'product-1',
  name: 'Collar',
  type: 'PRODUCT',
  sku: '',
  barcode: '',
  categoryId: '',
  brandId: '',
  description: '',
  location: '',
  satKey: '',
  unit: 'UNIDAD',
  priceCents: 1000,
  quantity: 0,
  minQuantity: 0,
  useStock: true,
  useLotsAndExpirations: false,
  hasVariants: true,
  sellInPos: true,
  includeInOnlineCatalog: true,
  requiresPrescription: false,
  chargeProductTaxes: true,
  ivaRate: 'IVA_16',
  iepsRate: 'NO_APLICA',
  purchaseCostMode: 'NET',
  purchaseNetCostCents: 0,
  purchaseGrossCostCents: 0,
  status: 'active',
  createdAt: '2026-12-08T00:00:00.000Z',
  updatedAt: '2026-12-08T00:00:00.000Z',
}

function variant(id: string, name: string, options: { axis: string; value: string }[], extra = {}) {
  return {
    id,
    productId: 'product-1',
    name,
    option: options[0]?.axis ?? null,
    value: options[0]?.value ?? null,
    options,
    sku: null,
    barcode: null,
    priceCents: 0,
    quantity: 0,
    minQuantity: 0,
    purchaseNetCostCents: null,
    purchaseNetCostDecimal: null,
    variantPrices: [],
    createdAt: '2026-12-08T00:00:00.000Z',
    updatedAt: '2026-12-08T00:00:00.000Z',
    ...extra,
  }
}

const axes = [
  { id: 'a1', name: 'Tamaño', position: 0 },
  { id: 'a2', name: 'Color', position: 1 },
]
const axisVariants = [
  variant('v1', 'Chico / Azul', [{ axis: 'Tamaño', value: 'Chico' }, { axis: 'Color', value: 'Azul' }]),
  variant('v2', 'Grande / Rojo', [{ axis: 'Tamaño', value: 'Grande' }, { axis: 'Color', value: 'Rojo' }]),
]

let queryClient: QueryClient
let root: VueWrapper | undefined

async function mountView(params: Record<string, string> = { id: 'product-1' }) {
  route.mockReturnValue({ params })
  root = mount(
    defineComponent({ render: () => h(UApp, null, { default: () => h(ProductDetailView as Component) }) }),
    { attachTo: document.body, global: { plugins: [[VueQueryPlugin, { queryClient }]] } },
  )
  await flushPromises()
  await vi.waitFor(() => expect(document.querySelector('input[name="name"]')).not.toBeNull())
  await flushPromises()
  return root
}

const variantsCard = () => document.getElementById('product-variants')!
const buttons = (scope: ParentNode = document) => [...scope.querySelectorAll<HTMLButtonElement>('button')]
const byLabel = (label: string, scope: ParentNode = document) =>
  buttons(scope).find((b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label)
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')!

async function click(element: HTMLElement | undefined) {
  expect(element).toBeDefined()
  element!.click()
  await flushPromises()
}

async function typeInto(element: HTMLInputElement | null, value: string) {
  expect(element).not.toBeNull()
  element!.value = value
  element!.dispatchEvent(new Event('input', { bubbles: true }))
  await flushPromises()
}

async function addAxisFromEditor(name: string) {
  await typeInto(variantsCard().querySelector('input[aria-label="Nombre del eje nuevo"]'), name)
  await click(byLabel('Agregar eje', variantsCard()))
}

async function addVariantWith(values: string[]) {
  await click(byLabel('Agregar variante', variantsCard()))
  const form = document.getElementById('variant-modal-form')!
  for (const [index, value] of values.entries()) {
    await typeInto(form.querySelector(`input[name="axisValues.${index}"]`), value)
  }
  await click(dialog().querySelector<HTMLButtonElement>('button[type="submit"]')!)
}

async function toggleHasVariants() {
  const label = [...document.querySelectorAll('.hf-switch-row__label')].find(
    (item) => item.textContent?.trim() === 'Tiene variantes',
  )!
  await click(label.closest<HTMLElement>('[role="switch"]')!)
}

async function createProduct() {
  await root!.get('input[name="name"]').setValue('Collar')
  // Identidad saves from its bar; the other tasks (where a blocked creation sends you) from the header.
  const bar = document.querySelector('[data-testid="identity-save-bar"]')
  const scope = bar ?? document.querySelector('.product-workspace-header')!
  await click(buttons(scope).find((b) => b.textContent?.trim() === 'Crear producto'))
}

async function answerConfirm(answer: boolean) {
  const { pending, settle } = useConfirm()
  expect(pending.value).not.toBeNull()
  const options = pending.value!.options
  settle(answer)
  await flushPromises()
  return options
}

function headings() {
  return [...variantsCard().querySelectorAll('thead th')].map((th) => th.textContent?.trim() ?? '')
}

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  toast.mockReset()
  for (const fn of Object.values(api)) fn.mockReset()
  api.getById.mockResolvedValue({ ...baseProduct, axes })
  api.getVariants.mockResolvedValue(axisVariants)
  api.create.mockResolvedValue({ id: 'new-1', _raw: {} })
  api.createVariant.mockResolvedValue(axisVariants[0])
  api.updateVariant.mockResolvedValue(axisVariants[0])
})

afterEach(() => {
  useConfirm().cancelAll()
  root?.unmount()
  root = undefined
  queryClient.clear()
  document.body.innerHTML = ''
})

describe('new product — axes + options in POST /products', () => {
  it('sends free-named axes in order and one option per axis per variant, with no name/option/value', async () => {
    await mountView({})
    await toggleHasVariants()
    await click(byLabel('Tamaño', variantsCard().querySelector('[data-testid="axis-suggestions"]')!))
    await addAxisFromEditor('Sabor')
    expect(headings()).toEqual(expect.arrayContaining(['Tamaño', 'Sabor']))

    await addVariantWith(['Chico', 'Pollo'])
    await addVariantWith(['Grande', 'Res'])
    expect(variantsCard().textContent).toContain('Chico / Pollo')

    await createProduct()
    expect(api.create).toHaveBeenCalledTimes(1)
    const payload = api.create.mock.calls[0]![0]
    expect(payload.axes).toEqual([{ name: 'Tamaño' }, { name: 'Sabor' }])
    expect(payload.variants).toHaveLength(2)
    expect(payload.variants[0].options).toEqual([
      { axis: 'Tamaño', value: 'Chico' },
      { axis: 'Sabor', value: 'Pollo' },
    ])
    for (const inline of payload.variants) {
      expect(inline).not.toHaveProperty('option')
      expect(inline).not.toHaveProperty('value')
      expect(inline).not.toHaveProperty('name')
    }
  })

  it('a value missing in a cell blocks the creation with «Falta el valor de {eje}» until filled', async () => {
    await mountView({})
    await toggleHasVariants()
    await addAxisFromEditor('Tamaño')
    await addVariantWith(['Chico'])
    await addAxisFromEditor('Color')
    const cell = variantsCard().querySelector<HTMLInputElement>('input[aria-label="Color de Chico"]')!
    // UX audit 5.5: pending and neutral until the user tries to create.
    expect(cell.getAttribute('aria-invalid')).toBeNull()
    expect(variantsCard().textContent).toContain('Escribe el Color de cada variante.')

    await createProduct()
    expect(api.create).not.toHaveBeenCalled()
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ description: 'Falta el valor de Color' }))
    expect(variantsCard().querySelector('input[aria-label="Color de Chico"]')!.getAttribute('aria-invalid')).toBe('true')

    await typeInto(cell, 'Azul')
    await createProduct()
    expect(api.create).toHaveBeenCalledTimes(1)
    expect(api.create.mock.calls[0]![0].variants[0].options).toEqual([
      { axis: 'Tamaño', value: 'Chico' },
      { axis: 'Color', value: 'Azul' },
    ])
  })

  it('a repeated combination (case and accents ignored) is not added', async () => {
    await mountView({})
    await toggleHasVariants()
    await addAxisFromEditor('Tamaño')
    await addAxisFromEditor('Sabor')
    await addVariantWith(['Chico', 'Pollo'])
    await addVariantWith(['chico', 'PÓLLO'])
    expect(document.getElementById('variant-modal-form')!.textContent).toContain(
      'Ya existe una variante con esa combinación',
    )
    expect(variantsCard().querySelectorAll('tbody tr')).toHaveLength(1)
  })
})

describe('saved product — axes endpoints', () => {
  it('shows a column per axis and the composed name', async () => {
    await mountView()
    expect(headings()).toEqual(expect.arrayContaining(['Tamaño', 'Color']))
    expect(variantsCard().textContent).toContain('Chico / Azul')
    expect(variantsCard().textContent).not.toContain('Tamaño: Chico')
  })

  it('first axis of a names-only product: prefills each name, sends a value per variant and replaces the cache with the answer', async () => {
    api.getById.mockResolvedValue({ ...baseProduct, axes: [] })
    api.getVariants.mockResolvedValue([variant('v1', '1 kg', []), variant('v2', '2 kg', [])])
    const answer = {
      ...baseProduct,
      axes: [{ id: 'a9', name: 'Peso', position: 0 }],
      variants: [
        variant('v1', '1 kg', [{ axis: 'Peso', value: '1 kg' }]),
        variant('v2', '2 kg', [{ axis: 'Peso', value: '2 kg' }]),
      ],
    }
    api.addAxis.mockResolvedValue(answer)
    await mountView()

    await addAxisFromEditor('Peso')
    expect(dialog().querySelector<HTMLInputElement>('input[aria-label="Peso de 1 kg"]')!.value).toBe('1 kg')
    expect(dialog().querySelector<HTMLInputElement>('input[aria-label="Peso de 2 kg"]')!.value).toBe('2 kg')
    await click(byLabel('Agregar eje', dialog()))

    expect(api.addAxis).toHaveBeenCalledWith('product-1', {
      name: 'Peso',
      values: [
        { variantId: 'v1', value: '1 kg' },
        { variantId: 'v2', value: '2 kg' },
      ],
    })
    const cachedDetail = queryClient.getQueryData<{ axes: unknown[] }>(productQueryKeys.detail('tenant-1', 'product-1'))
    expect(cachedDetail?.axes).toEqual(answer.axes)
    expect(queryClient.getQueryData(productQueryKeys.variants('tenant-1', 'product-1'))).toEqual(answer.variants)
    expect(api.getVariants).toHaveBeenCalledTimes(1)
    expect(headings()).toContain('Peso')
  })

  it('a product with variants enabled but none yet adds the axis without values', async () => {
    api.getVariants.mockResolvedValue([])
    api.getById.mockResolvedValue({ ...baseProduct, axes: [] })
    api.addAxis.mockResolvedValue({ ...baseProduct, axes: [{ id: 'a1', name: 'Tamaño', position: 0 }], variants: [] })
    await mountView()
    await addAxisFromEditor('Tamaño')
    expect(api.addAxis).toHaveBeenCalledWith('product-1', { name: 'Tamaño' })
  })

  it('rename asks first (saved sales keep their text), then PATCHes and replaces the product', async () => {
    api.renameAxis.mockResolvedValue({
      ...baseProduct,
      axes: [{ id: 'a1', name: 'Talla', position: 0 }, axes[1]],
      variants: axisVariants,
    })
    await mountView()
    await click(byLabel('Renombrar Tamaño', variantsCard()))
    await typeInto(variantsCard().querySelector('input[aria-label="Nuevo nombre de Tamaño"]'), 'Talla')
    await click(byLabel('Guardar nombre', variantsCard()))

    const asked = await answerConfirm(true)
    expect(asked.description).toContain('conservan su texto')
    expect(api.renameAxis).toHaveBeenCalledWith('product-1', 'a1', { name: 'Talla' })
    expect(headings()).toContain('Talla')
  })

  // UX audit 5.4 and 5.7: a move asks at once (no «Guardar orden» bar), with the first real variant as
  // the example and the 44px dialog footer.
  it('reorder by moving warns at once that names are recomposed, with a real variant, then PUTs every axis id', async () => {
    api.reorderAxes.mockResolvedValue({ ...baseProduct, axes: [{ ...axes[1], position: 0 }, { ...axes[0], position: 1 }], variants: axisVariants })
    await mountView()
    await click(byLabel('Subir Color', variantsCard()))

    const asked = await answerConfirm(true)
    expect(asked.description).toContain('se vuelven a armar')
    expect(asked.description).toContain('«Chico / Azul» pasa a «Azul / Chico»')
    expect(asked.description).toContain('conservan')
    expect(asked.dialogClass).toBe('hf-dialog')
    expect(api.reorderAxes).toHaveBeenCalledWith('product-1', { axisIds: ['a2', 'a1'] })
  })

  it('cancelling the warning sends nothing', async () => {
    await mountView()
    await click(byLabel('Quitar Color', variantsCard()))
    await answerConfirm(false)
    expect(api.removeAxis).not.toHaveBeenCalled()
  })

  it('remove: a 409 shows the backend message that names the clash', async () => {
    const message = 'La combinación "Chico" quedaría repetida en las variantes "Chico / Azul", "chico / Rojo"'
    api.removeAxis.mockRejectedValue({
      response: { status: 409, data: { statusCode: 409, error: 'VARIANT_COMBINATION_DUPLICATE', message } },
    })
    await mountView()
    await click(byLabel('Quitar Color', variantsCard()))
    const asked = await answerConfirm(true)
    expect(asked.description).toContain('se vuelven a armar')
    expect(api.removeAxis).toHaveBeenCalledWith('product-1', 'a2')
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ description: message, color: 'error' }))
    expect(variantsCard().textContent).toContain(message)
  })

  it('a duplicate axis name from the server reads with the handoff copy', async () => {
    api.addAxis.mockRejectedValue({
      response: { status: 400, data: { statusCode: 400, error: 'PRODUCT_AXIS_DUPLICATE', message: 'dup' } },
    })
    api.getVariants.mockResolvedValue([])
    await mountView()
    await addAxisFromEditor('Material')
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ description: 'Ese eje ya existe en el producto' }))
  })
})

describe('saved product — variants with axes', () => {
  it('a new variant asks one value per axis and POSTs options', async () => {
    await mountView()
    await addVariantWith(['Mediano', 'Verde'])
    expect(api.createVariant).toHaveBeenCalledTimes(1)
    const [productId, body] = api.createVariant.mock.calls[0]!
    expect(productId).toBe('product-1')
    expect(body.options).toEqual([
      { axis: 'Tamaño', value: 'Mediano' },
      { axis: 'Color', value: 'Verde' },
    ])
    expect(body).not.toHaveProperty('option')
    expect(body).not.toHaveProperty('value')
  })

  it('a value is required per axis', async () => {
    await mountView()
    await addVariantWith(['Mediano', ''])
    expect(api.createVariant).not.toHaveBeenCalled()
    expect(document.getElementById('variant-modal-form')!.textContent).toContain('Falta el valor de Color')
  })

  it('an existing combination is caught before sending; the server 409 reads with the handoff copy', async () => {
    await mountView()
    await addVariantWith(['chico', 'AZUL'])
    expect(api.createVariant).not.toHaveBeenCalled()
    expect(document.getElementById('variant-modal-form')!.textContent).toContain(
      'Ya existe una variante con esa combinación',
    )

    api.createVariant.mockRejectedValue({
      response: { status: 409, data: { statusCode: 409, error: 'VARIANT_COMBINATION_DUPLICATE', message: 'dup' } },
    })
    const form = document.getElementById('variant-modal-form')!
    await typeInto(form.querySelector('input[name="axisValues.0"]'), 'Mediano')
    await click(dialog().querySelector<HTMLButtonElement>('button[type="submit"]')!)
    expect(api.createVariant).toHaveBeenCalledTimes(1)
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ description: 'Ya existe una variante con esa combinación' }),
    )
  })
})

describe('legacy product without axes', () => {
  it('a single-axis variant (no `axes` in the detail) still edits with Opción/Valor and saves option/value', async () => {
    const { axes: _omit, ...legacyProduct } = { ...baseProduct, axes: undefined }
    api.getById.mockResolvedValue(legacyProduct)
    const legacy = { ...variant('v1', 'Grande', []), option: 'Tamaño', value: 'Grande' }
    delete (legacy as { options?: unknown }).options
    api.getVariants.mockResolvedValue([legacy])
    await mountView()

    expect(variantsCard().textContent).toContain('Tamaño: Grande')
    expect(variantsCard().querySelectorAll('[data-area="axis"]')).toHaveLength(0)

    await click(variantsCard().querySelector<HTMLElement>('button[aria-haspopup="menu"]')!)
    await new Promise((resolve) => setTimeout(resolve, 50))
    await click([...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((item) => item.textContent?.includes('Editar')))

    const form = document.getElementById('variant-modal-form')!
    expect(form.querySelector<HTMLSelectElement>('select[name="option"]')!.value).toBe('Tamaño')
    await typeInto(form.querySelector('input[name="value"]'), 'Mediano')
    await click(dialog().querySelector<HTMLButtonElement>('button[type="submit"]')!)

    expect(api.updateVariant).toHaveBeenCalledTimes(1)
    const [, variantId, body] = api.updateVariant.mock.calls[0]!
    expect(variantId).toBe('v1')
    expect(body).toMatchObject({ option: 'Tamaño', value: 'Mediano' })
    expect(body).not.toHaveProperty('options')
  })
})

// ── Live L5 / verify L6 corrections ──

function hasVariantsSwitch() {
  const label = [...document.querySelectorAll('.hf-switch-row__label')].find(
    (item) => item.textContent?.trim() === 'Tiene variantes',
  )!
  return label.closest<HTMLElement>('[role="switch"]')!
}

describe('new product — axes reachable where variants are added (L5, D2)', () => {
  it('shows «Agregar eje» and the suggestion chips in Variantes without touching the switch, and creates with axes + options', async () => {
    await mountView({})
    expect(hasVariantsSwitch().getAttribute('aria-checked')).toBe('false')
    expect(byLabel('Agregar eje', variantsCard())).toBeDefined()
    const chips = variantsCard().querySelector('[data-testid="axis-suggestions"]')!
    expect(buttons(chips).map((chip) => chip.textContent?.trim())).toEqual(['Tamaño', 'Color', 'Material', 'Estilo'])

    await click(byLabel('Tamaño', chips))
    await addAxisFromEditor('Color')
    // Adding an axis turns variants on, as the switch does.
    expect(hasVariantsSwitch().getAttribute('aria-checked')).toBe('true')

    await addVariantWith(['Chico', 'Azul'])
    await addVariantWith(['Grande', 'Rojo'])
    await createProduct()

    expect(api.create).toHaveBeenCalledTimes(1)
    const payload = api.create.mock.calls[0]![0]
    expect(payload.hasVariants).toBe(true)
    expect(payload.axes).toEqual([{ name: 'Tamaño' }, { name: 'Color' }])
    expect(payload.variants.map((inline: { options: unknown }) => inline.options)).toEqual([
      [{ axis: 'Tamaño', value: 'Chico' }, { axis: 'Color', value: 'Azul' }],
      [{ axis: 'Tamaño', value: 'Grande' }, { axis: 'Color', value: 'Rojo' }],
    ])
  })

  it('turning variants on from «Agregar eje» keeps the stock-zeroing question; cancelling adds nothing', async () => {
    await mountView({})
    // The field name sits on UInputNumber's hidden input; the visible spinbutton is its sibling.
    const quantity = document
      .querySelector('#product-detail-form input[name="quantity"]')
      ?.parentElement?.querySelector<HTMLInputElement>('input[role="spinbutton"]') ?? null
    expect(quantity).not.toBeNull()
    // UInputNumber commits the typed text on Enter/blur.
    await typeInto(quantity, '5')
    quantity!.dispatchEvent(new Event('blur', { bubbles: true }))
    await flushPromises()
    expect(quantity!.value).toBe('5')

    await addAxisFromEditor('Tamaño')
    const asked = await answerConfirm(false)
    expect(asked.description).toBe('El stock actual pasa a 0.')
    expect(variantsCard().querySelectorAll('[data-testid="axis-row"]')).toHaveLength(0)
    expect(hasVariantsSwitch().getAttribute('aria-checked')).toBe('false')

    await addAxisFromEditor('Tamaño')
    await answerConfirm(true)
    expect(variantsCard().querySelectorAll('[data-testid="axis-row"]')).toHaveLength(1)
    expect(hasVariantsSwitch().getAttribute('aria-checked')).toBe('true')
  })

  it('«Agregar variante» on a new product turns variants on too, so the variant reaches the POST', async () => {
    await mountView({})
    await click(byLabel('Agregar variante', variantsCard()))
    expect(hasVariantsSwitch().getAttribute('aria-checked')).toBe('true')
  })
})

describe('new product — removing the last axis (D1)', () => {
  it('each pending variant falls back to its composed name, and the POST sends a valid name', async () => {
    await mountView({})
    await addAxisFromEditor('Tamaño')
    await addVariantWith(['Chico'])
    await addVariantWith(['Grande'])
    await click(byLabel('Quitar Tamaño', variantsCard()))
    expect(variantsCard().querySelectorAll('[data-testid="axis-row"]')).toHaveLength(0)

    await createProduct()
    expect(api.create).toHaveBeenCalledTimes(1)
    const payload = api.create.mock.calls[0]![0]
    expect(payload).not.toHaveProperty('axes')
    expect(payload.variants.map((inline: { name?: string }) => inline.name)).toEqual(['Chico', 'Grande'])
    for (const inline of payload.variants) expect(inline).not.toHaveProperty('options')
  })
})

describe('saved product — adding an axis waits for the variants (D3)', () => {
  it('while the variants load, «Agregar eje» is disabled with the reason', async () => {
    api.getById.mockResolvedValue({ ...baseProduct, axes: [] })
    api.getVariants.mockReturnValue(new Promise(() => {}))
    await mountView()
    expect(byLabel('Agregar eje', variantsCard())!.disabled).toBe(true)
    expect(variantsCard().textContent).toContain('Espera a que carguen las variantes para agregar un eje.')
  })

  it('when the variants failed to load, «Agregar eje» stays disabled and nothing is sent', async () => {
    api.getById.mockResolvedValue({ ...baseProduct, axes: [] })
    api.getVariants.mockRejectedValue(new Error('offline'))
    await mountView()
    expect(byLabel('Agregar eje', variantsCard())!.disabled).toBe(true)
    expect(variantsCard().textContent).toContain('No se pudieron cargar las variantes')
    await typeInto(variantsCard().querySelector('input[aria-label="Nombre del eje nuevo"]'), 'Peso')
    variantsCard()
      .querySelector('input[aria-label="Nombre del eje nuevo"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await flushPromises()
    expect(api.addAxis).not.toHaveBeenCalled()
  })
})
