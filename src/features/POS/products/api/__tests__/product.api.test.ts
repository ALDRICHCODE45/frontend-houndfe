import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { OnlineStockPresentationMode } from '@/features/system/catalog-settings/interfaces/catalog-settings.types'
import { productApi } from '../product.api'
import { http } from '@/core/shared/api/http'
import type { ProductImage, ProductAdvancedCatalogForm, ProductBackendResponse, VariantCatalogForm } from '../../interfaces/product.types'
import { toProductPatchAdvancedCatalogPayload, toVariantPatchCatalogPayload } from '../product.api'

vi.mock('@/core/shared/api/http', () => ({
  http: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}))

describe('productApi - Image Upload', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('uploadProductImage', () => {
    it('should POST multipart FormData to /products/:id/images/upload with field name "file"', async () => {
      const mockFile = new File(['content'], 'test.jpg', { type: 'image/jpeg' })
      const mockResponse: ProductImage = {
        id: 'img-1',
        productId: 'prod-1',
        variantId: null,
        url: 'https://cdn.example.com/img-1.jpg',
        isMain: false,
        sortOrder: 0,
        createdAt: '2026-04-23T10:00:00Z',
        fileId: 'file-123',
      }

      vi.mocked(http.post).mockResolvedValue({ data: mockResponse })

      const result = await productApi.uploadProductImage('prod-1', mockFile)

      expect(http.post).toHaveBeenCalledWith(
        '/products/prod-1/images/upload',
        expect.any(FormData),
      )

      const calls = vi.mocked(http.post).mock.calls
      const formData = calls[0]?.[1]
      expect(formData).toBeInstanceOf(FormData)
      expect((formData as FormData).get('file')).toBe(mockFile)
      expect(result).toEqual(mockResponse)
    })

    it('should handle uploads with different file types', async () => {
      const mockFile = new File(['content'], 'test.png', { type: 'image/png' })
      const mockResponse: ProductImage = {
        id: 'img-2',
        productId: 'prod-1',
        variantId: null,
        url: 'https://cdn.example.com/img-2.png',
        isMain: false,
        sortOrder: 1,
        createdAt: '2026-04-23T11:00:00Z',
        fileId: 'file-456',
      }

      vi.mocked(http.post).mockResolvedValue({ data: mockResponse })

      const result = await productApi.uploadProductImage('prod-1', mockFile)

      const calls = vi.mocked(http.post).mock.calls
      const formData = calls[0]?.[1]
      expect((formData as FormData).get('file')).toBe(mockFile)
      expect(result.fileId).toBe('file-456')
    })
  })

  describe('uploadVariantImage', () => {
    it('should POST multipart FormData to /products/:id/variants/:variantId/images/upload with field name "file"', async () => {
      const mockFile = new File(['content'], 'variant.jpg', { type: 'image/jpeg' })
      const mockResponse: ProductImage = {
        id: 'img-3',
        productId: 'prod-1',
        variantId: 'var-1',
        url: 'https://cdn.example.com/img-3.jpg',
        isMain: false,
        sortOrder: 0,
        createdAt: '2026-04-23T12:00:00Z',
        fileId: 'file-789',
      }

      vi.mocked(http.post).mockResolvedValue({ data: mockResponse })

      const result = await productApi.uploadVariantImage('prod-1', 'var-1', mockFile)

      expect(http.post).toHaveBeenCalledWith(
        '/products/prod-1/variants/var-1/images/upload',
        expect.any(FormData),
      )

      const calls = vi.mocked(http.post).mock.calls
      const formData = calls[0]?.[1]
      expect(formData).toBeInstanceOf(FormData)
      expect((formData as FormData).get('file')).toBe(mockFile)
      expect(result).toEqual(mockResponse)
    })

    it('should handle variant uploads with different products and variants', async () => {
      const mockFile = new File(['content'], 'variant2.webp', { type: 'image/webp' })
      const mockResponse: ProductImage = {
        id: 'img-4',
        productId: 'prod-2',
        variantId: 'var-2',
        url: 'https://cdn.example.com/img-4.webp',
        isMain: true,
        sortOrder: 0,
        createdAt: '2026-04-23T13:00:00Z',
        fileId: 'file-999',
      }

      vi.mocked(http.post).mockResolvedValue({ data: mockResponse })

      const result = await productApi.uploadVariantImage('prod-2', 'var-2', mockFile)

      expect(http.post).toHaveBeenCalledWith(
        '/products/prod-2/variants/var-2/images/upload',
        expect.any(FormData),
      )
      expect(result.variantId).toBe('var-2')
      expect(result.fileId).toBe('file-999')
    })
  })

  describe('upload progress', () => {
    it('forwards onUploadProgress to axios for product and variant uploads', async () => {
      const file = new File(['content'], 'p.png', { type: 'image/png' })
      const onUploadProgress = vi.fn()
      vi.mocked(http.post).mockResolvedValue({ data: {} })

      await productApi.uploadProductImage('prod-1', file, { onUploadProgress })
      await productApi.uploadVariantImage('prod-1', 'var-1', file, { onUploadProgress })

      expect(http.post).toHaveBeenNthCalledWith(1, '/products/prod-1/images/upload', expect.any(FormData), {
        onUploadProgress,
      })
      expect(http.post).toHaveBeenNthCalledWith(
        2,
        '/products/prod-1/variants/var-1/images/upload',
        expect.any(FormData),
        { onUploadProgress },
      )
    })

    it('sends no axios config when no progress callback is given', async () => {
      const file = new File(['content'], 'p.png', { type: 'image/png' })
      vi.mocked(http.post).mockResolvedValue({ data: {} })

      await productApi.uploadProductImage('prod-1', file)
      await productApi.uploadVariantImage('prod-1', 'var-1', file)

      for (const call of vi.mocked(http.post).mock.calls) expect(call).toHaveLength(2)
    })
  })
})

// ─── getPaginated ─────────────────────────────────────────────────────────────
// As of this change, GET /products uses a strict whitelist on the backend and
// rejects sortBy/sortOrder with HTTP 400. The client must therefore:
//   - NEVER send sortBy / sortOrder / page / limit (the latter two would
//     trigger server-side pagination on a non-server-paginated endpoint)
//   - apply sorting client-side from the returned flat array
//   - paginate client-side from the returned flat array
// Search is server-side: search/q are accepted by the whitelist and are kept.

const buildProductBackendRow = (overrides: Partial<ProductBackendResponse>): ProductBackendResponse => ({
  id: 'p',
  name: 'Placeholder',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
})

describe('productApi.getPaginated', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('does NOT send sortBy, sortOrder, page, or limit to /products', async () => {
    const flat = [buildProductBackendRow({ id: 'p1', name: 'Alpha' })]
    vi.mocked(http.get).mockResolvedValue({ data: flat })

    await productApi.getPaginated({
      pageIndex: 0,
      pageSize: 10,
      sorting: [{ id: 'name', desc: false }],
    })

    const calls = vi.mocked(http.get).mock.calls
    expect(calls[0]?.[0]).toBe('/products')
    const params = calls[0]?.[1]?.params as Record<string, unknown> | undefined
    expect(params).toBeDefined()
    expect(params).not.toHaveProperty('sortBy')
    expect(params).not.toHaveProperty('sortOrder')
    expect(params).not.toHaveProperty('page')
    expect(params).not.toHaveProperty('limit')
  })

  it('sends search and q (both aliases) when globalFilter is provided', async () => {
    const flat = [buildProductBackendRow({ id: 'p1', name: 'Alpha' })]
    vi.mocked(http.get).mockResolvedValue({ data: flat })

    await productApi.getPaginated({
      pageIndex: 0,
      pageSize: 10,
      globalFilter: 'alpha',
    })

    const calls = vi.mocked(http.get).mock.calls
    const params = calls[0]?.[1]?.params as Record<string, unknown> | undefined
    expect(params).toBeDefined()
    expect(params).toEqual({ search: 'alpha', q: 'alpha' })
  })

  it('applies local sorting to the returned flat array (no server sort)', async () => {
    const flat = [
      buildProductBackendRow({ id: 'p1', name: 'Banana' }),
      buildProductBackendRow({ id: 'p2', name: 'Apple' }),
    ]
    vi.mocked(http.get).mockResolvedValue({ data: flat })

    const result = await productApi.getPaginated({
      pageIndex: 0,
      pageSize: 10,
      sorting: [{ id: 'name', desc: true }],
    })

    expect(result.data.map((r) => r.name)).toEqual(['Banana', 'Apple'])
    expect(result.pagination.totalCount).toBe(2)
  })

  it('applies local sorting and pagination to a {data:[...]} envelope without server pagination meta', async () => {
    // The {data:[...]} envelope shape is what the backend returns when it
    // does NOT paginate server-side. We must still apply client-side sort
    // and slice; otherwise we'd either skip sorting (wrong order) or apply
    // no pagination (too many rows).
    const envelope: { data: ProductBackendResponse[] } = {
      data: [
        buildProductBackendRow({ id: 'p1', name: 'Banana' }),
        buildProductBackendRow({ id: 'p2', name: 'Apple' }),
        buildProductBackendRow({ id: 'p3', name: 'Cherry' }),
      ],
    }
    vi.mocked(http.get).mockResolvedValue({ data: envelope })

    const result = await productApi.getPaginated({
      pageIndex: 0,
      pageSize: 2,
      sorting: [{ id: 'name', desc: false }],
    })

    // Sorted asc by name, then paginated to first 2.
    expect(result.data.map((r) => r.name)).toEqual(['Apple', 'Banana'])
    expect(result.pagination.totalCount).toBe(3)
    expect(result.pagination.pageCount).toBe(2)
  })
})

// ─── advanced catalog flat-field round-trip (WU4) ────────────────────────────

const advancedRaw = {
  hidePriceInOnlineCatalog: true, supportedCatalogPriceListIds: ['pl_a'] as string[],
  supportsAllCatalogPriceLists: false, onlineStockPresentation: 'CUSTOM_QUANTITY' as OnlineStockPresentationMode,
  onlineStockPresentationCustomQty: 0,
}

const pristineAdvanced: ProductAdvancedCatalogForm = { ...advancedRaw, hidePriceInOnlineCatalog: false, supportsAllCatalogPriceLists: true }
const pristineVariantCatalog: VariantCatalogForm = { catalogPublishMode: 'INHERIT', onlineStockPresentation: null, onlineStockPresentationCustomQty: null }

describe('productApi advanced catalog round-trip (WU4)', () => {
  beforeEach(() => { vi.clearAllMocks() })

  it('getById / getVariants map the advanced flat fields (custom 0 preserved literally)', async () => {
    vi.mocked(http.get).mockResolvedValueOnce({ data: buildProductBackendRow(advancedRaw) })
    vi.mocked(http.get).mockResolvedValueOnce({ data: [{ id: 'v1', name: 'Rojo', createdAt: '', updatedAt: '', catalogPublishMode: 'ON', onlineStockPresentation: 'HIDDEN', onlineStockPresentationCustomQty: null }] })
    await expect(productApi.getById('p1')).resolves.toMatchObject(advancedRaw)
    await expect(productApi.getVariants('p1')).resolves.toMatchObject([{ catalogPublishMode: 'ON', onlineStockPresentation: 'HIDDEN', onlineStockPresentationCustomQty: null }])
  })

  it('payloads emit changed flat keys only; clear emits both nulls; create path stays clean', async () => {
    expect(Object.keys(toProductPatchAdvancedCatalogPayload({ ...pristineAdvanced, hidePriceInOnlineCatalog: true }, pristineAdvanced)).sort())
      .toEqual(['hidePriceInOnlineCatalog'])
    expect(toProductPatchAdvancedCatalogPayload(pristineAdvanced, pristineAdvanced)).toEqual({})
    expect(toVariantPatchCatalogPayload({ ...pristineVariantCatalog, onlineStockPresentation: null, onlineStockPresentationCustomQty: null }, { ...pristineVariantCatalog, onlineStockPresentation: 'CUSTOM_QUANTITY', onlineStockPresentationCustomQty: 5 }))
      .toEqual({ onlineStockPresentation: null, onlineStockPresentationCustomQty: null })
    expect(toVariantPatchCatalogPayload({ ...pristineVariantCatalog, catalogPublishMode: 'ON' }, pristineVariantCatalog))
      .toEqual({ catalogPublishMode: 'ON' })
    vi.mocked(http.post).mockResolvedValue({ data: { id: 'v1', name: 'x', createdAt: '', updatedAt: '' } })
    await productApi.createVariant('p1', { quantity: 3 })
    expect(Object.keys(vi.mocked(http.post).mock.calls[0]?.[1] as Record<string, unknown>)).toEqual(['quantity'])
  })
})

describe('productApi reserved stock fields (restock backorder S6/S11)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  const rawProduct = {
    id: 'prod-1',
    name: 'Alimento Gato',
    quantity: 1,
    minQuantity: 0,
    useStock: true,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  }

  it('maps stockOnHand, reservedForBackorders and availableToSell on GET /products', async () => {
    vi.mocked(http.get).mockResolvedValue({
      data: [{ ...rawProduct, stockOnHand: 3, reservedForBackorders: 2, availableToSell: 1 }],
    })
    const result = await productApi.getPaginated({ pageIndex: 0, pageSize: 10 } as never)
    expect(result.data[0]).toMatchObject({ stockOnHand: 3, reservedForBackorders: 2, availableToSell: 1 })
  })

  it('maps them on GET /products/:id and on GET /products/:id/variants', async () => {
    vi.mocked(http.get).mockResolvedValueOnce({
      data: { ...rawProduct, stockOnHand: 3, reservedForBackorders: 2, availableToSell: 1 },
    })
    const detail = await productApi.getById('prod-1')
    expect(detail).toMatchObject({ stockOnHand: 3, reservedForBackorders: 2, availableToSell: 1 })

    vi.mocked(http.get).mockResolvedValueOnce({
      data: [
        {
          id: 'v1',
          name: 'Chico',
          quantity: 4,
          stockOnHand: 6,
          reservedForBackorders: 2,
          availableToSell: 4,
          createdAt: 'x',
          updatedAt: 'x',
        },
      ],
    })
    const variants = await productApi.getVariants('prod-1')
    expect(variants[0]).toMatchObject({ stockOnHand: 6, reservedForBackorders: 2, availableToSell: 4 })
  })

  it('adds no stock keys when the backend does not send them (behaves as today)', async () => {
    vi.mocked(http.get).mockResolvedValueOnce({ data: rawProduct })
    const detail = await productApi.getById('prod-1')
    expect(detail).not.toHaveProperty('stockOnHand')
    expect(detail).not.toHaveProperty('reservedForBackorders')
    expect(detail).not.toHaveProperty('availableToSell')

    vi.mocked(http.get).mockResolvedValueOnce({
      data: [{ id: 'v1', name: 'Chico', quantity: 4, createdAt: 'x', updatedAt: 'x' }],
    })
    const [variant] = await productApi.getVariants('prod-1')
    expect(variant).not.toHaveProperty('reservedForBackorders')
  })

  // reserved-stock T1 (handoff 70 §6): the `reserved` breakdown travels on products and variants.
  it('maps the reserved breakdown on GET /products/:id and its variants', async () => {
    const reserved = { total: 20, backorders: 5, deferredSales: 15 }
    vi.mocked(http.get).mockResolvedValueOnce({
      data: { ...rawProduct, quantity: 790, stockOnHand: 810, reservedForBackorders: 5, availableToSell: 790, reserved },
    })
    expect(await productApi.getById('prod-1')).toMatchObject({ stockOnHand: 810, reserved })

    vi.mocked(http.get).mockResolvedValueOnce({
      data: [{ id: 'v1', name: 'Chico', quantity: 3, stockOnHand: 5, reserved: { total: 2, backorders: 0, deferredSales: 2 }, createdAt: 'x', updatedAt: 'x' }],
    })
    const [variant] = await productApi.getVariants('prod-1')
    expect(variant).toMatchObject({ reserved: { total: 2, backorders: 0, deferredSales: 2 } })
  })

  it('drops a malformed reserved object', async () => {
    vi.mocked(http.get).mockResolvedValueOnce({ data: { ...rawProduct, reserved: { total: '20' } } })
    expect(await productApi.getById('prod-1')).not.toHaveProperty('reserved')
  })

  it('does not call a product whose units are all held by deferred sales «Sin stock»', async () => {
    vi.mocked(http.get).mockResolvedValueOnce({
      data: { ...rawProduct, quantity: 0, stockOnHand: 3, reservedForBackorders: 0, availableToSell: 0, reserved: { total: 3, backorders: 0, deferredSales: 3 } },
    })
    expect((await productApi.getById('prod-1')).status).toBe('active')
  })

  it('does not call a product with only reserved units «Sin stock»: units are held, not gone', async () => {
    vi.mocked(http.get).mockResolvedValueOnce({
      data: { ...rawProduct, quantity: 0, stockOnHand: 2, reservedForBackorders: 2, availableToSell: 0 },
    })
    const detail = await productApi.getById('prod-1')
    expect(detail.status).toBe('active')
  })
})

// PRODUCTOS-23 (handoff 50 §5): the product detail brings the SAT key description.
describe('productApi.getById SAT key description', () => {
  beforeEach(() => { vi.clearAllMocks() })

  it('maps satKeyDescription, and null when the server sends none', async () => {
    vi.mocked(http.get).mockResolvedValueOnce({ data: { id: 'p1', name: 'X', satKey: '10121600', satKeyDescription: 'Alimento para pájaros y aves de corral', createdAt: '', updatedAt: '' } })
    await expect(productApi.getById('p1')).resolves.toMatchObject({ satKey: '10121600', satKeyDescription: 'Alimento para pájaros y aves de corral' })
    vi.mocked(http.get).mockResolvedValueOnce({ data: { id: 'p1', name: 'X', satKey: '10121600', createdAt: '', updatedAt: '' } })
    await expect(productApi.getById('p1')).resolves.toMatchObject({ satKeyDescription: null })
  })
})
