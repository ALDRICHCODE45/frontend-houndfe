// bot-cancellations-refunds T11 (doc 74 «Diferencias (T4)» 2–3): the payout creates a PENDING refund (no sale),
// so «Reembolsos» refreshes after it; the writes send the exact T4 bodies with the Idempotency-Key and
// their errors read `details`.
import { describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { saleQueryKeys } from '@/core/shared/constants/query-keys'
import { storeCreditWriteErrorMessage } from '../../utils/storeCreditForm'

const api = vi.hoisted(() => ({ getMovements: vi.fn(), adjust: vi.fn(), payout: vi.fn() }))
vi.mock('../../api/customer-store-credit.api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  customerStoreCreditApi: api,
}))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ currentTenantId: 'tenant-1', userCan: () => true }),
}))

const { useStoreCreditWrites } = await import('../useCustomerStoreCredit')

function mountWrites() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  let writes!: ReturnType<typeof useStoreCreditWrites>
  mount(defineComponent({ setup: () => ((writes = useStoreCreditWrites(() => 'c-1')), () => h('div')) }), {
    global: { plugins: [[VueQueryPlugin, { queryClient: client }]] },
  })
  return { writes, invalidate }
}

describe('useStoreCreditWrites (T4)', () => {
  it('a payout refreshes «Reembolsos» (the new PENDING refund) as well as the customer', async () => {
    api.payout.mockResolvedValue({ balanceCents: 37400, refundId: 'r-9' })
    const { writes, invalidate } = mountWrites()
    const body = {
      amountCents: 50000,
      reason: 'El cliente pidió su dinero',
      destination: { type: 'BANK_TRANSFER' as const, clabe: '012180001234567899', holderName: 'Juan Pérez López' },
    }
    await writes.payout(body, 'key-1')
    await flushPromises()
    expect(api.payout).toHaveBeenCalledWith('c-1', body, 'key-1')
    expect(invalidate).toHaveBeenCalledWith({ queryKey: saleQueryKeys.pendingRefundsPrefix('tenant-1') })
  })

  it('an adjustment sends {amountCents ±, reason} with the key and does not touch «Reembolsos»', async () => {
    api.adjust.mockResolvedValue({ balanceCents: 87400, movement: null })
    const { writes, invalidate } = mountWrites()
    await writes.adjust({ amountCents: -5000, reason: 'Corrección: se abonó dos veces' }, 'key-2')
    await flushPromises()
    expect(api.adjust).toHaveBeenCalledWith('c-1', { amountCents: -5000, reason: 'Corrección: se abonó dos veces' }, 'key-2')
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: saleQueryKeys.pendingRefundsPrefix('tenant-1') })
  })
})

describe('storeCreditWriteErrorMessage (T4 errors)', () => {
  const http = (status: number, data: Record<string, unknown>) => ({ isAxiosError: true, response: { status, data } })
  it.each([
    [http(422, { statusCode: 422, error: 'STORE_CREDIT_INSUFFICIENT', availableCents: 3000, details: { availableCents: 3000 } }), 'El saldo a favor disponible es $30.00.'],
    [http(404, { statusCode: 404, error: 'CUSTOMER_NOT_FOUND' }), 'El cliente ya no existe en esta sucursal.'],
    [http(400, { statusCode: 400, message: 'IDEMPOTENCY_KEY_REQUIRED', error: 'Bad Request' }), 'No se pudo enviar el cambio. Vuelve a intentarlo.'],
    [http(409, { statusCode: 409, error: 'IDEMPOTENCY_KEY_CONFLICT' }), 'Cambiaste los datos de un intento anterior. Revisa y vuelve a intentar.'],
  ])('%j', (error, message) => {
    expect(storeCreditWriteErrorMessage(error, 'payout')).toBe(message)
  })
})
