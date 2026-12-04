/** T4c (pos-sale-ux-redesign S6, handoff 43 §2): say it when the customer changes the order promotion. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { saleApi } from '../../api/sale.api'
import { saleQueryKeys } from '@/core/shared/constants/query-keys'
import { useDraftCustomerAssignment } from '../useDraftCustomerAssignment'
import type { Sale } from '../../interfaces/sale.types'

const toastAdd = vi.hoisted(() => vi.fn())

vi.mock('../../api/sale.api', () => ({
  saleApi: { assignCustomer: vi.fn(), unassignCustomer: vi.fn() },
}))
vi.mock('@/features/auth/composables/useSafeTenantId', () => ({
  useSafeTenantId: () => ({ value: 'tenant-1' }),
}))
vi.mock('@nuxt/ui/composables/useToast', () => ({ useToast: () => ({ add: toastAdd }) }))

const draftsKey = saleQueryKeys.drafts('tenant-1')
const welcome = {
  promotionId: 'w',
  discountType: 'percentage' as const,
  discountValue: 5,
  discountAmountCents: 9830,
  discountTitle: 'Regalo de bienvenida para clientes registrados',
}
const bruno = { id: 'c1', firstName: 'Bruno', lastName: 'Hernández' }

function makeDraft(overrides: Partial<Sale> = {}): Sale {
  return {
    id: 'sale-1',
    userId: 'user-1',
    status: 'DRAFT',
    items: [],
    customer: null,
    shippingAddress: null,
    createdAt: '2026-12-03T10:00:00Z',
    updatedAt: '2026-12-03T10:00:00Z',
    appliedOrderPromotion: null,
    ...overrides,
  }
}

function mountComposable(seed: Sale) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } },
  })
  queryClient.setQueryData(draftsKey, [seed])
  let result!: ReturnType<typeof useDraftCustomerAssignment>
  mount(
    defineComponent({
      setup() {
        result = useDraftCustomerAssignment(() => 'sale-1')
        return () => h('div')
      },
    }),
    { global: { plugins: [[VueQueryPlugin, { queryClient }]] } },
  )
  return { result, queryClient }
}

/** The 204 is followed by a refetch: answer it with the server's recomputed draft. */
function answerRefetchWith(queryClient: QueryClient, draft: Sale) {
  const original = queryClient.invalidateQueries.bind(queryClient)
  return vi.spyOn(queryClient, 'invalidateQueries').mockImplementation(async (filters, options) => {
    if (JSON.stringify(filters?.queryKey) === JSON.stringify(draftsKey)) {
      queryClient.setQueryData(draftsKey, [draft])
      return
    }
    return original(filters, options)
  })
}

describe('useDraftCustomerAssignment — order promotion notice', () => {
  beforeEach(() => vi.clearAllMocks())

  it('assigning a customer that brings a promotion says which one and how much', async () => {
    vi.mocked(saleApi.assignCustomer).mockResolvedValue({
      ...makeDraft({ customer: bruno, appliedOrderPromotion: welcome }),
      petsCleared: false,
    })
    const { result } = mountComposable(makeDraft())

    await result.assignCustomer({ customerId: 'c1' })

    expect(toastAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Se aplicó una promoción',
        description: 'Se aplicó "Regalo de bienvenida para clientes registrados" (5 %) por el cliente: −$98.30.',
      }),
    )
  })

  it('removing the customer whose promotion disappears after the refetch says so', async () => {
    vi.mocked(saleApi.unassignCustomer).mockResolvedValue(undefined)
    const { result, queryClient } = mountComposable(makeDraft({ customer: bruno, appliedOrderPromotion: welcome }))
    answerRefetchWith(queryClient, makeDraft({ appliedOrderPromotion: null }))

    await result.unassignCustomer()
    await vi.waitFor(() =>
      expect(toastAdd).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Se quitó una promoción',
          description: 'Se quitó "Regalo de bienvenida para clientes registrados" (5 %) al quitar el cliente.',
        }),
      ),
    )
  })

  it('no notice when the customer does not change the order promotion', async () => {
    vi.mocked(saleApi.assignCustomer).mockResolvedValue({ ...makeDraft({ customer: bruno }), petsCleared: false })
    const { result, queryClient } = mountComposable(makeDraft())
    await result.assignCustomer({ customerId: 'c1' })

    vi.mocked(saleApi.unassignCustomer).mockResolvedValue(undefined)
    answerRefetchWith(queryClient, makeDraft())
    await result.unassignCustomer()
    await Promise.resolve()

    expect(toastAdd).not.toHaveBeenCalled()
  })

  it('a draft without the order promotion field (old response) shows no notice and does not crash', async () => {
    const legacy = makeDraft({ customer: bruno })
    delete (legacy as Partial<Sale>).appliedOrderPromotion
    vi.mocked(saleApi.assignCustomer).mockResolvedValue({ ...legacy, petsCleared: false })
    const { result } = mountComposable(makeDraft())

    await result.assignCustomer({ customerId: 'c1' })

    expect(toastAdd).not.toHaveBeenCalled()
  })
})
