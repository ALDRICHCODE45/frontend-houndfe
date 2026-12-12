/**
 * linked-products T6 (S4, S5): on a linked product, a variant created from the axes editor asks
 * «¿Agregar la variante … también en otras sucursales?» once, after it is created (stock 0 there),
 * exactly like the other new-variant path. Axis operations (add / rename / reorder / remove) never
 * create variants (handoff 68), so they never ask; adding an axis to a linked product saves as before.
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
    // /linked is read only for who works in more than one branch (risk item 3).
    memberships: [{ id: 'tenant-1' }, { id: 'norte' }],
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
const links = vi.hoisted(() => ({
  getLinked: vi.fn(),
  listBranches: vi.fn(async () => []),
  copy: vi.fn(),
  preview: vi.fn(),
  apply: vi.fn(),
  getPreference: vi.fn(),
  setPreference: vi.fn(),
}))
vi.mock('../../api/product-links.api', () => ({ productLinksApi: links }))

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
  links.getLinked.mockReset().mockResolvedValue({
    groupId: 'g1',
    branches: [
      { tenantId: 'norte', name: 'Norte', access: 'EDIT', productId: 'p-n', productName: 'Collar', archived: false, stock: null, differingFields: [], differingValues: {} },
    ],
  })
  links.getPreference.mockReset().mockResolvedValue({ applyMode: 'ASK' })
  links.setPreference.mockReset()
  links.apply.mockReset().mockResolvedValue([])
  links.preview.mockReset().mockImplementation(async (_id: string, changes: string[]) => ({
    groupId: 'g1',
    source: { values: Object.fromEntries(changes.map((key) => [key, { variantId: 'v3', name: 'Mediano / Verde', sku: null, barcode: null }])), redacted: [] },
    branches: [
      {
        tenantId: 'norte',
        name: 'Norte',
        productId: 'p-n',
        access: 'EDIT',
        token: 'v1.n',
        skipReason: null,
        fields: Object.fromEntries(changes.map((key) => [key, { kind: 'value', value: null, sameAsSource: false }])),
      },
    ],
  }))
})

afterEach(() => {
  useConfirm().cancelAll()
  root?.unmount()
  root = undefined
  queryClient.clear()
  document.body.innerHTML = ''
})

describe('linked product — variants from the axes editor', () => {
  it('a variant created with axis values asks once, after it is created, with `addVariant`', async () => {
    api.createVariant.mockResolvedValue(variant('v3', 'Mediano / Verde', [{ axis: 'Tamaño', value: 'Mediano' }, { axis: 'Color', value: 'Verde' }]))
    await mountView()
    await addVariantWith(['Mediano', 'Verde'])
    expect(api.createVariant).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => expect(links.preview).toHaveBeenCalledTimes(1))
    expect(links.preview).toHaveBeenCalledWith('product-1', ['addVariant:v3'])
    await vi.waitFor(() => expect(document.body.textContent).toContain('¿Agregar la variante Mediano / Verde también en otras sucursales?'))
    expect(byLabel('Ahora no')).toBeDefined()
    expect(byLabel('Agregar en 1 sucursal')).toBeDefined()
  })

  it('adding an axis creates no variant and never asks', async () => {
    api.addAxis.mockResolvedValue({ ...baseProduct, axes: [...axes, { id: 'a3', name: 'Material', position: 2 }], variants: axisVariants })
    await mountView()
    await addAxisFromEditor('Material')
    const form = dialog()
    const inputs = [...form.querySelectorAll<HTMLInputElement>('input')]
    for (const input of inputs) await typeInto(input, 'Piel')
    await click(byLabel('Agregar eje', form) ?? [...form.querySelectorAll<HTMLButtonElement>('button')].pop())
    await flushPromises()
    await vi.waitFor(() => expect(api.addAxis).toHaveBeenCalledTimes(1))
    expect(links.preview).not.toHaveBeenCalled()
  })
})
