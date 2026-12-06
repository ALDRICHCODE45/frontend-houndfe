// T7 (S4; a pickup may be charged — money-moving): POST /shipments/:id/pickup (handoff 39 §2).
// Same key rules as the purchase/cancel: one key per attempt (= shipment + body), reused only after
// an uncertain result; a 202 UNKNOWN pickup is never retried.
import { AxiosError, AxiosHeaders } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mount } from '@vue/test-utils'
import { computed, defineComponent, h } from 'vue'
import { usePickupRequest } from '../usePickupRequest'

const api = vi.hoisted(() => ({ requestPickup: vi.fn() }))
vi.mock('../../api/shipments.api', () => ({ shipmentsApi: api }))
vi.mock('@/features/auth/composables/useSafeTenantId', () => ({
  useSafeTenantId: () => computed(() => 'tenant-1'),
}))
let keySeq = 0
vi.mock('@/features/POS/sales/utils/idempotency.utils', () => ({ newIdempotencyKey: () => `key-${++keySeq}` }))

function httpError(status: number | null, data?: unknown): AxiosError {
  const error = new AxiosError('fail', status === null ? 'ERR_NETWORK' : 'ERR_BAD_RESPONSE')
  if (status !== null) error.response = { status, data, statusText: '', headers: {}, config: { headers: new AxiosHeaders() } }
  return error
}

function setup() {
  const queryClient = new QueryClient()
  const invalidateQueries = vi.spyOn(queryClient, 'invalidateQueries')
  let result: ReturnType<typeof usePickupRequest> | undefined
  mount(defineComponent({ setup() { result = usePickupRequest(() => 'sale-1'); return () => h('div') } }), {
    global: { plugins: [[VueQueryPlugin, { queryClient }]] },
  })
  return { composable: result!, invalidateQueries }
}

const shipment = { id: 'shp-1', provider: 'ENVIOS_PERROS' }
const body = { date: '2026-12-03', windowFrom: '11:00', windowTo: '16:00' }
const requested = { id: 'shp-1', status: 'PICKUP_REQUESTED', pickup: { status: 'REQUESTED', date: '2026-12-03', windowFrom: '11:00', windowTo: '16:00', ref: 'F-1' } }
const unknown = { id: 'shp-1', status: 'PURCHASED', pickup: { status: 'UNKNOWN', date: '2026-12-03', windowFrom: null, windowTo: null, ref: null } }
const keysSent = () => api.requestPickup.mock.calls.map((call) => call[2] as string)

beforeEach(() => {
  vi.clearAllMocks()
  keySeq = 0
})

describe('usePickupRequest', () => {
  it('200 REQUESTED: sends date + window with a key and refreshes the sale', async () => {
    api.requestPickup.mockResolvedValue({ httpStatus: 200, shipment: requested })
    const { composable, invalidateQueries } = setup()
    expect(await composable.request(shipment, body)).toEqual({ kind: 'requested', shipment: requested })
    expect(api.requestPickup).toHaveBeenCalledWith('shp-1', body, 'key-1')
    expect(invalidateQueries).toHaveBeenCalled()
  })

  it('202 UNKNOWN is never retried', async () => {
    api.requestPickup.mockResolvedValue({ httpStatus: 202, shipment: unknown })
    const { composable } = setup()
    expect(await composable.request(shipment, body)).toEqual({ kind: 'unknown', shipment: unknown })
    expect(await composable.retry()).toEqual({ kind: 'pending' })
    expect(api.requestPickup).toHaveBeenCalledTimes(1)
  })

  it('an uncertain answer holds the key: retry() resends the same body; another body is not sent', async () => {
    api.requestPickup.mockRejectedValueOnce(httpError(null)).mockResolvedValueOnce({ httpStatus: 200, shipment: requested })
    const { composable } = setup()
    expect(await composable.request(shipment, body)).toMatchObject({ kind: 'error', uncertain: true })
    expect(composable.uncertain.value).toBe(true)
    expect(await composable.request(shipment, { ...body, date: '2026-12-04' })).toEqual({ kind: 'pending' })
    expect(await composable.retry()).toEqual({ kind: 'requested', shipment: requested })
    expect(keysSent()).toEqual(['key-1', 'key-1'])
  })

  it('a definite error drops the key: the next attempt gets a fresh one', async () => {
    api.requestPickup
      .mockRejectedValueOnce(httpError(502, { code: 'PROVIDER_ERROR', details: { provider: 'ENVIOS_PERROS' } }))
      .mockResolvedValueOnce({ httpStatus: 200, shipment: requested })
    const { composable } = setup()
    await composable.request(shipment, body)
    await composable.request(shipment, body)
    expect(keysSent()).toEqual(['key-1', 'key-2'])
  })

  // T8 (EP audit): provider text apart from the Spanish summary.
  it.each([
    [502, 'PROVIDER_ERROR'],
    [422, 'PROVIDER_VALIDATION'],
  ])('%i %s with provider text: providerText carries it verbatim', async (status, code) => {
    api.requestPickup.mockRejectedValueOnce(httpError(status, { code, details: { provider: 'ENVIOS_PERROS', message: 'La fecha de recolección debe estar entre…' } }))
    const { composable } = setup()
    const result = await composable.request(shipment, body)
    expect(result).toMatchObject({ kind: 'error', code, uncertain: false, providerText: 'La fecha de recolección debe estar entre…' })
    expect((result as { message: string }).message).not.toContain('La fecha de recolección debe estar entre')
  })

  // Handoff 48 §7 (ENVIOS-16): Skydropx's own reason now arrives in details.message too.
  it('502 PROVIDER_ERROR from Skydropx shows details.message («La paquetería no ofrece recolección»)', async () => {
    api.requestPickup.mockRejectedValueOnce(httpError(502, { code: 'PROVIDER_ERROR', details: { provider: 'SKYDROPX', message: 'La paquetería no ofrece recolección' } }))
    const { composable } = setup()
    const result = await composable.request({ ...shipment, provider: 'SKYDROPX' }, body)
    expect(result).toMatchObject({ kind: 'error', code: 'PROVIDER_ERROR', providerText: 'La paquetería no ofrece recolección' })
  })

  it('422 PICKUP_DATE_OUT_OF_RANGE returns the offered dates and windows', async () => {
    api.requestPickup.mockRejectedValue(
      httpError(422, { code: 'PICKUP_DATE_OUT_OF_RANGE', details: { earliestDate: '2026-12-04', latestDate: '2026-12-08', windows: [{ from: '11:00', to: '19:00' }] } }),
    )
    const { composable } = setup()
    const result = await composable.request(shipment, body)
    expect(result).toMatchObject({
      kind: 'error',
      code: 'PICKUP_DATE_OUT_OF_RANGE',
      stop: false,
      range: { earliestDate: '2026-12-04', latestDate: '2026-12-08', windows: [{ from: '11:00', to: '19:00' }] },
    })
  })

  it.each([
    [422, 'PICKUP_NOT_AVAILABLE', { carrier: 'Estafeta', service: 'Terrestre' }, 'no ofrece recolección'],
    [409, 'PICKUP_ALREADY_REQUESTED', { pickupDate: '2026-12-03', pickupStatus: 'UNKNOWN' }, 'ya tiene una recolección pedida'],
    [409, 'SHIPMENT_NOT_ACTIVE', { status: 'CANCEL_REQUESTED' }, 'cancelación en curso'],
  ])('%i %s → Spanish, stops and refreshes', async (status, code, details, text) => {
    api.requestPickup.mockRejectedValue(httpError(status, { code, details }))
    const { composable, invalidateQueries } = setup()
    const result = await composable.request(shipment, body)
    expect(result).toMatchObject({ kind: 'error', code, stop: true })
    expect((result as { message: string }).message).toContain(text)
    expect(invalidateQueries).toHaveBeenCalled()
  })
})
