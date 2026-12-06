// VariantDetailModal.costAccess.spec.ts — D3 (handoffs 50 §11 / 51): an editor without
// read:ProductCost may type a variant cost but never sees the stored one, nor the margin.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, nextTick, onUnmounted, type Component } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import UApp from '@nuxt/ui/runtime/components/App.vue'
import VariantDetailModal from '@/features/POS/products/components/VariantDetailModal.vue'
import { productQueryKeys } from '@/core/shared/constants/query-keys'
import type { ProductVariant } from '../../interfaces/product.types'

const mockToast = { add: vi.fn() }
vi.stubGlobal('useToast', () => mockToast)

vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: vi.fn(() => ({ currentTenantId: 'tenant-1' })),
}))

// Module-boundary mock: only the variant PATCH is stubbed; the real WU4
// mappers (toVariantPatchCatalogPayload / fromVariantRawCatalog) stay live.
const productApiMocks = vi.hoisted(() => ({ updateVariant: vi.fn() }))
vi.mock('../../api/product.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/product.api')>()
  return {
    ...actual,
    productApi: { ...actual.productApi, updateVariant: productApiMocks.updateVariant },
  }
})

const makeVariant = (overrides: Partial<ProductVariant> = {}): ProductVariant => ({
  id: 'v1',
  productId: 'p1',
  name: 'Rojo',
  option: null,
  value: null,
  sku: 'SKU-1',
  barcode: '',
  priceCents: 100,
  quantity: 5,
  minQuantity: 1,
  purchaseNetCostCents: null,
  purchaseNetCostDecimal: null,
  variantPrices: [],
  catalogPublishMode: 'INHERIT',
  onlineStockPresentation: null,
  onlineStockPresentationCustomQty: null,
  createdAt: '2026-04-23T00:00:00.000Z',
  updatedAt: '2026-04-23T00:00:00.000Z',
  ...overrides,
})

const PUBLISH_MODE_LABELS = {
  INHERIT: 'Usar publicación del producto',
  ON: 'Publicar esta variante',
  OFF: 'Ocultar esta variante',
} as const

// Real UModal teleports its body into a document.body portal (stubs do not
// apply through mountWithUApp), so queries go through the document.
const q = (selector: string) => new DOMWrapper(document.querySelector(selector)!)

let queryClient: QueryClient
let invalidateSpy: ReturnType<typeof vi.spyOn>

// Retain the real UApp host so cleanup disposes Vue effects, not just DOM.
const rootUnmounted = vi.fn()
let capturedRoot: VueWrapper | undefined
const mountModalRoot = async (
  variant: ProductVariant | null,
  overrides: Record<string, unknown> = {},
): Promise<VueWrapper> => {
  const RootCatcher = defineComponent({
    components: { UApp },
    setup() {
      onUnmounted(rootUnmounted)
      return () =>
        h(UApp, null, {
          default: () =>
            h(VariantDetailModal as Component, {
              open: true,
              productId: 'p1',
              productName: 'Test',
              productPurchaseNetCostCents: 0,
              useStock: false,
              canUpdate: true,
              variant,
              ...overrides,
            }),
        })
    },
  })
  const rootWrapper = mount(RootCatcher, {
    global: { plugins: [[VueQueryPlugin, { queryClient }]] },
    attachTo: document.body,
  })
  capturedRoot = rootWrapper
  await flushPromises()
  return rootWrapper.findComponent(VariantDetailModal as Component) as VueWrapper
}

beforeEach(() => {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')
  productApiMocks.updateVariant.mockReset()
  productApiMocks.updateVariant.mockResolvedValue({ id: 'v1' })
  mockToast.add.mockClear()
  rootUnmounted.mockClear()
  capturedRoot = undefined
})

const cleanupModal = () => {
  try {
    capturedRoot?.unmount()
  } finally {
    capturedRoot = undefined
    document.body.innerHTML = ''
    queryClient.clear()
    invalidateSpy.mockRestore()
  }
}

afterEach(cleanupModal)

const mountModal = async (
  variant: ProductVariant | null,
  overrides: Record<string, unknown> = {},
): Promise<VueWrapper> => {
  return mountModalRoot(variant, overrides)
}

describe('VariantDetailModal — cost without read:ProductCost (D3)', () => {
  it('starts the cost empty, says why, hides the margin and still saves a typed cost', async () => {
    await mountModal(makeVariant({ purchaseNetCostCents: 9000 }), {
      productPurchaseNetCostCents: 10000,
      showCost: true,
      costWriteOnly: true,
    })
    const input = document.querySelector<HTMLInputElement>('input[aria-label^="Costo"]')!
    expect(input.value).toBe('')
    expect(document.body.textContent).toContain('El costo guardado solo lo ven quienes tienen permiso de ver costos.')
    expect(document.body.textContent).not.toContain('90.00')
    expect(document.body.textContent).not.toContain('100.00')
    expect(document.body.textContent).not.toContain('Margen')

    input.value = '120'
    input.dispatchEvent(new Event('input'))
    input.dispatchEvent(new Event('blur'))
    await flushPromises()
    expect(productApiMocks.updateVariant).toHaveBeenCalledWith('p1', 'v1', expect.objectContaining({ purchaseNetCostCents: 12000 }))
  })
})
