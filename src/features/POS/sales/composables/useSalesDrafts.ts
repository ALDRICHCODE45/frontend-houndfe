import { addItemQuantityBody, type BulkQuantityChoice, type LineQuantityBody } from '../utils/bulkLine.utils'
import { ref, computed } from 'vue'
import { useQuery, useMutation, useQueryClient } from '@tanstack/vue-query'
import { saleApi } from '../api/sale.api'
import { posCatalogPrefix } from '../api/posCatalog'
import { withoutStockWarnings } from '../utils/stockReservation.utils'
import {
  analyticsQueryKeys,
  promotionQueryKeys,
  saleQueryKeys,
} from '@/core/shared/constants/query-keys'
import { useSafeTenantId } from '@/features/auth/composables/useSafeTenantId'
import type {
  Sale,
  AddItemPayload,
  UpdateQtyPayload,
  OverrideItemPricePayload,
  ApplyItemDiscountPayload,
  ApplyGlobalDiscountPayload,
  GlobalDiscountResponse,
  ChargeSalePayload,
  ChargeSaleResponse,
  GiftSaleItemPayload,
} from '../interfaces/sale.types'
import type { ManualPriceApprovalFields } from '../interfaces/approval.types'

// ── Pure functions for cache manipulation ────────────────────────────────────

export function appendSaleToCache(currentSales: Sale[], newSale: Sale): Sale[] {
  return [...currentSales, newSale]
}

export function removeSaleFromCache(currentSales: Sale[], saleId: string): Sale[] {
  return currentSales.filter((sale) => sale.id !== saleId)
}

export function replaceSaleInCache(currentSales: Sale[], updatedSale: Sale): Sale[] {
  const index = currentSales.findIndex((sale) => sale.id === updatedSale.id)
  if (index === -1) return currentSales

  const newSales = [...currentSales]
  newSales[index] = updatedSale
  return newSales
}

// Draft-mutation cache reconciliation. Backend cart mutations return
// `Sale.toResponse()` (scalar ids, nested `customer`/`shippingAddress`
// omitted), while customer-assignment writes an enriched Sale with the
// nested objects. Replacing the full cached draft with such a response
// drops the assignment the seller just made. This helper replaces the
// response's authoritative fields/items but carries over the cached
// `customer`/`shippingAddress` ONLY when the response omits the property
// (undefined); an explicit `null` is honored as a clear. Responses that DO
// include the nested objects (e.g. the price-list route) stay fully
// authoritative. Used exclusively by useSalesDrafts mutation onSuccess
// handlers; customer-assignment keeps using replaceSaleInCache because it
// relies on explicit assignment responses (including null clears).
export function reconcileDraftMutationInCache(currentSales: Sale[], updatedSale: Sale): Sale[] {
  const index = currentSales.findIndex((sale) => sale.id === updatedSale.id)
  const cachedSale = currentSales[index]
  if (index === -1 || !cachedSale) return currentSales

  // The stock warning is advisory and only lives in that response (handoff 26): never cache it.
  const reconciled: Sale = { ...withoutStockWarnings(updatedSale) }

  if (reconciled.customer === undefined) {
    reconciled.customer = cachedSale.customer
  }
  if (reconciled.shippingAddress === undefined) {
    reconciled.shippingAddress = cachedSale.shippingAddress
  }

  const newSales = [...currentSales]
  newSales[index] = reconciled
  return newSales
}

// owner-ideas-batch T4b (L10): `GET /sales/drafts` answers `Sale.toResponse()` rows — scalar
// `customerId` / `shippingAddressId`, never the nested `customer` / `shippingAddress` the POS renders.
// Those objects only reach the cache through customer-assignment responses (POS slideover, «Nueva
// venta» from the customer page, «Convertir en venta»). Every re-read of the list (the handoff's
// invalidation when the POS mounts, error-recovery invalidations, `refetchDrafts`) used to wipe them,
// so the handed-off draft opened «Sin cliente» although the backend had the customer. A row that
// omits a nested object keeps the cached one ONLY while its scalar id still points at it; a `null` id
// is a clear; a different id leaves it absent (never shows a stale customer). Rows that do carry the
// nested objects stay authoritative.
type DraftListRow = Sale & { customerId?: string | null; shippingAddressId?: string | null }

export function mergeDraftListWithCache(fresh: Sale[], cached: Sale[] | undefined): Sale[] {
  if (!cached?.length) return fresh
  const cachedById = new Map(cached.map((sale) => [sale.id, sale]))
  return fresh.map((row: DraftListRow) => {
    const previous = cachedById.get(row.id)
    let merged: Sale = row
    if (row.customer === undefined && row.customerId !== undefined) {
      if (row.customerId === null) merged = { ...merged, customer: null }
      else if (previous?.customer && previous.customer.id === row.customerId) {
        merged = { ...merged, customer: previous.customer }
      }
    }
    // D18 (handoff 56 §12.2): only a response that recomputed promotions carries `promotionNotices`;
    // a plain re-read answers `[]`. Keep the notice the cashier just got while the draft is unchanged
    // (same `updatedAt`); once it changed, the fresh row is authoritative.
    const freshNotices = row.promotionNotices
    if (
      (freshNotices === undefined || freshNotices.length === 0) &&
      previous?.promotionNotices?.length &&
      previous.updatedAt === row.updatedAt
    ) {
      merged = { ...merged, promotionNotices: previous.promotionNotices }
    }
    if (row.shippingAddress === undefined && row.shippingAddressId !== undefined) {
      // A snapshot whose address was deleted keeps `id: null` (see `SaleShippingAddress`): it
      // still matches a `null` id while the draft keeps its customer.
      const keepsCustomer = row.customerId !== null
      if (
        keepsCustomer &&
        previous?.shippingAddress &&
        previous.shippingAddress.id === row.shippingAddressId
      ) {
        merged = { ...merged, shippingAddress: previous.shippingAddress }
      } else if (row.shippingAddressId === null) {
        merged = { ...merged, shippingAddress: null }
      }
    }
    return merged
  })
}

export function getActiveDraftId(
  drafts: Sale[],
  localStorageId: string | null,
  autoCreatedId: string | null,
): string | null {
  if (drafts.length === 0) {
    return autoCreatedId
  }

  if (localStorageId && drafts.some((d) => d.id === localStorageId)) {
    return localStorageId
  }

  return drafts[0]?.id ?? null
}

export function getNextActiveIdAfterClose(remainingDrafts: Sale[]): string | null {
  return remainingDrafts[0]?.id ?? null
}

export function removeChargedDraftFromCache(currentSales: Sale[], chargedSaleId: string): Sale[] {
  return currentSales.filter((sale) => sale.id !== chargedSaleId)
}

interface ChargeDraftMutationInput {
  saleId: string
  payload: ChargeSalePayload
  idempotencyKey: string
}

interface PromotionMutationInput {
  saleId: string
  promotionId: string
}

interface PromotionRemovalInput extends PromotionMutationInput {
  /** Handoff 44 §6.2: required for an automatic promotion; absent for a manual opt-out. */
  reason?: string
}

// T4h1 cleanup / T4h2 (risk item 2): a mutation whose variables may carry a manager PIN
// (`approval.pin`) leaves the mutation cache as soon as it settles instead of the default 5 minutes.
const APPROVAL_MUTATION_GC_TIME = 0

// ── Main composable ───────────────────────────────────────────────────────────

export function useSalesDrafts() {
  const tenantId = useSafeTenantId()
  const queryClient = useQueryClient()
  const draftsKey = computed(() => saleQueryKeys.drafts(tenantId.value))
  const activeTabId = ref<string | null>(null)

  // promotions-in-sale helper: every draft mutation onSuccess MUST invalidate
  // the applicable-promotions query for that draft (spec §6). Backend may
  // apply/drop auto promos on any cart change, so the eligible list never
  // gets cached across a mutation.
  function invalidateApplicablePromotions(saleId: string) {
    queryClient.invalidateQueries({
      queryKey: saleQueryKeys.applicablePromotions(tenantId.value, saleId),
    })
  }

  // Query for drafts list
  const {
    data: drafts,
    isLoading: isLoadingList,
    isError: isListError,
    refetch: refetchDraftsQuery,
  } = useQuery({
    queryKey: draftsKey,
    queryFn: async () =>
      mergeDraftListWithCache(
        await saleApi.listDrafts(),
        queryClient.getQueryData<Sale[]>(draftsKey.value),
      ),
    staleTime: Infinity,
  })

  // Computed active draft
  const activeDraft = computed(() => {
    if (!drafts.value || !activeTabId.value) return null
    return drafts.value.find((d) => d.id === activeTabId.value) ?? null
  })

  // Mutations
  const createMutation = useMutation({
    mutationFn: saleApi.createDraft,
    onSuccess: (newSale) => {
      const currentDrafts = queryClient.getQueryData<Sale[]>(draftsKey.value) ?? []
      queryClient.setQueryData(draftsKey.value, appendSaleToCache(currentDrafts, newSale))
      activeTabId.value = newSale.id
    },
  })

  const closeMutation = useMutation({
    mutationFn: saleApi.closeDraft,
    onSuccess: (_data, saleId) => {
      const currentDrafts = queryClient.getQueryData<Sale[]>(draftsKey.value) ?? []
      // Handoff 23 §3: a discarded draft from a quotation sends the quotation back to SENT.
      if (currentDrafts.find((draft) => draft.id === saleId)?.quotationId) {
        void queryClient.invalidateQueries({ queryKey: ['quotations', tenantId.value] })
      }
      const newDrafts = removeSaleFromCache(currentDrafts, saleId)
      queryClient.setQueryData(draftsKey.value, newDrafts)

      // If closed tab was active, switch to first remaining
      if (activeTabId.value === saleId) {
        activeTabId.value = getNextActiveIdAfterClose(newDrafts)
      }

      // If no drafts remain, auto-create a new one
      if (newDrafts.length === 0) {
        createMutation.mutate()
      }
    },
  })

  const addItemMutation = useMutation({
    mutationFn: ({ saleId, payload }: { saleId: string; payload: AddItemPayload }) =>
      saleApi.addItem(saleId, payload),
    onSuccess: (updatedSale) => {
      const currentDrafts = queryClient.getQueryData<Sale[]>(draftsKey.value) ?? []
      queryClient.setQueryData(
        draftsKey.value,
        reconcileDraftMutationInCache(currentDrafts, updatedSale),
      )
      invalidateApplicablePromotions(updatedSale.id)
    },
  })

  const updateQtyMutation = useMutation({
    mutationFn: ({
      saleId,
      itemId,
      payload,
    }: {
      saleId: string
      itemId: string
      payload: UpdateQtyPayload
    }) => saleApi.updateItemQty(saleId, itemId, payload),
    gcTime: APPROVAL_MUTATION_GC_TIME,
    onSuccess: (updatedSale) => {
      const currentDrafts = queryClient.getQueryData<Sale[]>(draftsKey.value) ?? []
      queryClient.setQueryData(
        draftsKey.value,
        reconcileDraftMutationInCache(currentDrafts, updatedSale),
      )
      invalidateApplicablePromotions(updatedSale.id)
    },
  })

  const clearItemsMutation = useMutation({
    mutationFn: saleApi.clearItems,
    onSuccess: (updatedSale) => {
      const currentDrafts = queryClient.getQueryData<Sale[]>(draftsKey.value) ?? []
      queryClient.setQueryData(
        draftsKey.value,
        reconcileDraftMutationInCache(currentDrafts, updatedSale),
      )
      invalidateApplicablePromotions(updatedSale.id)
    },
  })

  const updateItemPriceMutation = useMutation({
    mutationFn: ({
      saleId,
      itemId,
      payload,
    }: {
      saleId: string
      itemId: string
      payload: OverrideItemPricePayload
    }) => saleApi.updateItemPrice(saleId, itemId, payload),
    gcTime: APPROVAL_MUTATION_GC_TIME,
    onSuccess: (updatedSale) => {
      const currentDrafts = queryClient.getQueryData<Sale[]>(draftsKey.value) ?? []
      queryClient.setQueryData(
        draftsKey.value,
        reconcileDraftMutationInCache(currentDrafts, updatedSale),
      )
      invalidateApplicablePromotions(updatedSale.id)
    },
  })

  const applyItemDiscountMutation = useMutation({
    mutationFn: ({
      saleId,
      itemId,
      payload,
    }: {
      saleId: string
      itemId: string
      payload: ApplyItemDiscountPayload
    }) => saleApi.applyItemDiscount(saleId, itemId, payload),
    gcTime: APPROVAL_MUTATION_GC_TIME,
    onSuccess: (updatedSale) => {
      const currentDrafts = queryClient.getQueryData<Sale[]>(draftsKey.value) ?? []
      queryClient.setQueryData(
        draftsKey.value,
        reconcileDraftMutationInCache(currentDrafts, updatedSale),
      )
      invalidateApplicablePromotions(updatedSale.id)
    },
  })

  const removeItemDiscountMutation = useMutation({
    mutationFn: ({ saleId, itemId }: { saleId: string; itemId: string }) =>
      saleApi.removeItemDiscount(saleId, itemId),
    onSuccess: (updatedSale) => {
      const currentDrafts = queryClient.getQueryData<Sale[]>(draftsKey.value) ?? []
      queryClient.setQueryData(
        draftsKey.value,
        reconcileDraftMutationInCache(currentDrafts, updatedSale),
      )
      invalidateApplicablePromotions(updatedSale.id)
    },
  })

  const removeItemMutation = useMutation({
    mutationFn: ({ saleId, itemId }: { saleId: string; itemId: string }) =>
      saleApi.removeItem(saleId, itemId),
    onSuccess: (updatedSale) => {
      const currentDrafts = queryClient.getQueryData<Sale[]>(draftsKey.value) ?? []
      queryClient.setQueryData(
        draftsKey.value,
        reconcileDraftMutationInCache(currentDrafts, updatedSale),
      )
      invalidateApplicablePromotions(updatedSale.id)
    },
  })

  // zero-price-lines T3 (handoff 67 S4): «Regalar» (manager PIN) and «Quitar regalo»; the returned
  // draft replaces the cached one, like every other line edit.
  const giftItemMutation = useMutation({
    mutationFn: ({ saleId, itemId, payload }: { saleId: string; itemId: string; payload: GiftSaleItemPayload }) =>
      saleApi.giftItem(saleId, itemId, payload),
    gcTime: APPROVAL_MUTATION_GC_TIME,
    onSuccess: (updatedSale) => {
      const currentDrafts = queryClient.getQueryData<Sale[]>(draftsKey.value) ?? []
      queryClient.setQueryData(draftsKey.value, reconcileDraftMutationInCache(currentDrafts, updatedSale))
      invalidateApplicablePromotions(updatedSale.id)
    },
  })

  const removeGiftMutation = useMutation({
    mutationFn: ({ saleId, itemId }: { saleId: string; itemId: string }) => saleApi.removeGift(saleId, itemId),
    onSuccess: (updatedSale) => {
      const currentDrafts = queryClient.getQueryData<Sale[]>(draftsKey.value) ?? []
      queryClient.setQueryData(draftsKey.value, reconcileDraftMutationInCache(currentDrafts, updatedSale))
      invalidateApplicablePromotions(updatedSale.id)
    },
  })

  const applyGlobalDiscountMutation = useMutation({
    mutationFn: ({ saleId, payload }: { saleId: string; payload: ApplyGlobalDiscountPayload }) =>
      saleApi.applyGlobalDiscount(saleId, payload),
    gcTime: APPROVAL_MUTATION_GC_TIME,
    onSuccess: (response: GlobalDiscountResponse) => {
      const currentDrafts = queryClient.getQueryData<Sale[]>(draftsKey.value) ?? []
      queryClient.setQueryData(
        draftsKey.value,
        reconcileDraftMutationInCache(currentDrafts, response.sale),
      )
      invalidateApplicablePromotions(response.sale.id)
    },
  })

  const removeGlobalDiscountMutation = useMutation({
    mutationFn: saleApi.removeGlobalDiscount,
    onSuccess: (updatedSale) => {
      const currentDrafts = queryClient.getQueryData<Sale[]>(draftsKey.value) ?? []
      queryClient.setQueryData(
        draftsKey.value,
        reconcileDraftMutationInCache(currentDrafts, updatedSale),
      )
      invalidateApplicablePromotions(updatedSale.id)
    },
  })

  const chargeDraftMutation = useMutation({
    mutationFn: ({ saleId, payload, idempotencyKey }: ChargeDraftMutationInput) =>
      saleApi.chargeDraft(saleId, payload, idempotencyKey),
    // Handoff 52 §2 / 67 S3 (risk item 2): the body may carry manager PINs (`approval`,
    // `unpricedLineApprovals`); it leaves the mutation cache as soon as it settles.
    gcTime: APPROVAL_MUTATION_GC_TIME,
    onSuccess: (response: ChargeSaleResponse) => {
      const currentDrafts = queryClient.getQueryData<Sale[]>(draftsKey.value) ?? []
      queryClient.setQueryData(
        draftsKey.value,
        removeChargedDraftFromCache(currentDrafts, response.saleId),
      )

      // ODD branch-sales-summary A4: a confirmed sale changes the branch
      // summary for every date range. Tenant-scoped prefix only, so sibling
      // tenants and non-summary analytics slots are untouched.
      queryClient.invalidateQueries({
        queryKey: analyticsQueryKeys.salesSummaryPrefix(tenantId.value),
      })

      // PCA-2 (backend guide §3.3): `charge` consumes promotion units, so the
      // active-tenant promotion list/detail slots AND the confirmed-sale
      // list/detail slots must refresh alongside the analytics invalidation.
      // The draft eviction above is preserved. Prefixes only — never a
      // scattered literal array.
      queryClient.invalidateQueries({ queryKey: promotionQueryKeys.all(tenantId.value) })
      queryClient.invalidateQueries({ queryKey: saleQueryKeys.confirmedPrefix(tenantId.value) })
      queryClient.invalidateQueries({
        queryKey: saleQueryKeys.detail(tenantId.value, response.saleId),
      })
      // VENTAS-17: the sold units leave the stock; the catalog cards re-read it.
      queryClient.invalidateQueries({ queryKey: posCatalogPrefix(tenantId.value) })
    },
  })

  // promotions-in-sale A.4: 3 new mutations mirror the existing pattern.
  // Each does setQueryData(draftsKey, reconcileDraftMutationInCache(...)) AND
  // invalidateQueries({ queryKey: applicablePromotionsKey }).
  const applyManualPromotionMutation = useMutation({
    mutationFn: ({ saleId, promotionId }: PromotionMutationInput) =>
      saleApi.applyManualPromotion(saleId, promotionId),
    onSuccess: (updatedSale) => {
      const currentDrafts = queryClient.getQueryData<Sale[]>(draftsKey.value) ?? []
      queryClient.setQueryData(
        draftsKey.value,
        reconcileDraftMutationInCache(currentDrafts, updatedSale),
      )
      invalidateApplicablePromotions(updatedSale.id)
    },
  })

  const removeManualPromotionMutation = useMutation({
    mutationFn: ({ saleId, promotionId }: PromotionMutationInput) =>
      saleApi.removeManualPromotion(saleId, promotionId),
    onSuccess: (updatedSale) => {
      const currentDrafts = queryClient.getQueryData<Sale[]>(draftsKey.value) ?? []
      queryClient.setQueryData(
        draftsKey.value,
        reconcileDraftMutationInCache(currentDrafts, updatedSale),
      )
      invalidateApplicablePromotions(updatedSale.id)
    },
  })

  const vetoAutoPromotionMutation = useMutation({
    mutationFn: ({ saleId, promotionId, reason }: PromotionRemovalInput) =>
      reason === undefined
        ? saleApi.vetoAutoPromotion(saleId, promotionId)
        : saleApi.vetoAutoPromotion(saleId, promotionId, reason),
    onSuccess: (updatedSale) => {
      const currentDrafts = queryClient.getQueryData<Sale[]>(draftsKey.value) ?? []
      queryClient.setQueryData(
        draftsKey.value,
        reconcileDraftMutationInCache(currentDrafts, updatedSale),
      )
      invalidateApplicablePromotions(updatedSale.id)
    },
  })

  // T4i (handoff 44 §6.3): «Volver a aplicar» a removed promotion.
  const restorePromotionMutation = useMutation({
    mutationFn: ({ saleId, promotionId }: PromotionMutationInput) =>
      saleApi.restorePromotion(saleId, promotionId),
    onSuccess: (updatedSale) => {
      const currentDrafts = queryClient.getQueryData<Sale[]>(draftsKey.value) ?? []
      queryClient.setQueryData(
        draftsKey.value,
        reconcileDraftMutationInCache(currentDrafts, updatedSale),
      )
      invalidateApplicablePromotions(updatedSale.id)
    },
  })

  // pos-price-list-tiers: PUT /sales/drafts/:id/price-list. Backend reprices
  // all non-sticky lines; FE just replaces the draft in cache and invalidates
  // applicable-promotions so the panel refetches any auto-promo eligibility.
  const setPriceListMutation = useMutation({
    mutationFn: ({
      saleId,
      globalPriceListId,
    }: {
      saleId: string
      globalPriceListId: string | null
    }) => saleApi.setPriceList(saleId, { globalPriceListId }),
    onSuccess: (updatedSale) => {
      const currentDrafts = queryClient.getQueryData<Sale[]>(draftsKey.value) ?? []
      queryClient.setQueryData(
        draftsKey.value,
        reconcileDraftMutationInCache(currentDrafts, updatedSale),
      )
      invalidateApplicablePromotions(updatedSale.id)
    },
  })

  // Computed isMutating
  const isMutating = computed(() => {
    return (
      createMutation.isPending.value ||
      closeMutation.isPending.value ||
      addItemMutation.isPending.value ||
      updateQtyMutation.isPending.value ||
      clearItemsMutation.isPending.value ||
      updateItemPriceMutation.isPending.value ||
      applyItemDiscountMutation.isPending.value ||
      removeItemDiscountMutation.isPending.value ||
      removeItemMutation.isPending.value ||
      giftItemMutation.isPending.value ||
      removeGiftMutation.isPending.value ||
      applyGlobalDiscountMutation.isPending.value ||
      removeGlobalDiscountMutation.isPending.value ||
      chargeDraftMutation.isPending.value ||
      applyManualPromotionMutation.isPending.value ||
      removeManualPromotionMutation.isPending.value ||
      vetoAutoPromotionMutation.isPending.value ||
      restorePromotionMutation.isPending.value ||
      // pos-price-list-tiers:
      setPriceListMutation.isPending.value
    )
  })

  // Public API
  const openNewTab = async (): Promise<Sale> => {
    return await createMutation.mutateAsync()
  }

  const closeTab = async (saleId: string): Promise<void> => {
    await closeMutation.mutateAsync(saleId)
  }

  const switchTab = (saleId: string): void => {
    activeTabId.value = saleId
  }

  const addItem = async (
    productId: string,
    variantId: string | null,
    qty: number = 1,
    // Handoff 27 §5.1: sent only when given; absent keeps the pet of a stacked line.
    petId?: string | null,
  ): Promise<Sale> => {
    if (!activeTabId.value) throw new Error('No active tab')
    return await addItemMutation.mutateAsync({
      saleId: activeTabId.value,
      payload: {
        productId,
        variantId,
        quantity: qty,
        ...(petId !== undefined ? { petId } : {}),
      },
    })
  }

  /**
   * bulk-selling T2 (handoff 73 §9.1): a bulk product is added by weight (`quantityKg`), by amount
   * (`amountCents`) or by presentation (`presentationId` + package count). Never `quantity: 1`
   * on its own: for a bulk product that would be 1 gram.
   */
  const addBulkItem = async (
    productId: string,
    variantId: string | null,
    choice: BulkQuantityChoice,
  ): Promise<Sale> => {
    if (!activeTabId.value) throw new Error('No active tab')
    return await addItemMutation.mutateAsync({
      saleId: activeTabId.value,
      payload: { productId, variantId, ...addItemQuantityBody(choice) },
    })
  }

  // Handoff 44 §4.1: `approval` re-sends the same quantity plus `reason` + `approval` (manager step).
  // Handoff 73 §9.1: a number is `{ quantity }` as always; a bulk line passes its own body.
  const updateQty = async (
    itemId: string,
    qty: number | LineQuantityBody,
    approval?: ManualPriceApprovalFields,
  ): Promise<Sale> => {
    if (!activeTabId.value) throw new Error('No active tab')
    const body: LineQuantityBody = typeof qty === 'number' ? { quantity: qty } : qty
    return await updateQtyMutation.mutateAsync({
      saleId: activeTabId.value,
      itemId,
      payload: { ...body, ...approval },
    })
  }

  const clearItems = async (): Promise<Sale> => {
    if (!activeTabId.value) throw new Error('No active tab')
    return await clearItemsMutation.mutateAsync(activeTabId.value)
  }

  const updateItemPrice = async (
    itemId: string,
    payload: OverrideItemPricePayload,
  ): Promise<Sale> => {
    if (!activeTabId.value) throw new Error('No active tab')
    return await updateItemPriceMutation.mutateAsync({
      saleId: activeTabId.value,
      itemId,
      payload,
    })
  }

  const applyItemDiscount = async (
    itemId: string,
    payload: ApplyItemDiscountPayload,
  ): Promise<Sale> => {
    if (!activeTabId.value) throw new Error('No active tab')
    return await applyItemDiscountMutation.mutateAsync({
      saleId: activeTabId.value,
      itemId,
      payload,
    })
  }

  const removeItemDiscount = async (itemId: string): Promise<Sale> => {
    if (!activeTabId.value) throw new Error('No active tab')
    return await removeItemDiscountMutation.mutateAsync({ saleId: activeTabId.value, itemId })
  }

  const removeItem = async (itemId: string): Promise<Sale> => {
    if (!activeTabId.value) throw new Error('No active tab')
    return await removeItemMutation.mutateAsync({ saleId: activeTabId.value, itemId })
  }

  // Handoff 67 S4: the sale id is explicit (the manager step may outlive a tab switch).
  const giftItem = async (saleId: string, itemId: string, payload: GiftSaleItemPayload): Promise<Sale> =>
    await giftItemMutation.mutateAsync({ saleId, itemId, payload })

  const removeGift = async (saleId: string, itemId: string): Promise<Sale> =>
    await removeGiftMutation.mutateAsync({ saleId, itemId })

  const applyGlobalDiscount = async (
    payload: ApplyGlobalDiscountPayload,
  ): Promise<GlobalDiscountResponse> => {
    if (!activeTabId.value) throw new Error('No active tab')
    return await applyGlobalDiscountMutation.mutateAsync({ saleId: activeTabId.value, payload })
  }

  const removeGlobalDiscount = async (): Promise<Sale> => {
    if (!activeTabId.value) throw new Error('No active tab')
    return await removeGlobalDiscountMutation.mutateAsync(activeTabId.value)
  }

  const chargeDraft = async (
    saleId: string,
    payload: ChargeSalePayload,
    idempotencyKey: string,
  ): Promise<ChargeSaleResponse> => {
    return await chargeDraftMutation.mutateAsync({ saleId, payload, idempotencyKey })
  }

  // PCA-2: the capacity re-quote flow rereads the authoritative draft from the
  // existing drafts query (forced fetch, bypassing the `Infinity` staleTime)
  // and returns the fresh server list so the caller can render the recalculated
  // totals. The query cache is updated as a side effect of `refetch()`.
  const refetchDrafts = async (): Promise<Sale[]> => {
    const result = await refetchDraftsQuery()
    return result.data ?? []
  }

  // promotions-in-sale A.4: public surface for the 3 new promotion mutations.
  // Each requires an active tab (the seller is acting on a specific draft).
  const applyManualPromotion = async (promotionId: string): Promise<Sale> => {
    if (!activeTabId.value) throw new Error('No active tab')
    return await applyManualPromotionMutation.mutateAsync({
      saleId: activeTabId.value,
      promotionId,
    })
  }

  const removeManualPromotion = async (promotionId: string): Promise<Sale> => {
    if (!activeTabId.value) throw new Error('No active tab')
    return await removeManualPromotionMutation.mutateAsync({
      saleId: activeTabId.value,
      promotionId,
    })
  }

  // Handoff 44 §6.2: `reason` for an automatic promotion; none for a manual opt-out.
  const vetoAutoPromotion = async (promotionId: string, reason?: string): Promise<Sale> => {
    if (!activeTabId.value) throw new Error('No active tab')
    return await vetoAutoPromotionMutation.mutateAsync({
      saleId: activeTabId.value,
      promotionId,
      ...(reason !== undefined ? { reason } : {}),
    })
  }

  const restorePromotion = async (promotionId: string): Promise<Sale> => {
    if (!activeTabId.value) throw new Error('No active tab')
    return await restorePromotionMutation.mutateAsync({ saleId: activeTabId.value, promotionId })
  }

  // pos-price-list-tiers: assign (or clear) the global price list on a draft.
  // saleId is passed explicitly so callers can target any draft, not only the
  // currently active one. `null` clears the assignment (reverts to PUBLICO).
  const setPriceList = async (saleId: string, globalPriceListId: string | null): Promise<Sale> => {
    return await setPriceListMutation.mutateAsync({ saleId, globalPriceListId })
  }

  return {
    drafts: computed(() => drafts.value ?? []),
    activeDraft,
    activeTabId,
    isLoadingList,
    isListError,
    isMutating,

    openNewTab,
    closeTab,
    switchTab,
    addItem,
    addBulkItem,
    updateQty,
    clearItems,
    updateItemPrice,
    applyItemDiscount,
    removeItemDiscount,
    removeItem,
    // zero-price-lines T3 (handoff 67 S4):
    giftItem,
    removeGift,
    applyGlobalDiscount,
    removeGlobalDiscount,
    chargeDraft,
    refetchDrafts,
    // promotions-in-sale A.4:
    applyManualPromotion,
    removeManualPromotion,
    vetoAutoPromotion,
    // T4i (handoff 44 §6.3):
    restorePromotion,
    // pos-price-list-tiers:
    setPriceList,
  }
}
