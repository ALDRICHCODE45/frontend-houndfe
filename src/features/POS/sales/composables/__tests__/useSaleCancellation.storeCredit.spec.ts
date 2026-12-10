// bot-cancellations-refunds T11 (doc 74 «Diferencias (T4)» 6, 7): a POS cancel with destination STORE_CREDIT
// is credited at once; the toast says how much and to whom («Se abonaron $X al saldo a favor de <cliente>»).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mount } from '@vue/test-utils'
import { computed, defineComponent, h } from 'vue'
import { saleQueryKeys } from '@/core/shared/constants/query-keys'
import { saleApi } from '../../api/sale.api'
import { useSaleCancellation } from '../useSaleCancellation'
import type { SaleCancellationResponse } from '../../interfaces/sale.types'

vi.mock('../../api/sale.api', () => ({ saleApi: { cancelSale: vi.fn() } }))
vi.mock('@/features/auth/composables/useSafeTenantId', () => ({ useSafeTenantId: () => computed(() => 'tenant-1') }))
const toastAdd = vi.fn()
vi.mock('@nuxt/ui/composables/useToast', () => ({ useToast: () => ({ add: toastAdd }) }))

const RESPONSE: SaleCancellationResponse = {
  saleId: 'sale-1',
  status: 'CANCELED',
  refundedCents: 89800,
  restockedItems: [],
  canceledAt: '2026-12-10T18:00:00.000Z',
  canceledVia: 'POS',
  refund: {
    refundId: 'r-1',
    grossCents: 89800,
    deductions: [],
    netCents: 89800,
    remainingCents: 0,
    destination: { type: 'STORE_CREDIT' },
  },
}

function mountComposable(customerName: string | null) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  client.setQueryData(saleQueryKeys.detail('tenant-1', 'sale-1'), {
    id: 'sale-1',
    items: [],
    customer: customerName ? { id: 'c-1', name: customerName, storeCreditBalanceCents: 0 } : null,
  })
  let result!: ReturnType<typeof useSaleCancellation>
  mount(
    defineComponent({
      setup() {
        result = useSaleCancellation(computed(() => 'sale-1'))
        return () => h('div')
      },
    }),
    { global: { plugins: [[VueQueryPlugin, { queryClient: client }]] } },
  )
  return result
}

describe('useSaleCancellation — STORE_CREDIT destination (T4)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('«Se abonaron $898.00 al saldo a favor de Ana López»', async () => {
    vi.mocked(saleApi.cancelSale).mockResolvedValue(RESPONSE)
    await mountComposable('Ana López').cancelSale('CUSTOMER_REQUEST', null, { refundDestination: { type: 'STORE_CREDIT' } })
    const toast = toastAdd.mock.calls[0]![0] as { description: string }
    expect(toast.description).toContain('Se abonaron $898.00 al saldo a favor de Ana López')
    expect(toast.description).not.toContain('pendiente')
  })

  it('a bank transfer keeps «Reembolso pendiente»', async () => {
    vi.mocked(saleApi.cancelSale).mockResolvedValue({
      ...RESPONSE,
      refund: { ...RESPONSE.refund!, remainingCents: 89800, destination: { type: 'BANK_TRANSFER', holderName: 'Ana López', bankName: 'BBVA MEXICO', clabeLast4: '7899' } },
    })
    await mountComposable('Ana López').cancelSale('CUSTOMER_REQUEST')
    expect((toastAdd.mock.calls[0]![0] as { description: string }).description).toContain('Reembolso pendiente: $898.00 · Transferencia')
  })
})
