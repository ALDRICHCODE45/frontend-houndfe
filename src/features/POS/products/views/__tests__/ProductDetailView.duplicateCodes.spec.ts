/**
 * PRODUCTOS-07 — a repeated SKU or barcode in the full editor reads in Spanish at its field (like the
 * quick create), opens the task that holds it, and the toast says the same, never «SKU "X" already exists».
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, type Component } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import UApp from '@nuxt/ui/runtime/components/App.vue'
import ProductDetailView from '../ProductDetailView.vue'

const toast = vi.hoisted(() => vi.fn())
vi.stubGlobal('useToast', () => ({ add: toast }))
vi.mock('@nuxt/ui/composables/useToast', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@nuxt/ui/composables/useToast')>()
  return { ...actual, useToast: () => ({ ...actual.useToast(), add: toast }) }
})
vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { id: 'prod-1' } }),
  useRouter: () => ({ push: vi.fn() }),
}))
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
  getLots: vi.fn(),
  update: vi.fn(),
  removeLot: vi.fn(),
  createVariant: vi.fn(),
  removeVariant: vi.fn(),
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
      getPriceLists: vi.fn(async () => []),
    },
  }
})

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

const SERVER_MESSAGE = 'Cannot do that: raw server wording'

const reject = (code: string, status = 409) => ({
  response: { status, data: { statusCode: status, error: code, message: SERVER_MESSAGE } },
})

let queryClient: QueryClient
let root: VueWrapper | undefined

async function mountView(overrides: Record<string, unknown> = {}) {
  api.getById.mockResolvedValue({ ...product, ...overrides })
  root = mount(
    defineComponent({
      render: () => h(UApp, null, { default: () => h(ProductDetailView as Component) }),
    }),
    { attachTo: document.body, global: { plugins: [[VueQueryPlugin, { queryClient }]] } },
  )
  await flushPromises()
  await vi.waitFor(() => expect(document.querySelector('input[name="name"]')).not.toBeNull())
  return root.findComponent(ProductDetailView as Component)
}

const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)

async function saveRejected(view: Awaited<ReturnType<typeof mountView>>, code: string, status = 409) {
  api.update.mockRejectedValueOnce(reject(code, status))
  await view.get('input[name="name"]').setValue('Nombre nuevo')
  ;(view.get('#product-detail-form').element as HTMLFormElement).requestSubmit()
  await vi.waitFor(() => expect(api.update).toHaveBeenCalled())
  await flushPromises()
}


const rejectDuplicate = (message: string) => ({
  response: { status: 409, data: { statusCode: 409, error: 'ENTITY_ALREADY_EXISTS', message } },
})

async function saveWith(view: Awaited<ReturnType<typeof mountView>>, error: unknown) {
  api.update.mockRejectedValueOnce(error)
  await view.get('input[name="name"]').setValue('Nombre nuevo')
  ;(view.get('#product-detail-form').element as HTMLFormElement).requestSubmit()
  await vi.waitFor(() => expect(api.update).toHaveBeenCalled())
  await flushPromises()
}

const fieldOf = (id: string) => document.getElementById(id)!.closest('.hf-form-field')!

beforeEach(() => {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  })
  for (const mock of Object.values(api)) mock.mockReset()
  api.getVariants.mockResolvedValue([])
  api.getLots.mockResolvedValue([])
  api.update.mockResolvedValue(product)
  toast.mockReset()
})

afterEach(() => {
  root?.unmount()
  root = undefined
  queryClient.clear()
  document.body.innerHTML = ''
})

describe('ProductDetailView — repeated SKU or barcode', () => {
  it.each([
    ['SKU "AUDIT-PROD-1" already exists', 'product-sku', 'Ya existe un producto o variante con ese SKU.'],
    ['Barcode "7509990000011" already exists', 'product-barcode', 'Ya existe un producto o variante con ese código de barras.'],
  ])('%s marks its field in Spanish and says the same in the toast', async (message, fieldId, copy) => {
    const view = await mountView()
    await saveWith(view, rejectDuplicate(message))
    expect(fieldOf(fieldId).textContent).toContain(copy)
    expect(fieldOf(fieldId).getAttribute('data-invalid')).toBe('true')
    expect(document.body.textContent).not.toContain('already exists')
    expect(toast).toHaveBeenCalledWith({ title: 'Error al actualizar producto', description: copy, color: 'error' })
  })

  it('opens Identidad, where the codes live, when the save was made from another task', async () => {
    const view = await mountView()
    await view.get('input[name="name"]').setValue('Nombre nuevo')
    const presentations = [...document.querySelectorAll<HTMLElement>('[role="tab"], button')].find((el) => el.textContent?.trim().startsWith('Presentaciones'))
    presentations?.click()
    await flushPromises()
    await saveWith(view, rejectDuplicate('SKU "AUDIT-PROD-1" already exists'))
    expect(document.getElementById('product-sku')).not.toBeNull()
    expect(fieldOf('product-sku').textContent).toContain('Ya existe un producto o variante con ese SKU.')
  })

  it('clears the field copy once the code changes', async () => {
    const view = await mountView()
    await saveWith(view, rejectDuplicate('SKU "AUDIT-PROD-1" already exists'))
    await view.get('#product-sku').setValue('CRO-2')
    expect(fieldOf('product-sku').textContent).not.toContain('Ya existe')
  })
})
