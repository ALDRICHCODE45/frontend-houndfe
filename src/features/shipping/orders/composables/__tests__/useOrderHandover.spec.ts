// T4b (S3, S6): «Entregar pedido» — POST /sales/:id/handover (handoff 36 §2). One Idempotency-Key
// per attempt, reused only to retry that same attempt; ORDER_BALANCE_DUE and HANDOVER_NOT_ALLOWED
// map to their own results; an already delivered order (200) is a success.
import { AxiosError, AxiosHeaders } from 'axios'
import { beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mount } from '@vue/test-utils'
import { computed, defineComponent, h } from 'vue'
import { useOrderHandover } from '../useOrderHandover'

const api = vi.hoisted(() => ({ handover: vi.fn() }))
vi.mock('../../api/orders.api', () => ({ ordersApi: api }))
vi.mock('@/features/auth/composables/useSafeTenantId', () => ({
  useSafeTenantId: () => computed(() => 'tenant-1'),
}))

const toastAdd = vi.fn()
vi.mock('@nuxt/ui/composables/useToast', () => ({ useToast: () => ({ add: toastAdd }) }))

let keySeq = 0
vi.mock('@/features/POS/sales/utils/idempotency.utils', () => ({ newIdempotencyKey: () => `key-${++keySeq}` }))

const delivered = {
  saleId: 'sale-1',
  deliveryStatus: 'DELIVERED',
  totalCents: 1000,
  paidCents: 1000,
  debtCents: 0,
  paymentStatus: 'PAID',
  paymentIds: [],
}

function httpError(status: number | null, data?: unknown): AxiosError {
  const error = new AxiosError('fail', status === null ? 'ERR_NETWORK' : 'ERR_BAD_RESPONSE')
  if (status !== null) {
    error.response = { status, data, statusText: '', headers: {}, config: { headers: new AxiosHeaders() } }
  }
  return error
}

function mountComposable() {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  const invalidateQueries = vi.spyOn(queryClient, 'invalidateQueries')
  let result: ReturnType<typeof useOrderHandover> | undefined
  mount(
    defineComponent({
      setup() {
        result = useOrderHandover(() => 'sale-1')
        return () => h('div')
      },
    }),
    { global: { plugins: [[VueQueryPlugin, { queryClient }]] } },
  )
  return { composable: result!, invalidateQueries }
}

function keysSent(): string[] {
  return api.handover.mock.calls.map((call) => call[2])
}
const invalidated = (spy: MockInstance) =>
  spy.mock.calls.map((call) => ((call[0] as { queryKey: unknown[] }).queryKey ?? []).join('|'))

beforeEach(() => {
  vi.clearAllMocks()
  keySeq = 0
})

describe('useOrderHandover', () => {
  it('hands over with a fresh key and refreshes the detail and the lists', async () => {
    api.handover.mockResolvedValue(delivered)
    const { composable, invalidateQueries } = mountComposable()

    const result = await composable.handover({})

    expect(result).toEqual({ ok: true, response: delivered })
    expect(api.handover).toHaveBeenCalledWith('sale-1', {}, 'key-1')
    const keys = invalidated(invalidateQueries)
    expect(keys).toContain('sales|tenant-1|detail|sale-1')
    expect(keys.some((key) => key.startsWith('sales|tenant-1|confirmed'))).toBe(true)
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ title: 'Pedido entregado', color: 'success' }))
  })

  it('says the balance was collected when the handover carried a payment', async () => {
    api.handover.mockResolvedValue({ ...delivered, paymentIds: ['p-1'] })
    const { composable } = mountComposable()
    await composable.handover({ payments: [{ method: 'cash', amountCents: 700 }], cashSessionId: 'cs-1' })
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ title: 'Saldo cobrado y pedido entregado' }))
  })

  it('reuses the key to retry an uncertain attempt (network, 5xx, in flight) with the same body', async () => {
    api.handover
      .mockRejectedValueOnce(httpError(null))
      .mockRejectedValueOnce(httpError(503))
      .mockRejectedValueOnce(httpError(409, { error: 'IDEMPOTENCY_KEY_IN_FLIGHT', code: 'IDEMPOTENCY_KEY_IN_FLIGHT' }))
      .mockResolvedValueOnce(delivered)
    const { composable } = mountComposable()

    expect(await composable.handover({})).toMatchObject({ ok: false, code: 'NETWORK' })
    expect(await composable.handover({})).toMatchObject({ ok: false, code: 'NETWORK' })
    expect(await composable.handover({})).toMatchObject({ ok: false, code: 'IDEMPOTENCY_KEY_IN_FLIGHT' })
    expect(await composable.handover({})).toMatchObject({ ok: true })

    expect(keysSent()).toEqual(['key-1', 'key-1', 'key-1', 'key-1'])
  })

  it('takes a new key when the body changes or after a success', async () => {
    api.handover.mockRejectedValueOnce(httpError(null)).mockResolvedValue(delivered)
    const { composable } = mountComposable()

    await composable.handover({})
    await composable.handover({ payments: [{ method: 'transfer', amountCents: 500 }] })
    await composable.handover({})

    expect(keysSent()).toEqual(['key-1', 'key-2', 'key-3'])
  })

  it('takes a new key after resetAttempt (the dialog reopened)', async () => {
    api.handover.mockRejectedValueOnce(httpError(null)).mockResolvedValue(delivered)
    const { composable } = mountComposable()

    await composable.handover({})
    composable.resetAttempt()
    await composable.handover({})

    expect(keysSent()).toEqual(['key-1', 'key-2'])
  })

  it('maps ORDER_BALANCE_DUE with its openDebtCents, drops the key and refreshes the sale', async () => {
    api.handover
      .mockRejectedValueOnce(httpError(422, { error: 'ORDER_BALANCE_DUE', code: 'ORDER_BALANCE_DUE', details: { openDebtCents: 400 } }))
      .mockResolvedValue(delivered)
    const { composable, invalidateQueries } = mountComposable()

    const result = await composable.handover({})
    expect(result).toEqual({ ok: false, code: 'ORDER_BALANCE_DUE', openDebtCents: 400, message: 'Aún falta cobrar $4.00 para entregar el pedido.' })
    expect(invalidated(invalidateQueries)).toContain('sales|tenant-1|detail|sale-1')

    await composable.handover({})
    expect(keysSent()).toEqual(['key-1', 'key-2'])
  })

  it('maps HANDOVER_NOT_ALLOWED to a closing result with a Spanish message', async () => {
    api.handover.mockRejectedValue(
      httpError(422, { error: 'HANDOVER_NOT_ALLOWED', code: 'HANDOVER_NOT_ALLOWED', details: { deliveryMethod: 'CARRIER', deliveryStatus: 'PENDING' } }),
    )
    const { composable } = mountComposable()

    const result = await composable.handover({})
    expect(result).toMatchObject({ ok: false, code: 'HANDOVER_NOT_ALLOWED', closes: true })
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ color: 'error' }))
  })

  it('maps a payment code (PAYMENT_EXCEEDS_DEBT) to an inline Spanish message, never the raw code', async () => {
    api.handover.mockRejectedValue(httpError(422, { error: 'PAYMENT_EXCEEDS_DEBT', code: 'PAYMENT_EXCEEDS_DEBT' }))
    const { composable } = mountComposable()

    const result = await composable.handover({ payments: [{ method: 'cash', amountCents: 99999 }] })
    expect(result).toMatchObject({ ok: false, code: 'PAYMENT_EXCEEDS_DEBT' })
    expect((result as { message: string }).message).not.toContain('PAYMENT_EXCEEDS_DEBT')
  })
})

// reserved-stock T1/T2 (handoff 70 §4, §8.4, §9): the delivery converts reserved stock; a sale with a
// shortage is refused until it is re-reserved.
describe('useOrderHandover — reserved stock', () => {
  it('reloads every stock reading after a handover', async () => {
    api.handover.mockResolvedValue(delivered)
    const { composable, invalidateQueries } = mountComposable()
    await composable.handover({})
    const keys = invalidated(invalidateQueries)
    expect(keys).toContain('products|tenant-1')
    expect(keys).toContain('inventory-stock')
  })

  it('explains 409 SALE_STOCK_SHORTAGE inline, drops the key and reloads the sale', async () => {
    api.handover.mockRejectedValueOnce(httpError(409, {
      statusCode: 409, error: 'SALE_STOCK_SHORTAGE', code: 'SALE_STOCK_SHORTAGE', message: 'SALE_STOCK_SHORTAGE',
      details: [{ productId: 'p1', variantId: null, missing: 2, available: 0 }],
    })).mockResolvedValueOnce(delivered)
    const { composable, invalidateQueries } = mountComposable()
    const result = await composable.handover({})
    expect(result).toEqual({
      ok: false,
      code: 'SALE_STOCK_SHORTAGE',
      message: 'No se puede entregar: faltan 2 unidades de un producto (disponibles: 0). Cuando haya stock, usa «Volver a apartar» en la venta.',
    })
    expect(invalidated(invalidateQueries)).toContain('sales|tenant-1|detail|sale-1')
    await composable.handover({})
    expect(keysSent()).toEqual(['key-1', 'key-2'])
  })

  it('names the product when the caller knows the lines', async () => {
    api.handover.mockRejectedValueOnce(httpError(409, {
      code: 'SALE_STOCK_SHORTAGE', details: [{ productId: 'p1', variantId: null, missing: 2, available: 0 }],
    }))
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
    let result: ReturnType<typeof useOrderHandover> | undefined
    mount(defineComponent({
      setup() {
        result = useOrderHandover(() => 'sale-1', () => [{ productName: 'Croquetas 20 kg', variantName: null, stockShortageQuantity: 2 }])
        return () => h('div')
      },
    }), { global: { plugins: [[VueQueryPlugin, { queryClient }]] } })
    const outcome = await result!.handover({})
    expect(outcome.ok ? '' : outcome.message).toContain('faltan 2 de Croquetas 20 kg (disponibles: 0)')
  })
})
