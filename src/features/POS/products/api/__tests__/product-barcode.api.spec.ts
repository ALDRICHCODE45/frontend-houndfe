import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/core/shared/api/http'
import { productBarcodeApi } from '../product-barcode.api'

vi.mock('@/core/shared/api/http', () => ({
  http: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const RESULT = {
  productId: 'p1',
  variantId: null,
  name: 'Croquetas Gato',
  variantName: null,
  sku: 'CRQ-1',
  barcode: '7501000000012',
  format: 'EAN_13',
}

// Handoff 65 §3 and §7: the narrow barcode endpoints.
describe('productBarcodeApi', () => {
  beforeEach(() => vi.clearAllMocks())

  it('PATCHes the code of a product without variants with only { barcode }', async () => {
    vi.mocked(http.patch).mockResolvedValue({ data: RESULT })
    const result = await productBarcodeApi.assign({ productId: 'p1', variantId: null }, '7501000000012')
    expect(http.patch).toHaveBeenCalledWith('/products/p1/barcode', { barcode: '7501000000012' })
    expect(result).toEqual(RESULT)
  })

  it('PATCHes the code of a variant on the variant route', async () => {
    vi.mocked(http.patch).mockResolvedValue({ data: { ...RESULT, variantId: 'v1' } })
    await productBarcodeApi.assign({ productId: 'p1', variantId: 'v1' }, 'ARENA-10KG')
    expect(http.patch).toHaveBeenCalledWith('/products/p1/variants/v1/barcode', { barcode: 'ARENA-10KG' })
  })

  it('removes a code with barcode null (undo)', async () => {
    vi.mocked(http.patch).mockResolvedValue({ data: { ...RESULT, barcode: null, format: null } })
    await productBarcodeApi.assign({ productId: 'p1', variantId: null }, null)
    expect(http.patch).toHaveBeenCalledWith('/products/p1/barcode', { barcode: null })
  })

  it('reads the queue with only the filters that are set', async () => {
    const page = { items: [], total: 0, page: 1, limit: 50 }
    vi.mocked(http.get).mockResolvedValue({ data: page })
    expect(await productBarcodeApi.queue({ page: 1, limit: 50, search: '  ', categoryId: null })).toEqual(page)
    expect(http.get).toHaveBeenCalledWith('/products/barcode-queue', { params: { page: 1, limit: 50 } })

    await productBarcodeApi.queue({ page: 2, limit: 50, search: ' arena ', categoryId: 'c1' })
    expect(http.get).toHaveBeenLastCalledWith('/products/barcode-queue', {
      params: { page: 2, limit: 50, search: 'arena', categoryId: 'c1' },
    })
  })
})

// Review R1-001: ids are path segments, so they are always encoded.
describe('productBarcodeApi — path segments', () => {
  beforeEach(() => vi.clearAllMocks())

  it('encodes the product and variant ids', async () => {
    vi.mocked(http.patch).mockResolvedValue({ data: RESULT })
    await productBarcodeApi.assign({ productId: 'a/b?c', variantId: 'v#1 2' }, 'X')
    expect(http.patch).toHaveBeenCalledWith('/products/a%2Fb%3Fc/variants/v%231%202/barcode', { barcode: 'X' })
    await productBarcodeApi.assign({ productId: '../p', variantId: null }, null)
    expect(http.patch).toHaveBeenLastCalledWith('/products/..%2Fp/barcode', { barcode: null })
  })
})
