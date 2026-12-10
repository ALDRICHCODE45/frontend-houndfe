// bot-cancellations-refunds T11 (doc 74 «Diferencias (T4)» 5): the store-credit refusals of «Registrar pago»
// reach the sheet as `storeCreditError` (no generic toast), and the sale detail is re-read.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mount, flushPromises } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { saleApi } from '../../api/sale.api'
import { useDebtPayment } from '../useDebtPayment'
import type { DebtPaymentPayload } from '../../interfaces/sale.types'

const { addToast } = vi.hoisted(() => ({ addToast: vi.fn() }))
const invalidateQueries = vi.fn()

// `useDebtPayment` calls the bare `useToast()`, which @nuxt/ui's Vite
// auto-import transform rewrites into a real module import — so vi.stubGlobal
// no longer intercepts it. Mock the auto-imported module directly instead.
vi.mock('@nuxt/ui/runtime/composables/useToast.js', () => ({
  useToast: () => ({ add: addToast }),
}))

vi.mock('../../api/sale.api', () => ({
  saleApi: {
    registerDebtPayment: vi.fn(),
  },
}))

vi.mock('@/features/auth/composables/useSafeTenantId', () => ({
  useSafeTenantId: () => ({ value: 'tenant-1' }),
}))

vi.mock('@tanstack/vue-query', async () => {
  const actual = await vi.importActual('@tanstack/vue-query')
  return {
    ...actual,
    useQueryClient: () => ({ invalidateQueries }),
  }
})

vi.mock('../../utils/salePaymentErrors.utils', () => ({
  getSalePaymentErrorAction: vi.fn(() => ({ type: 'inline', message: 'Error de prueba' })),
}))

function mountComposable() {
  let result: ReturnType<typeof useDebtPayment> | undefined

  const TestComponent = defineComponent({
    setup() {
      result = useDebtPayment('sale-1')
      return () => h('div')
    },
  })

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  })

  mount(TestComponent, {
    global: {
      plugins: [[VueQueryPlugin, { queryClient }]],
    },
  })

  return result!
}


const http = (status: number, data: Record<string, unknown>) =>
  Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data } })

const STORE_PAYLOAD: DebtPaymentPayload = { payments: [{ method: 'store_credit', amountCents: 5000 }] }

describe('useDebtPayment — store credit refusals', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it.each([
    [
      { statusCode: 422, error: 'STORE_CREDIT_INSUFFICIENT', message: 'STORE_CREDIT_INSUFFICIENT', availableCents: 3000, details: { availableCents: 3000 } },
      { code: 'STORE_CREDIT_INSUFFICIENT', availableCents: 3000 },
    ],
    [{ statusCode: 422, error: 'STORE_CREDIT_CUSTOMER_REQUIRED', message: 'STORE_CREDIT_CUSTOMER_REQUIRED' }, { code: 'STORE_CREDIT_CUSTOMER_REQUIRED' }],
    [{ statusCode: 422, error: 'PAYMENT_METHOD_NOT_SUPPORTED', message: 'PAYMENT_METHOD_NOT_SUPPORTED' }, { code: 'PAYMENT_METHOD_NOT_SUPPORTED' }],
  ])('%j → storeCreditError, no toast, detail re-read', async (body, expected) => {
    vi.mocked(saleApi.registerDebtPayment).mockRejectedValue(http(422, body))
    const debt = mountComposable()
    const result = await debt.submitSafe({ payload: STORE_PAYLOAD, idempotencyKey: 'k' })
    await flushPromises()
    expect(result).toBeUndefined()
    expect(debt.storeCreditError.value).toEqual(expected)
    expect(addToast).not.toHaveBeenCalled()
    expect(invalidateQueries).toHaveBeenCalled()
  })

  it('a new attempt clears it', async () => {
    vi.mocked(saleApi.registerDebtPayment).mockRejectedValueOnce(http(422, { error: 'STORE_CREDIT_CUSTOMER_REQUIRED' }))
    const debt = mountComposable()
    await debt.submitSafe({ payload: STORE_PAYLOAD, idempotencyKey: 'k' })
    expect(debt.storeCreditError.value).not.toBeNull()
    debt.resetError()
    expect(debt.storeCreditError.value).toBeNull()
  })
})
