// T6 (S4, S11): «Actualizar rastreo» (handoff 38 §2): refresh, 429 countdown, 409 / 503 messages.
import { AxiosError, AxiosHeaders } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mount } from '@vue/test-utils'
import { computed, defineComponent, h, nextTick } from 'vue'
import { resetTrackingCooldowns, useTrackingRefresh } from '../useTrackingRefresh'

const api = vi.hoisted(() => ({ refreshTracking: vi.fn() }))
vi.mock('../../api/shipments.api', () => ({ shipmentsApi: api }))
vi.mock('@/features/auth/composables/useSafeTenantId', () => ({
  useSafeTenantId: () => computed(() => 'tenant-1'),
}))

function httpError(status: number | null, data?: unknown, headers: Record<string, string> = {}): AxiosError {
  const error = new AxiosError('fail', status === null ? 'ERR_NETWORK' : 'ERR_BAD_RESPONSE')
  if (status !== null) error.response = { status, data, statusText: '', headers, config: { headers: new AxiosHeaders() } }
  return error
}

function withSetup<T>(fn: () => T) {
  const queryClient = new QueryClient()
  const invalidateQueries = vi.spyOn(queryClient, 'invalidateQueries')
  let result: T | undefined
  mount(defineComponent({ setup() { result = fn(); return () => h('div') } }), {
    global: { plugins: [[VueQueryPlugin, { queryClient }]] },
  })
  return { result: result!, invalidateQueries }
}

const invalidatedKeys = (spy: { mock: { calls: unknown[][] } }) =>
  spy.mock.calls.map((call) => (call[0] as { queryKey: unknown[] }).queryKey)

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-02T18:00:00Z'))
  vi.clearAllMocks()
  resetTrackingCooldowns()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('useTrackingRefresh', () => {
  it('success: returns the shipment and refreshes the sale detail and the order lists', async () => {
    const tracked = { id: 'shp-1', status: 'IN_TRANSIT', events: [] }
    api.refreshTracking.mockResolvedValue(tracked)
    const { result, invalidateQueries } = withSetup(() => useTrackingRefresh())

    const outcome = await result.refresh('shp-1', 'sale-1')

    expect(api.refreshTracking).toHaveBeenCalledWith('shp-1')
    expect(outcome).toEqual({ kind: 'refreshed', shipment: tracked })
    expect(invalidatedKeys(invalidateQueries)).toEqual([
      ['sales', 'tenant-1', 'detail', 'sale-1'],
      ['sales', 'tenant-1', 'confirmed'],
    ])
    expect(result.refreshedAt('shp-1')).toBe('2026-12-02T18:00:00.000Z')
    // T7 polish: the backend allows one pull a minute, so a success starts the shared 60 s countdown.
    expect(result.secondsLeft('shp-1')).toBe(60)
    expect(await result.refresh('shp-1', 'sale-1')).toEqual({ kind: 'cooldown', retryAfterSeconds: 60 })
    expect(api.refreshTracking).toHaveBeenCalledTimes(1)
  })

  it('429 TRACKING_REFRESH_TOO_SOON: counts down from Retry-After and blocks a new call meanwhile', async () => {
    api.refreshTracking.mockRejectedValue(
      httpError(429, { code: 'TRACKING_REFRESH_TOO_SOON', details: { retryAfterSeconds: 99 } }, { 'retry-after': '42' }),
    )
    const { result, invalidateQueries } = withSetup(() => useTrackingRefresh())

    const outcome = await result.refresh('shp-1', 'sale-1')

    expect(outcome).toEqual({
      kind: 'too_soon',
      retryAfterSeconds: 42,
      message: 'El rastreo se actualizó hace un momento.',
    })
    expect(result.secondsLeft('shp-1')).toBe(42)
    expect(result.cooldownText('shp-1')).toBe('Podrás actualizar en 42 s')
    expect(invalidateQueries).not.toHaveBeenCalled()

    vi.advanceTimersByTime(10_000)
    await nextTick()
    expect(result.secondsLeft('shp-1')).toBe(32)
    expect(await result.refresh('shp-1', 'sale-1')).toEqual({ kind: 'cooldown', retryAfterSeconds: 32 })
    expect(api.refreshTracking).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(32_000)
    await nextTick()
    expect(result.secondsLeft('shp-1')).toBe(0)
    expect(result.cooldownText('shp-1')).toBeNull()
  })

  it('the countdown is shared: another screen (row menu / detail) sees it too', async () => {
    api.refreshTracking.mockRejectedValue(httpError(429, { code: 'TRACKING_REFRESH_TOO_SOON', details: { retryAfterSeconds: 30 } }))
    const first = withSetup(() => useTrackingRefresh()).result
    const second = withSetup(() => useTrackingRefresh()).result

    // Without Retry-After header the details value is used.
    await first.refresh('shp-1', 'sale-1')
    expect(second.secondsLeft('shp-1')).toBe(30)
    expect(second.secondsLeft('shp-2')).toBe(0)
  })

  it('409 SHIPMENT_NOT_TRACKABLE: Spanish message and the sale refreshes (the status changed)', async () => {
    api.refreshTracking.mockRejectedValue(httpError(409, { code: 'SHIPMENT_NOT_TRACKABLE', details: { status: 'DELIVERED' } }))
    const { result, invalidateQueries } = withSetup(() => useTrackingRefresh())

    const outcome = await result.refresh('shp-1', 'sale-1')

    expect(outcome).toMatchObject({ kind: 'error', code: 'SHIPMENT_NOT_TRACKABLE' })
    expect((outcome as { message: string }).message).toContain('ya terminó su recorrido')
    expect(invalidateQueries).toHaveBeenCalledTimes(2)
  })

  it('503 TRACKING_UNAVAILABLE {reason}: Spanish message, nothing refreshed', async () => {
    api.refreshTracking.mockRejectedValue(
      httpError(503, { code: 'TRACKING_UNAVAILABLE', details: { provider: 'SKYDROPX', reason: 'PRODUCTION_BLOCKED_IN_NON_PRODUCTION' } }),
    )
    const { result, invalidateQueries } = withSetup(() => useTrackingRefresh())

    const outcome = await result.refresh('shp-1', 'sale-1')

    expect(outcome).toMatchObject({ kind: 'error', code: 'TRACKING_UNAVAILABLE' })
    expect((outcome as { message: string }).message).toContain('ambiente de pruebas')
    expect(invalidateQueries).not.toHaveBeenCalled()
  })

  it('502 PROVIDER_ERROR spends the minute slot: a 60 s countdown follows', async () => {
    api.refreshTracking.mockRejectedValue(httpError(502, { code: 'PROVIDER_ERROR', details: { provider: 'ENVIOS_PERROS' } }))
    const { result } = withSetup(() => useTrackingRefresh())

    const outcome = await result.refresh('shp-1', 'sale-1')

    expect(outcome).toMatchObject({ kind: 'error', code: 'PROVIDER_ERROR' })
    expect(result.secondsLeft('shp-1')).toBe(60)
  })

  it('ignores a second click while the first refresh runs', async () => {
    let resolve!: (value: unknown) => void
    api.refreshTracking.mockReturnValue(new Promise((r) => (resolve = r)))
    const { result } = withSetup(() => useTrackingRefresh())

    const first = result.refresh('shp-1', 'sale-1')
    expect(result.isRefreshing('shp-1')).toBe(true)
    expect(await result.refresh('shp-1', 'sale-1')).toEqual({ kind: 'pending' })
    resolve({ id: 'shp-1' })
    await first
    expect(result.isRefreshing('shp-1')).toBe(false)
    expect(api.refreshTracking).toHaveBeenCalledTimes(1)
  })
})
