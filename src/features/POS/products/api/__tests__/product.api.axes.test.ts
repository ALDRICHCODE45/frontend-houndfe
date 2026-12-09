import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/core/shared/api/http'
import { productApi } from '../product.api'

vi.mock('@/core/shared/api/http', () => ({
  http: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() },
}))

// Handoff 68 «Respuestas: campos nuevos»: the detail every axes endpoint answers.
const detail = {
  id: 'p1',
  name: 'Collar',
  hasVariants: true,
  axes: [
    { id: 'a2', name: 'Color', position: 1 },
    { id: 'a1', name: 'Tamaño', position: 0 },
  ],
  variants: [
    {
      id: 'v1',
      name: 'Chico / Azul',
      option: 'Tamaño',
      value: 'Chico',
      options: [
        { axis: 'Tamaño', value: 'Chico' },
        { axis: 'Color', value: 'Azul' },
      ],
      createdAt: '2026-12-08T00:00:00.000Z',
      updatedAt: '2026-12-08T00:00:00.000Z',
    },
  ],
  createdAt: '2026-12-08T00:00:00.000Z',
  updatedAt: '2026-12-08T00:00:00.000Z',
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('productApi — product axes endpoints (handoff 68)', () => {
  it('POST /products/:id/axes sends the name and a value per variant, and answers the detail with its variants', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: detail })
    const body = { name: 'Material', values: [{ variantId: 'v1', value: 'Nylon' }] }
    const result = await productApi.addAxis('p1', body)
    expect(http.post).toHaveBeenCalledWith('/products/p1/axes', body)
    expect(result.axes).toEqual([
      { id: 'a1', name: 'Tamaño', position: 0 },
      { id: 'a2', name: 'Color', position: 1 },
    ])
    expect(result.variants?.[0]).toMatchObject({
      id: 'v1',
      productId: 'p1',
      name: 'Chico / Azul',
      options: [
        { axis: 'Tamaño', value: 'Chico' },
        { axis: 'Color', value: 'Azul' },
      ],
    })
  })

  it('PATCH /products/:id/axes/:axisId renames', async () => {
    vi.mocked(http.patch).mockResolvedValue({ data: detail })
    await productApi.renameAxis('p1', 'a1', { name: 'Talla' })
    expect(http.patch).toHaveBeenCalledWith('/products/p1/axes/a1', { name: 'Talla' })
  })

  it('PUT /products/:id/axes/order sends every axis id in the new order', async () => {
    vi.mocked(http.put).mockResolvedValue({ data: detail })
    await productApi.reorderAxes('p1', { axisIds: ['a2', 'a1'] })
    expect(http.put).toHaveBeenCalledWith('/products/p1/axes/order', { axisIds: ['a2', 'a1'] })
  })

  it('DELETE /products/:id/axes/:axisId removes and answers the detail', async () => {
    vi.mocked(http.delete).mockResolvedValue({ data: { ...detail, axes: [], variants: [] } })
    const result = await productApi.removeAxis('p1', 'a2')
    expect(http.delete).toHaveBeenCalledWith('/products/p1/axes/a2')
    expect(result.axes).toEqual([])
    expect(result.variants).toEqual([])
  })
})

describe('productApi — axes and options on reads and creation', () => {
  it('getById maps axes in position order; a product without axes reads []', async () => {
    vi.mocked(http.get).mockResolvedValueOnce({ data: detail })
    await expect(productApi.getById('p1')).resolves.toMatchObject({
      axes: [{ name: 'Tamaño' }, { name: 'Color' }],
    })
    vi.mocked(http.get).mockResolvedValueOnce({ data: { ...detail, axes: undefined } })
    await expect(productApi.getById('p1')).resolves.toMatchObject({ axes: [] })
  })

  it('getVariants maps options; a names-only variant reads []', async () => {
    vi.mocked(http.get).mockResolvedValueOnce({
      data: [detail.variants[0], { id: 'v2', name: '1 kg', createdAt: '', updatedAt: '' }],
    })
    const variants = await productApi.getVariants('p1')
    expect(variants.map((variant) => variant.options)).toEqual([detail.variants[0]!.options, []])
  })

  it('POST /products passes axes and per-variant options through untouched', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: detail })
    const payload = {
      name: 'Collar',
      hasVariants: true,
      useStock: true,
      quantity: 0,
      minQuantity: 0,
      sellInPos: true,
      includeInOnlineCatalog: true,
      requiresPrescription: false,
      chargeProductTaxes: true,
      priceCents: 0,
      axes: [{ name: 'Tamaño' }, { name: 'Color' }],
      variants: [{ options: [{ axis: 'Tamaño', value: 'Chico' }, { axis: 'Color', value: 'Azul' }] }],
    }
    await productApi.create(payload)
    expect(http.post).toHaveBeenCalledWith('/products', payload)
  })
})
