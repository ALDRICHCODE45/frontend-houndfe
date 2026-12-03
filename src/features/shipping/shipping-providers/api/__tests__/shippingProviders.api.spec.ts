import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/core/shared/api/http'
import { shippingProvidersApi } from '../shippingProviders.api'

vi.mock('@/core/shared/api/http', () => ({
  http: { get: vi.fn() },
}))

describe('shippingProvidersApi (handoff 34 §1–§2)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('reads the provider status without asking for the balance by default', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: { providers: [], warnings: [] } })
    await expect(shippingProvidersApi.getProviders()).resolves.toEqual({ providers: [], warnings: [] })
    expect(http.get).toHaveBeenCalledWith('/shipping/providers', { params: {} })
  })

  it('asks for the balance with withBalance=true', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: { providers: [] } })
    await shippingProvidersApi.getProviders({ withBalance: true })
    expect(http.get).toHaveBeenCalledWith('/shipping/providers', { params: { withBalance: 'true' } })
  })

  it('reads the colonias of a zip code', async () => {
    const body = { zipCode: '44630', state: 'Jalisco', municipality: 'Guadalajara', neighborhoods: ['Providencia 1a Secc'], source: 'ENVIOS_PERROS' }
    vi.mocked(http.get).mockResolvedValue({ data: body })
    await expect(shippingProvidersApi.getLocations('44630')).resolves.toEqual(body)
    expect(http.get).toHaveBeenCalledWith('/shipping/locations', { params: { zipCode: '44630' } })
  })

  // T5 (S9): insurance commodity search for Envíos Perros labels (handoff 35 §6, handoff 37 §2).
  it('searches the insurance commodities with q and forwards the abort signal', async () => {
    const body = { commodities: [{ id: 1669, description: 'Alimento para perro', category: 'ALIMENTOS' }], source: 'ENVIOS_PERROS' }
    vi.mocked(http.get).mockResolvedValue({ data: body })
    const signal = new AbortController().signal
    await expect(shippingProvidersApi.getInsuranceCommodities('perro', { signal })).resolves.toEqual(body)
    expect(http.get).toHaveBeenCalledWith('/shipping/insurance/commodities', { params: { q: 'perro' }, signal })
  })
})

// T9 (S9; handoff 37 §10): Carta Porte catalogs for the label dialog and the origin defaults.
describe('shippingProvidersApi — Carta Porte catalogs (handoff 37 §10)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('searches the product codes with q and forwards the abort signal', async () => {
    const body = { items: [{ code: '10121800', description: 'Alimento para perros y gatos' }], source: 'SKYDROPX' }
    vi.mocked(http.get).mockResolvedValue({ data: body })
    const signal = new AbortController().signal
    await expect(shippingProvidersApi.getCartaPorteProductCodes('perro', { signal })).resolves.toEqual(body)
    expect(http.get).toHaveBeenCalledWith('/shipping/carta-porte/product-codes', { params: { q: 'perro' }, signal })
  })

  it('reads the whole packaging catalog and the unit codes', async () => {
    vi.mocked(http.get).mockResolvedValueOnce({ data: { items: [{ code: '4G', name: 'Caja de cartón' }], source: 'SKYDROPX' } })
    vi.mocked(http.get).mockResolvedValueOnce({ data: { items: [{ code: 'H87', name: 'Pieza' }], source: 'SAT' } })
    await expect(shippingProvidersApi.getCartaPortePackagings()).resolves.toEqual({ items: [{ code: '4G', name: 'Caja de cartón' }], source: 'SKYDROPX' })
    await expect(shippingProvidersApi.getCartaPorteUnitCodes()).resolves.toEqual({ items: [{ code: 'H87', name: 'Pieza' }], source: 'SAT' })
    expect(http.get).toHaveBeenNthCalledWith(1, '/shipping/carta-porte/packagings')
    expect(http.get).toHaveBeenNthCalledWith(2, '/shipping/carta-porte/unit-codes')
  })
})
