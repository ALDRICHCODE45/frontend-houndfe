// ODD pos-sale-ux-redesign T4h1 cleanup + T4h2 + T4i (handoff 44 §4.1, §6): the mutations that may
// carry a manager PIN drop out of the mutation cache as soon as they settle (`gcTime: 0`), the
// quantity PATCH re-sends `reason` + `approval`, an automatic promotion is removed with a reason
// and re-applied through POST …/restore.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { saleApi } from '../../api/sale.api'
import { saleQueryKeys } from '@/core/shared/constants/query-keys'
import { useSalesDrafts } from '../useSalesDrafts'
import type { Sale } from '../../interfaces/sale.types'

vi.mock('../../api/sale.api', () => ({
  saleApi: {
    listDrafts: vi.fn(),
    createDraft: vi.fn(),
    updateItemQty: vi.fn(),
    updateItemPrice: vi.fn(),
    applyItemDiscount: vi.fn(),
    applyGlobalDiscount: vi.fn(),
    vetoAutoPromotion: vi.fn(),
    restorePromotion: vi.fn(),
  },
}))

vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ currentTenantId: 'tenant-1' }),
}))

const draftsKey = saleQueryKeys.drafts('tenant-1')

const draft: Sale = {
  id: 'sale-1',
  userId: 'user-1',
  status: 'DRAFT',
  items: [
    {
      id: 'item-1',
      productId: 'prod-1',
      variantId: null,
      productName: 'Aspirina',
      variantName: null,
      quantity: 2,
      unitPriceCents: 500,
      unitPriceCurrency: 'MXN',
    },
  ],
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
}

async function setup() {
  let result!: ReturnType<typeof useSalesDrafts>
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  })
  mount(
    defineComponent({
      setup() {
        result = useSalesDrafts()
        return () => h('div')
      },
    }),
    { global: { plugins: [[VueQueryPlugin, { queryClient }]] } },
  )
  await vi.waitFor(() => expect(queryClient.getQueryData<Sale[]>(draftsKey)).toEqual([draft]))
  result.activeTabId.value = 'sale-1'
  return { result, queryClient }
}

function mutationGcTimes(queryClient: QueryClient) {
  return queryClient
    .getMutationCache()
    .getAll()
    .map((mutation) => mutation.options.gcTime)
}

const approval = { approverUserId: 'mgr-1', pin: '4821' }

describe('useSalesDrafts — approval-carrying mutations', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(saleApi.listDrafts).mockResolvedValue([draft])
  })

  it('updateItemPrice runs with gcTime 0', async () => {
    vi.mocked(saleApi.updateItemPrice).mockResolvedValue(draft)
    const { result, queryClient } = await setup()
    await result.updateItemPrice('item-1', { customPriceCents: 300, reason: 'Daño', approval })
    expect(mutationGcTimes(queryClient)).toEqual([0])
  })

  it('applyItemDiscount runs with gcTime 0', async () => {
    vi.mocked(saleApi.applyItemDiscount).mockResolvedValue(draft)
    const { result, queryClient } = await setup()
    await result.applyItemDiscount('item-1', { type: 'percentage', percent: 50, reason: 'Daño', approval })
    expect(mutationGcTimes(queryClient)).toEqual([0])
  })

  it('applyGlobalDiscount runs with gcTime 0', async () => {
    vi.mocked(saleApi.applyGlobalDiscount).mockResolvedValue({ sale: draft, skippedItems: [] } as never)
    const { result, queryClient } = await setup()
    await result.applyGlobalDiscount({ type: 'percentage', percent: 50, strategy: 'replace', reason: 'Daño', approval } as never)
    expect(mutationGcTimes(queryClient)).toEqual([0])
  })

  it('updateQty sends only { quantity } by default and runs with gcTime 0', async () => {
    vi.mocked(saleApi.updateItemQty).mockResolvedValue(draft)
    const { result, queryClient } = await setup()
    await result.updateQty('item-1', 3)
    expect(saleApi.updateItemQty).toHaveBeenCalledWith('sale-1', 'item-1', { quantity: 3 })
    expect(mutationGcTimes(queryClient)).toEqual([0])
  })

  it('updateQty re-sends the same quantity plus reason and approval (§4.1)', async () => {
    vi.mocked(saleApi.updateItemQty).mockResolvedValue(draft)
    const { result } = await setup()
    await result.updateQty('item-1', 1, { reason: 'Cliente frecuente', approval })
    expect(saleApi.updateItemQty).toHaveBeenCalledTimes(1)
    expect(saleApi.updateItemQty).toHaveBeenCalledWith('sale-1', 'item-1', {
      quantity: 1,
      reason: 'Cliente frecuente',
      approval: { approverUserId: 'mgr-1', pin: '4821' },
    })
  })
})

describe('useSalesDrafts — promotion removal and restore (§6)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(saleApi.listDrafts).mockResolvedValue([draft])
  })

  it('vetoAutoPromotion forwards the reason', async () => {
    vi.mocked(saleApi.vetoAutoPromotion).mockResolvedValue(draft)
    const { result } = await setup()
    await result.vetoAutoPromotion('promo-1', 'Cliente no aplica')
    expect(saleApi.vetoAutoPromotion).toHaveBeenCalledWith('sale-1', 'promo-1', 'Cliente no aplica')
  })

  it('restorePromotion calls the restore route and replaces the cached draft', async () => {
    const restored = { ...draft, updatedAt: '2026-12-02T00:00:00Z' }
    vi.mocked(saleApi.restorePromotion).mockResolvedValue(restored)
    const { result, queryClient } = await setup()
    const sale = await result.restorePromotion('promo-1')
    expect(saleApi.restorePromotion).toHaveBeenCalledWith('sale-1', 'promo-1')
    expect(sale).toEqual(restored)
    expect(queryClient.getQueryData<Sale[]>(draftsKey)?.[0]?.updatedAt).toBe('2026-12-02T00:00:00Z')
  })
})
