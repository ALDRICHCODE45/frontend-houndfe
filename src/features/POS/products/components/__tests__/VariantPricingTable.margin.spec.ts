/**
 * VariantPricingTable: margins without IVA (D7, PRODUCTOS-02), hidden from who may not see
 * the cost (D3, PRODUCTOS-12), and a variant without its own price shows the product's
 * price it inherits (D15, PRODUCTOS-01).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, type Component } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import UApp from '@nuxt/ui/runtime/components/App.vue'
import VariantPricingTable from '../VariantPricingTable.vue'
import type { ProductVariant, VariantPrice } from '../../interfaces/product.types'

vi.stubGlobal('useToast', () => ({ add: vi.fn() }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: vi.fn(() => ({ currentTenantId: 'tenant-1' })),
}))

const price = (id: string, name: string, priceCents: number): VariantPrice => ({
  id: `vp-${id}`, variantId: 'v1', priceListId: id, priceListName: name, priceCents, tierPrices: [],
  // The server's margin counts the IVA as gain; the table must not use it.
  margin: { amountCents: priceCents - 10000, amountDecimal: (priceCents - 10000) / 100, percent: 50 },
})

const variant = (prices: VariantPrice[]): ProductVariant => ({
  id: 'v1', productId: 'p1', name: 'Chico', option: 'Tamaño', value: 'Chico', sku: 'CH', barcode: null,
  priceCents: 0, quantity: 5, minQuantity: 0, purchaseNetCostCents: null, purchaseNetCostDecimal: null,
  variantPrices: prices, createdAt: '2026-04-23T00:00:00.000Z', updatedAt: '2026-04-23T00:00:00.000Z',
})

const IVA_16 = { chargeProductTaxes: true, ivaRate: 'IVA_16', iepsRate: 'NO_APLICA' }
let queryClient: QueryClient
let root: VueWrapper | undefined

async function mountTable(props: Record<string, unknown>) {
  root = mount(
    defineComponent({
      render: () => h(UApp, null, {
        default: () => h(VariantPricingTable as Component, {
          productId: 'p1', canUpdate: true, netCostCents: 10000, taxes: IVA_16, ...props,
        }),
      }),
    }),
    { global: { plugins: [[VueQueryPlugin, { queryClient }]] }, attachTo: document.body },
  )
  await flushPromises()
}

const row = () => document.querySelector('tbody tr')!
const cell = (area: string) => row().querySelector(`[data-area="${area}"]`)?.textContent?.trim()

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
})

afterEach(() => {
  root?.unmount()
  root = undefined
  document.body.innerHTML = ''
  queryClient.clear()
})

describe('VariantPricingTable — margins and inherited price', () => {
  it('computes margin and gain without the IVA of the price', async () => {
    await mountTable({ variant: variant([price('pl-publico', 'PUBLICO', 19990)]) })
    expect(cell('margin')).toBe('42%')
    expect(cell('gain')).toBe('$72.33 por Unidad')
  })

  it('hides margin and gain from who may not see the cost', async () => {
    await mountTable({ variant: variant([price('pl-publico', 'PUBLICO', 19990)]), showMargin: false })
    expect(document.querySelector('thead')!.textContent).not.toContain('Margen')
    expect(document.querySelector('[data-area="margin"]')).toBeNull()
  })

  it('says a variant without its own price sells at the product price, and uses it for the margin', async () => {
    await mountTable({
      variant: variant([price('pl-publico', 'PUBLICO', 0)]),
      inheritedPrices: { 'pl-publico': 13920 },
    })
    expect(row().textContent).toContain('Sin precio propio: se vende a $139.20, el precio del producto.')
    // $139.20 / 1.16 = $120.00 → gain $20.00, 17 %.
    expect(cell('margin')).toBe('17%')
  })

  // Handoff 50 §1: a variant WITH its own public price and no price in another list sells at its own
  // public price there, never at the product's price for that list (it may be a bigger presentation).
  it('a variant with its own public price falls back to it in a list where it has none', async () => {
    await mountTable({
      variant: variant([price('pl-publico', 'PUBLICO', 15000), price('pl-mayoreo', 'Mayoreo', 0)]),
      inheritedPrices: { 'pl-publico': 13920, 'pl-mayoreo': 11000 },
    })
    const mayoreo = [...document.querySelectorAll('tbody tr')].find((tr) => tr.textContent?.includes('Mayoreo'))!
    expect(mayoreo.textContent).toContain('Sin precio en esta lista: se vende a $150.00, su precio público.')
    expect(mayoreo.textContent).not.toContain('$110.00')
  })
})
