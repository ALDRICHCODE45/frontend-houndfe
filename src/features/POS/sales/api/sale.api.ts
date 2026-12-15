import { http } from '@/core/shared/api/http'
import { parseContentDispositionFileName } from '@/core/shared/utils/downloadFile'
import type { AxiosError } from 'axios'
import type {
  Sale,
  AddItemPayload,
  UpdateQtyPayload,
  AvailablePricesResponse,
  OverrideItemPricePayload,
  ApplyItemDiscountPayload,
  ApplyGlobalDiscountPayload,
  GlobalDiscountResponse,
  PosCatalogResponse,
  PosCatalogSearchParams,
  PosProductDetail,
  ChargeSalePayload,
  ChargeSaleResponse,
  GiftSaleItemPayload,
  ListSalesParams,
  ConfirmedSalesListResponse,
  SaleDetail,
  DebtPaymentPayload,
  DebtPaymentResponse,
  AssignCustomerPayload,
  AssignCustomerResponse,
  AssignShippingAddressPayload,
  AssignSellerPayload,
  SetDueDatePayload,
  UpdateSaleHoldPayload,
  ExpireSaleHoldPayload,
  ExpireSaleHoldResponse,
  SaleComment,
  SaleCommentErrorCode,
  SaleCancellationRequest,
  SaleCancellationResponse,
  ListApplicablePromotionsResponse,
  UpdatePaymentReferencePayload,
  UpdatedPaymentReference,
  ActivePaymentMethodProjection,
  SetSaleItemPetPayload,
  CustomerSalesMonthlyResponse,
} from '../interfaces/sale.types'
import { CustomerSalesMonthlyResponseSchema, SaleCommentError } from '../interfaces/sale.types'
import { parseSaleDetail } from '../interfaces/sale-detail.schema'
import type { SaleCancelPreview } from '../interfaces/sale.types'
import { parseSaleCancelPreview, toCancelRefundBody } from '../utils/saleCancelRefund.utils'
import type { SaleStockReReserveResponse } from '../interfaces/sale.types'
import {
  parsePendingRefundsResponse,
  parseRefund,
  parseRefundBankDetails,
  parseRefundPatchResult,
  parseRefundDetail,
  parseRefundsListResponse,
  toRefundDeductionsBody,
  toRefundDestinationBody,
  toRefundsListParams,
  type PendingRefundsQuery,
  type PendingRefundsResponse,
  type Refund,
  type RefundBankDetails,
  type RefundPatchResult,
  type RefundDeductionsPatch,
  type RefundDestinationPatch,
  type RefundDetail,
  type RefundsListQuery,
  type RefundsListResponse,
} from '../interfaces/pending-refund.types'
import {
  parseRefundSettlementResponse,
  toRefundSettlementBody,
  type RefundSettlementRequest,
  type RefundSettlementResponse,
} from '../interfaces/refund-settlement.types'
// odd T3b / S5: the suppressedPromotions kept for a draft opened from a quotation follow the
// draft's life (applied → that entry goes; charged / discarded → the whole list goes).
import {
  clearSuppressedPromotions,
  forgetSuppressedPromotion,
} from '../composables/useSuppressedPromotions'

interface DomainErrorResponse {
  error?: string
}

export type SalePdfFormat = 'receipt-a4' | 'receipt-ticket'

export type SalePdfErrorCode = 'INVALID_FORMAT' | 'SALE_NOT_CONFIRMED' | 'PDF_GENERATION_FAILED'

export class SalePdfError extends Error {
  readonly code: SalePdfErrorCode
  constructor(code: SalePdfErrorCode) {
    super(code)
    this.code = code
    this.name = 'SalePdfError'
  }
}

async function parsePdfError(error: unknown): Promise<SalePdfError | null> {
  const data = (error as AxiosError)?.response?.data
  if (!(data instanceof Blob)) return null
  const knownCodes: SalePdfErrorCode[] = [
    'INVALID_FORMAT',
    'SALE_NOT_CONFIRMED',
    'PDF_GENERATION_FAILED',
  ]
  try {
    const text = await data.text()
    const parsed = JSON.parse(text) as DomainErrorResponse
    const code = parsed.error
    if (code && knownCodes.includes(code as SalePdfErrorCode)) {
      return new SalePdfError(code as SalePdfErrorCode)
    }
  } catch {
    return null
  }
  return null
}

function parseCommentError(error: unknown): SaleCommentError | null {
  const code = (error as AxiosError<DomainErrorResponse>)?.response?.data?.error
  const knownCodes: SaleCommentErrorCode[] = [
    'COMMENT_NOT_FOUND',
    'COMMENT_AUTHOR_FORBIDDEN',
    'SALE_NOT_FOUND',
    'SALE_MOVED',
  ]
  if (code && knownCodes.includes(code as SaleCommentErrorCode)) {
    return new SaleCommentError(code as SaleCommentErrorCode)
  }
  return null
}

// sales-pos-charge WU-A: typed error for the payment-reference PATCH. Codes
// mirror the backend `sale.errors.ts` shape; unknown codes (and any non-axios
// error) are rethrown unchanged by the wrapper so the caller can fall back to
// the generic toast path. NETWORK_ERROR is reserved for explicit re-throw
// scenarios in the composable (WU-B.3); parseReferenceUpdateError only
// classifies server-shaped codes.
export type ReferenceUpdateErrorCode =
  | 'ENTITY_NOT_FOUND'
  | 'SALE_UPDATE_FORBIDDEN'
  | 'NETWORK_ERROR'

export class ReferenceUpdateError extends Error {
  readonly code: ReferenceUpdateErrorCode
  constructor(code: ReferenceUpdateErrorCode) {
    super(code)
    this.code = code
    this.name = 'ReferenceUpdateError'
  }
}

function parseReferenceUpdateError(error: unknown): ReferenceUpdateError | null {
  if (error instanceof ReferenceUpdateError) return error
  const code = (error as AxiosError<DomainErrorResponse>)?.response?.data?.error
  if (code === 'ENTITY_NOT_FOUND') return new ReferenceUpdateError('ENTITY_NOT_FOUND')
  if (code === 'SALE_UPDATE_FORBIDDEN') return new ReferenceUpdateError('SALE_UPDATE_FORBIDDEN')
  return null
}

/** The server's file name from `Content-Disposition`, carried on the bytes as a `File` (a Blob). */
function namedAfterServer(data: Blob, headers: unknown): Blob {
  const source = headers as { get?: (name: string) => unknown; [key: string]: unknown } | undefined
  const raw = typeof source?.get === 'function' ? source.get('content-disposition') : source?.['content-disposition']
  const fileName = parseContentDispositionFileName(typeof raw === 'string' ? raw : null, '', '.pdf')
  if (!fileName || typeof File === 'undefined') return data
  return new File([data], fileName, { type: data.type })
}

export const saleApi = {
  async createDraft(): Promise<Sale> {
    const { data } = await http.post<Sale>('/sales/drafts')
    return data
  },

  async listDrafts(): Promise<Sale[]> {
    const { data } = await http.get<Sale[]>('/sales/drafts')
    return data
  },

  async addItem(saleId: string, payload: AddItemPayload): Promise<Sale> {
    const { data } = await http.post<Sale>(`/sales/drafts/${saleId}/items`, payload)
    return data
  },

  async updateItemQty(saleId: string, itemId: string, payload: UpdateQtyPayload): Promise<Sale> {
    const { data } = await http.patch<Sale>(`/sales/drafts/${saleId}/items/${itemId}`, payload)
    return data
  },

  // Handoff 27 §5.2: change (UUID) or clear (`null`) the pet of one line; answers the full draft.
  async setItemPet(saleId: string, itemId: string, payload: SetSaleItemPetPayload): Promise<Sale> {
    const { data } = await http.put<Sale>(`/sales/drafts/${saleId}/items/${itemId}/pet`, {
      petId: payload.petId,
    })
    return data
  },

  async getAvailablePrices(saleId: string, itemId: string): Promise<AvailablePricesResponse> {
    const { data } = await http.get<AvailablePricesResponse>(
      `/sales/drafts/${saleId}/items/${itemId}/available-prices`,
    )
    return data
  },

  async updateItemPrice(
    saleId: string,
    itemId: string,
    payload: OverrideItemPricePayload,
  ): Promise<Sale> {
    const { data } = await http.patch<Sale>(
      `/sales/drafts/${saleId}/items/${itemId}/price`,
      payload,
    )
    return data
  },

  async applyItemDiscount(
    saleId: string,
    itemId: string,
    payload: ApplyItemDiscountPayload,
  ): Promise<Sale> {
    const { data } = await http.patch<Sale>(
      `/sales/drafts/${saleId}/items/${itemId}/discount`,
      payload,
    )
    return data
  },

  async removeItemDiscount(saleId: string, itemId: string): Promise<Sale> {
    const { data } = await http.delete<Sale>(`/sales/drafts/${saleId}/items/${itemId}/discount`)
    return data
  },

  /**
   * Handoff 67 S4: «Regalar» a line (caller `update:Sale`, approver `validate:PriceOverride`). The body
   * carries a manager PIN: the caller blanks it once the request ends (risk item 2).
   */
  async giftItem(saleId: string, itemId: string, payload: GiftSaleItemPayload): Promise<Sale> {
    const { data } = await http.post<Sale>(`/sales/drafts/${saleId}/items/${itemId}/gift`, payload)
    return data
  },

  /** Handoff 67 S4: «Quitar regalo» — no PIN (it raises the price); idempotent. */
  async removeGift(saleId: string, itemId: string): Promise<Sale> {
    const { data } = await http.delete<Sale>(`/sales/drafts/${saleId}/items/${itemId}/gift`)
    return data
  },

  async removeItem(saleId: string, itemId: string): Promise<Sale> {
    const { data } = await http.delete<Sale>(`/sales/drafts/${saleId}/items/${itemId}`)
    return data
  },

  async clearItems(saleId: string): Promise<Sale> {
    const { data } = await http.delete<Sale>(`/sales/drafts/${saleId}/items`)
    return data
  },

  async closeDraft(saleId: string): Promise<void> {
    await http.delete(`/sales/drafts/${saleId}`)
    clearSuppressedPromotions(saleId)
  },

  // Handoff 27 §5.3: a response from before the field reads `petsCleared: false`.
  async assignCustomer(
    saleId: string,
    payload: AssignCustomerPayload,
  ): Promise<AssignCustomerResponse> {
    const { data } = await http.put<Sale & { petsCleared?: unknown }>(
      `/sales/drafts/${saleId}/customer`,
      payload,
    )
    return { ...data, petsCleared: data.petsCleared === true }
  },

  async unassignCustomer(saleId: string): Promise<void> {
    await http.delete(`/sales/drafts/${saleId}/customer`)
  },

  async assignShippingAddress(
    saleId: string,
    payload: AssignShippingAddressPayload,
  ): Promise<Sale> {
    const { data } = await http.put<Sale>(`/sales/drafts/${saleId}/shipping-address`, payload)
    return data
  },

  async assignSeller(saleId: string, payload: AssignSellerPayload): Promise<SaleDetail> {
    const { data } = await http.put<SaleDetail>(`/sales/${saleId}/seller`, payload)
    return data
  },

  async unassignSeller(saleId: string): Promise<void> {
    await http.delete(`/sales/${saleId}/seller`)
  },

  async setDueDate(saleId: string, payload: SetDueDatePayload): Promise<SaleDetail> {
    const { data } = await http.patch<SaleDetail>(`/sales/${saleId}/due-date`, payload)
    return data
  },

  // BE handoff 24 §2: change the pay-in-store deadline (`update:Sale`). The contract asks for no
  // `Idempotency-Key`: `expectedVersion` guards concurrent edits. The body is rebuilt so an
  // over-wide caller object never leaks onto the wire. Answers the full sale detail; errors are
  // rethrown unchanged for `decodeSaleHoldError`.
  async updateHold(saleId: string, payload: UpdateSaleHoldPayload): Promise<SaleDetail> {
    const { data } = await http.patch<unknown>(`/sales/${encodeURIComponent(saleId)}/hold`, {
      expiresAt: payload.expiresAt,
      expectedVersion: payload.expectedVersion,
    })
    return parseSaleDetail(data)
  },

  // BE handoff 24 §6 «Vencer apartado ahora» (`update:Sale`): runs the sweep's decision now. The
  // caller owns the `Idempotency-Key` (one per attempt, reused only to retry that attempt); the
  // body is rebuilt so only `expectedVersion` reaches the wire. Answers the full sale detail plus
  // `outcome`; an unknown outcome reads null (the effect already happened). Errors are rethrown
  // unchanged for `decodeSaleHoldExpireError`.
  async expireHold(
    saleId: string,
    payload: ExpireSaleHoldPayload,
    idempotencyKey: string,
  ): Promise<ExpireSaleHoldResponse> {
    const { data } = await http.post<unknown>(
      `/sales/${encodeURIComponent(saleId)}/hold/expire`,
      { expectedVersion: payload.expectedVersion },
      { headers: { 'Idempotency-Key': idempotencyKey } },
    )
    const outcome = (data as { outcome?: unknown } | null)?.outcome
    return {
      sale: parseSaleDetail(data),
      outcome: outcome === 'CANCELLED' || outcome === 'REVIEW' || outcome === 'SETTLED' ? outcome : null,
    }
  },

  async unassignShippingAddress(saleId: string): Promise<void> {
    await http.delete(`/sales/drafts/${saleId}/shipping-address`)
  },

  async chargeDraft(
    saleId: string,
    payload: ChargeSalePayload,
    idempotencyKey: string,
  ): Promise<ChargeSaleResponse> {
    const { data } = await http.post<ChargeSaleResponse>(
      `/sales/drafts/${saleId}/charge`,
      payload,
      {
        headers: {
          'Idempotency-Key': idempotencyKey,
        },
      },
    )
    clearSuppressedPromotions(saleId)
    return data
  },

  async registerDebtPayment(
    saleId: string,
    payload: DebtPaymentPayload,
    idempotencyKey: string,
  ): Promise<DebtPaymentResponse> {
    const { data } = await http.post<DebtPaymentResponse>(`/sales/${saleId}/payments`, payload, {
      headers: {
        'Idempotency-Key': idempotencyKey,
      },
    })
    return data
  },

  async applyGlobalDiscount(
    saleId: string,
    payload: ApplyGlobalDiscountPayload,
  ): Promise<GlobalDiscountResponse> {
    const { data } = await http.patch<GlobalDiscountResponse>(
      `/sales/drafts/${saleId}/discount`,
      payload,
    )
    return data
  },

  async removeGlobalDiscount(saleId: string): Promise<Sale> {
    const { data } = await http.delete<Sale>(`/sales/drafts/${saleId}/discount`)
    return data
  },

  async getProductDetail(productId: string): Promise<PosProductDetail> {
    const { data } = await http.get<PosProductDetail>(`/sales/pos-catalog/${productId}`)
    return data
  },

  async searchPosCatalog(params: PosCatalogSearchParams): Promise<PosCatalogResponse> {
    const { data } = await http.get<PosCatalogResponse>('/sales/pos-catalog', { params })
    return data
  },

  // ODD dashboard-operational-insights OI-5B2 S1: additive, backwards-compatible
  // transport extension. The optional `options.signal` (defaulted, so every
  // existing one-argument caller stays valid) is forwarded to `http.get` so a
  // superseded request aborts at the HTTP layer instead of merely being ignored.
  // Params, response handling and domain types are unchanged.
  async listConfirmed(
    params: ListSalesParams,
    options: { signal?: AbortSignal } = {},
  ): Promise<ConfirmedSalesListResponse> {
    // Handoff 28 §2.3: `overdue` only accepts the exact strings "true"/"false"; it travels only
    // when set (the serializer writes `true` as "true"), so lists without it stay byte-identical.
    let wireParams: ListSalesParams = params
    if ('overdue' in params && params.overdue !== true) {
      const { overdue: _omitted, ...rest } = params
      wireParams = rest
    }
    const { data } = await http.get<ConfirmedSalesListResponse>('/sales', {
      params: wireParams,
      signal: options.signal,
    })
    return data
  },

  // Handoff 28 §4: monthly totals of one customer (`read:Sale`), validated before the chart.
  async getCustomerSalesMonthly(
    customerId: string,
    months: number,
    options: { signal?: AbortSignal } = {},
  ): Promise<CustomerSalesMonthlyResponse> {
    const { data } = await http.get<unknown>(
      `/customers/${encodeURIComponent(customerId)}/sales-monthly`,
      { params: { months }, signal: options.signal },
    )
    return CustomerSalesMonthlyResponseSchema.parse(data)
  },

  // ODD dashboard-operational-insights OI-5B1: queue of PENDING refund
  // obligations guarded by the exact `read:SaleRefund` permission. The params
  // object is REBUILT from the typed query so an over-wide caller object cannot
  // leak tenant, branch, status or sort fields onto the wire (tenant/branch come
  // from the JWT; queue order is backend-authoritative). The untrusted body is
  // validated against the request before it reaches a composable, and the
  // TanStack `signal` is forwarded so a superseded request aborts at the HTTP
  // layer instead of merely being ignored.
  async listPendingRefunds(
    params: PendingRefundsQuery,
    options: { signal?: AbortSignal } = {},
  ): Promise<PendingRefundsResponse> {
    const { data } = await http.get<unknown>('/sales/refunds/pending', {
      params: { page: params.page, limit: params.limit },
      signal: options.signal,
    })

    return parsePendingRefundsResponse(data, { page: params.page, limit: params.limit })
  },

  // Handoff 74 §5.2 (backend T3): refunds by status, destination, channel and server search `q`,
  // oldest first, with the branch-wide `counts`. The params are rebuilt (an unknown value is a 400).
  async listRefunds(
    query: RefundsListQuery,
    options: { signal?: AbortSignal } = {},
  ): Promise<RefundsListResponse> {
    const { data } = await http.get<unknown>('/sales/refunds', {
      params: toRefundsListParams(query),
      signal: options.signal,
    })
    return parseRefundsListResponse(data, { page: query.page, limit: query.limit })
  },

  // Handoff 74 §5.3: the refund with its history (newest first).
  async getRefund(refundId: string, options: { signal?: AbortSignal } = {}): Promise<RefundDetail> {
    const { data } = await http.get<unknown>(`/sales/refunds/${encodeURIComponent(refundId)}`, {
      signal: options.signal,
    })
    return parseRefundDetail(data, { refundId })
  },

  // Handoff 74 §5.3: the full CLABE (`read:RefundBankDetails`). A POST without body so no cache or
  // history keeps it; the caller holds it in memory only while the panel is open.
  async revealRefundBankDetails(refundId: string): Promise<RefundBankDetails> {
    const { data } = await http.post<unknown>(
      `/sales/refunds/${encodeURIComponent(refundId)}/bank-details/reveal`,
    )
    return parseRefundBankDetails(data)
  },

  // Handoff 74 §5.4: replaces the whole deduction list (`expectedVersion`, a reason; Log L2: a
  // reason per changed or added item). Doc 74 «Diferencias (T2)» #10: backend T2 answers a partial
  // refund (the full §5.1 object arrives with T3); both parse.
  async updateRefundDeductions(refundId: string, patch: RefundDeductionsPatch): Promise<RefundPatchResult> {
    const { data } = await http.patch<unknown>(
      `/sales/refunds/${encodeURIComponent(refundId)}/deductions`,
      toRefundDeductionsBody(patch),
    )
    return parseRefundPatchResult(data, { refundId })
  },

  // Handoff 74 §5.5: BANK_TRANSFER (CLABE + holder) or STORE_CREDIT, with `expectedVersion`.
  async updateRefundDestination(refundId: string, patch: RefundDestinationPatch): Promise<Refund> {
    const { data } = await http.patch<unknown>(
      `/sales/refunds/${encodeURIComponent(refundId)}/destination`,
      toRefundDestinationBody(patch),
    )
    return parseRefund(data, { refundId })
  },

  // odd/handoff/06-refund-settlements.md §4: records one return of money against a refund.
  // The body is rebuilt (closed contract) and the caller owns the `Idempotency-Key`: one key
  // per attempt, reused only to retry that same body.
  async settleRefund(
    refundId: string,
    request: RefundSettlementRequest,
    idempotencyKey: string,
  ): Promise<RefundSettlementResponse> {
    const { data } = await http.post<unknown>(
      `/sales/refunds/${encodeURIComponent(refundId)}/settlements`,
      toRefundSettlementBody(request),
      { headers: { 'Idempotency-Key': idempotencyKey } },
    )

    return parseRefundSettlementResponse(data, { refundId })
  },

  // reserved-stock T2 (handoff 70 §8.5): re-reserve from the available stock what the sale lost to a
  // manager-approved sale (`update:Sale`, no body). 409 SALE_STOCK_SHORTAGE when it does not cover it.
  async reReserveStock(saleId: string): Promise<SaleStockReReserveResponse> {
    const { data } = await http.post<SaleStockReReserveResponse>(`/sales/${encodeURIComponent(saleId)}/stock/re-reserve`)
    return data
  },

  async getById(id: string): Promise<SaleDetail> {
    const { data } = await http.get<unknown>(`/sales/${id}`)
    return parseSaleDetail(data)
  },

  async addComment(saleId: string, payload: { body: string }): Promise<SaleComment> {
    try {
      const { data } = await http.post<SaleComment>(`/sales/${saleId}/comments`, payload)
      return data
    } catch (error) {
      throw parseCommentError(error) ?? error
    }
  },

  async updateComment(
    saleId: string,
    commentId: string,
    payload: { body: string },
  ): Promise<SaleComment> {
    try {
      const { data } = await http.patch<SaleComment>(
        `/sales/${saleId}/comments/${commentId}`,
        payload,
      )
      return data
    } catch (error) {
      throw parseCommentError(error) ?? error
    }
  },

  async deleteComment(saleId: string, commentId: string): Promise<void> {
    try {
      await http.delete(`/sales/${saleId}/comments/${commentId}`)
    } catch (error) {
      throw parseCommentError(error) ?? error
    }
  },

  // sales-pos-charge: PATCH /sales/:saleId/payments/:paymentId/reference
  // body { reference: string|null }. No `Idempotency-Key` header (mirrors the
  // setDueDate / updateComment / deleteComment pattern at :170/:244/:253).
  // Re-throws ReferenceUpdateError for known backend codes; raw axios errors
  // bubble up unchanged so callers can fall back to the generic toast.
  async updatePaymentReference(
    saleId: string,
    paymentId: string,
    payload: UpdatePaymentReferencePayload,
  ): Promise<UpdatedPaymentReference> {
    try {
      const { data } = await http.patch<UpdatedPaymentReference>(
        `/sales/${saleId}/payments/${paymentId}/reference`,
        payload,
      )
      return data
    } catch (error) {
      throw parseReferenceUpdateError(error) ?? error
    }
  },

  // sdd custom-payment-methods S4A (REQ-PT-003): active catalog projection
  // for the POS charge tile grid. Returns the active catalog ordered by
  // name asc (backend contract). NO query params — tenant scope is implicit.
  async getPaymentMethods(): Promise<ActivePaymentMethodProjection[]> {
    const { data } = await http.get<ActivePaymentMethodProjection[]>('/sales/payment-methods')
    return data
  },

  // promotions-in-sale: 4 promotion endpoints (per design §9 / backend contract §3).
  // All guarded by `update:Sale`; the backend owns eligibility, best-wins, discount math.

  /** GET /sales/drafts/:saleId/applicable-promotions → list of MANUAL promos the
   * seller can opt into on this draft. Read-only — does NOT mutate the draft. */
  async listApplicablePromotions(saleId: string): Promise<ListApplicablePromotionsResponse> {
    const { data } = await http.get<ListApplicablePromotionsResponse>(
      `/sales/drafts/${saleId}/applicable-promotions`,
    )
    return data
  },

  /** POST /sales/drafts/:saleId/manual-promotions/:promotionId body={}
   * → opt-in (also un-vetoes if previously vetoed). Returns updated Sale.
   * Also the «Aplicar» of a promotion suppressed by a quotation conversion
   * (handoff 23 §2): once the veto is cleared it leaves the stored list. */
  async applyManualPromotion(saleId: string, promotionId: string): Promise<Sale> {
    const { data } = await http.post<Sale>(
      `/sales/drafts/${saleId}/manual-promotions/${promotionId}`,
      {},
    )
    forgetSuppressedPromotion(saleId, promotionId)
    return data
  },

  /** DELETE /sales/drafts/:saleId/manual-promotions/:promotionId
   * → remove a manual opt-in. Idempotent. Returns updated Sale. */
  async removeManualPromotion(saleId: string, promotionId: string): Promise<Sale> {
    const { data } = await http.delete<Sale>(
      `/sales/drafts/${saleId}/manual-promotions/${promotionId}`,
    )
    return data
  },

  /** DELETE /sales/drafts/:saleId/promotions/:promotionId
   * → veto a previously AUTO-applied promotion. Sticky per draft. Idempotent.
   * Same endpoint is used for both per-line and order-level vetoes.
   * Handoff 44 §6.2: an AUTOMATIC promotion needs `delete:SalePromotion` and `{ reason }` (3–200);
   * a manual opt-out keeps the bodiless call. */
  async vetoAutoPromotion(saleId: string, promotionId: string, reason?: string): Promise<Sale> {
    const url = `/sales/drafts/${saleId}/promotions/${promotionId}`
    const { data } = reason
      ? await http.delete<Sale>(url, { data: { reason } })
      : await http.delete<Sale>(url)
    return data
  },

  /** POST /sales/drafts/:saleId/promotions/:promotionId/restore (handoff 44 §6.3) → the draft; the
   *  promotion comes back only if it is still eligible (compare the applied promotions). */
  async restorePromotion(saleId: string, promotionId: string): Promise<Sale> {
    const { data } = await http.post<Sale>(`/sales/drafts/${saleId}/promotions/${promotionId}/restore`, {})
    return data
  },

  // pos-price-list-tiers: assign (or clear) the global price list on a draft.
  // Backend reprices all non-sticky lines on success. `null` payload clears
  // the assignment (reverts items to default pricing).
  async setPriceList(saleId: string, payload: { globalPriceListId: string | null }): Promise<Sale> {
    const { data } = await http.put<Sale>(`/sales/drafts/${saleId}/price-list`, payload)
    return data
  },

  // PCA-3 (promotion-capacity-alerts): full confirmed-sale cancellation.
  // Backend guide §§2.1, 2.8–2.9. Guarded by the exact `delete:Sale`
  // permission. The body is REBUILT from `payload.reason` so an over-wide
  // caller object can never leak tenant/actor fields onto the wire. NO third
  // request-config argument: the server derives its own cancellation key
  // (`sale:cancel:<saleId>`), so the frontend MUST NOT send `idempotency-key`.
  // Domain errors (SALE_NOT_FOUND, IDEMPOTENCY_KEY_CONFLICT, ...) rethrow
  // unchanged for the composable to classify.
  async cancelSale(
    saleId: string,
    payload: SaleCancellationRequest,
  ): Promise<SaleCancellationResponse> {
    // D8 (handoff 58): the optional note, trimmed; a blank one is never sent.
    const cancelNote = payload.cancelNote?.trim() ?? ''
    const { data } = await http.post<SaleCancellationResponse>(`/sales/${saleId}/cancel`, {
      reason: payload.reason,
      ...(cancelNote ? { cancelNote } : {}),
      // Handoff 74 §3, §3.2, L3: deductions[], removedDeductions[], refundDestination, each rebuilt
      // and only when the dialog chose them (omitted = expected deductions, paid at the counter).
      ...toCancelRefundBody(payload),
    })
    return data
  },

  // Handoff 74 §3.2 (T5): the refund the cancel would create, to prefill the dialog. Same permission
  // as cancelling (`delete:Sale`). An older backend answers 404; the dialog then falls back.
  async getCancelPreview(saleId: string): Promise<SaleCancelPreview> {
    const { data } = await http.get<unknown>(`/sales/${saleId}/cancel-preview`)
    return parseSaleCancelPreview(data)
  },

  // sales-pdf-download: download the PDF receipt for a confirmed sale.
  // CLIENTES-15 (handoff 49 §7): when the server names the file (`filename*` first), the Blob comes
  // back as a File with that name so a download keeps it; otherwise the plain Blob.
  // The backend returns a binary Blob with Content-Disposition; errors come
  // back as a Blob too (responseType: 'blob' covers both). Domain error
  // codes (INVALID_FORMAT, SALE_NOT_CONFIRMED, PDF_GENERATION_FAILED) are
  // surfaced as `SalePdfError`; everything else (network failures, unknown
  // codes) rethrows the original axios error for the caller to handle.
  async getPdfBlob(
    saleId: string,
    format: SalePdfFormat,
    options?: { signal?: AbortSignal },
  ): Promise<Blob> {
    try {
      const { data, headers } = await http.get<Blob>(`/sales/${saleId}/pdf`, {
        params: { format },
        responseType: 'blob',
        timeout: 15_000,
        signal: options?.signal,
      })
      return namedAfterServer(data, headers)
    } catch (error) {
      throw (await parsePdfError(error)) ?? error
    }
  },
}
