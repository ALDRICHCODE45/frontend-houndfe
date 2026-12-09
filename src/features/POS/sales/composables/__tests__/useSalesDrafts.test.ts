import { describe, it, expect, vi, beforeEach } from 'vitest'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { saleApi } from '../../api/sale.api'
import {
  analyticsQueryKeys,
  promotionQueryKeys,
  saleQueryKeys,
} from '@/core/shared/constants/query-keys'
import {
  appendSaleToCache,
  removeSaleFromCache,
  replaceSaleInCache,
  getActiveDraftId,
  getNextActiveIdAfterClose,
  removeChargedDraftFromCache,
  reconcileDraftMutationInCache,
  useSalesDrafts,
} from '../useSalesDrafts'
import type { Sale, ChargeSaleResponse } from '../../interfaces/sale.types'

vi.mock('../../api/sale.api', () => ({
  saleApi: {
    listDrafts: vi.fn(),
    createDraft: vi.fn(),
    closeDraft: vi.fn(),
    addItem: vi.fn(),
    updateItemQty: vi.fn(),
    clearItems: vi.fn(),
    updateItemPrice: vi.fn(),
    applyItemDiscount: vi.fn(),
    removeItemDiscount: vi.fn(),
    removeItem: vi.fn(),
    applyGlobalDiscount: vi.fn(),
    removeGlobalDiscount: vi.fn(),
    chargeDraft: vi.fn(),
    // promotions-in-sale A.4:
    applyManualPromotion: vi.fn(),
    removeManualPromotion: vi.fn(),
    vetoAutoPromotion: vi.fn(),
    // pos-price-list-tiers:
    setPriceList: vi.fn(),
  },
}))

vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ currentTenantId: 'tenant-1' }),
}))

const tenantDraftsKey = saleQueryKeys.drafts('tenant-1')

function mountComposable<T>(composable: () => T) {
  let result: T | undefined

  const TestComponent = defineComponent({
    setup() {
      result = composable()
      return () => h('div')
    },
  })

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  })

  const wrapper = mount(TestComponent, {
    global: {
      plugins: [[VueQueryPlugin, { queryClient }]],
    },
  })

  return { result: result!, wrapper, queryClient }
}

describe('useSalesDrafts - pure cache update functions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(saleApi.listDrafts).mockResolvedValue([])
    vi.mocked(saleApi.createDraft).mockResolvedValue({
      id: 'sale-auto',
      userId: 'user-1',
      status: 'DRAFT',
      items: [],
      createdAt: '2026-04-21T10:00:00Z',
      updatedAt: '2026-04-21T10:00:00Z',
    })
  })

  const mockSales: Sale[] = [
    {
      id: 'sale-1',
      userId: 'user-1',
      status: 'DRAFT',
      items: [],
      createdAt: '2026-04-21T10:00:00Z',
      updatedAt: '2026-04-21T10:00:00Z',
    },
    {
      id: 'sale-2',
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
          unitPriceCents: 5000,
          unitPriceCurrency: 'MXN',
        },
      ],
      createdAt: '2026-04-21T09:00:00Z',
      updatedAt: '2026-04-21T10:15:00Z',
    },
  ]

  describe('appendSaleToCache', () => {
    it('should append new sale to end of list', () => {
      const newSale: Sale = {
        id: 'sale-3',
        userId: 'user-1',
        status: 'DRAFT',
        items: [],
        createdAt: '2026-04-21T11:00:00Z',
        updatedAt: '2026-04-21T11:00:00Z',
      }

      const result = appendSaleToCache(mockSales, newSale)

      expect(result).toHaveLength(3)
      expect(result[0]?.id).toBe('sale-1')
      expect(result[1]?.id).toBe('sale-2')
      expect(result[2]?.id).toBe('sale-3')
    })

    it('should handle empty cache', () => {
      const newSale: Sale = {
        id: 'sale-1',
        userId: 'user-1',
        status: 'DRAFT',
        items: [],
        createdAt: '2026-04-21T11:00:00Z',
        updatedAt: '2026-04-21T11:00:00Z',
      }

      const result = appendSaleToCache([], newSale)

      expect(result).toHaveLength(1)
      expect(result[0]?.id).toBe('sale-1')
    })

    it('should not mutate original array', () => {
      const originalLength = mockSales.length
      const newSale: Sale = {
        id: 'sale-3',
        userId: 'user-1',
        status: 'DRAFT',
        items: [],
        createdAt: '2026-04-21T11:00:00Z',
        updatedAt: '2026-04-21T11:00:00Z',
      }

      appendSaleToCache(mockSales, newSale)

      expect(mockSales).toHaveLength(originalLength)
    })
  })

  describe('removeSaleFromCache', () => {
    it('should remove sale by id', () => {
      const result = removeSaleFromCache(mockSales, 'sale-1')

      expect(result).toHaveLength(1)
      expect(result[0]?.id).toBe('sale-2')
    })

    it('should return empty array when removing last sale', () => {
      const result = removeSaleFromCache([mockSales[0]!], 'sale-1')

      expect(result).toEqual([])
    })

    it('should return unchanged array when id not found', () => {
      const result = removeSaleFromCache(mockSales, 'sale-999')

      expect(result).toHaveLength(2)
      expect(result).toEqual(mockSales)
    })
  })

  describe('replaceSaleInCache', () => {
    it('should replace sale with matching id', () => {
      const updatedSale: Sale = {
        ...mockSales[1]!,
        items: [
          {
            id: 'item-2',
            productId: 'prod-2',
            variantId: null,
            productName: 'Vitamina C',
            variantName: null,
            quantity: 3,
            unitPriceCents: 8000,
            unitPriceCurrency: 'MXN',
          },
        ],
        updatedAt: '2026-04-21T11:30:00Z',
      }

      const result = replaceSaleInCache(mockSales, updatedSale)

      expect(result).toHaveLength(2)
      expect(result[1]?.id).toBe('sale-2')
      expect(result[1]?.items).toHaveLength(1)
      expect(result[1]?.items[0]?.productName).toBe('Vitamina C')
      expect(result[1]?.updatedAt).toBe('2026-04-21T11:30:00Z')
    })

    it('should preserve array order', () => {
      const updatedSale: Sale = {
        ...mockSales[0]!,
        updatedAt: '2026-04-21T12:00:00Z',
      }

      const result = replaceSaleInCache(mockSales, updatedSale)

      expect(result[0]?.id).toBe('sale-1')
      expect(result[1]?.id).toBe('sale-2')
    })

    it('should return unchanged array if id not found', () => {
      const nonExistentSale: Sale = {
        id: 'sale-999',
        userId: 'user-1',
        status: 'DRAFT',
        items: [],
        createdAt: '2026-04-21T12:00:00Z',
        updatedAt: '2026-04-21T12:00:00Z',
      }

      const result = replaceSaleInCache(mockSales, nonExistentSale)

      expect(result).toEqual(mockSales)
    })

    it('should handle replacing first item in list', () => {
      const updatedSale: Sale = {
        ...mockSales[0]!,
        items: [
          {
            id: 'item-x',
            productId: 'prod-x',
            variantId: 'var-x',
            productName: 'New Product',
            variantName: 'Variant A',
            quantity: 5,
            unitPriceCents: 10000,
            unitPriceCurrency: 'MXN',
          },
        ],
      }

      const result = replaceSaleInCache(mockSales, updatedSale)

      expect(result[0]?.items).toHaveLength(1)
      expect(result[0]?.items[0]?.productName).toBe('New Product')
    })
  })

  describe('reconcileDraftMutationInCache', () => {
    const cachedDrafts: Sale[] = [
      { ...mockSales[0]!, customer: { id: 'cust-1', firstName: 'Ana', lastName: null } },
      mockSales[1]!,
    ]

    it('should preserve cached customer when the mutation response omits it', () => {
      const response: Sale = { ...mockSales[0]!, updatedAt: 'y' }

      const result = reconcileDraftMutationInCache(cachedDrafts, response)

      expect(result[0]?.customer).toEqual({ id: 'cust-1', firstName: 'Ana', lastName: null })
    })

    it('should clear customer and shippingAddress when the mutation response explicitly returns null', () => {
      const response: Sale = { ...mockSales[0]!, customer: null, shippingAddress: null }

      const result = reconcileDraftMutationInCache(cachedDrafts, response)

      expect(result[0]?.customer).toBeNull()
      expect(result[0]?.shippingAddress).toBeNull()
    })

    it('should keep the response authoritative when it includes the nested customer', () => {
      const response: Sale = {
        ...mockSales[0]!,
        customer: { id: 'cust-2', firstName: 'Beto', lastName: null },
      }

      const result = reconcileDraftMutationInCache(cachedDrafts, response)

      expect(result[0]?.customer).toEqual({ id: 'cust-2', firstName: 'Beto', lastName: null })
    })

    it('should preserve array order and replace the matching draft in place', () => {
      const response: Sale = { ...mockSales[1]!, updatedAt: 'y' }

      const result = reconcileDraftMutationInCache(cachedDrafts, response)

      expect(result.map((sale) => sale.id)).toEqual(['sale-1', 'sale-2'])
      expect(result[0]?.updatedAt).toBe('2026-04-21T10:00:00Z')
      expect(result[1]?.updatedAt).toBe('y')
    })

    it('should return the array unchanged when the draft id is not found', () => {
      const response: Sale = { ...mockSales[0]!, id: 'sale-999' }

      const result = reconcileDraftMutationInCache(cachedDrafts, response)

      expect(result).toEqual(cachedDrafts)
    })
  })

  describe('getActiveDraftId', () => {
    it('should return localStorage id if it exists in drafts', () => {
      const result = getActiveDraftId(mockSales, 'sale-2', null)

      expect(result).toBe('sale-2')
    })

    it('should return first draft id if localStorage id not in list', () => {
      const result = getActiveDraftId(mockSales, 'sale-999', null)

      expect(result).toBe('sale-1')
    })

    it('should return first draft id if no localStorage value', () => {
      const result = getActiveDraftId(mockSales, null, null)

      expect(result).toBe('sale-1')
    })

    it('should return null if drafts list is empty', () => {
      const result = getActiveDraftId([], 'sale-1', null)

      expect(result).toBeNull()
    })

    it('should use autoCreatedId when provided and drafts is empty', () => {
      const result = getActiveDraftId([], null, 'sale-auto-1')

      expect(result).toBe('sale-auto-1')
    })

    it('should prefer localStorage over autoCreatedId when both present', () => {
      const result = getActiveDraftId(mockSales, 'sale-1', 'sale-auto-1')

      expect(result).toBe('sale-1')
    })

    it('should handle single draft in list', () => {
      const singleDraft = [mockSales[0]!]
      const result = getActiveDraftId(singleDraft, null, null)

      expect(result).toBe('sale-1')
    })
  })

  describe('getNextActiveIdAfterClose', () => {
    it('should return first draft id when list is not empty', () => {
      const result = getNextActiveIdAfterClose([mockSales[1]!])

      expect(result).toBe('sale-2')
    })

    it('should return null when list is empty', () => {
      const result = getNextActiveIdAfterClose([])

      expect(result).toBeNull()
    })
  })

  describe('removeChargedDraftFromCache', () => {
    it('should remove charged draft from cache', () => {
      const result = removeChargedDraftFromCache(mockSales, 'sale-2')

      expect(result).toHaveLength(1)
      expect(result[0]?.id).toBe('sale-1')
    })

    it('should keep cache unchanged when sale id does not exist', () => {
      const result = removeChargedDraftFromCache(mockSales, 'sale-999')

      expect(result).toEqual(mockSales)
    })
  })

  // Handoff 23 §3 (owner decision 2026-12-09): discarding a draft that came from a quotation returns
  // the quotation to SENT, so its cached list/detail must be refetched.
  describe('closeTab and quotations', () => {
    it('refetches the quotations when the closed draft came from one', async () => {
      const fromQuotation = [{ ...mockSales[0]!, quotationId: 'q-1' }, mockSales[1]!]
      vi.mocked(saleApi.listDrafts).mockResolvedValue(fromQuotation)
      vi.mocked(saleApi.closeDraft).mockResolvedValue(undefined)
      const { result, queryClient } = mountComposable(() => useSalesDrafts())
      await vi.waitFor(() => expect(queryClient.getQueryData<Sale[]>(tenantDraftsKey)).toEqual(fromQuotation))
      const spy = vi.spyOn(queryClient, 'invalidateQueries')

      await result.closeTab(fromQuotation[0]!.id)

      expect(spy).toHaveBeenCalledWith({ queryKey: ['quotations', 'tenant-1'] })
    })

    it('leaves the quotations alone for a plain draft', async () => {
      vi.mocked(saleApi.listDrafts).mockResolvedValue(mockSales)
      vi.mocked(saleApi.closeDraft).mockResolvedValue(undefined)
      const { result, queryClient } = mountComposable(() => useSalesDrafts())
      await vi.waitFor(() => expect(queryClient.getQueryData<Sale[]>(tenantDraftsKey)).toEqual(mockSales))
      const spy = vi.spyOn(queryClient, 'invalidateQueries')

      await result.closeTab(mockSales[0]!.id)

      expect(spy).not.toHaveBeenCalledWith({ queryKey: ['quotations', 'tenant-1'] })
    })
  })

  describe('chargeDraft mutation skeleton', () => {
    const expectedAnalyticsPrefix = analyticsQueryKeys.salesSummaryPrefix('tenant-1')

    it('evicts charged draft from cache after successful charge', async () => {
      vi.mocked(saleApi.listDrafts).mockResolvedValue(mockSales)
      vi.mocked(saleApi.chargeDraft).mockResolvedValue({
        saleId: 'sale-2',
        folio: 'A-202605-000002',
        subtotalCents: 10000,
        discountCents: 0,
        totalCents: 10000,
        paidCents: 10000,
        debtCents: 0,
        changeDueCents: 0,
        paymentStatus: 'PAID',
        confirmedAt: '2026-05-06T21:00:00.000Z',
      })

      const { result, queryClient } = mountComposable(() => useSalesDrafts())
      await vi.waitFor(() => {
        expect(queryClient.getQueryData<Sale[]>(tenantDraftsKey)).toEqual(mockSales)
      })

      // ODD branch-sales-summary A4: spy AFTER the initial list query settles
      // so only the charge mutation's invalidations are recorded.
      const spy = vi.spyOn(queryClient, 'invalidateQueries')

      await result.chargeDraft(
        'sale-2',
        { method: 'card_credit', amountCents: 10000 },
        'idem-key-2',
      )

      const cachedDrafts = queryClient.getQueryData<Sale[]>(tenantDraftsKey)
      expect(cachedDrafts).toHaveLength(1)
      expect(cachedDrafts?.[0]?.id).toBe('sale-1')
      expect(saleApi.chargeDraft).toHaveBeenCalledWith(
        'sale-2',
        { method: 'card_credit', amountCents: 10000 },
        'idem-key-2',
      )

      // A4: exactly one analytics invalidation and it is the exact
      // active-tenant prefix — no broad ['analytics'], no date-specific key,
      // no other tenant, no duplicate.
      expect(
        spy.mock.calls
          .map(([filters]) => filters?.queryKey)
          .filter((key) => Array.isArray(key) && key[0] === 'analytics'),
      ).toEqual([expectedAnalyticsPrefix])
    })

    it('exposes pending state while charge mutation is in flight', async () => {
      vi.mocked(saleApi.listDrafts).mockResolvedValue(mockSales)

      let resolveCharge: ((value: ChargeSaleResponse) => void) | null = null

      vi.mocked(saleApi.chargeDraft).mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveCharge = resolve
          }),
      )

      const { result } = mountComposable(() => useSalesDrafts())
      await vi.waitFor(() => {
        expect(result.drafts.value).toHaveLength(2)
      })

      const chargePromise = result.chargeDraft(
        'sale-2',
        { method: 'cash', amountCents: 10000 },
        'idem-key-pending',
      )

      await vi.waitFor(() => {
        expect(result.isMutating.value).toBe(true)
      })
      ;(resolveCharge as unknown as (value: ChargeSaleResponse) => void)({
        saleId: 'sale-2',
        folio: 'A-202605-000002',
        subtotalCents: 10000,
        discountCents: 0,
        totalCents: 10000,
        paidCents: 10000,
        debtCents: 0,
        changeDueCents: 0,
        paymentStatus: 'PAID',
        confirmedAt: '2026-05-06T21:00:00.000Z',
      })
      await chargePromise

      await vi.waitFor(() => {
        expect(result.isMutating.value).toBe(false)
      })
    })

    it('keeps drafts cache unchanged when charge fails', async () => {
      vi.mocked(saleApi.listDrafts).mockResolvedValue(mockSales)
      vi.mocked(saleApi.chargeDraft).mockRejectedValue(new Error('network'))

      const { result, queryClient } = mountComposable(() => useSalesDrafts())
      await vi.waitFor(() => {
        expect(queryClient.getQueryData<Sale[]>(tenantDraftsKey)).toEqual(mockSales)
      })

      const spy = vi.spyOn(queryClient, 'invalidateQueries')

      await expect(
        result.chargeDraft('sale-2', { method: 'cash', amountCents: 10000 }, 'idem-key-fail'),
      ).rejects.toThrow('network')

      expect(queryClient.getQueryData<Sale[]>(tenantDraftsKey)).toEqual(mockSales)
      expect(result.isMutating.value).toBe(false)
      // A4: the failure path invalidates nothing at all — the tenant analytics
      // summary prefix must never be refreshed for a charge that did not land.
      expect(spy).not.toHaveBeenCalled()
      expect(spy).not.toHaveBeenCalledWith({ queryKey: expectedAnalyticsPrefix })
    })

    // PCA-2 (backend guide §3.3): a successful charge consumes promotion units,
    // so the active-tenant promotion list/detail slots AND the confirmed-sale
    // slots must refresh alongside the preserved draft eviction + analytics
    // invalidation.
    it('PCA-2: invalidates promotion and confirmed-sale state after a successful charge', async () => {
      vi.mocked(saleApi.listDrafts).mockResolvedValue(mockSales)
      vi.mocked(saleApi.chargeDraft).mockResolvedValue({
        saleId: 'sale-2',
        folio: 'A-202605-000002',
        subtotalCents: 10000,
        discountCents: 0,
        totalCents: 10000,
        paidCents: 10000,
        debtCents: 0,
        changeDueCents: 0,
        paymentStatus: 'PAID',
        confirmedAt: '2026-05-06T21:00:00.000Z',
      })

      const { result, queryClient } = mountComposable(() => useSalesDrafts())
      await vi.waitFor(() => {
        expect(queryClient.getQueryData<Sale[]>(tenantDraftsKey)).toEqual(mockSales)
      })

      const spy = vi.spyOn(queryClient, 'invalidateQueries')

      await result.chargeDraft('sale-2', { method: 'cash', amountCents: 10000 }, 'idem-capacity')

      const keys = spy.mock.calls.map(([filters]) => filters?.queryKey)
      // Promotion list + detail slots are prefix-matched by the tenant `all` key.
      expect(keys).toContainEqual(promotionQueryKeys.all('tenant-1'))
      // Confirmed-sale list prefix (all filter/page permutations) + new detail.
      expect(keys).toContainEqual(['sales', 'tenant-1', 'confirmed'])
      expect(keys).toContainEqual(['sales', 'tenant-1', 'detail', 'sale-2'])
      // Existing analytics invalidation and draft eviction are preserved.
      expect(keys).toContainEqual(analyticsQueryKeys.salesSummaryPrefix('tenant-1'))
      expect(queryClient.getQueryData<Sale[]>(tenantDraftsKey)).toHaveLength(1)
      expect(queryClient.getQueryData<Sale[]>(tenantDraftsKey)?.[0]?.id).toBe('sale-1')
    })
  })

  // VENTAS-17: the catalog kept «30 disponibles» after selling one until a reload; a charge refreshes
  // every POS catalog slot of the tenant (searches, categories, in-stock pages).
  it('refreshes the POS catalog stock after a successful charge', async () => {
    vi.mocked(saleApi.listDrafts).mockResolvedValue(mockSales)
    vi.mocked(saleApi.chargeDraft).mockResolvedValue({
      saleId: 'sale-2',
      folio: 'A-202605-000002',
      subtotalCents: 10000,
      discountCents: 0,
      totalCents: 10000,
      paidCents: 10000,
      debtCents: 0,
      changeDueCents: 0,
      paymentStatus: 'PAID',
      confirmedAt: '2026-05-06T21:00:00.000Z',
    })
    const { result, queryClient } = mountComposable(() => useSalesDrafts())
    await vi.waitFor(() => {
      expect(queryClient.getQueryData<Sale[]>(tenantDraftsKey)).toEqual(mockSales)
    })
    const spy = vi.spyOn(queryClient, 'invalidateQueries')

    await result.chargeDraft('sale-2', { method: 'cash', amountCents: 10000 }, 'idem-stock')

    const keys = spy.mock.calls.map(([filters]) => filters?.queryKey)
    expect(keys).toContainEqual(['sales', 'tenant-1', 'pos-catalog'])
  })

  // PCA-2: the re-quote flow rereads the draft through the existing drafts
  // query so the refreshed server totals become the single source of truth.
  describe('refetchDrafts', () => {
    it('re-reads the drafts list and returns the fresh server data', async () => {
      const initial: Sale[] = [mockSales[0]!]
      const refreshed: Sale[] = [
        { ...mockSales[0]!, subtotalCents: 10000, discountCents: 1000, totalCents: 9000 },
      ]

      vi.mocked(saleApi.listDrafts).mockResolvedValue(initial)

      const { result, queryClient } = mountComposable(() => useSalesDrafts())
      await vi.waitFor(() => {
        expect(queryClient.getQueryData<Sale[]>(tenantDraftsKey)).toEqual(initial)
      })

      // Server now returns the recalculated draft — the refetch must surface it.
      vi.mocked(saleApi.listDrafts).mockResolvedValue(refreshed)

      const data = await result.refetchDrafts()

      expect(data).toEqual(refreshed)
      expect(queryClient.getQueryData<Sale[]>(tenantDraftsKey)).toEqual(refreshed)
    })
  })

  describe('stockWarning (restock backorder S7)', () => {
    const base: Sale = {
      id: 'sale-1',
      userId: 'user-1',
      status: 'DRAFT',
      items: [],
      createdAt: '2026-04-21T10:00:00Z',
      updatedAt: '2026-04-21T10:00:00Z',
    }
    const warned: Sale = {
      ...base,
      items: [
        {
          id: 'item-1',
          productId: 'prod-1',
          variantId: null,
          productName: 'Alimento Gato',
          variantName: null,
          quantity: 3,
          unitPriceCents: 100,
          unitPriceCurrency: 'MXN',
          stockWarning: { code: 'STOCK_RESERVED_FOR_BACKORDER', available: 2, reserved: 3 },
        },
      ],
    }

    it('returns the warning from addItem but never keeps it in the drafts cache', async () => {
      vi.mocked(saleApi.listDrafts).mockResolvedValue([base])
      vi.mocked(saleApi.addItem).mockResolvedValue(warned)
      const { result, queryClient } = mountComposable(() => useSalesDrafts())
      await vi.waitFor(() => expect(queryClient.getQueryData<Sale[]>(tenantDraftsKey)).toEqual([base]))
      result.activeTabId.value = 'sale-1'

      const response = await result.addItem('prod-1', null, 3)

      expect(response.items[0]?.stockWarning).toEqual({
        code: 'STOCK_RESERVED_FOR_BACKORDER',
        available: 2,
        reserved: 3,
      })
      const cached = queryClient.getQueryData<Sale[]>(tenantDraftsKey)
      expect(cached?.[0]?.items[0]).toMatchObject({ id: 'item-1', quantity: 3 })
      expect(cached?.[0]?.items[0]).not.toHaveProperty('stockWarning')
    })

    it('does the same for updateQty (PATCH items/:itemId)', async () => {
      vi.mocked(saleApi.listDrafts).mockResolvedValue([base])
      vi.mocked(saleApi.updateItemQty).mockResolvedValue(warned)
      const { result, queryClient } = mountComposable(() => useSalesDrafts())
      await vi.waitFor(() => expect(queryClient.getQueryData<Sale[]>(tenantDraftsKey)).toEqual([base]))
      result.activeTabId.value = 'sale-1'

      const response = await result.updateQty('item-1', 3)

      expect(response.items[0]?.stockWarning).toMatchObject({ reserved: 3 })
      expect(queryClient.getQueryData<Sale[]>(tenantDraftsKey)?.[0]?.items[0]).not.toHaveProperty('stockWarning')
    })
  })

  describe('updateItemPrice mutation cache behavior', () => {
    it('replaces draft cache on successful updateItemPrice', async () => {
      const existingDraft: Sale = {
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
            quantity: 1,
            unitPriceCents: 100,
            unitPriceCurrency: 'MXN',
          },
        ],
        createdAt: '2026-04-21T10:00:00Z',
        updatedAt: '2026-04-21T10:00:00Z',
      }

      const updatedDraft: Sale = {
        ...existingDraft,
        items: [
          {
            ...existingDraft.items[0]!,
            unitPriceCents: 250,
          },
        ],
        updatedAt: '2026-04-21T10:05:00Z',
      }

      vi.mocked(saleApi.listDrafts).mockResolvedValue([existingDraft])
      vi.mocked(saleApi.updateItemPrice).mockResolvedValue(updatedDraft)

      const { result, queryClient } = mountComposable(() => useSalesDrafts())
      await vi.waitFor(() => {
        expect(queryClient.getQueryData<Sale[]>(tenantDraftsKey)).toEqual([existingDraft])
      })
      result.activeTabId.value = 'sale-1'

      await result.updateItemPrice('item-1', { customPriceCents: 250 })

      const cachedDrafts = queryClient.getQueryData<Sale[]>(tenantDraftsKey)
      expect(cachedDrafts).toHaveLength(1)
      expect(cachedDrafts?.[0]?.items[0]?.unitPriceCents).toBe(250)
      expect(cachedDrafts?.[0]?.updatedAt).toBe('2026-04-21T10:05:00Z')
      expect(saleApi.updateItemPrice).toHaveBeenCalledWith('sale-1', 'item-1', {
        customPriceCents: 250,
      })
    })

    it('keeps existing draft cache unchanged when updateItemPrice fails', async () => {
      const existingDraft: Sale = {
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
            quantity: 1,
            unitPriceCents: 100,
            unitPriceCurrency: 'MXN',
          },
        ],
        createdAt: '2026-04-21T10:00:00Z',
        updatedAt: '2026-04-21T10:00:00Z',
      }

      vi.mocked(saleApi.listDrafts).mockResolvedValue([existingDraft])
      vi.mocked(saleApi.updateItemPrice).mockRejectedValue(new Error('conflict'))

      const { result, queryClient } = mountComposable(() => useSalesDrafts())
      await vi.waitFor(() => {
        expect(queryClient.getQueryData<Sale[]>(tenantDraftsKey)).toEqual([existingDraft])
      })
      result.activeTabId.value = 'sale-1'

      await expect(result.updateItemPrice('item-1', { priceListId: 'list-1' })).rejects.toThrow(
        'conflict',
      )

      const cachedDrafts = queryClient.getQueryData<Sale[]>(tenantDraftsKey)
      expect(cachedDrafts).toEqual([existingDraft])
      expect(cachedDrafts?.[0]?.items[0]?.unitPriceCents).toBe(100)
    })
  })

  describe('item discount mutations cache behavior', () => {
    it('replaces draft cache on successful applyItemDiscount', async () => {
      const existingDraft: Sale = {
        id: 'sale-1',
        userId: 'user-1',
        status: 'DRAFT',
        createdAt: 'x',
        updatedAt: 'x',
        items: [
          {
            id: 'item-1',
            productId: 'prod-1',
            variantId: null,
            productName: 'Aspirina',
            variantName: null,
            quantity: 1,
            unitPriceCents: 10000,
            unitPriceCurrency: 'MXN',
          },
        ],
      }
      const updatedDraft: Sale = {
        ...existingDraft,
        updatedAt: 'y',
        items: [
          {
            ...existingDraft.items[0]!,
            unitPriceCents: 8000,
            discountType: 'amount',
            discountAmountCents: 2000,
          },
        ],
      }
      vi.mocked(saleApi.listDrafts).mockResolvedValue([existingDraft])
      vi.mocked(saleApi.applyItemDiscount).mockResolvedValue(updatedDraft)

      const { result, queryClient } = mountComposable(() => useSalesDrafts())
      await vi.waitFor(() =>
        expect(queryClient.getQueryData<Sale[]>(tenantDraftsKey)).toEqual([existingDraft]),
      )
      result.activeTabId.value = 'sale-1'

      await result.applyItemDiscount('item-1', { type: 'amount', amountCents: 2000 })

      expect(saleApi.applyItemDiscount).toHaveBeenCalledWith('sale-1', 'item-1', {
        type: 'amount',
        amountCents: 2000,
      })
      expect(queryClient.getQueryData<Sale[]>(tenantDraftsKey)?.[0]?.items[0]?.unitPriceCents).toBe(
        8000,
      )
    })

    it('replaces draft cache on successful removeItemDiscount', async () => {
      const existingDraft: Sale = {
        id: 'sale-1',
        userId: 'user-1',
        status: 'DRAFT',
        createdAt: 'x',
        updatedAt: 'x',
        items: [
          {
            id: 'item-1',
            productId: 'prod-1',
            variantId: null,
            productName: 'Aspirina',
            variantName: null,
            quantity: 1,
            unitPriceCents: 8000,
            unitPriceCurrency: 'MXN',
            discountType: 'amount',
            discountAmountCents: 2000,
          },
        ],
      }
      const updatedDraft: Sale = {
        ...existingDraft,
        updatedAt: 'z',
        items: [
          {
            ...existingDraft.items[0]!,
            unitPriceCents: 10000,
            discountType: null,
            discountAmountCents: null,
          },
        ],
      }
      vi.mocked(saleApi.listDrafts).mockResolvedValue([existingDraft])
      vi.mocked(saleApi.removeItemDiscount).mockResolvedValue(updatedDraft)

      const { result, queryClient } = mountComposable(() => useSalesDrafts())
      await vi.waitFor(() =>
        expect(queryClient.getQueryData<Sale[]>(tenantDraftsKey)).toEqual([existingDraft]),
      )
      result.activeTabId.value = 'sale-1'

      await result.removeItemDiscount('item-1')

      expect(saleApi.removeItemDiscount).toHaveBeenCalledWith('sale-1', 'item-1')
      expect(
        queryClient.getQueryData<Sale[]>(tenantDraftsKey)?.[0]?.items[0]?.discountType,
      ).toBeNull()
    })
  })

  describe('removeItem mutation cache behavior', () => {
    it('replaces draft cache on successful removeItem', async () => {
      const existingDraft: Sale = {
        id: 'sale-1',
        userId: 'user-1',
        status: 'DRAFT',
        createdAt: 'x',
        updatedAt: 'x',
        items: [
          {
            id: 'item-1',
            productId: 'prod-1',
            variantId: null,
            productName: 'Aspirina',
            variantName: null,
            quantity: 1,
            unitPriceCents: 10000,
            unitPriceCurrency: 'MXN',
          },
          {
            id: 'item-2',
            productId: 'prod-2',
            variantId: null,
            productName: 'Ibuprofeno',
            variantName: null,
            quantity: 1,
            unitPriceCents: 5000,
            unitPriceCurrency: 'MXN',
          },
        ],
      }
      const updatedDraft: Sale = {
        ...existingDraft,
        updatedAt: 'y',
        items: [{ ...existingDraft.items[1]! }],
      }
      vi.mocked(saleApi.listDrafts).mockResolvedValue([existingDraft])
      vi.mocked(saleApi.removeItem).mockResolvedValue(updatedDraft)

      const { result, queryClient } = mountComposable(() => useSalesDrafts())
      await vi.waitFor(() =>
        expect(queryClient.getQueryData<Sale[]>(tenantDraftsKey)).toEqual([existingDraft]),
      )
      result.activeTabId.value = 'sale-1'

      await result.removeItem('item-1')

      expect(saleApi.removeItem).toHaveBeenCalledWith('sale-1', 'item-1')
      expect(queryClient.getQueryData<Sale[]>(tenantDraftsKey)?.[0]?.items).toHaveLength(1)
      expect(queryClient.getQueryData<Sale[]>(tenantDraftsKey)?.[0]?.items[0]?.id).toBe('item-2')
    })
  })

  // ────────────────────────────────────────────────────────────────────────
  // promotions-in-sale A.4 — every draft mutation onSuccess MUST invalidate
  // the applicable-promotions query for that draft, plus the 3 new promotion
  // mutations also setQueryData with replaceSaleInCache like the existing ones.
  // Spec §6: "Every useSalesDrafts mutation (onSuccess) MUST invalidate
  //   query { queryKey: applicablePromotionsKey(draftId) }".
  // ────────────────────────────────────────────────────────────────────────
  describe('promotion applicable-list invalidation + new promotion mutations (A.4)', () => {
    const existingDraft: Sale = {
      id: 'sale-1',
      userId: 'user-1',
      status: 'DRAFT',
      createdAt: '2026-04-21T10:00:00Z',
      updatedAt: '2026-04-21T10:00:00Z',
      items: [
        {
          id: 'item-1',
          productId: 'prod-1',
          variantId: null,
          productName: 'Aspirina',
          variantName: null,
          quantity: 1,
          unitPriceCents: 10000,
          unitPriceCurrency: 'MXN',
        },
      ],
    }
    const updatedDraft: Sale = { ...existingDraft, updatedAt: '2026-04-21T10:01:00Z' }
    const expectedApplicableKey = saleQueryKeys.applicablePromotions('tenant-1', 'sale-1')

    async function setupWithSpy() {
      vi.mocked(saleApi.listDrafts).mockResolvedValue([existingDraft])
      const { result, queryClient } = mountComposable(() => useSalesDrafts())
      await vi.waitFor(() =>
        expect(queryClient.getQueryData<Sale[]>(tenantDraftsKey)).toEqual([existingDraft]),
      )
      result.activeTabId.value = 'sale-1'
      const spy = vi.spyOn(queryClient, 'invalidateQueries')
      return { result, queryClient, spy }
    }

    // ── Existing mutations: assert new behavior ──

    it('addItem onSuccess invalidates applicable-promotions for the affected draft', async () => {
      vi.mocked(saleApi.addItem).mockResolvedValue(updatedDraft)
      const { result, spy } = await setupWithSpy()

      await result.addItem('prod-2', null, 1)

      expect(spy).toHaveBeenCalledWith({ queryKey: expectedApplicableKey })
    })

    it('updateQty onSuccess invalidates applicable-promotions for the affected draft', async () => {
      vi.mocked(saleApi.updateItemQty).mockResolvedValue(updatedDraft)
      const { result, spy } = await setupWithSpy()

      await result.updateQty('item-1', 3)

      expect(spy).toHaveBeenCalledWith({ queryKey: expectedApplicableKey })
    })

    it('clearItems onSuccess invalidates applicable-promotions for the affected draft', async () => {
      vi.mocked(saleApi.clearItems).mockResolvedValue({ ...updatedDraft, items: [] })
      const { result, spy } = await setupWithSpy()

      await result.clearItems()

      expect(spy).toHaveBeenCalledWith({ queryKey: expectedApplicableKey })
    })

    it('removeItem onSuccess invalidates applicable-promotions for the affected draft', async () => {
      vi.mocked(saleApi.removeItem).mockResolvedValue({
        ...updatedDraft,
        items: [],
      })
      const { result, spy } = await setupWithSpy()

      await result.removeItem('item-1')

      expect(spy).toHaveBeenCalledWith({ queryKey: expectedApplicableKey })
    })

    it('updateItemPrice onSuccess invalidates applicable-promotions for the affected draft', async () => {
      vi.mocked(saleApi.updateItemPrice).mockResolvedValue(updatedDraft)
      const { result, spy } = await setupWithSpy()

      await result.updateItemPrice('item-1', { customPriceCents: 9000 })

      expect(spy).toHaveBeenCalledWith({ queryKey: expectedApplicableKey })
    })

    it('applyItemDiscount onSuccess invalidates applicable-promotions for the affected draft', async () => {
      vi.mocked(saleApi.applyItemDiscount).mockResolvedValue(updatedDraft)
      const { result, spy } = await setupWithSpy()

      await result.applyItemDiscount('item-1', { type: 'amount', amountCents: 500 })

      expect(spy).toHaveBeenCalledWith({ queryKey: expectedApplicableKey })
    })

    it('removeItemDiscount onSuccess invalidates applicable-promotions for the affected draft', async () => {
      vi.mocked(saleApi.removeItemDiscount).mockResolvedValue(updatedDraft)
      const { result, spy } = await setupWithSpy()

      await result.removeItemDiscount('item-1')

      expect(spy).toHaveBeenCalledWith({ queryKey: expectedApplicableKey })
    })

    it('applyGlobalDiscount onSuccess invalidates applicable-promotions for the affected draft', async () => {
      vi.mocked(saleApi.applyGlobalDiscount).mockResolvedValue({
        sale: updatedDraft,
        skippedItems: [],
      })
      const { result, spy } = await setupWithSpy()

      await result.applyGlobalDiscount({ type: 'percentage', percent: 10 })

      expect(spy).toHaveBeenCalledWith({ queryKey: expectedApplicableKey })
    })

    it('removeGlobalDiscount onSuccess invalidates applicable-promotions for the affected draft', async () => {
      vi.mocked(saleApi.removeGlobalDiscount).mockResolvedValue(updatedDraft)
      const { result, spy } = await setupWithSpy()

      await result.removeGlobalDiscount()

      expect(spy).toHaveBeenCalledWith({ queryKey: expectedApplicableKey })
    })

    // ── 3 new promotion mutations: mirror existing pattern (setQueryData + invalidate) ──

    async function assertSetQueryDataAndInvalidate(
      // Loosely-typed QueryClient surface — only the bits the helper uses
      // (getQueryData + setQueryData for vi.spyOn). The runtime value is the
      // real QueryClient; the parameter is intentionally narrow to keep the
      // helper easy to call.
      queryClient: {
        getQueryData: <T>(key: readonly unknown[]) => T | undefined
        setQueryData: (key: unknown, value: unknown) => unknown
        [k: string]: unknown
      },
      spy: { mock: { calls: unknown[][] } } & ((...args: unknown[]) => unknown),
      invoke: () => Promise<unknown>,
    ) {
      const resultSpy = vi.spyOn(
        queryClient as unknown as { setQueryData: () => void },
        'setQueryData',
      )
      await invoke()
      expect(spy).toHaveBeenCalledWith({ queryKey: expectedApplicableKey })
      // setQueryData was called with the draftsKey + the result of
      // replaceSaleInCache(currentDrafts, updatedSale) which is a Sale[]
      // (matches the imperative pattern used by every other mutation in this
      // composable — getQueryData → setQueryData(array)).
      expect(resultSpy).toHaveBeenCalledWith(tenantDraftsKey, expect.any(Array))
      resultSpy.mockRestore()
    }

    it('applyManualPromotion onSuccess sets draftsKey cache AND invalidates applicable-promotions', async () => {
      vi.mocked(saleApi.applyManualPromotion).mockResolvedValue(updatedDraft)
      const { result, queryClient, spy } = await setupWithSpy()

      await assertSetQueryDataAndInvalidate(
        queryClient as never,
        spy as never,
        // Public surface mirrors the existing useSalesDrafts pattern:
        // saleId comes from activeTabId; only promotionId is an arg.
        () =>
          (
            result as { applyManualPromotion: (promotionId: string) => Promise<unknown> }
          ).applyManualPromotion('promo-a'),
      )

      expect(saleApi.applyManualPromotion).toHaveBeenCalledWith('sale-1', 'promo-a')
    })

    it('removeManualPromotion onSuccess sets draftsKey cache AND invalidates applicable-promotions', async () => {
      vi.mocked(saleApi.removeManualPromotion).mockResolvedValue(updatedDraft)
      const { result, queryClient, spy } = await setupWithSpy()

      await assertSetQueryDataAndInvalidate(queryClient as never, spy as never, () =>
        (
          result as { removeManualPromotion: (promotionId: string) => Promise<unknown> }
        ).removeManualPromotion('promo-b'),
      )

      expect(saleApi.removeManualPromotion).toHaveBeenCalledWith('sale-1', 'promo-b')
    })

    it('vetoAutoPromotion onSuccess sets draftsKey cache AND invalidates applicable-promotions', async () => {
      vi.mocked(saleApi.vetoAutoPromotion).mockResolvedValue(updatedDraft)
      const { result, queryClient, spy } = await setupWithSpy()

      await assertSetQueryDataAndInvalidate(queryClient as never, spy as never, () =>
        (
          result as { vetoAutoPromotion: (promotionId: string) => Promise<unknown> }
        ).vetoAutoPromotion('promo-c'),
      )

      expect(saleApi.vetoAutoPromotion).toHaveBeenCalledWith('sale-1', 'promo-c')
    })
  })

  // Preserve assignment metadata when cart responses omit nested relations.
  describe('cart mutation customer preservation (draft-mutation reconciliation)', () => {
    const assignedCustomer: NonNullable<Sale['customer']> = {
      id: 'cust-1',
      firstName: 'Ana',
      lastName: 'García',
    }
    const enrichedCustomer: NonNullable<Sale['customer']> = {
      id: 'cust-2',
      firstName: 'Beto',
      lastName: 'López',
    }
    const baseAddress = {
      customerId: 'cust-1',
      street: 'Calle Falsa',
      exteriorNumber: '123',
      interiorNumber: null,
      zipCode: '01234',
      neighborhood: null,
      municipality: null,
      city: 'CDMX',
      state: 'CDMX',
      createdAt: '2026-04-21T09:00:00Z',
      updatedAt: '2026-04-21T09:00:00Z',
    }
    const assignedAddress: NonNullable<Sale['shippingAddress']> = { ...baseAddress, id: 'addr-1' }
    const enrichedAddress: NonNullable<Sale['shippingAddress']> = { ...baseAddress, id: 'addr-2' }

    const assignedDraft: Sale = {
      id: 'sale-1',
      userId: 'user-1',
      status: 'DRAFT',
      createdAt: '2026-04-21T10:00:00Z',
      updatedAt: '2026-04-21T10:00:00Z',
      customer: assignedCustomer,
      shippingAddress: assignedAddress,
      items: [
        {
          id: 'item-1',
          productId: 'prod-1',
          variantId: null,
          productName: 'Aspirina',
          variantName: null,
          quantity: 1,
          unitPriceCents: 10000,
          unitPriceCurrency: 'MXN',
        },
      ],
    }
    const nullAddressDraft: Sale = { ...assignedDraft, shippingAddress: null }

    // Sale.toResponse()-shaped cart mutation result: the nested
    // customer/shippingAddress properties are absent (omitted, not null).
    function toIdsOnlyResponse(base: Sale, overrides: Partial<Sale> = {}): Sale {
      const { customer: _customer, shippingAddress: _shippingAddress, ...rest } = base
      return { ...rest, updatedAt: '2026-04-21T10:01:00Z', ...overrides }
    }

    async function setupWithCache(cache: Sale[]) {
      vi.mocked(saleApi.listDrafts).mockResolvedValue(cache)
      const { result, queryClient } = mountComposable(() => useSalesDrafts())
      await vi.waitFor(() =>
        expect(queryClient.getQueryData<Sale[]>(tenantDraftsKey)).toEqual(cache),
      )
      result.activeTabId.value = 'sale-1'
      return { result, queryClient }
    }

    it('preserves cached customer and shippingAddress when an addItem response omits them', async () => {
      vi.mocked(saleApi.addItem).mockResolvedValue(toIdsOnlyResponse(assignedDraft))
      const { result, queryClient } = await setupWithCache([assignedDraft])

      await result.addItem('prod-2', null, 1)

      const cached = queryClient.getQueryData<Sale[]>(tenantDraftsKey)?.[0]
      expect(cached?.customer).toEqual(assignedCustomer)
      expect(cached?.shippingAddress).toEqual(assignedAddress)
    })

    it('keeps customer with address across addItem, updateQty and manual-price responses that omit them', async () => {
      vi.mocked(saleApi.addItem).mockResolvedValue(toIdsOnlyResponse(assignedDraft))
      vi.mocked(saleApi.updateItemQty).mockResolvedValue(
        toIdsOnlyResponse(assignedDraft, {
          updatedAt: '2026-04-21T10:02:00Z',
          items: [{ ...assignedDraft.items[0]!, quantity: 3 }],
        }),
      )
      vi.mocked(saleApi.updateItemPrice).mockResolvedValue(
        toIdsOnlyResponse(assignedDraft, {
          updatedAt: '2026-04-21T10:03:00Z',
          items: [{ ...assignedDraft.items[0]!, quantity: 3, unitPriceCents: 250 }],
        }),
      )
      const { result, queryClient } = await setupWithCache([assignedDraft])

      await result.addItem('prod-2', null, 1)
      await result.updateQty('item-1', 3)
      await result.updateItemPrice('item-1', { customPriceCents: 250 })

      const cached = queryClient.getQueryData<Sale[]>(tenantDraftsKey)?.[0]
      expect(cached?.customer).toEqual(assignedCustomer)
      expect(cached?.shippingAddress).toEqual(assignedAddress)
      expect(cached?.items[0]?.quantity).toBe(3)
      expect(cached?.items[0]?.unitPriceCents).toBe(250)
    })

    it('keeps an explicitly null shippingAddress null while preserving the customer on omitted-field responses', async () => {
      vi.mocked(saleApi.addItem).mockResolvedValue(toIdsOnlyResponse(nullAddressDraft))
      const { result, queryClient } = await setupWithCache([nullAddressDraft])

      await result.addItem('prod-2', null, 1)

      const cached = queryClient.getQueryData<Sale[]>(tenantDraftsKey)?.[0]
      expect(cached?.customer).toEqual(assignedCustomer)
      expect(cached?.shippingAddress).toBeNull()
    })

    it('clears customer and shippingAddress when a mutation response explicitly returns null for both', async () => {
      vi.mocked(saleApi.addItem).mockResolvedValue(
        toIdsOnlyResponse(assignedDraft, { customer: null, shippingAddress: null }),
      )
      const { result, queryClient } = await setupWithCache([assignedDraft])

      await result.addItem('prod-2', null, 1)

      const cached = queryClient.getQueryData<Sale[]>(tenantDraftsKey)?.[0]
      expect(cached?.customer).toBeNull()
      expect(cached?.shippingAddress).toBeNull()
    })

    it('lets an enriched response override cached customer and shippingAddress', async () => {
      vi.mocked(saleApi.addItem).mockResolvedValue(
        toIdsOnlyResponse(assignedDraft, {
          customer: enrichedCustomer,
          shippingAddress: enrichedAddress,
        }),
      )
      const { result, queryClient } = await setupWithCache([assignedDraft])

      await result.addItem('prod-2', null, 1)

      const cached = queryClient.getQueryData<Sale[]>(tenantDraftsKey)?.[0]
      expect(cached?.customer).toEqual(enrichedCustomer)
      expect(cached?.shippingAddress).toEqual(enrichedAddress)
    })

    it('keeps the price-list enriched response authoritative over cached customer and address', async () => {
      vi.mocked(saleApi.setPriceList).mockResolvedValue(
        toIdsOnlyResponse(assignedDraft, {
          globalPriceListId: 'list-mayoreo',
          customer: enrichedCustomer,
          shippingAddress: enrichedAddress,
        }),
      )
      const { result, queryClient } = await setupWithCache([assignedDraft])

      await result.setPriceList('sale-1', 'list-mayoreo')

      const cached = queryClient.getQueryData<Sale[]>(tenantDraftsKey)?.[0]
      expect(cached?.globalPriceListId).toBe('list-mayoreo')
      expect(cached?.customer).toEqual(enrichedCustomer)
      expect(cached?.shippingAddress).toEqual(enrichedAddress)
    })
  })

  // ────────────────────────────────────────────────────────────────────────
  // pos-price-list-tiers — setPriceList mutation mirrors the existing
  // pattern (replaceSaleInCache on draftsKey + invalidate applicable
  // promotions). SaleId is passed explicitly because the assignment can
  // target any draft, not just the active one.
  // ────────────────────────────────────────────────────────────────────────
  describe('setPriceList mutation cache behavior (pos-price-list-tiers)', () => {
    const existingDraft: Sale = {
      id: 'sale-1',
      userId: 'user-1',
      status: 'DRAFT',
      createdAt: '2026-04-21T10:00:00Z',
      updatedAt: '2026-04-21T10:00:00Z',
      items: [],
    }
    const updatedDraft: Sale = {
      ...existingDraft,
      globalPriceListId: 'list-mayoreo',
      updatedAt: '2026-04-21T10:30:00Z',
    }
    const expectedApplicableKey = saleQueryKeys.applicablePromotions('tenant-1', 'sale-1')

    async function setupWithSpyForPriceList() {
      vi.mocked(saleApi.listDrafts).mockResolvedValue([existingDraft])
      const { result, queryClient } = mountComposable(() => useSalesDrafts())
      await vi.waitFor(() =>
        expect(queryClient.getQueryData<Sale[]>(tenantDraftsKey)).toEqual([existingDraft]),
      )
      const spy = vi.spyOn(queryClient, 'invalidateQueries')
      return { result, queryClient, spy }
    }

    it('replaces the draft cache on successful setPriceList (PUT returns updated Sale)', async () => {
      vi.mocked(saleApi.setPriceList).mockResolvedValue(updatedDraft)
      const { result, queryClient } = await setupWithSpyForPriceList()

      const returned = await result.setPriceList('sale-1', 'list-mayoreo')

      expect(saleApi.setPriceList).toHaveBeenCalledWith('sale-1', {
        globalPriceListId: 'list-mayoreo',
      })
      expect(returned).toEqual(updatedDraft)

      const cached = queryClient.getQueryData<Sale[]>(tenantDraftsKey)
      expect(cached).toHaveLength(1)
      expect(cached?.[0]?.globalPriceListId).toBe('list-mayoreo')
      expect(cached?.[0]?.updatedAt).toBe('2026-04-21T10:30:00Z')
    })

    it('invalidates applicable-promotions for the affected draft on success', async () => {
      vi.mocked(saleApi.setPriceList).mockResolvedValue(updatedDraft)
      const { result, spy } = await setupWithSpyForPriceList()

      await result.setPriceList('sale-1', 'list-mayoreo')

      expect(spy).toHaveBeenCalledWith({ queryKey: expectedApplicableKey })
    })

    it('clears the active price list when globalPriceListId is null', async () => {
      const clearedDraft: Sale = { ...existingDraft, globalPriceListId: null }
      vi.mocked(saleApi.setPriceList).mockResolvedValue(clearedDraft)
      const { result, queryClient } = await setupWithSpyForPriceList()

      const returned = await result.setPriceList('sale-1', null)

      expect(saleApi.setPriceList).toHaveBeenCalledWith('sale-1', { globalPriceListId: null })
      expect(returned.globalPriceListId).toBeNull()
      expect(queryClient.getQueryData<Sale[]>(tenantDraftsKey)?.[0]?.globalPriceListId).toBeNull()
    })

    it('keeps the existing draft cache unchanged when setPriceList fails', async () => {
      vi.mocked(saleApi.setPriceList).mockRejectedValue(new Error('PRICE_LIST_NOT_FOUND'))
      const { result, queryClient } = await setupWithSpyForPriceList()

      await expect(result.setPriceList('sale-1', 'list-mayoreo')).rejects.toThrow(
        'PRICE_LIST_NOT_FOUND',
      )

      const cached = queryClient.getQueryData<Sale[]>(tenantDraftsKey)
      expect(cached).toEqual([existingDraft])
      expect(cached?.[0]?.globalPriceListId).toBeUndefined()
      expect(result.isMutating.value).toBe(false)
    })

    it('flips isMutating to true while setPriceList is in flight, false after settle', async () => {
      let resolveSetPriceList: ((value: Sale) => void) | null = null
      vi.mocked(saleApi.setPriceList).mockImplementation(
        () =>
          new Promise<Sale>((resolve) => {
            resolveSetPriceList = resolve
          }),
      )

      const { result } = await setupWithSpyForPriceList()

      const inFlight = result.setPriceList('sale-1', 'list-mayoreo')

      await vi.waitFor(() => {
        expect(result.isMutating.value).toBe(true)
      })
      ;(resolveSetPriceList as unknown as (value: Sale) => void)(updatedDraft)
      await inFlight

      await vi.waitFor(() => {
        expect(result.isMutating.value).toBe(false)
      })
    })
  })
})

// owner-ideas-batch T4b (L10): «Nueva venta» from the customer page (and «Convertir en venta»)
// seeds the drafts cache with the assigned draft — nested `customer` included — invalidates the list
// and opens the POS. `GET /sales/drafts` answers `Sale.toResponse()` rows: `customerId` /
// `shippingAddressId` only, never the nested objects. The re-read that the invalidation triggers
// when the POS mounts must not wipe the customer the handoff just showed.
describe('useSalesDrafts - drafts list re-read keeps the nested customer the list omits (T4b)', () => {
  const customer: NonNullable<Sale['customer']> = { id: 'cust-1', firstName: 'Carmen', lastName: 'Ruiz' }
  const address: NonNullable<Sale['shippingAddress']> = {
    id: 'addr-1',
    customerId: 'cust-1',
    street: 'Calle Falsa',
    exteriorNumber: '123',
    interiorNumber: null,
    zipCode: '01234',
    neighborhood: null,
    municipality: null,
    city: 'CDMX',
    state: 'CDMX',
    createdAt: '2026-11-27T09:00:00Z',
    updatedAt: '2026-11-27T09:00:00Z',
  }
  const oldDraft: Sale = {
    id: 'sale-old',
    userId: 'user-1',
    status: 'DRAFT',
    items: [],
    createdAt: '2026-11-27T22:00:00Z',
    updatedAt: '2026-11-27T22:00:00Z',
  }
  const handedOff: Sale = {
    ...oldDraft,
    id: 'sale-new',
    customer,
    createdAt: '2026-11-27T22:57:00Z',
    updatedAt: '2026-11-27T22:57:00Z',
  }

  /** A `GET /sales/drafts` row: scalar ids, nested objects absent. */
  function listRow(
    sale: Sale,
    ids: { customerId?: string | null; shippingAddressId?: string | null } = {},
  ): Sale {
    const { customer: _customer, shippingAddress: _shippingAddress, ...rest } = sale
    return { ...rest, customerId: null, shippingAddressId: null, ...ids } as Sale
  }

  /** The POS mounts after the handoff seeded and invalidated the drafts list. */
  async function mountAfterHandoff(seeded: Sale[], fresh: Sale[]) {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } },
    })
    queryClient.setQueryData(tenantDraftsKey, seeded)
    await queryClient.invalidateQueries({ queryKey: tenantDraftsKey })
    vi.mocked(saleApi.listDrafts).mockReset().mockResolvedValue(fresh)

    let result: ReturnType<typeof useSalesDrafts> | undefined
    mount(
      defineComponent({
        setup() {
          result = useSalesDrafts()
          return () => h('div')
        },
      }),
      { global: { plugins: [[VueQueryPlugin, { queryClient }]] } },
    )
    await vi.waitFor(() => expect(saleApi.listDrafts).toHaveBeenCalledTimes(1))
    await vi.waitFor(() =>
      expect(result!.drafts.value?.map((sale) => sale.id)).toEqual(fresh.map((sale) => sale.id)),
    )
    return { result: result!, queryClient }
  }

  it('the handed-off draft keeps its customer after the POS re-reads the list (owner L10)', async () => {
    const { result } = await mountAfterHandoff(
      [oldDraft, handedOff],
      [listRow(handedOff, { customerId: 'cust-1' }), listRow(oldDraft)],
    )

    result.activeTabId.value = 'sale-new'
    expect(result.activeDraft.value?.customer).toEqual(customer)
    expect(result.drafts.value?.find((sale) => sale.id === 'sale-old')?.customer).toBeNull()
  })

  it('keeps the cached shipping address while the list still points at it', async () => {
    const { result } = await mountAfterHandoff(
      [{ ...handedOff, shippingAddress: address }],
      [listRow(handedOff, { customerId: 'cust-1', shippingAddressId: 'addr-1' })],
    )

    expect(result.drafts.value?.[0]?.customer).toEqual(customer)
    expect(result.drafts.value?.[0]?.shippingAddress).toEqual(address)
  })

  it('does not carry a customer the server no longer has on that draft', async () => {
    const { result } = await mountAfterHandoff(
      [{ ...handedOff, shippingAddress: address }],
      [listRow(handedOff, { customerId: null, shippingAddressId: null })],
    )

    expect(result.drafts.value?.[0]?.customer).toBeNull()
    expect(result.drafts.value?.[0]?.shippingAddress).toBeNull()
  })

  it('keeps a snapshot of a deleted address (id null) while the draft keeps its customer', async () => {
    const snapshot = { ...address, id: null }
    const { result } = await mountAfterHandoff(
      [{ ...handedOff, shippingAddress: snapshot }],
      [listRow(handedOff, { customerId: 'cust-1', shippingAddressId: null })],
    )

    expect(result.drafts.value?.[0]?.shippingAddress).toEqual(snapshot)
  })

  it('does not carry a cached customer when the server assigned a different one', async () => {
    const { result } = await mountAfterHandoff(
      [handedOff],
      [listRow(handedOff, { customerId: 'cust-2' })],
    )

    expect(result.drafts.value?.[0]?.customer).toBeUndefined()
  })

  it('a row that already carries the nested customer stays authoritative', async () => {
    const other: NonNullable<Sale['customer']> = { id: 'cust-1', firstName: 'Carmen', lastName: 'R.' }
    const { result } = await mountAfterHandoff(
      [handedOff],
      [{ ...listRow(handedOff, { customerId: 'cust-1' }), customer: other }],
    )

    expect(result.drafts.value?.[0]?.customer).toEqual(other)
  })
})
