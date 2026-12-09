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
    expect(await purchaseOrderProductsApi.list({ search: ' arroz ', page: 2, limit: 25 }, signal)).toEqual([{ ...product, useLotsAndExpirations: false }])
    expect(http.get).toHaveBeenCalledExactlyOnceWith('/products', { params: { search: ' arroz ', type: 'PRODUCT', page: 2, limit: 25 }, signal })
  })
  it('reads encoded product variants as a plain array without filtering', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: [{ id: 'v', name: 'Grande', active: false, catalogPublishMode: 'HIDDEN' }, { id: 'w', name: 'Chico', archived: true }] })
    const signal = new AbortController().signal
    expect(await purchaseOrderProductsApi.variants('p/a', signal)).toEqual([{ id: 'v', name: 'Grande' }, { id: 'w', name: 'Chico' }])
    expect(http.get).toHaveBeenCalledExactlyOnceWith('/products/p%2Fa/variants', { signal })
  })
  // Handoff 69 §8: the receiving form shows lot capture from this flag.
  it('keeps useLotsAndExpirations and useStock of every GET /products item (§8)', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: [{ id: 'p', name: 'A', type: 'PRODUCT', unit: null, hasVariants: false, useStock: true, useLotsAndExpirations: true }, { id: 'q', name: 'B', type: 'PRODUCT', unit: null, hasVariants: false, useStock: false, useLotsAndExpirations: false }] })
    const [withLots, plain] = await purchaseOrderProductsApi.list({ search: '', page: 1, limit: 25 })
    expect(withLots).toMatchObject({ useStock: true, useLotsAndExpirations: true })
    expect(plain).toMatchObject({ useStock: false, useLotsAndExpirations: false })
    expect(Object.keys(plain!)).toEqual(['id', 'name', 'type', 'unit', 'hasVariants', 'useStock', 'useLotsAndExpirations'])
  })
  // D30 / COMPRAS-22: the cost proposal comes from GET /procurement/purchase-orders/current-cost, not from the catalog rows.
  it('carries no cost of its own from the catalog rows', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: [{ id: 'p', name: 'A', type: 'PRODUCT', unit: 'UNIDAD', hasVariants: false, useStock: true, purchaseCost: { mode: 'NET', netCents: 7200 } }] })
    expect((await purchaseOrderProductsApi.list({ search: '', page: 1, limit: 25 }))[0]).not.toHaveProperty('currentCost')
  })
})

// bulk-selling T3 (S4, handoff 73 §5, §10.1): the receipt needs to know which products take kg.
describe('bulk reading of the purchase picker', () => {
  it('keeps soldInBulk, quantityScale and displayUnit only for a bulk product', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: [
      { id: 'k', name: 'Croqueta granel', type: 'PRODUCT', unit: 'KILOGRAMO', hasVariants: false, useStock: true, useLotsAndExpirations: false, soldInBulk: true, quantityScale: 1000, displayUnit: 'kg' },
      { id: 'u', name: 'Collar', type: 'PRODUCT', unit: 'UNIDAD', hasVariants: false, useStock: true, useLotsAndExpirations: false, soldInBulk: false, quantityScale: 1, displayUnit: null },
    ] })
    const [bulk, unit] = await purchaseOrderProductsApi.list({ search: '', page: 1, limit: 25 })
    expect(bulk).toMatchObject({ soldInBulk: true, quantityScale: 1000, displayUnit: 'kg' })
    expect(Object.keys(unit!)).toEqual(['id', 'name', 'type', 'unit', 'hasVariants', 'useStock', 'useLotsAndExpirations'])
  })
  it('reads the bulk scale of one product from GET /products/:id', async () => {
    const signal = new AbortController().signal
    vi.mocked(http.get).mockResolvedValueOnce({ data: { id: 'k', soldInBulk: true, quantityScale: 1000, displayUnit: 'kg' } })
    expect(await purchaseOrderProductsApi.bulkScale('k/1', signal)).toEqual({ scale: 1000, unit: 'kg' })
    expect(http.get).toHaveBeenCalledExactlyOnceWith('/products/k%2F1', { signal })
    vi.mocked(http.get).mockResolvedValueOnce({ data: { id: 'u', soldInBulk: false, quantityScale: 1, displayUnit: null } })
    expect(await purchaseOrderProductsApi.bulkScale('u')).toBeNull()
  })
})
