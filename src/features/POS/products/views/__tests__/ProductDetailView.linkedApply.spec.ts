/**
 * linked-products T4 (S4; handoff 75 §5, §7): «Guardar» on a linked product previews first, asks
 * «¿Aplicar también en otras sucursales?», then saves here and only then applies; ✕ saves nothing;
 * a product that is not linked saves exactly as before; «Varía por sucursal» says the value there.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, type Component } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import UApp from '@nuxt/ui/runtime/components/App.vue'
import ProductDetailView from '../ProductDetailView.vue'
import { useConfirm } from '@/core/shared/composables/useConfirm'

vi.stubGlobal('useToast', () => ({ add: vi.fn() }))
if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {}

const route = vi.hoisted(() => vi.fn(() => ({ params: { id: 'prod-1' } as Record<string, string>, query: {} as Record<string, string> })))
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }))
vi.mock('vue-router', () => ({ useRoute: route, useRouter: () => router }))

const store = vi.hoisted(() => ({
  user: { id: 'user-1' },
  currentTenantId: 'centro',
  currentTenant: { id: 'centro', name: 'Sucursal Centro', slug: 'centro' },
  memberships: [
    { id: 'centro', name: 'Sucursal Centro', slug: 'centro' },
    { id: 'norte', name: 'Sucursal Norte', slug: 'norte' },
  ],
  permissionCodes: ['read:ProductCost'],
  switchTenant: vi.fn(),
  userCan: (_action: string, resource: string) => resource !== 'TenantCatalogSettings',
}))
vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => store }))

const calls: string[] = []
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

const update = vi.hoisted(() => vi.fn())
const product = {
  id: 'prod-1',
  name: 'Croquetas',
  type: 'PRODUCT',
  sku: 'CRO-1',
  barcode: '',
  categoryId: '',
  brandId: '',
  description: '',
  location: '',
  satKey: '',
  unit: 'UNIDAD',
  priceCents: 1000,
  quantity: 0,
  minQuantity: 2,
  useStock: true,
  useLotsAndExpirations: false,
  hasVariants: false,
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
  createdAt: '2026-04-23T00:00:00.000Z',
  updatedAt: '2026-04-23T00:00:00.000Z',
}

vi.mock('../../api/product.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/product.api')>()
  return {
    ...actual,
    productApi: {
      ...actual.productApi,
      getById: vi.fn(async () => product),
      update,
      getCategories: vi.fn(async () => []),
      getVariants: vi.fn(async () => []),
      getBrands: vi.fn(async () => []),
      getGlobalPriceLists: vi.fn(async () => []),
      getLots: vi.fn(async () => []),
      getPriceLists: vi.fn(async () => []),
      getImages: vi.fn(async () => []),
    },
  }
})

const linkedNorte = {
  groupId: 'g1',
  branches: [
    {
      tenantId: 'norte',
      name: 'Sucursal Norte',
      access: 'EDIT',
      productId: 'p-norte',
      productName: 'Croquetas',
      archived: false,
      stock: null,
      differingFields: ['sku'],
      differingValues: { sku: 'CRO-NORTE' },
    },
  ],
}

let queryClient: QueryClient
let root: VueWrapper | undefined

async function mountView() {
  root = mount(
    defineComponent({ render: () => h(UApp, null, { default: () => h(ProductDetailView as Component) }) }),
    { attachTo: document.body, global: { plugins: [[VueQueryPlugin, { queryClient }]] } },
  )
  await flushPromises()
  await vi.waitFor(() => expect(document.querySelector('input[name="name"]')).not.toBeNull())
  await flushPromises()
}

async function renameAndSave() {
  await root!.get('input[name="name"]').setValue('Croquetas premium')
  await flushPromises()
  ;(document.getElementById('product-detail-form') as HTMLFormElement).requestSubmit()
  await flushPromises()
}

const button = (text: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((el) => el.textContent?.trim() === text)

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } })
  calls.length = 0
  links.getLinked.mockReset().mockResolvedValue(linkedNorte)
  links.getPreference.mockReset().mockResolvedValue({ applyMode: 'ASK' })
  links.setPreference.mockReset().mockImplementation(async (applyMode: string) => ({ applyMode }))
  links.preview.mockReset().mockImplementation(async () => {
    calls.push('preview')
    return {
      groupId: 'g1',
      source: { values: { name: 'Croquetas' }, redacted: [] },
      branches: [
        {
          tenantId: 'norte',
          name: 'Sucursal Norte',
          productId: 'p-norte',
          access: 'EDIT',
          token: 'v1.n',
          skipReason: null,
          fields: { name: { kind: 'value', value: 'Croquetas', sameAsSource: true } },
        },
      ],
    }
  })
  links.apply.mockReset().mockImplementation(async () => {
    calls.push('apply')
    return [{ tenantId: 'norte', status: 'APPLIED', applied: ['name'], excluded: [], warnings: [] }]
  })
  update.mockReset().mockImplementation(async () => {
    calls.push('save')
    return product
  })
})

afterEach(() => {
  useConfirm().cancelAll()
  root?.unmount()
  root = undefined
  queryClient.clear()
  document.body.innerHTML = ''
})

describe('ProductDetailView · «¿Aplicar también en…?»', () => {
  it('previews before saving, then saves here and applies to the chosen branch', async () => {
    await mountView()
    await renameAndSave()
    await vi.waitFor(() => expect(document.body.textContent).toContain('¿Aplicar también en otras sucursales?'))
    expect(links.preview).toHaveBeenCalledWith('prod-1', ['name'])
    expect(update).not.toHaveBeenCalled()
    button('Guardar y aplicar en 1 sucursal')!.click()
    await vi.waitFor(() => expect(links.apply).toHaveBeenCalled())
    expect(calls).toEqual(['preview', 'save', 'apply'])
    expect(links.apply).toHaveBeenCalledWith('prod-1', { changes: ['name'], targets: [{ tenantId: 'norte', token: 'v1.n' }] })
    await vi.waitFor(() => expect(document.body.textContent).toContain('Resultado en tus sucursales'))
  })

  it('closing the dialog saves nothing', async () => {
    await mountView()
    await renameAndSave()
    await vi.waitFor(() => expect(document.body.textContent).toContain('¿Aplicar también en otras sucursales?'))
    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()
    await vi.waitFor(() => expect(document.body.textContent).not.toContain('¿Aplicar también en otras sucursales?'))
    expect(update).not.toHaveBeenCalled()
    expect(links.apply).not.toHaveBeenCalled()
  })

  it('a product that is not linked saves exactly as before', async () => {
    links.getLinked.mockResolvedValue({ groupId: null, branches: [] })
    await mountView()
    await renameAndSave()
    await vi.waitFor(() => expect(update).toHaveBeenCalledTimes(1))
    expect(update.mock.calls[0]![0]).toBe('prod-1')
    expect(update.mock.calls[0]![1]).toMatchObject({ name: 'Croquetas premium', sku: 'CRO-1' })
    expect(links.preview).not.toHaveBeenCalled()
    expect(links.getPreference).not.toHaveBeenCalled()
    expect(links.apply).not.toHaveBeenCalled()
  })

  it('«Varía por sucursal» says the value there', async () => {
    await mountView()
    const marker = document.querySelector<HTMLElement>('[data-testid="linked-varies"][data-field="sku"]')!
    marker.click()
    await vi.waitFor(() => expect(document.querySelector('[data-testid="linked-varies-values"]')?.textContent).toContain('Sucursal Norte: CRO-NORTE'))
  })
})
