// PCA-3 (promotion-capacity-alerts): cancellation mutation orchestration.
//
// Backend contract §2.8–2.9 + §3.3:
//   - The UI flow sends the reason the cashier chose (VENTAS-11), never a silent default.
//   - Success restores stock + promotion capacity, so the mutation must
//     invalidate: current sale detail, every confirmed-sale list slot, every
//     pending-refund queue slot, the dashboard recent/debt sale slots, all
//     active-tenant promotion slots (restored counters), branch sales summary
//     and the time-series analytics slots.
//   - IDEMPOTENCY_KEY_CONFLICT is surfaced honestly (never claim restoration)
//     and refreshes the affected sale state.
//   - SALE_NOT_FOUND and generic failures are handled safely (no restoration
//     claim, modal stays open via the `undefined` return).

import { beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mount } from '@vue/test-utils'
import { computed, defineComponent, h } from 'vue'
import { saleApi } from '../../api/sale.api'
import { useSaleCancellation } from '../useSaleCancellation'
import { saleQueryKeys } from '@/core/shared/constants/query-keys'
import type { SaleCancellationResponse } from '../../interfaces/sale.types'

vi.mock('../../api/sale.api', () => ({
  saleApi: {
    cancelSale: vi.fn(),
  },
}))

vi.mock('@/features/auth/composables/useSafeTenantId', () => ({
  useSafeTenantId: () => computed(() => 'tenant-1'),
}))

const toastAddMock = vi.fn()
vi.mock('@nuxt/ui/composables/useToast', () => ({
  useToast: () => ({ add: toastAddMock }),
}))

const response: SaleCancellationResponse = {
  saleId: 'sale-1',
  status: 'CANCELED',
  refundedCents: 127000,
  restockedItems: [
    { productId: 'prod-1', variantId: null, quantity: 2 },
    { productId: 'prod-2', variantId: 'var-1', quantity: 1 },
  ],
  canceledAt: '2026-09-21T18:04:11.482Z',
}

function mountComposable(saleIdRef: () => string, options?: Parameters<typeof useSaleCancellation>[1]) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false, retryDelay: 0 },
    },
  })
  const invalidateQueries = vi.spyOn(queryClient, 'invalidateQueries')
  let result: ReturnType<typeof useSaleCancellation> | undefined

  const TestComponent = defineComponent({
    setup() {
      result = useSaleCancellation(computed(() => saleIdRef()), options)
      return () => h('div')
    },
  })

  mount(TestComponent, {
    global: {
      plugins: [[VueQueryPlugin, { queryClient }]],
    },
  })

  return { composable: result!, invalidateQueries, queryClient }
}

function invalidatedKeys(spy: MockInstance): unknown[][] {
  return spy.mock.calls.map((call) => {
    const options = call[0] as { queryKey: readonly unknown[] } | undefined
    return (options?.queryKey ?? []) as unknown[]
  })
}

describe('useSaleCancellation (PCA-3)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    toastAddMock.mockReset()
  })

  it('sends the reason the cashier chose (VENTAS-11)', async () => {
    vi.mocked(saleApi.cancelSale).mockResolvedValue(response)
    const { composable } = mountComposable(() => 'sale-1')

    await composable.cancelSale('DUPLICATE_SALE')

    expect(saleApi.cancelSale).toHaveBeenCalledWith('sale-1', { reason: 'DUPLICATE_SALE' })
  })

  it('D8 (handoff 58): sends the note with the reason', async () => {
    vi.mocked(saleApi.cancelSale).mockResolvedValue(response)
    const { composable } = mountComposable(() => 'sale-1')

    await composable.cancelSale('OTHER', 'El cliente se llevó otro modelo')

    expect(saleApi.cancelSale).toHaveBeenCalledWith('sale-1', { reason: 'OTHER', cancelNote: 'El cliente se llevó otro modelo' })
  })

  // VENTAS-03 / D8: shipped sales and delivered orders still answer 409 SALE_DELIVERED_CANNOT_CANCEL;
  // «Reintenta» never helped, so the real reason is shown.
  it('explains a delivered sale instead of asking to retry', async () => {
    vi.mocked(saleApi.cancelSale).mockRejectedValue({
      response: { status: 409, data: { statusCode: 409, error: 'SALE_DELIVERED_CANNOT_CANCEL', message: 'Sale delivered' } },
    })
    const { composable } = mountComposable(() => 'sale-1')

    expect(await composable.cancelSale('CUSTOMER_REQUEST')).toBeUndefined()

    expect(toastAddMock).toHaveBeenCalledExactlyOnceWith({
      title: 'No se pudo cancelar la venta',
      description:
        'Esta venta ya salió como pedido, venta en línea o envío, así que no se puede cancelar desde aquí. No se cambió nada.',
      color: 'error',
    })
  })

  it('shows the server reason of any other refusal instead of «Reintenta»', async () => {
    vi.mocked(saleApi.cancelSale).mockRejectedValue({
      response: { status: 422, data: { statusCode: 422, error: 'SOME_RULE', message: 'La venta tiene un reembolso en curso.' } },
    })
    const { composable } = mountComposable(() => 'sale-1')

    await composable.cancelSale('CUSTOMER_REQUEST')

    expect(toastAddMock).toHaveBeenCalledExactlyOnceWith({
      title: 'No se pudo cancelar la venta',
      description: 'La venta tiene un reembolso en curso.',
      color: 'error',
    })
  })

  it('always cancels with the exact CUSTOMER_REQUEST body and returns the response', async () => {
    vi.mocked(saleApi.cancelSale).mockResolvedValue(response)
    const { composable } = mountComposable(() => 'sale-1')

    const result = await composable.cancelSale('CUSTOMER_REQUEST')

    expect(saleApi.cancelSale).toHaveBeenCalledTimes(1)
    expect(saleApi.cancelSale).toHaveBeenCalledWith('sale-1', { reason: 'CUSTOMER_REQUEST' })
    expect(result).toEqual(response)
  })

  it('invalidates every affected cache slot on success, scoped to the active tenant', async () => {
    vi.mocked(saleApi.cancelSale).mockResolvedValue(response)
    const { composable, invalidateQueries } = mountComposable(() => 'sale-1')

    await composable.cancelSale('CUSTOMER_REQUEST')

    const keys = invalidatedKeys(invalidateQueries)
    for (const expected of [
      ['sales', 'tenant-1', 'detail', 'sale-1'],
      ['sales', 'tenant-1', 'confirmed'],
      ['sales', 'tenant-1', 'pending-refunds'],
      ['sales', 'tenant-1', 'dashboard-recent'],
      ['sales', 'tenant-1', 'dashboard-debt'],
      ['promotions', 'tenant-1'],
      ['analytics', 'tenant-1', 'sales-summary'],
      ['analytics', 'tenant-1', 'sales-timeseries'],
    ]) {
      expect(keys).toContainEqual(expected)
    }
    // Tenant isolation: every invalidated key carries the active tenant and no
    // other tenant value leaks into a slot.
    expect(JSON.stringify(keys)).not.toContain('tenant-2')
  })

  it('surfaces a success toast with the authoritative refundedCents and restored units', async () => {
    vi.mocked(saleApi.cancelSale).mockResolvedValue(response)
    const { composable } = mountComposable(() => 'sale-1')

    await composable.cancelSale('CUSTOMER_REQUEST')

    expect(toastAddMock).toHaveBeenCalledTimes(1)
    const toast = toastAddMock.mock.calls[0]?.[0] as { color: string; description: string }
    expect(toast.color).toBe('success')
    // The full phrase is asserted on purpose: the refunded amount also renders a
    // "2" ($1,270.00), so a loose /2/ match would pass even with a wrong count.
    // VENTAS-11: nothing is refunded yet — the money becomes a pending refund.
    expect(toast.description).toBe('Reembolso pendiente: $1,270.00 · 3 unidades restauradas')
    expect(toast.description).not.toContain('reembolsados')
  })

  it('sums the authoritative restored units instead of counting restocked rows', async () => {
    vi.mocked(saleApi.cancelSale).mockResolvedValue(response)
    const { composable } = mountComposable(() => 'sale-1')

    await composable.cancelSale('CUSTOMER_REQUEST')

    const toast = toastAddMock.mock.calls[0]?.[0] as { color: string; description: string }
    expect(toast.color).toBe('success')
    // Rows are quantity 2 + quantity 1 → three restored units, not two rows.
    expect(toast.description).toContain('3 unidades restauradas')
    expect(toast.description).not.toContain('2 unidades restauradas')
  })

  it('uses singular wording for exactly one restored unit', async () => {
    vi.mocked(saleApi.cancelSale).mockResolvedValue({
      ...response,
      restockedItems: [{ productId: 'prod-1', variantId: null, quantity: 1 }],
    })
    const { composable } = mountComposable(() => 'sale-1')

    await composable.cancelSale('CUSTOMER_REQUEST')

    const toast = toastAddMock.mock.calls[0]?.[0] as { description: string }
    expect(toast.description).toContain('1 unidad restaurada')
    expect(toast.description).not.toContain('unidades restauradas')
  })

  it('does not invent a restocked count when the response restores nothing', async () => {
    vi.mocked(saleApi.cancelSale).mockResolvedValue({
      ...response,
      refundedCents: 0,
      restockedItems: [],
    })
    const { composable } = mountComposable(() => 'sale-1')

    await composable.cancelSale('CUSTOMER_REQUEST')

    const toast = toastAddMock.mock.calls[0]?.[0] as { color: string; description: string }
    expect(toast.color).toBe('success')
    expect(toast.description).toBe('No había pagos que devolver.')
    expect(toast.description).not.toMatch(/restaurad/i)
  })

  it('warns honestly on IDEMPOTENCY_KEY_CONFLICT and refreshes without claiming restoration', async () => {
    vi.mocked(saleApi.cancelSale).mockRejectedValue({
      response: { status: 409, data: { error: 'IDEMPOTENCY_KEY_CONFLICT' } },
    })
    const { composable, invalidateQueries } = mountComposable(() => 'sale-1')

    const result = await composable.cancelSale('CUSTOMER_REQUEST')

    expect(result).toBeUndefined()
    const toast = toastAddMock.mock.calls[0]?.[0] as { color: string; description: string }
    expect(toast.color).toBe('warning')
    expect(`${toast.description}`.toLowerCase()).not.toMatch(/restaurad|restored/)
    const keys = invalidatedKeys(invalidateQueries)
    expect(keys).toContainEqual(['sales', 'tenant-1', 'detail', 'sale-1'])
    expect(keys).toContainEqual(['sales', 'tenant-1', 'confirmed'])
  })

  it('handles SALE_NOT_FOUND safely and refreshes the affected sale state', async () => {
    vi.mocked(saleApi.cancelSale).mockRejectedValue({
      response: { status: 404, data: { error: 'SALE_NOT_FOUND' } },
    })
    const { composable, invalidateQueries } = mountComposable(() => 'sale-1')

    const result = await composable.cancelSale('CUSTOMER_REQUEST')

    expect(result).toBeUndefined()
    expect(toastAddMock).toHaveBeenCalledWith(expect.objectContaining({ color: 'error' }))
    const keys = invalidatedKeys(invalidateQueries)
    expect(keys).toContainEqual(['sales', 'tenant-1', 'detail', 'sale-1'])
    expect(keys).toContainEqual(['sales', 'tenant-1', 'confirmed'])
  })

  it('explains RESTOCK_TARGET_HAS_VARIANTS without canceling or refreshing the unchanged sale', async () => {
    vi.mocked(saleApi.cancelSale).mockRejectedValue({
      response: {
        status: 422,
        data: {
          statusCode: 422,
          error: 'RESTOCK_TARGET_HAS_VARIANTS',
          message: 'Cannot restore stock to Product Producto de prueba because it now has Variants',
          timestamp: '2026-10-27T17:30:00.000Z',
          productId: '00000000-0000-4000-8000-000000000001',
        },
      },
    })
    const { composable, invalidateQueries } = mountComposable(() => 'sale-1')

    const result = await composable.cancelSale('CUSTOMER_REQUEST')

    // The caller closes the confirmation only on a truthy success response.
    expect(result).toBeUndefined()
    expect(composable.isPending.value).toBe(false)
    expect(invalidateQueries).not.toHaveBeenCalled()
    expect(saleApi.cancelSale).toHaveBeenCalledTimes(1)
    expect(toastAddMock).toHaveBeenCalledExactlyOnceWith({
      title: 'No se pudo cancelar la venta',
      description:
        'No se realizó la cancelación porque un producto ahora tiene variantes y no se puede restaurar su stock. La venta permanece sin cambios.',
      color: 'error',
    })
  })

  it.each([null, undefined, {}, { response: { data: { error: 'UNKNOWN_CODE' } } }])(
    'preserves generic feedback for unknown rejection %j',
    async (error) => {
      vi.mocked(saleApi.cancelSale).mockRejectedValue(error)
      const { composable, invalidateQueries } = mountComposable(() => 'sale-1')
      expect(await composable.cancelSale('CUSTOMER_REQUEST')).toBeUndefined()
      expect(invalidateQueries).not.toHaveBeenCalled()
      expect(toastAddMock).toHaveBeenCalledExactlyOnceWith({
        title: 'No se pudo cancelar la venta',
        description: 'Reintenta en unos segundos.',
        color: 'error',
      })
    },
  )

  it('handles a generic failure with an error toast and no restoration claim', async () => {
    vi.mocked(saleApi.cancelSale).mockRejectedValue(new Error('boom'))
    const { composable } = mountComposable(() => 'sale-1')

    const result = await composable.cancelSale('CUSTOMER_REQUEST')

    expect(result).toBeUndefined()
    const toast = toastAddMock.mock.calls[0]?.[0] as { color: string; description?: string }
    expect(toast.color).toBe('error')
    expect(`${toast.description ?? ''}`.toLowerCase()).not.toMatch(/restaurad|restored/)
  })

  // ODD pos-orders-shipping T7 (handoff 39 §3): a sale with an active carrier label refuses the
  // cancel with 409 SHIPMENT_ACTIVE { shipmentId }; nothing was cancelled.
  describe('SHIPMENT_ACTIVE (active carrier label)', () => {
    const shipmentActive = {
      response: {
        status: 409,
        data: { statusCode: 409, error: 'SHIPMENT_ACTIVE', code: 'SHIPMENT_ACTIVE', message: 'Cancel the shipment first', details: { shipmentId: 'shp-1' } },
      },
    }

    it('says «Primero cancela la guía de este pedido», never claims a cancellation and refreshes the sale', async () => {
      vi.mocked(saleApi.cancelSale).mockRejectedValue(shipmentActive)
      const { composable, invalidateQueries } = mountComposable(() => 'sale-1')

      expect(await composable.cancelSale('CUSTOMER_REQUEST')).toBeUndefined()
      expect(toastAddMock).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ title: 'Primero cancela la guía de este pedido', color: 'warning' }),
      )
      const toast = toastAddMock.mock.calls[0]?.[0] as { description: string }
      expect(toast.description.toLowerCase()).not.toMatch(/reembolsad|restaurad/)
      const keys = invalidatedKeys(invalidateQueries)
      expect(keys).toContainEqual(['sales', 'tenant-1', 'detail', 'sale-1'])
      // Stock / promotions were not touched: their slots are not invalidated.
      expect(keys).not.toContainEqual(['promotions', 'tenant-1'])
    })

    it('hands the shipment id to the caller so it can point at «Cancelar guía»', async () => {
      vi.mocked(saleApi.cancelSale).mockRejectedValue(shipmentActive)
      const onShipmentActive = vi.fn()
      const { composable } = mountComposable(() => 'sale-1', { onShipmentActive })
      await composable.cancelSale('CUSTOMER_REQUEST')
      expect(onShipmentActive).toHaveBeenCalledExactlyOnceWith('shp-1')
    })

    it('also reads the code from `error` alone (no details → null shipment id)', async () => {
      vi.mocked(saleApi.cancelSale).mockRejectedValue({ response: { status: 409, data: { error: 'SHIPMENT_ACTIVE' } } })
      const onShipmentActive = vi.fn()
      const { composable } = mountComposable(() => 'sale-1', { onShipmentActive })
      await composable.cancelSale('CUSTOMER_REQUEST')
      expect(onShipmentActive).toHaveBeenCalledExactlyOnceWith(null)
    })

    it('regression: a counter sale cancellation never calls the shipment callback', async () => {
      vi.mocked(saleApi.cancelSale).mockResolvedValue(response)
      const onShipmentActive = vi.fn()
      const { composable } = mountComposable(() => 'sale-1', { onShipmentActive })
      expect(await composable.cancelSale('CUSTOMER_REQUEST')).toEqual(response)
      expect(saleApi.cancelSale).toHaveBeenCalledWith('sale-1', { reason: 'CUSTOMER_REQUEST' })
      expect(onShipmentActive).not.toHaveBeenCalled()
      expect(toastAddMock).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ title: 'Venta cancelada', color: 'success' }))
    })
  })

  it('keeps the pending flag reactive while the request is in flight', async () => {
    let resolve!: (value: SaleCancellationResponse) => void
    vi.mocked(saleApi.cancelSale).mockImplementation(
      () => new Promise<SaleCancellationResponse>((r) => (resolve = r)),
    )
    const { composable } = mountComposable(() => 'sale-1')

    const pending = composable.cancelSale('CUSTOMER_REQUEST')
    await Promise.resolve()
    expect(composable.isPending.value).toBe(true)

    resolve(response)
    await pending
    expect(composable.isPending.value).toBe(false)
  })
})

// bulk-selling verify item 3: restored stock comes back in base units (grams on a bulk line, packs ×
// base on a presentation line); the toast counts pieces, a weight line as 1, never «400 unidades».
describe('useSaleCancellation — bulk lines in the restored count', () => {
  beforeEach(() => vi.clearAllMocks())

  it('a weight line counts as 1 piece and a presentation line as its packs', async () => {
    vi.mocked(saleApi.cancelSale).mockResolvedValue({
      ...response,
      restockedItems: [
        { productId: 'g1', variantId: null, quantity: 400 },
        { productId: 'g2', variantId: null, quantity: 800 },
        { productId: 'prod-1', variantId: null, quantity: 2 },
      ],
    })
    const { composable, queryClient } = mountComposable(() => 'sale-1')
    queryClient.setQueryData(saleQueryKeys.detail('tenant-1', 'sale-1'), {
      id: 'sale-1',
      items: [
        { productId: 'g1', variantId: null, quantity: 400, quantityScale: 1000, displayUnit: 'kg', presentation: null },
        {
          productId: 'g2', variantId: null, quantity: 2, quantityScale: 1, displayUnit: null,
          presentation: { id: 'pr', name: 'Bolsa', baseQuantity: 400, baseQuantityDisplay: '0.400', displayUnit: 'kg' },
        },
        { productId: 'prod-1', variantId: null, quantity: 2 },
      ],
    })
    await composable.cancelSale('CUSTOMER_REQUEST')
    const toast = toastAddMock.mock.calls[0]?.[0] as { description: string }
    expect(toast.description).toContain('5 unidades restauradas')
    expect(toast.description).not.toContain('1202')
  })

  // ODD move-sale T3 (doc 79 §11): the sale was moved meanwhile.
  it('422 SALE_MOVED says it in words and re-reads the sale', async () => {
    vi.mocked(saleApi.cancelSale).mockRejectedValue({ response: { status: 422, data: { statusCode: 422, error: 'SALE_MOVED', message: 'SALE_MOVED' } } })
    const { composable, invalidateQueries } = mountComposable(() => 'sale-1')
    expect(await composable.cancelSale('CUSTOMER_REQUEST')).toBeUndefined()
    expect(toastAddMock).toHaveBeenCalledExactlyOnceWith({
      title: 'Esta venta se movió a otra sucursal',
      description: 'Quedó solo para consulta: ya no se puede cambiar aquí. No se cambió nada.',
      color: 'warning',
    })
    expect(invalidatedKeys(invalidateQueries)).toContainEqual(saleQueryKeys.detail('tenant-1', 'sale-1'))
  })
})
