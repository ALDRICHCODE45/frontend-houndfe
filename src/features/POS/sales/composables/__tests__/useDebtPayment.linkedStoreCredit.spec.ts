// linked-customers T3b (handoff 76 §9.7; Risk item 1): «Registrar pago» (abono) with store credit of
// linked branches. A linked refusal reaches the sheet in words (`linkedStoreCreditError`), the sale is
// re-read and nothing is re-sent; a success with parts of another branch says them («Saldo a favor ·
// Sucursal Centro $130.00» from `storeCreditSources`) and refreshes every branch's customer and the
// inter-branch report. Without sources the composable behaves exactly as before.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { saleApi } from '../../api/sale.api'
import { useDebtPayment } from '../useDebtPayment'
import type { DebtPaymentPayload } from '../../interfaces/sale.types'
import type { StoreCreditSource } from '@/core/shared/components/payments/linkedStoreCredit'

const { addToast } = vi.hoisted(() => ({ addToast: vi.fn() }))
const invalidateQueries = vi.fn()
vi.mock('@nuxt/ui/runtime/composables/useToast.js', () => ({ useToast: () => ({ add: addToast }) }))
vi.mock('../../api/sale.api', () => ({ saleApi: { registerDebtPayment: vi.fn() } }))
vi.mock('@/features/auth/composables/useSafeTenantId', () => ({ useSafeTenantId: () => ({ value: 'tenant-1' }) }))
vi.mock('@tanstack/vue-query', async () => {
  const actual = await vi.importActual('@tanstack/vue-query')
  return { ...actual, useQueryClient: () => ({ invalidateQueries, setQueryData: vi.fn() }) }
})

const SOURCES: StoreCreditSource[] = [
  { tenantId: 'tenant-1', name: 'Sucursal Norte', balanceCents: 17000, current: true },
  { tenantId: 'centro', name: 'Sucursal Centro', balanceCents: 35000, current: false },
]

function mountComposable(sources: StoreCreditSource[] | null) {
  let result: ReturnType<typeof useDebtPayment> | undefined
  const TestComponent = defineComponent({
    setup() {
      result = useDebtPayment('sale-1', { customerId: () => 'c-1', linkedSources: () => sources })
      return () => h('div')
    },
  })
  mount(TestComponent, {
    global: { plugins: [[VueQueryPlugin, { queryClient: new QueryClient({ defaultOptions: { mutations: { retry: false } } }) }]] },
  })
  return result!
}

const http = (status: number, data: Record<string, unknown>) =>
  Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data } })
const LINKED_PAYLOAD: DebtPaymentPayload = {
  payments: [
    { method: 'store_credit', amountCents: 17000 },
    { method: 'store_credit', amountCents: 13000, sourceTenantId: 'centro' },
  ],
}

beforeEach(() => vi.clearAllMocks())

describe('useDebtPayment — linked store credit refusals', () => {
  it('422 STORE_CREDIT_INSUFFICIENT {tenantId}: in words, sale re-read, one request, no toast', async () => {
    vi.mocked(saleApi.registerDebtPayment).mockRejectedValue(
      http(422, { error: 'STORE_CREDIT_INSUFFICIENT', details: { tenantId: 'centro', availableCents: 9000 } }),
    )
    const debt = mountComposable(SOURCES)
    await debt.submitSafe({ payload: LINKED_PAYLOAD, idempotencyKey: 'k1' })
    expect(saleApi.registerDebtPayment).toHaveBeenCalledTimes(1)
    expect(debt.linkedStoreCreditError.value).toMatchObject({ code: 'STORE_CREDIT_INSUFFICIENT', tenantId: 'centro', availableCents: 9000 })
    expect(debt.linkedStoreCreditError.value?.message).toContain('Sucursal Centro ya no tiene ese saldo a favor')
    expect(debt.shouldClose.value).toBe(false)
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['sales', 'tenant-1', 'detail', 'sale-1'] })
    expect(addToast).not.toHaveBeenCalled()
  })

  it('409 CONCURRENT_UPDATE_CONFLICT: in words, never re-sent', async () => {
    vi.mocked(saleApi.registerDebtPayment).mockRejectedValue(http(409, { error: 'CONCURRENT_UPDATE_CONFLICT' }))
    const debt = mountComposable(SOURCES)
    await debt.submitSafe({ payload: LINKED_PAYLOAD, idempotencyKey: 'k1' })
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(saleApi.registerDebtPayment).toHaveBeenCalledTimes(1)
    expect(debt.linkedStoreCreditError.value?.code).toBe('CONCURRENT_UPDATE_CONFLICT')
  })

  it('without sources the linked reader is not used (main behavior)', async () => {
    vi.mocked(saleApi.registerDebtPayment).mockRejectedValue(
      http(422, { error: 'STORE_CREDIT_INSUFFICIENT', details: { tenantId: 'tenant-1', availableCents: 3000 } }),
    )
    const debt = mountComposable(null)
    await debt.submitSafe({ payload: { payments: [{ method: 'store_credit', amountCents: 5000 }] }, idempotencyKey: 'k1' })
    expect(debt.linkedStoreCreditError.value).toBeNull()
    expect(debt.storeCreditError.value).toEqual({ code: 'STORE_CREDIT_INSUFFICIENT', availableCents: 3000 })
  })
})

describe('useDebtPayment — linked store credit success', () => {
  it('names each part from `storeCreditSources` and refreshes every branch and the report', async () => {
    vi.mocked(saleApi.registerDebtPayment).mockResolvedValue({
      saleId: 'sale-1', paidCents: 30000, debtCents: 0, totalCents: 30000, paymentStatus: 'PAID', paymentIds: ['p1', 'p2'],
      storeCreditAppliedCents: 30000, storeCreditBalanceCents: 0,
      storeCreditSources: [{ tenantId: 'centro', appliedCents: 13000, balanceAfterCents: 22000 }],
    })
    const debt = mountComposable(SOURCES)
    await debt.submitSafe({ payload: LINKED_PAYLOAD, idempotencyKey: 'k1' })
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Venta pagada',
      description: 'Saldo a favor · Sucursal Norte $170.00 · Saldo a favor · Sucursal Centro $130.00',
    }))
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['customers'] })
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['inter-branch', 'tenant-1'] })
  })

  it('this branch only: the toast and refreshes are as before', async () => {
    vi.mocked(saleApi.registerDebtPayment).mockResolvedValue({
      saleId: 'sale-1', paidCents: 5000, debtCents: 0, totalCents: 5000, paymentStatus: 'PAID', paymentIds: ['p1'],
      storeCreditAppliedCents: 5000, storeCreditBalanceCents: 12000,
    })
    const debt = mountComposable(SOURCES)
    await debt.submitSafe({ payload: { payments: [{ method: 'store_credit', amountCents: 5000 }] }, idempotencyKey: 'k1' })
    expect(addToast).toHaveBeenCalledWith({ title: 'Venta pagada', color: 'success' })
    expect(invalidateQueries).not.toHaveBeenCalledWith({ queryKey: ['inter-branch', 'tenant-1'] })
  })
})
