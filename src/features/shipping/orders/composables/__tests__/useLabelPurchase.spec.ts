// T5 (S4, S10; risk 1 — a label spends provider balance): POST /sales/:id/shipments (handoff 37 §2).
// One Idempotency-Key per purchase attempt (same body), reused ONLY to retry that attempt after an
// uncertain result (network, 5xx, IDEMPOTENCY_KEY_IN_FLIGHT); a confirmed cost increase resends the
// same body with acceptCostCents and a NEW key; a 202 PURCHASE_UNKNOWN is never retried.
import { AxiosError, AxiosHeaders } from 'axios'
import { beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mount } from '@vue/test-utils'
import { computed, defineComponent, h } from 'vue'
import { useLabelPurchase } from '../useLabelPurchase'
import type { PurchaseLabelPayload } from '../../interfaces/shipments.types'

const api = vi.hoisted(() => ({ purchase: vi.fn() }))
vi.mock('../../api/shipments.api', () => ({ shipmentsApi: api }))
vi.mock('@/features/auth/composables/useSafeTenantId', () => ({
  useSafeTenantId: () => computed(() => 'tenant-1'),
}))

let keySeq = 0
vi.mock('@/features/POS/sales/utils/idempotency.utils', () => ({ newIdempotencyKey: () => `key-${++keySeq}` }))

const bought = { id: 'shp-1', status: 'PURCHASED', trackingNumber: '0010', carrier: 'Estafeta' }
const body: PurchaseLabelPayload = { labelFormat: 'thermal_4x6', cartaPorte: { satProductCode: '10121800', satUnitCode: 'H87' } }

function httpError(status: number | null, data?: unknown): AxiosError {
  const error = new AxiosError('fail', status === null ? 'ERR_NETWORK' : 'ERR_BAD_RESPONSE')
  if (status !== null) error.response = { status, data, statusText: '', headers: {}, config: { headers: new AxiosHeaders() } }
  return error
}

function mountComposable() {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  const invalidateQueries = vi.spyOn(queryClient, 'invalidateQueries')
  let result: ReturnType<typeof useLabelPurchase> | undefined
  mount(
    defineComponent({
      setup() {
        result = useLabelPurchase(() => 'sale-1')
        return () => h('div')
      },
    }),
    { global: { plugins: [[VueQueryPlugin, { queryClient }]] } },
  )
  return { composable: result!, invalidateQueries }
}

const keysSent = () => api.purchase.mock.calls.map((call) => call[2] as string)
const bodiesSent = () => api.purchase.mock.calls.map((call) => call[1] as PurchaseLabelPayload)
const invalidated = (spy: MockInstance) => spy.mock.calls.map((call) => JSON.stringify((call[0] as { queryKey: unknown }).queryKey))

beforeEach(() => {
  vi.clearAllMocks()
  keySeq = 0
})

describe('useLabelPurchase — bought', () => {
  it('201: returns the shipment, sends one key and refreshes the sale and the lists', async () => {
    api.purchase.mockResolvedValue({ httpStatus: 201, shipment: bought })
    const { composable, invalidateQueries } = mountComposable()

    const result = await composable.purchase(body)

    expect(result).toEqual({ kind: 'purchased', shipment: bought })
    expect(api.purchase).toHaveBeenCalledWith('sale-1', body, 'key-1')
    const keys = invalidated(invalidateQueries)
    expect(keys.some((k) => k.includes('"detail"') && k.includes('sale-1'))).toBe(true)
    expect(keys.some((k) => k.includes('confirmed'))).toBe(true)
  })

  it('a second click while the purchase is in flight sends nothing', async () => {
    let resolve!: (value: unknown) => void
    api.purchase.mockReturnValue(new Promise((r) => (resolve = r)))
    const { composable } = mountComposable()

    const first = composable.purchase(body)
    expect(composable.isPending.value).toBe(true)
    const second = await composable.purchase(body)
    expect(second).toEqual({ kind: 'pending' })
    resolve({ httpStatus: 201, shipment: bought })
    await first
    expect(api.purchase).toHaveBeenCalledTimes(1)
    expect(composable.isPending.value).toBe(false)
  })
})

describe('useLabelPurchase — Idempotency-Key reuse', () => {
  it.each([
    ['network', httpError(null)],
    ['5xx', httpError(500, { statusCode: 500, message: 'Internal server error' })],
    ['504 without a provider code', httpError(504)],
    ['in flight', httpError(409, { statusCode: 409, code: 'IDEMPOTENCY_KEY_IN_FLIGHT' })],
  ])('%s: the attempt is uncertain and retry() resends the SAME body with the SAME key', async (_label, error) => {
    api.purchase.mockRejectedValueOnce(error).mockResolvedValueOnce({ httpStatus: 201, shipment: bought })
    const { composable } = mountComposable()

    const failed = await composable.purchase(body)
    expect(failed).toMatchObject({ kind: 'error', uncertain: true })
    expect(composable.uncertain.value).toBe(true)

    const retried = await composable.retry()
    expect(retried).toEqual({ kind: 'purchased', shipment: bought })
    expect(keysSent()).toEqual(['key-1', 'key-1'])
    expect(bodiesSent()[1]).toEqual(body)
    expect(composable.uncertain.value).toBe(false)
  })

  it('after a definite rejection the key is dropped: the next attempt gets a new one', async () => {
    api.purchase
      .mockRejectedValueOnce(httpError(422, { statusCode: 422, code: 'CARTA_PORTE_REQUIRED', details: { missing: ['packageType'] } }))
      .mockResolvedValueOnce({ httpStatus: 201, shipment: bought })
    const { composable } = mountComposable()

    const failed = await composable.purchase(body)
    expect(failed).toMatchObject({ kind: 'error', code: 'CARTA_PORTE_REQUIRED', uncertain: false })
    expect(composable.uncertain.value).toBe(false)
    await composable.purchase({ ...body, cartaPorte: { ...body.cartaPorte, packageType: '4G' } })
    expect(keysSent()).toEqual(['key-1', 'key-2'])
  })

  it('the same body after a definite rejection is a new attempt too (new key)', async () => {
    api.purchase.mockRejectedValue(httpError(422, { statusCode: 422, code: 'PROVIDER_VALIDATION', details: { message: 'Nombre muy largo' } }))
    const { composable } = mountComposable()
    await composable.purchase(body)
    await composable.purchase(body)
    expect(keysSent()).toEqual(['key-1', 'key-2'])
  })

  // L18: 502 / provider 4xx are definite (nothing bought). «Reintentar» is a NEW attempt (fresh key),
  // so a stored error is never replayed in a loop; retry() (same key) is only for uncertain results.
  it.each([
    [502, 'PROVIDER_ERROR'],
    [422, 'PROVIDER_INSUFFICIENT_BALANCE'],
    [503, 'PROVIDER_NOT_CONNECTED'],
    [503, 'PROVIDER_AUTH_FAILED'],
  ])('%i %s is definite: no held key, the next attempt gets a fresh key', async (status, code) => {
    api.purchase.mockRejectedValueOnce(httpError(status, { statusCode: status, code, details: { provider: 'SKYDROPX' } })).mockResolvedValueOnce({ httpStatus: 201, shipment: bought })
    const { composable } = mountComposable()

    expect(await composable.purchase(body)).toMatchObject({ kind: 'error', code, uncertain: false })
    expect(composable.uncertain.value).toBe(false)
    expect(await composable.retry()).toEqual({ kind: 'pending' })
    expect(await composable.purchase(body)).toEqual({ kind: 'purchased', shipment: bought })
    expect(keysSent()).toEqual(['key-1', 'key-2'])
  })

  it('retry() without an uncertain attempt sends nothing', async () => {
    const { composable } = mountComposable()
    expect(await composable.retry()).toEqual({ kind: 'pending' })
    expect(api.purchase).not.toHaveBeenCalled()
  })

  it('reset() forgets the attempt (dialog reopened)', async () => {
    api.purchase.mockRejectedValueOnce(httpError(null)).mockResolvedValueOnce({ httpStatus: 201, shipment: bought })
    const { composable } = mountComposable()
    await composable.purchase(body)
    composable.reset()
    expect(composable.uncertain.value).toBe(false)
    await composable.purchase(body)
    expect(keysSent()).toEqual(['key-1', 'key-2'])
  })
})

describe('useLabelPurchase — cost increase (Q4)', () => {
  it('409 SHIPPING_COST_CHANGED asks to confirm; confirming resends the same body with acceptCostCents and a NEW key', async () => {
    api.purchase
      .mockRejectedValueOnce(httpError(409, { statusCode: 409, code: 'SHIPPING_COST_CHANGED', details: { quotedCostCents: 17680, currentCostCents: 19130 } }))
      .mockResolvedValueOnce({ httpStatus: 201, shipment: bought })
    const { composable } = mountComposable()

    const changed = await composable.purchase(body)
    expect(changed).toEqual({ kind: 'cost_changed', quotedCostCents: 17680, currentCostCents: 19130, shipping: null, insurance: null })
    expect(api.purchase).toHaveBeenCalledTimes(1)

    const result = await composable.confirmCostChange()
    expect(result).toEqual({ kind: 'purchased', shipment: bought })
    expect(bodiesSent()[1]).toEqual({ ...body, acceptCostCents: 19130 })
    expect(keysSent()).toEqual(['key-1', 'key-2'])
  })

  it('handoff 39 §7: carries the shipping / insurance breakdown; acceptCostCents is still the total', async () => {
    api.purchase
      .mockRejectedValueOnce(
        httpError(409, {
          code: 'SHIPPING_COST_CHANGED',
          details: { quotedCostCents: 22180, currentCostCents: 24130, shipping: { quotedCents: 17680, currentCents: 19130 }, insurance: null },
        }),
      )
      .mockResolvedValueOnce({ httpStatus: 201, shipment: bought })
    const { composable } = mountComposable()
    expect(await composable.purchase(body)).toEqual({
      kind: 'cost_changed',
      quotedCostCents: 22180,
      currentCostCents: 24130,
      shipping: { quotedCents: 17680, currentCents: 19130 },
      insurance: null,
    })
    await composable.confirmCostChange()
    expect(bodiesSent()[1]).toEqual({ ...body, acceptCostCents: 24130 })
  })

  it('a network failure on the confirmed resend keeps the confirmed body and its key for retry()', async () => {
    api.purchase
      .mockRejectedValueOnce(httpError(409, { code: 'SHIPPING_COST_CHANGED', details: { quotedCostCents: 100, currentCostCents: 150 } }))
      .mockRejectedValueOnce(httpError(null))
      .mockResolvedValueOnce({ httpStatus: 201, shipment: bought })
    const { composable } = mountComposable()
    await composable.purchase(body)
    await composable.confirmCostChange()
    await composable.retry()
    expect(keysSent()).toEqual(['key-1', 'key-2', 'key-2'])
    expect(bodiesSent()[2]).toEqual({ ...body, acceptCostCents: 150 })
  })

  it('confirmCostChange() without a pending increase sends nothing', async () => {
    const { composable } = mountComposable()
    expect(await composable.confirmCostChange()).toEqual({ kind: 'pending' })
    expect(api.purchase).not.toHaveBeenCalled()
  })
})

describe('useLabelPurchase — uncertain purchase (202)', () => {
  it('returns unknown, never retries, refreshes, and drops the attempt', async () => {
    const unknown = { ...bought, status: 'PURCHASE_UNKNOWN', trackingNumber: null }
    api.purchase.mockResolvedValue({ httpStatus: 202, shipment: unknown })
    const { composable, invalidateQueries } = mountComposable()

    const result = await composable.purchase(body)
    await new Promise((r) => setTimeout(r, 0))

    expect(result).toEqual({ kind: 'unknown', shipment: unknown })
    expect(api.purchase).toHaveBeenCalledTimes(1)
    expect(composable.uncertain.value).toBe(false)
    expect(invalidated(invalidateQueries).some((k) => k.includes('sale-1'))).toBe(true)
    expect(await composable.retry()).toEqual({ kind: 'pending' })
    expect(api.purchase).toHaveBeenCalledTimes(1)
  })
})

describe('useLabelPurchase — other results', () => {
  it('ORDER_BALANCE_DUE carries the open balance', async () => {
    api.purchase.mockRejectedValue(httpError(422, { statusCode: 422, code: 'ORDER_BALANCE_DUE', details: { openDebtCents: 5680 } }))
    const { composable } = mountComposable()
    const result = await composable.purchase(body)
    expect(result).toMatchObject({ kind: 'balance_due', openDebtCents: 5680 })
    expect((result as { message: string }).message).toContain('$56.80')
  })

  it('every error message is Spanish (PRODUCTION_PURCHASE_BLOCKED)', async () => {
    api.purchase.mockRejectedValue(httpError(403, { statusCode: 403, code: 'PRODUCTION_PURCHASE_BLOCKED', details: { provider: 'SKYDROPX', environment: 'production' } }))
    const { composable } = mountComposable()
    const result = await composable.purchase(body)
    expect(result).toMatchObject({ kind: 'error', code: 'PRODUCTION_PURCHASE_BLOCKED', uncertain: false })
    expect((result as { message: string }).message).toBe('Este ambiente no puede comprar guías reales.')
  })
})
