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
