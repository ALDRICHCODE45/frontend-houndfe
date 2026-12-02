import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, nextTick, shallowRef } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { http } from '@/core/shared/api/http'
import { shippingProvidersKeys } from '../shippingProvidersKeys'
import { useShippingProviders } from '../useShippingProviders'
import { useShippingLocations } from '../useShippingLocations'

vi.mock('@/core/shared/api/http', () => ({
  http: { get: vi.fn() },
}))

function harness<T>(setup: () => T) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  let result!: T
  mount(defineComponent({ setup() { result = setup(); return () => null } }), {
    global: { plugins: [[VueQueryPlugin, { queryClient }]] },
  })
  return { queryClient, result }
}

const unavailable = {
  response: { status: 503, data: { statusCode: 503, code: 'LOCATIONS_UNAVAILABLE', message: 'Envíos Perros not connected' } },
}

describe('useShippingProviders (handoff 34 §1)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('does not read without read:Shipment', async () => {
    harness(() => useShippingProviders({ withBalance: true, canRead: () => false }))
    await flushPromises()
    expect(http.get).not.toHaveBeenCalled()
  })

  it('reads with the balance on its own key and normalizes absent warnings to []', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: { providers: [] } })
    const { queryClient, result } = harness(() => useShippingProviders({ withBalance: true, canRead: () => true }))
    await flushPromises()
    expect(http.get).toHaveBeenCalledWith('/shipping/providers', { params: { withBalance: 'true' } })
    expect(result.query.data.value).toEqual({ providers: [], warnings: [] })
    expect(queryClient.getQueryData(shippingProvidersKeys.providers(true))).toBeDefined()
    expect(queryClient.getQueryData(shippingProvidersKeys.providers(false))).toBeUndefined()
  })
})

describe('useShippingLocations (handoff 34 §2)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('stays idle until the zip code has 5 digits, and without read:Shipment', async () => {
    const zip = shallowRef('4463')
    const allowed = harness(() => useShippingLocations(zip, () => true))
    harness(() => useShippingLocations(() => '44630', () => false))
    await flushPromises()
    expect(http.get).not.toHaveBeenCalled()
    expect(allowed.result.status.value).toBe('idle')

    vi.mocked(http.get).mockResolvedValue({
      data: { zipCode: '44630', state: 'Jalisco', municipality: 'Guadalajara', neighborhoods: ['Providencia 1a Secc'], source: 'ENVIOS_PERROS' },
    })
    zip.value = '44630'
    await nextTick()
    expect(allowed.result.status.value).toBe('loading')
    await flushPromises()
    expect(http.get).toHaveBeenCalledTimes(1)
    expect(http.get).toHaveBeenCalledWith('/shipping/locations', { params: { zipCode: '44630' } })
    expect(allowed.result.status.value).toBe('ready')
    expect(allowed.result.neighborhoods.value).toEqual(['Providencia 1a Secc'])
  })

  it('a 503 LOCATIONS_UNAVAILABLE reads as unavailable and is not retried', async () => {
    vi.mocked(http.get).mockRejectedValue(unavailable)
    const queryClient = new QueryClient() // default retry: 3 — the composable must opt out for 503
    let result!: ReturnType<typeof useShippingLocations>
    mount(defineComponent({ setup() { result = useShippingLocations(() => '44630', () => true); return () => null } }), {
      global: { plugins: [[VueQueryPlugin, { queryClient }]] },
    })
    await flushPromises()
    expect(result.status.value).toBe('unavailable')
    expect(http.get).toHaveBeenCalledTimes(1)
    expect(result.neighborhoods.value).toEqual([])
  })

  it('any other failure reads as error', async () => {
    vi.mocked(http.get).mockRejectedValue({ response: { status: 500, data: { message: 'boom' } } })
    const { result } = harness(() => useShippingLocations(() => '44630', () => true))
    await flushPromises()
    expect(result.status.value).toBe('error')
  })
})
