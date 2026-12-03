// T7 (S4; risk 1 — a cancel triggers a provider refund): POST /shipments/:id/cancel (handoff 39 §1).
// One Idempotency-Key per attempt (= shipment + reason). The key is reused ONLY to resend that same
// attempt after an uncertain result (no response, 5xx without a definite provider code,
// IDEMPOTENCY_KEY_IN_FLIGHT); while held the body is locked. 202 CANCEL_REQUESTED is never retried.
import { AxiosError, AxiosHeaders } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mount } from '@vue/test-utils'
import { computed, defineComponent, h } from 'vue'
import { useShipmentCancel } from '../useShipmentCancel'

const api = vi.hoisted(() => ({ cancel: vi.fn() }))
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
  let result: ReturnType<typeof useShipmentCancel> | undefined
  mount(defineComponent({ setup() { result = useShipmentCancel(() => 'sale-1'); return () => h('div') } }), {
    global: { plugins: [[VueQueryPlugin, { queryClient }]] },
  })
  return { composable: result!, invalidateQueries }
}

const shipment = { id: 'shp-1', provider: 'SKYDROPX' }
const cancelled = { id: 'shp-1', status: 'CANCELLED', refund: { status: 'REFUNDED', refundedCents: 31200 } }
const requested = { id: 'shp-1', status: 'CANCEL_REQUESTED', refund: { status: 'PENDING', refundedCents: null } }
const keysSent = () => api.cancel.mock.calls.map((call) => call[2] as string)

beforeEach(() => {
  vi.clearAllMocks()
  keySeq = 0
})

describe('useShipmentCancel — results', () => {
  it('200 CANCELLED: sends the reason with a key and refreshes the sale and the lists', async () => {
    api.cancel.mockResolvedValue({ httpStatus: 200, shipment: cancelled })
    const { composable, invalidateQueries } = setup()

    const result = await composable.cancel(shipment, '  El cliente canceló el pedido ')

    expect(api.cancel).toHaveBeenCalledWith('shp-1', { reason: 'El cliente canceló el pedido' }, 'key-1')
    expect(result).toEqual({ kind: 'cancelled', shipment: cancelled })
    const keys = invalidateQueries.mock.calls.map((call) => JSON.stringify((call[0] as { queryKey: unknown }).queryKey))
    expect(keys.some((k) => k.includes('detail') && k.includes('sale-1'))).toBe(true)
    expect(keys.some((k) => k.includes('confirmed'))).toBe(true)
  })

  it('202 CANCEL_REQUESTED is final for this dialog: no key held, never retried', async () => {
    api.cancel.mockResolvedValue({ httpStatus: 202, shipment: requested })
    const { composable } = setup()
    expect(await composable.cancel(shipment, 'Motivo válido')).toEqual({ kind: 'requested', shipment: requested })
    expect(composable.uncertain.value).toBe(false)
    expect(await composable.retry()).toEqual({ kind: 'pending' })
    expect(api.cancel).toHaveBeenCalledTimes(1)
  })

  it('a second click while the cancel is in flight sends nothing', async () => {
    let resolve!: (value: unknown) => void
    api.cancel.mockReturnValue(new Promise((r) => (resolve = r)))
    const { composable } = setup()
    const first = composable.cancel(shipment, 'Motivo válido')
    expect(composable.isPending.value).toBe(true)
    expect(await composable.cancel(shipment, 'Motivo válido')).toEqual({ kind: 'pending' })
    resolve({ httpStatus: 200, shipment: cancelled })
    await first
    expect(api.cancel).toHaveBeenCalledTimes(1)
  })

  it('a reason shorter than 3 characters is not sent', async () => {
    const { composable } = setup()
    expect(await composable.cancel(shipment, ' a ')).toMatchObject({ kind: 'error', code: 'CANCEL_REASON_REQUIRED' })
    expect(api.cancel).not.toHaveBeenCalled()
  })
})

describe('useShipmentCancel — Idempotency-Key', () => {
  it.each([
    ['network', httpError(null)],
    ['500', httpError(500, { statusCode: 500, message: 'Internal server error' })],
    ['504 without a provider code', httpError(504)],
    ['IDEMPOTENCY_KEY_IN_FLIGHT', httpError(409, { code: 'IDEMPOTENCY_KEY_IN_FLIGHT' })],
  ])('%s is uncertain: retry() resends the same reason with the same key', async (_label, error) => {
    api.cancel.mockRejectedValueOnce(error).mockResolvedValueOnce({ httpStatus: 200, shipment: cancelled })
    const { composable } = setup()

    const first = await composable.cancel(shipment, 'Motivo válido')
    expect(first).toMatchObject({ kind: 'error', uncertain: true })
    expect(composable.uncertain.value).toBe(true)
    expect(composable.heldReason.value).toBe('Motivo válido')

    expect(await composable.retry()).toEqual({ kind: 'cancelled', shipment: cancelled })
    expect(keysSent()).toEqual(['key-1', 'key-1'])
    expect(api.cancel.mock.calls[1]![1]).toEqual({ reason: 'Motivo válido' })
    expect(composable.uncertain.value).toBe(false)
  })

  it('while a key is held the body is locked: another reason is not sent', async () => {
    api.cancel.mockRejectedValueOnce(httpError(null))
    const { composable } = setup()
    await composable.cancel(shipment, 'Motivo válido')
    expect(await composable.cancel(shipment, 'Otro motivo')).toEqual({ kind: 'pending' })
    expect(api.cancel).toHaveBeenCalledTimes(1)
  })

  it('a held key survives reopening the dialog (reset is not called on the held attempt)', async () => {
    api.cancel.mockRejectedValueOnce(httpError(null)).mockResolvedValueOnce({ httpStatus: 200, shipment: cancelled })
    const { composable } = setup()
    await composable.cancel(shipment, 'Motivo válido')
    // Same reason again (e.g. the dialog re-submits the locked reason): same key.
    await composable.cancel(shipment, 'Motivo válido')
    expect(keysSent()).toEqual(['key-1', 'key-1'])
  })

  it.each([
    [502, 'PROVIDER_ERROR'],
    [503, 'PROVIDER_NOT_CONNECTED'],
    [503, 'PROVIDER_AUTH_FAILED'],
  ])('%i %s is definite: nothing held, the next attempt gets a fresh key', async (status, code) => {
    api.cancel.mockRejectedValueOnce(httpError(status, { code, details: { provider: 'SKYDROPX' } })).mockResolvedValueOnce({ httpStatus: 200, shipment: cancelled })
    const { composable } = setup()
    const first = await composable.cancel(shipment, 'Motivo válido')
    expect(first).toMatchObject({ kind: 'error', code, uncertain: false })
    expect(composable.uncertain.value).toBe(false)
    await composable.cancel(shipment, 'Motivo válido')
    expect(keysSent()).toEqual(['key-1', 'key-2'])
  })
})

describe('useShipmentCancel — errors', () => {
  // T8 (EP audit): the provider text travels apart from the Spanish summary; the key rule is unchanged.
  it('502 PROVIDER_ERROR with provider text: providerText carries it verbatim, still definite', async () => {
    api.cancel.mockRejectedValueOnce(httpError(502, { code: 'PROVIDER_ERROR', details: { provider: 'ENVIOS_PERROS', message: 'Servicio no disponible' } }))
    const { composable } = setup()
    const result = await composable.cancel(shipment, 'Motivo válido')
    expect(result).toMatchObject({ kind: 'error', code: 'PROVIDER_ERROR', uncertain: false, providerText: 'Servicio no disponible' })
    expect((result as { message: string }).message).not.toContain('Servicio no disponible')
    expect(composable.uncertain.value).toBe(false)
  })

  it('409 CANCEL_WINDOW_EXPIRED names the last day and stops', async () => {
    api.cancel.mockRejectedValueOnce(httpError(409, { code: 'SHIPMENT_NOT_CANCELLABLE', details: { status: 'PURCHASED', reason: 'CANCEL_WINDOW_EXPIRED', cancellableUntil: '2026-12-04', message: null } }))
    const { composable } = setup()
    expect(await composable.cancel(shipment, 'Motivo válido')).toMatchObject({
      kind: 'error',
      stop: true,
      message: 'Ya pasó el plazo para cancelar esta guía (hasta 4 dic).',
      providerText: null,
    })
  })

  it.each([
    ['IN_TRANSIT', 'ya no se puede cancelar'],
    ['PROVIDER_REFUSED', 'Skydropx rechazó la cancelación: Paquete recolectado'],
    ['CANCELLATIONS_DISABLED', 'no tiene habilitadas las cancelaciones'],
    ['NOT_PURCHASED', 'no está comprada'],
    ['ALREADY_CANCELLED', 'ya estaba cancelada'],
  ])('409 SHIPMENT_NOT_CANCELLABLE %s → Spanish, stops and refreshes the sale', async (reason, text) => {
    api.cancel.mockRejectedValue(httpError(409, { code: 'SHIPMENT_NOT_CANCELLABLE', details: { status: 'PURCHASED', reason, message: 'Paquete recolectado' } }))
    const { composable, invalidateQueries } = setup()
    const result = await composable.cancel(shipment, 'Motivo válido')
    expect(result).toMatchObject({ kind: 'error', code: 'SHIPMENT_NOT_CANCELLABLE', stop: true, uncertain: false })
    expect((result as { message: string }).message).toContain(text)
    expect(invalidateQueries).toHaveBeenCalled()
  })

  it('409 SHIPMENT_CANCEL_IN_PROGRESS: «Ya hay una cancelación en curso», stops and refreshes', async () => {
    api.cancel.mockRejectedValue(httpError(409, { code: 'SHIPMENT_CANCEL_IN_PROGRESS', details: { shipmentId: 'shp-1' } }))
    const { composable, invalidateQueries } = setup()
    const result = await composable.cancel(shipment, 'Motivo válido')
    expect(result).toMatchObject({ kind: 'error', code: 'SHIPMENT_CANCEL_IN_PROGRESS', stop: true })
    expect((result as { message: string }).message).toContain('Ya hay una cancelación en curso')
    expect(invalidateQueries).toHaveBeenCalled()
    expect(composable.uncertain.value).toBe(false)
  })

  it('422 CANCEL_REASON_REQUIRED keeps the dialog editable', async () => {
    api.cancel.mockRejectedValue(httpError(422, { code: 'CANCEL_REASON_REQUIRED', details: { minLength: 3, maxLength: 200 } }))
    const { composable } = setup()
    const result = await composable.cancel(shipment, 'Motivo válido')
    expect(result).toMatchObject({ kind: 'error', code: 'CANCEL_REASON_REQUIRED', stop: false })
  })
})
