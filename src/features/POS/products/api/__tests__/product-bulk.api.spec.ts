/** bulk-selling T1 (handoff 73 §3, §4): conversion and presentations CRUD bodies. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/core/shared/api/http'
import { productBulkApi } from '../product-bulk.api'
import { productApi } from '../product.api'

vi.mock('@/core/shared/api/http', () => ({
  http: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const presentation = {
  id: 'pr1',
  productId: 'p1',
  variantId: null,
  name: 'Bolsa 400 g',
  baseQuantity: 400,
  baseQuantityDisplay: '0.400',
  displayUnit: 'kg',
  fixedPriceCents: null,
  priceCents: 3200,
  priceSource: 'COMPUTED',
  sku: 'CROQ-400',
  barcode: null,
  position: 0,
  archivedAt: null,
  createdAt: '2026-12-08T18:00:00.000Z',
  updatedAt: '2026-12-08T18:00:00.000Z',
}

const bulkDetail = {
  id: 'p1',
  name: 'Croqueta Adulto granel',
  unit: 'KILOGRAMO',
  quantity: 12000,
  minQuantity: 2000,
  soldInBulk: true,
  quantityScale: 1000,
  displayUnit: 'kg',
  quantityDisplay: '12.000',
  minQuantityDisplay: '2.000',
  presentations: [presentation],
  createdAt: 'x',
  updatedAt: 'x',
}

describe('productBulkApi — POST /products/:id/bulk (§3)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('converts to bulk with the expected version and maps the returned detail', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: bulkDetail })
    const detail = await productBulkApi.convert('p1', { soldInBulk: true, expectedVersion: 4 })
    expect(http.post).toHaveBeenCalledWith('/products/p1/bulk', { soldInBulk: true, expectedVersion: 4 })
    expect(detail).toMatchObject({
      soldInBulk: true,
      quantityScale: 1000,
      displayUnit: 'kg',
      quantity: 12000,
      quantityDisplay: '12.000',
      minQuantityDisplay: '2.000',
    })
    expect(detail.presentations).toEqual([presentation])
  })

  it('going back to units sends soldInBulk false and no version when none is known', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: { ...bulkDetail, soldInBulk: false } })
    await productBulkApi.convert('p1', { soldInBulk: false })
    expect(http.post).toHaveBeenCalledWith('/products/p1/bulk', { soldInBulk: false })
  })
})

describe('productBulkApi — presentations CRUD (§4)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('lists the active presentations by default and other filters on request', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: [presentation] })
    await expect(productBulkApi.listPresentations('p1')).resolves.toEqual([presentation])
    expect(http.get).toHaveBeenCalledWith('/products/p1/presentations', { params: { archived: 'exclude' } })
    await productBulkApi.listPresentations('p1', 'only')
    expect(http.get).toHaveBeenLastCalledWith('/products/p1/presentations', { params: { archived: 'only' } })
  })

  it('creates with baseQuantityKg (kg with decimals), never baseQuantity', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: presentation })
    await productBulkApi.createPresentation('p1', {
      name: 'Bolsa 400 g',
      baseQuantityKg: '0.4',
      fixedPriceCents: null,
      sku: 'CROQ-400',
      barcode: null,
    })
    const body = vi.mocked(http.post).mock.calls[0]?.[1]
    expect(vi.mocked(http.post).mock.calls[0]?.[0]).toBe('/products/p1/presentations')
    expect(body).toEqual({
      name: 'Bolsa 400 g',
      baseQuantityKg: '0.4',
      fixedPriceCents: null,
      sku: 'CROQ-400',
      barcode: null,
    })
    expect(body).not.toHaveProperty('baseQuantity')
  })

  it('edits with PATCH, archives with PATCH archived:true, restores with archived:false', async () => {
    vi.mocked(http.patch).mockResolvedValue({ data: presentation })
    await productBulkApi.updatePresentation('p1', 'pr1', { baseQuantityKg: '1', fixedPriceCents: 7500 })
    expect(http.patch).toHaveBeenCalledWith('/products/p1/presentations/pr1', { baseQuantityKg: '1', fixedPriceCents: 7500 })
    await productBulkApi.archivePresentation('p1', 'pr1')
    expect(http.patch).toHaveBeenLastCalledWith('/products/p1/presentations/pr1', { archived: true })
    await productBulkApi.restorePresentation('p1', 'pr1')
    expect(http.patch).toHaveBeenLastCalledWith('/products/p1/presentations/pr1', { archived: false })
    expect(http.delete).not.toHaveBeenCalled()
  })
})

describe('productApi — bulk readings (§5)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('GET /products/:id keeps the bulk fields and the active presentations', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: bulkDetail })
    const detail = await productApi.getById('p1')
    expect(detail).toMatchObject({ soldInBulk: true, quantityScale: 1000, displayUnit: 'kg', quantityDisplay: '12.000' })
    expect(detail.presentations).toHaveLength(1)
  })

  it('a normal product maps exactly as before: no bulk keys are invented', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: { id: 'p2', name: 'Arena', quantity: 7, createdAt: 'x', updatedAt: 'x' } })
    const detail = await productApi.getById('p2')
    expect(detail).not.toHaveProperty('soldInBulk')
    expect(detail).not.toHaveProperty('displayUnit')
    expect(detail).not.toHaveProperty('presentations')
    expect(detail.quantity).toBe(7)
  })
})
