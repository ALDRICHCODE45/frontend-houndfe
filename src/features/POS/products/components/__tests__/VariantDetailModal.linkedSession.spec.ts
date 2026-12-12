/**
 * linked-products T6 (S4): the variant detail modal autosaves on blur without asking; the changed
 * keys of the whole modal session are asked ONCE when the modal closes. An unlinked product (or a
 * variant without link key) behaves exactly as before: it saves and never asks.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, ref, type Component } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import UApp from '@nuxt/ui/runtime/components/App.vue'
import VariantDetailModal from '../VariantDetailModal.vue'
import ProductLinkedApplyDialog from '../ProductLinkedApplyDialog.vue'
import { provideLinkedApply, useLinkedApply } from '../../composables/useLinkedApply'
import type { ProductVariant } from '../../interfaces/product.types'
import type { LinkedPreview } from '../../interfaces/product-links.types'

vi.stubGlobal('useToast', () => ({ add: vi.fn() }))
vi.mock('@nuxt/ui/runtime/composables/useToast', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useToast: () => ({ add: vi.fn() }),
}))
if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {}

vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ user: { id: 'u1' }, currentTenantId: 'centro' }),
}))
const links = vi.hoisted(() => ({ preview: vi.fn(), apply: vi.fn(), getPreference: vi.fn(), setPreference: vi.fn() }))
vi.mock('../../api/product-links.api', () => ({ productLinksApi: links }))
const productApiMocks = vi.hoisted(() => ({ updateVariant: vi.fn() }))
vi.mock('../../api/product.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/product.api')>()
  return { ...actual, productApi: { ...actual.productApi, updateVariant: productApiMocks.updateVariant } }
})

const variant: ProductVariant = {
  id: 'v1',
  productId: 'p1',
  name: 'Chico',
  option: null,
  value: null,
  sku: 'SKU-OLD',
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
}

function previewFor(changes: string[]): LinkedPreview {
  return {
    groupId: 'g1',
    source: { values: { 'variant:k1:sku': 'SKU-NEW', 'variant:k1:minQuantity': 4 }, redacted: [] },
    branches: [
      {
        tenantId: 'norte',
        name: 'Norte',
        productId: 'p-n',
        access: 'EDIT',
        token: 'v1.n',
        skipReason: null,
        fields: Object.fromEntries(
          changes.map((key) => [key, { kind: 'value' as const, value: key.endsWith(':sku') ? 'SKU-OLD' : 1, sameAsSource: false }]),
        ),
      },
    ],
  }
}

let queryClient: QueryClient
let root: VueWrapper | undefined
const open = ref(true)

async function mountModal(options: { linked: boolean; linkKey: string | null }) {
  open.value = true
  const Host = defineComponent({
    setup() {
      const flow = useLinkedApply({
        productId: () => 'p1',
        isLinked: () => options.linked,
        currentBranchName: () => 'Centro',
        canReadCost: () => true,
      })
      provideLinkedApply(flow)
      return () => [
        h(VariantDetailModal as Component, {
          open: open.value,
          'onUpdate:open': (value: boolean) => {
            open.value = value
          },
          productId: 'p1',
          productName: 'Playera',
          productPurchaseNetCostCents: 0,
          useStock: true,
          canUpdate: true,
          variant,
          variantLinkKey: options.linkKey,
        }),
        h(ProductLinkedApplyDialog, { flow }),
      ]
    },
  })
  root = mount(defineComponent({ render: () => h(UApp, null, { default: () => h(Host) }) }), {
    attachTo: document.body,
    global: { plugins: [[VueQueryPlugin, { queryClient }]] },
  })
  await flushPromises()
}

const input = (placeholder: string) => new DOMWrapper(document.querySelector<HTMLInputElement>(`input[placeholder="${placeholder}"]`)!)
const minInput = () => {
  const inputs = document.querySelectorAll<HTMLInputElement>('section[aria-labelledby="variant-stock-title"] input')
  return new DOMWrapper(inputs[inputs.length - 1]!)
}

async function editSkuAndMin() {
  const sku = input('SKU')
  await sku.setValue('SKU-NEW')
  await sku.trigger('blur')
  await flushPromises()
  const min = minInput()
  await min.setValue('4')
  await min.trigger('blur')
  await flushPromises()
}

const buttonByText = (text: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((el) => el.textContent?.trim() === text)

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  productApiMocks.updateVariant.mockReset().mockResolvedValue({ id: 'v1' })
  links.preview.mockReset().mockImplementation(async (_id: string, changes: string[]) => previewFor(changes))
  links.apply.mockReset().mockResolvedValue([])
  links.getPreference.mockReset().mockResolvedValue({ applyMode: 'ASK' })
  links.setPreference.mockReset()
})

afterEach(() => {
  root?.unmount()
  root = undefined
  queryClient.clear()
  document.body.innerHTML = ''
})

describe('VariantDetailModal · one ask per modal session', () => {
  it('saves each blur at once without asking, then asks once with every key when it closes', async () => {
    await mountModal({ linked: true, linkKey: 'k1' })
    await editSkuAndMin()
    expect(productApiMocks.updateVariant).toHaveBeenCalledTimes(2)
    expect(links.preview).not.toHaveBeenCalled()
    expect(document.querySelector('[data-testid="linked-apply-dialog"]')).toBeNull()

    open.value = false
    await flushPromises()
    await vi.waitFor(() => expect(links.preview).toHaveBeenCalledTimes(1))
    expect(links.preview).toHaveBeenCalledWith('p1', ['variant:k1:sku', 'variant:k1:minQuantity'])
    await vi.waitFor(() => expect(document.querySelector('[data-testid="linked-apply-dialog"]')).not.toBeNull())
    expect(document.body.textContent).toContain('¿Aplicar los cambios de Chico también en otras sucursales?')
    // Values were saved already: «Ahora no» / «Aplicar en 1 sucursal»; Norte still had the old
    // values, so there is no own-value warning.
    expect(buttonByText('Ahora no')).toBeDefined()
    expect(buttonByText('Aplicar en 1 sucursal')).toBeDefined()
    expect(document.body.textContent).not.toContain('tiene un valor propio')
  })

  it('closing without changes asks nothing', async () => {
    await mountModal({ linked: true, linkKey: 'k1' })
    open.value = false
    await flushPromises()
    expect(links.preview).not.toHaveBeenCalled()
  })

  it('an unlinked product saves on blur exactly as before and never asks', async () => {
    await mountModal({ linked: false, linkKey: null })
    await editSkuAndMin()
    open.value = false
    await flushPromises()
    expect(productApiMocks.updateVariant).toHaveBeenCalledTimes(2)
    expect(productApiMocks.updateVariant.mock.calls[0]![2]).toEqual({ sku: 'SKU-NEW' })
    expect(productApiMocks.updateVariant.mock.calls[1]![2]).toEqual({ minQuantity: 4 })
    expect(links.preview).not.toHaveBeenCalled()
    expect(links.getPreference).not.toHaveBeenCalled()
    expect(document.querySelector('[data-testid="linked-apply-dialog"]')).toBeNull()
  })
})
