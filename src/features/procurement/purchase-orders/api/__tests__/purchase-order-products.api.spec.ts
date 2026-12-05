import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/core/shared/api/http'
import { purchaseOrderProductsApi } from '../purchase-order-products.api'
vi.mock('@/core/shared/api/http', () => ({ http: { get: vi.fn() } }))
beforeEach(() => vi.resetAllMocks())
describe('purchase order product adapter', () => {
  it('sends PRODUCT filter to the server and projects only picker fields from the plain array', async () => {
    const product = { id: 'p', name: 'Arroz', type: 'PRODUCT', unit: 'KILOGRAMO', hasVariants: true, useStock: false }
    vi.mocked(http.get).mockResolvedValue({ data: [{ ...product, price: '123', privateField: 'omit' }] })
    const signal = new AbortController().signal
    expect(await purchaseOrderProductsApi.list({ search: ' arroz ', page: 2, limit: 25 }, signal)).toEqual([{ ...product, currentCost: null }])
    expect(http.get).toHaveBeenCalledExactlyOnceWith('/products', { params: { search: ' arroz ', type: 'PRODUCT', page: 2, limit: 25 }, signal })
  })
  it('reads encoded product variants as a plain array without filtering', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: [{ id: 'v', name: 'Grande', active: false, catalogPublishMode: 'HIDDEN' }, { id: 'w', name: 'Chico', archived: true }] })
    const signal = new AbortController().signal
    expect(await purchaseOrderProductsApi.variants('p/a', signal)).toEqual([{ id: 'v', name: 'Grande', currentCost: null }, { id: 'w', name: 'Chico', currentCost: null }])
    expect(http.get).toHaveBeenCalledExactlyOnceWith('/products/p%2Fa/variants', { signal })
  })
  // D30 / COMPRAS-22: the line proposes the product's current cost, read from the catalog payload.
  it('reads the product current cost in its captured mode: NET without taxes, GROSS with taxes', async () => {
    const base = { id: 'p', name: 'Acondicionador', type: 'PRODUCT', unit: 'UNIDAD', hasVariants: false, useStock: true }
    vi.mocked(http.get).mockResolvedValue({ data: [
      { ...base, id: 'net', purchaseCost: { mode: 'NET', netCents: 7200, grossCents: 8352, netDecimal: 72, grossDecimal: 83.52 } },
      { ...base, id: 'gross', purchaseCost: { mode: 'GROSS', netCents: 2672, grossCents: 3100, netDecimal: 26.72, grossDecimal: 31 } },
      { ...base, id: 'zero', purchaseCost: { mode: 'NET', netCents: 0, grossCents: 0 } },
      { ...base, id: 'hidden' },
    ] })
    const costs = (await purchaseOrderProductsApi.list({ search: '', page: 1, limit: 25 })).map(item => [item.id, item.currentCost])
    expect(costs).toEqual([
      ['net', { amount: '72.00', taxBasis: 'EXCLUDES_TAX' }],
      ['gross', { amount: '31.00', taxBasis: 'INCLUDES_TAX' }],
      ['zero', null],
      ['hidden', null],
    ])
  })
  it('reads a variant own net cost, or none when it inherits the product cost', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: [{ id: 'v', name: 'Grande', purchaseNetCostCents: 9050 }, { id: 'w', name: 'Chico', purchaseNetCostCents: null }] })
    expect(await purchaseOrderProductsApi.variants('p')).toEqual([{ id: 'v', name: 'Grande', currentCost: { amount: '90.50', taxBasis: 'EXCLUDES_TAX' } }, { id: 'w', name: 'Chico', currentCost: null }])
  })
})
