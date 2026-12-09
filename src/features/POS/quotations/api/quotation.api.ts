/**
 * `quotation.api.ts` — REST client for the Quotations (Cotizaciones) module.
 *
 * Wires the 15 backend endpoints documented in
 * `houndfe-backend/docs/quotations-frontend.md §3.1–3.15` to the shared
 * Axios instance (`@/core/shared/api/http`). Returns strongly-typed
 * `QuotationResponseDto` so callers (composables, components) never touch
 * raw `AxiosResponse` objects.
 *
 * Conventions mirror `src/features/POS/sales/api/sale.api.ts`:
 *   - Single named `quotationApi` object (not individual exports).
 *   - Each method unwraps `{ data }` from the Axios response.
 *   - PDF endpoint uses `responseType: 'blob'` + `timeout: 15_000` +
 *     optional `AbortSignal` for unmount cancellation.
 *   - Known PDF error codes from the backend are surfaced as
 *     `QuotationPdfError` so the view can toast a localized message
 *     instead of leaking Axios internals.
 *
 * All mutations return the full updated quotation (the backend's
 * "replace cache head" pattern — see design.md §Data Flow).
 */

import type { LineQuantityBody } from '@/features/POS/sales/utils/bulkLine.utils'
import { http } from '@/core/shared/api/http'
import type { AxiosError } from 'axios'
import { clearSuppressedPromotions } from '@/features/POS/sales/composables/useSuppressedPromotions'
import type { ManualPriceApprovalFields } from '@/features/POS/sales/interfaces/approval.types'
import type {
  CancelReason,
  ConvertQuotationToSalePayload,
  ConvertQuotationToSaleResponse,
  CreateQuotationFromSalePayload,
  CreateQuotationFromSaleResponse,
  PaginatedQuotations,
  QuotationListParams,
  QuotationResponseDto,
} from '../interfaces/quotation.types'
import {
  parseConvertQuotationToSaleResponse,
  parseCreateQuotationFromSaleResponse,
} from '../interfaces/quotation-conversion.schema'

// ─── PDF error surface ────────────────────────────────────────────────────────

/** Format codes the quotation PDF endpoint accepts. Mirrors backend §3.4. */
type QuotationPdfFormat = 'quotation-a4'

/** Domain error codes the backend embeds in the PDF Blob body on failure. */
export type QuotationPdfErrorCode =
  | 'INVALID_FORMAT'
  | 'QUOTATION_NOT_FOUND'
  | 'PDF_GENERATION_FAILED'

/** Domain error thrown by `quotationApi.getPdfBlob`. */
export class QuotationPdfError extends Error {
  readonly code: QuotationPdfErrorCode
  constructor(code: QuotationPdfErrorCode) {
    super(code)
    this.code = code
    this.name = 'QuotationPdfError'
  }
}

interface DomainErrorResponse {
  error?: string
}

async function parsePdfError(error: unknown): Promise<QuotationPdfError | null> {
  const data = (error as AxiosError)?.response?.data
  if (!(data instanceof Blob)) return null
  const knownCodes: QuotationPdfErrorCode[] = [
    'INVALID_FORMAT',
    'QUOTATION_NOT_FOUND',
    'PDF_GENERATION_FAILED',
  ]
  try {
    const text = await data.text()
    const parsed = JSON.parse(text) as DomainErrorResponse
    const code = parsed.error
    if (code && knownCodes.includes(code as QuotationPdfErrorCode)) {
      return new QuotationPdfError(code as QuotationPdfErrorCode)
    }
  } catch {
    return null
  }
  return null
}

// ─── Request payload types ───────────────────────────────────────────────────

/** Body of POST /quotations/drafts. `customerId` is optional. */
interface CreateDraftPayload {
  customerId?: string
}

/** Body of POST /quotations/drafts/:id/items. Handoff 73 §9.1: exactly one quantity field. */
export interface QuotationAddItemPayload {
  productId: string
  variantId?: string
  quantity?: number
  quantityKg?: string
  amountCents?: number
  presentationId?: string
}

/** Body of PATCH /quotations/drafts/:id/items/:itemId/quantity (handoff 73 §9.1). */
type UpdateQuantityPayload = LineQuantityBody

/** Body of PATCH /quotations/drafts/:id/items/:itemId/price. D17 (handoff 56 §9): plus the POS
 *  manual-price `reason` + `approval` when the manager approved a cut beyond the threshold. */
interface OverridePricePayload extends ManualPriceApprovalFields {
  unitPriceCents: number
}

/** Body of PUT /quotations/drafts/:id/price-list. */
interface SetPriceListPayload {
  globalPriceListId: string | null
}

/** Body of PATCH /quotations/drafts/:id/expiry. */
interface SetExpiryPayload {
  expiresAt: string | null
}

/** Body of PATCH /quotations/drafts/:id/notes. */
interface UpdateNotesPayload {
  customerNotes: string | null
}

/** Body of PUT /quotations/drafts/:id/seller. */
interface SetSellerPayload {
  sellerUserId: string
}

/** Body of POST /quotations/drafts/:id/cancel. */
interface CancelQuotationPayload {
  cancelReason: CancelReason
}

// ─── API surface ─────────────────────────────────────────────────────────────

export const quotationApi = {
  // ─── 3.1 createDraft ──────────────────────────────────────────────────────
  /** POST /quotations/drafts — open a new draft quotation (optionally seeded
   * with a customer id; the backend auto-assigns that customer's price list). */
  async createDraft(customerId?: string): Promise<QuotationResponseDto> {
    const { data } = await http.post<QuotationResponseDto>(
      '/quotations/drafts',
      { customerId } satisfies CreateDraftPayload,
    )
    return data
  },

  // ─── 3.2 list ─────────────────────────────────────────────────────────────
  /** GET /quotations — paginated, filterable list of quotations. */
  async list(params: QuotationListParams): Promise<PaginatedQuotations> {
    const { data } = await http.get<PaginatedQuotations>('/quotations', { params })
    return data
  },

  // ─── 3.3 getById ──────────────────────────────────────────────────────────
  /** GET /quotations/:id — full detail. Triggers lazy SENT→EXPIRED transition. */
  async getById(id: string): Promise<QuotationResponseDto> {
    const { data } = await http.get<QuotationResponseDto>(`/quotations/${id}`)
    return data
  },

  // ─── 3.4 getPdfBlob ───────────────────────────────────────────────────────
  /** GET /quotations/:id/pdf?format=quotation-a4 — binary PDF receipt.
   * Returns a Blob the caller can hand to `URL.createObjectURL`. Errors come
   * back as a Blob too; known codes are surfaced as `QuotationPdfError`. */
  async getPdfBlob(
    id: string,
    options?: { signal?: AbortSignal },
  ): Promise<Blob> {
    try {
      const { data } = await http.get<Blob>(`/quotations/${id}/pdf`, {
        params: { format: 'quotation-a4' satisfies QuotationPdfFormat },
        responseType: 'blob',
        timeout: 15_000,
        signal: options?.signal,
      })
      return data
    } catch (error) {
      throw (await parsePdfError(error)) ?? error
    }
  },

  // ─── 3.5 assignCustomer ───────────────────────────────────────────────────
  /** PUT /quotations/drafts/:id/customer — assign (or replace) the customer.
   * Auto-seeds `globalPriceListId` from the customer's list, unless the
   * cashier has already chosen one explicitly. */
  async assignCustomer(id: string, customerId: string): Promise<QuotationResponseDto> {
    const { data } = await http.put<QuotationResponseDto>(
      `/quotations/drafts/${id}/customer`,
      { customerId },
    )
    return data
  },

  // ─── 3.6 setPriceList ─────────────────────────────────────────────────────
  /** PUT /quotations/drafts/:id/price-list — change (or clear with `null`)
   * the active global price list. The backend reprices all non-CUSTOM items. */
  async setPriceList(
    id: string,
    globalPriceListId: string | null,
  ): Promise<QuotationResponseDto> {
    const { data } = await http.put<QuotationResponseDto>(
      `/quotations/drafts/${id}/price-list`,
      { globalPriceListId } satisfies SetPriceListPayload,
    )
    return data
  },

  // ─── 3.7 addItem ──────────────────────────────────────────────────────────
  /** POST /quotations/drafts/:id/items — add a product (and optional variant)
   * to the draft. No stock validation; the price is resolved from the active
   * list and any automatic promos are re-evaluated. */
  async addItem(id: string, payload: QuotationAddItemPayload): Promise<QuotationResponseDto> {
    const { data } = await http.post<QuotationResponseDto>(`/quotations/drafts/${id}/items`, payload)
    return data
  },

  // ─── 3.8 updateQuantity ───────────────────────────────────────────────────
  /** PATCH /quotations/drafts/:id/items/:itemId/quantity — change a line qty. */
  async updateQuantity(
    id: string,
    itemId: string,
    quantity: number | LineQuantityBody,
  ): Promise<QuotationResponseDto> {
    // Handoff 73 §9.1: a number is `{ quantity }` as always; a bulk line sends its own body.
    const body: UpdateQuantityPayload = typeof quantity === 'number' ? { quantity } : quantity
    const { data } = await http.patch<QuotationResponseDto>(
      `/quotations/drafts/${id}/items/${itemId}/quantity`,
      body,
    )
    return data
  },

  // ─── 3.9 removeItem ───────────────────────────────────────────────────────
  /** DELETE /quotations/drafts/:id/items/:itemId — remove a line. */
  async removeItem(id: string, itemId: string): Promise<QuotationResponseDto> {
    const { data } = await http.delete<QuotationResponseDto>(
      `/quotations/drafts/${id}/items/${itemId}`,
    )
    return data
  },

  // ─── 3.10 overridePrice ───────────────────────────────────────────────────
  /** PATCH /quotations/drafts/:id/items/:itemId/price — mark a line as
   * `priceSource: 'CUSTOM'` and lock it from future repricing. A cut beyond the sucursal threshold
   * answers 422 APPROVAL_REQUIRED (D17, handoff 56 §9): re-send with `{ reason, approval }`. */
  async overridePrice(
    id: string,
    itemId: string,
    unitPriceCents: number,
    approvalFields?: ManualPriceApprovalFields,
  ): Promise<QuotationResponseDto> {
    const { data } = await http.patch<QuotationResponseDto>(
      `/quotations/drafts/${id}/items/${itemId}/price`,
      { unitPriceCents, ...approvalFields } satisfies OverridePricePayload,
    )
    return data
  },

  // ─── 3.11 manual promotions ───────────────────────────────────────────────
  /** PUT /quotations/drafts/:id/manual-promotions/:promoId — opt in to a
   * MANUAL promotion. Idempotent. */
  async applyManualPromotion(id: string, promoId: string): Promise<QuotationResponseDto> {
    const { data } = await http.put<QuotationResponseDto>(
      `/quotations/drafts/${id}/manual-promotions/${promoId}`,
      {},
    )
    return data
  },

  /** DELETE /quotations/drafts/:id/manual-promotions/:promoId — undo a MANUAL
   * opt-in. Idempotent. */
  async removeManualPromotion(
    id: string,
    promoId: string,
  ): Promise<QuotationResponseDto> {
    const { data } = await http.delete<QuotationResponseDto>(
      `/quotations/drafts/${id}/manual-promotions/${promoId}`,
    )
    return data
  },

  // ─── 3.12 automatic promotion veto / opt-in ───────────────────────────────
  /** POST /quotations/drafts/:id/promotions/:promoId/veto — exclude an
   * AUTOMATIC promo from this draft. Sticky per draft. */
  async vetoPromotion(id: string, promoId: string): Promise<QuotationResponseDto> {
    const { data } = await http.post<QuotationResponseDto>(
      `/quotations/drafts/${id}/promotions/${promoId}/veto`,
      {},
    )
    return data
  },

  /** DELETE /quotations/drafts/:id/promotions/:promoId/veto — re-accept a
   * previously vetoed AUTOMATIC promo. */
  async unvetoPromotion(id: string, promoId: string): Promise<QuotationResponseDto> {
    const { data } = await http.delete<QuotationResponseDto>(
      `/quotations/drafts/${id}/promotions/${promoId}/veto`,
    )
    return data
  },

  // ─── 3.13 setExpiry ───────────────────────────────────────────────────────
  /** PATCH /quotations/drafts/:id/expiry — set or clear (`null` = never
   * expires) the draft's expiration timestamp. */
  async setExpiry(id: string, expiresAt: string | null): Promise<QuotationResponseDto> {
    const { data } = await http.patch<QuotationResponseDto>(
      `/quotations/drafts/${id}/expiry`,
      { expiresAt } satisfies SetExpiryPayload,
    )
    return data
  },

  // ─── 3.13b updateNotes ────────────────────────────────────────────────────
  /** PATCH /quotations/drafts/:id/notes — save customer notes (max 280 chars).
   *  Only works on DRAFT status. Returns the full updated quotation. */
  async updateNotes(id: string, customerNotes: string | null): Promise<QuotationResponseDto> {
    const { data } = await http.patch<QuotationResponseDto>(
      `/quotations/drafts/${id}/notes`,
      { customerNotes } satisfies UpdateNotesPayload,
    )
    return data
  },

  // ─── 3.13d setSeller ──────────────────────────────────────────────────────
  /** PUT /quotations/drafts/:id/seller — assign (or replace) the seller.
   *  Backend is DRAFT-only; returns 409 otherwise. Returns the full
   *  `QuotationResponseDto` so callers can replace the cache. */
  async setSeller(id: string, sellerUserId: string): Promise<QuotationResponseDto> {
    const { data } = await http.put<QuotationResponseDto>(
      `/quotations/drafts/${id}/seller`,
      { sellerUserId } satisfies SetSellerPayload,
    )
    return data
  },

  // ─── 3.14 send ────────────────────────────────────────────────────────────
  /** POST /quotations/drafts/:id/send?email=… — render the PDF and (if
   * `email=true`, default) send it to the customer. Atomic: a Resend failure
   * leaves the draft in DRAFT and returns 502. */
  async send(id: string, email: boolean = true): Promise<QuotationResponseDto> {
    const { data } = await http.post<QuotationResponseDto>(
      `/quotations/drafts/${id}/send`,
      null,
      { params: { email } },
    )
    return data
  },

  // ─── 3.15 cancel ──────────────────────────────────────────────────────────
  /** POST /quotations/drafts/:id/cancel — terminal transition. Requires a
   * `CancelReason` from the backend enum. */
  async cancel(id: string, cancelReason: CancelReason): Promise<QuotationResponseDto> {
    const { data } = await http.post<QuotationResponseDto>(
      `/quotations/drafts/${id}/cancel`,
      { cancelReason } satisfies CancelQuotationPayload,
    )
    return data
  },

  // ─── 3.16 delete ───────────────────────────────────────────────────────────
  /** DELETE /quotations/:id — permanently remove a DRAFT or CANCELLED quotation.
   *  Returns 204 No Content on success. SENT/EXPIRED quotations cannot be
   *  deleted (409 QUOTATION_CANNOT_DELETE). */
  async deleteQuotation(id: string): Promise<void> {
    await http.delete(`/quotations/${id}`)
  },

  // ─── 3.20 conversion (backend handoff 23) ─────────────────────────────────
  // Both routes need an `Idempotency-Key` owned by the caller: one key per press, reused only to
  // retry the same request (same saleId/quotationId and notes). Rejections are thrown unchanged;
  // decode them with `decodeQuotationConversionError` (utils/quotation-conversion.errors).

  /** POST /quotations/from-sale/:saleId — POS DRAFT sale → new DRAFT quotation; the sale draft is
   *  deleted in the same transaction. `customerNotes` is trimmed and a blank one is sent as null
   *  (≤ 280 chars is validated by the backend: 400 → `VALIDATION`). */
  async createFromSale(
    saleId: string,
    payload: CreateQuotationFromSalePayload,
    idempotencyKey: string,
  ): Promise<CreateQuotationFromSaleResponse> {
    const body: CreateQuotationFromSalePayload = {}
    if (payload.customerNotes !== undefined) {
      body.customerNotes = payload.customerNotes?.trim() || null
    }
    const { data } = await http.post<unknown>(`/quotations/from-sale/${saleId}`, body, {
      headers: { 'Idempotency-Key': idempotencyKey },
    })
    const parsed = parseCreateQuotationFromSaleResponse(data)
    // odd T3b: the draft no longer exists; its kept suppressedPromotions go with it.
    clearSuppressedPromotions(parsed.discardedSaleId)
    return parsed
  },

  /** POST /quotations/:id/convert-to-sale — DRAFT/SENT, not expired quotation → POS sale draft at
   *  the quoted prices; the quotation becomes CONVERTED_TO_SALE with `saleId`. No body, except the
   *  manager-approved re-send (handoff 44 §4.2): `{ reason, approval }` with the SAME key. */
  async convertToSale(
    id: string,
    idempotencyKey: string,
    body?: ConvertQuotationToSalePayload,
  ): Promise<ConvertQuotationToSaleResponse> {
    const { data } = await http.post<unknown>(`/quotations/${id}/convert-to-sale`, body ?? null, {
      headers: { 'Idempotency-Key': idempotencyKey },
    })
    return parseConvertQuotationToSaleResponse(data)
  },
}
