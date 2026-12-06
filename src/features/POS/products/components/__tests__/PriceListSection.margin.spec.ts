/**
 * PriceListSection margins: D7 (PRODUCTOS-02) computed without IVA from the product's net
 * cost and taxes; PRODUCTOS-16 no cost means no margin (never «100 %»); D3 (PRODUCTOS-12)
 * margin and gain hidden from who may not see the cost; PRODUCTOS-19 PUBLICO first.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, type Component } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import UApp from '@nuxt/ui/runtime/components/App.vue'
import PriceListSection from '../PriceListSection.vue'
import type { PriceList } from '../../interfaces/product.types'

vi.stubGlobal('useToast', () => ({ add: vi.fn() }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: vi.fn(() => ({ currentTenantId: 'tenant-1' })),
}))

const list = (id: string, name: string, priceCents: number, extra: Partial<PriceList> = {}): PriceList => ({
  id, productId: 'p1', name, priceCents, tierPrices: [],
  createdAt: '2026-04-23T00:00:00.000Z', updatedAt: '2026-04-23T00:00:00.000Z', ...extra,
})

// The server still sends its own margin (with IVA counted as gain): the section must not use it.
const lists: PriceList[] = [
  list('pl-empleados', 'Empleados', 15000),
  list('pl-mayoreo', 'Mayoreo', 18000, {
    tierPrices: [{ id: 't1', minQuantity: 10, priceCents: 17400 }],
  }),
  list('pl-publico', 'PUBLICO', 19990, { margin: { amountCents: 9990, amountDecimal: 99.9, percent: 50 } }),
]

const apiMocks = vi.hoisted(() => ({ getPriceLists: vi.fn() }))
vi.mock('../../api/product.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/product.api')>()
  return { ...actual, productApi: { ...actual.productApi, getPriceLists: apiMocks.getPriceLists } }
})

const IVA_16 = { chargeProductTaxes: true, ivaRate: 'IVA_16', iepsRate: 'NO_APLICA' }
let queryClient: QueryClient
let root: VueWrapper | undefined

async function mountSection(props: Record<string, unknown> = {}) {
  root = mount(
    defineComponent({
      render: () => h(UApp, null, {
        default: () => h(PriceListSection as Component, { productId: 'p1', canUpdate: true, canDelete: true, costCents: 10000, taxes: IVA_16, ...props }),
      }),
    }),
    { global: { plugins: [[VueQueryPlugin, { queryClient }]] }, attachTo: document.body },
  )
  await flushPromises()
}

const rowOf = (name: string) =>
  [...document.querySelectorAll('tbody tr')].find((tr) => tr.querySelector('[data-area="name"]')?.textContent?.trim() === name)!
const cell = (row: Element, area: string) => row.querySelector(`[data-area="${area}"]`)?.textContent?.trim()

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  apiMocks.getPriceLists.mockReset().mockResolvedValue(lists)
})

afterEach(() => {
  root?.unmount()
  root = undefined
  document.body.innerHTML = ''
  queryClient.clear()
})

describe('PriceListSection — margins without IVA', () => {
  it('compares the price without IVA with the net cost ($199.90 → 42 %, $72.33)', async () => {
    await mountSection()
    const row = rowOf('PUBLICO')
    expect(cell(row, 'margin')).toBe('42%')
    expect(cell(row, 'gain')).toBe('$72.33 por Unidad')
  })

  it('computes the tier prices the same way', async () => {
    await mountSection()
    const tier = rowOf('10 o más')
    // $174.00 / 1.16 = $150.00 → gain $50.00, 33 %.
    expect(cell(tier, 'margin')).toBe('33%')
    expect(cell(tier, 'gain')).toBe('$50.00 por unidad')
  })

  it('reads «—» without a cost, never a 100 % margin', async () => {
    await mountSection({ costCents: 0 })
    expect(cell(rowOf('PUBLICO'), 'margin')).toBe('—')
    expect(cell(rowOf('PUBLICO'), 'gain')).toBe('—')
  })

  it('hides margin and gain from who may not see the cost', async () => {
    await mountSection({ showMargin: false })
    expect(document.querySelector('thead')!.textContent).not.toContain('Margen')
    expect(document.querySelector('thead')!.textContent).not.toContain('Ganancia')
    expect(document.querySelector('[data-area="margin"]')).toBeNull()
    expect(document.querySelector('[data-area="gain"]')).toBeNull()
  })

  it('lists PUBLICO first, then the rest by name, as when creating', async () => {
    await mountSection()
    const names = [...document.querySelectorAll('tbody tr > [data-area="name"]')]
      .map((td) => td.textContent?.trim())
      .filter((name) => !name?.endsWith('o más'))
    expect(names).toEqual(['PUBLICO', 'Empleados', 'Mayoreo'])
  })
})
