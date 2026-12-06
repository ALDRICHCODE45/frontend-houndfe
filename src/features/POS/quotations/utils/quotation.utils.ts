/**
 * Quotation utility helpers — pure functions only, no Vue imports.
 *
 * Keep this module dependency-free so it stays trivially unit-testable and
 * importable from any layer (composables, views, badge components).
 */

import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import type {
  IvaBreakdownLine,
  IvaClassification,
  PromotionNotice,
  QuotationResponseDto,
  QuotationStatus,
} from '../interfaces/quotation.types'
import {
  QUOTATION_STATUS_LABEL,
  QUOTATION_STATUS_TONE,
  type QuotationStatusTone,
} from '../constants/quotation.constants'

/**
 * Lazy expiry check (client-side mirror of the backend's lazy SENT→EXPIRED
 * transition — see backend §7.4). Returns true when `expiresAt` is set and
 * strictly before now.
 *
 * The strict-less-than means an exact-now `expiresAt` is NOT expired; only
 * past timestamps flip the boolean. This avoids a one-millisecond UI flicker
 * on the expiry boundary.
 */
export function isExpired(quotation: Pick<QuotationResponseDto, 'expiresAt'>): boolean {
  if (!quotation.expiresAt) return false
  return new Date(quotation.expiresAt).getTime() < Date.now()
}

/**
 * COT-03: the status a person must see. The API applies the lazy expiry in
 * `effectiveStatus` on read (a DRAFT past `expiresAt` reads EXPIRED too), and a
 * cached DRAFT or SENT whose `expiresAt` has passed since is expired as well.
 * Converted and cancelled quotations never expire. Never use the persisted
 * `status` for labels or for what can be edited or sent.
 */
export function quotationDisplayStatus(
  quotation: Pick<QuotationResponseDto, 'status' | 'expiresAt'> &
    Partial<Pick<QuotationResponseDto, 'effectiveStatus'>>,
): QuotationStatus {
  const status = quotation.effectiveStatus ?? quotation.status
  if ((status === 'DRAFT' || status === 'SENT') && isExpired(quotation)) return 'EXPIRED'
  return status
}

/** Map a status to its badge tone. */
export function statusToTone(status: QuotationStatus): QuotationStatusTone {
  return QUOTATION_STATUS_TONE[status]
}

/** Map a status to its localized Spanish label. */
export function statusToLabel(status: QuotationStatus): string {
  return QUOTATION_STATUS_LABEL[status]
}

/** Editable-state predicate. Only DRAFT permits mutations. */
export function isDraft(status: QuotationStatus): boolean {
  return status === 'DRAFT'
}

/**
 * Cancellable predicate. Only DRAFT can be cancelled — SENT/EXPIRED/CANCELLED
 * are terminal (the backend enforces this with `409 Quotation is not DRAFT`,
 * the UI gate keeps the button hidden).
 */
export function isCancellable(status: QuotationStatus): boolean {
  return status === 'DRAFT'
}

/** Handoff 23 §3: the quotation became a POS sale draft. Terminal and read-only (S5). */
export function isConvertedToSale(status: QuotationStatus): boolean {
  return status === 'CONVERTED_TO_SALE'
}

/**
 * Delete predicate (backend §3.19): only DRAFT and CANCELLED; SENT, EXPIRED and
 * CONVERTED_TO_SALE are permanent records (`422 QUOTATION_CANNOT_DELETE`).
 */
export function isDeletable(status: QuotationStatus): boolean {
  return status === 'DRAFT' || status === 'CANCELLED'
}

/**
 * T-UI-08 — REQ-UI-003 status→step index mapping for the 3-state progress
 * stepper (BORRADOR → ENVIADA → EXPIRADA/CANCELADA).
 *
 * Kept in this module on purpose: it's a pure data lookup with no Vue
 * dependency, so it's directly unit-testable and reusable from any layer.
 * The component (`QuotationProgressStepper.vue`) consumes the index to
 * decide which node is "active" vs "completed" vs "future".
 *
 * Returns:
 *   - 0 → DRAFT (BORRADOR active)
 *   - 1 → SENT  (ENVIADA active)
 *   - 2 → EXPIRED | CANCELLED (final step active)
 *   - -1 → unknown status (forward-compat for ACEPTADA/PEDIDO; the
 *          component treats -1 as "no step to highlight" and renders
 *          all three as future). The helper NEVER throws so the
 *          computed `currentIndex` in the component stays pure.
 */
export function stepperIndexFromStatus(status: QuotationStatus): number {
  switch (status) {
    case 'DRAFT':
      return 0
    case 'SENT':
      return 1
    case 'EXPIRED':
    case 'CANCELLED':
      return 2
    default:
      return -1
  }
}

/**
 * T-UI-12/13 — REQ-UI-009 client-side IVA 16% computation.
 *
 * Local estimate only. The quotation's IVA comes from the response's
 * `ivaBreakdown` (see `sumIncludedIvaCents`); this helper is kept for
 * callers that need a local 16% estimate.
 *
 * Rounding: `Math.round` follows standard half-away-from-zero semantics,
 * which matches the es-MX currency convention (no fractional cents on
 * invoices).
 *
 * Negative inputs: clamped at 0. A negative `totalCents` would be a
 * backend bug; we keep the tax non-negative so the summary card never
 * shows a "−$X.XX" tax line.
 */
export function computeIva16(totalCents: number): number {
  if (!Number.isFinite(totalCents) || totalCents <= 0) return 0
  return Math.round(totalCents * 0.16)
}
const IVA_CLASSIFICATIONS: readonly IvaClassification[] = [
  'IVA_16',
  'IVA_8',
  'IVA_0',
  'IVA_EXENTO',
  'NOT_TAXABLE',
]

/**
 * T4 / S6 — docs/quotations-frontend.md §3.18: the «IVA incluido» amount is the sum of
 * `ivaBreakdown[].amountCents`. Returns `null` when there is nothing to show (breakdown empty or
 * absent) — never «IVA $0» for an old quotation. Forward-compatible: entries with an unknown
 * classification, or an amount that is not a non-negative integer, are ignored.
 */
export function sumIncludedIvaCents(
  breakdown: readonly IvaBreakdownLine[] | null | undefined,
): number | null {
  const known = (breakdown ?? []).filter(
    (line) =>
      IVA_CLASSIFICATIONS.includes(line.classification) &&
      Number.isSafeInteger(line.amountCents) &&
      line.amountCents >= 0,
  )
  if (known.length === 0) return null
  return known.reduce((sum, line) => sum + line.amountCents, 0)
}

type QuotationIdentity = Pick<QuotationResponseDto, 'id' | 'folio'>

/** What a quotation without folio reads as (old data / API ahead of the migration). Never the id. */
export const QUOTATION_NO_FOLIO = 'Sin folio'

/** Handoff 46: the backend `folio` (`C-202612-000045`), or null when the quotation has none. */
export function quotationFolioOrNull(quotation: QuotationIdentity): string | null {
  const folio = typeof quotation.folio === 'string' ? quotation.folio.trim() : ''
  return folio || null
}

/**
 * Handoff 46: the number users see — the backend `folio` (`C-202612-000045`). Old data without one
 * (or an API ahead of the migration) reads «Sin folio»: the internal id is never shown.
 */
export function quotationFolio(quotation: QuotationIdentity): string {
  return quotationFolioOrNull(quotation) ?? QUOTATION_NO_FOLIO
}

/** PDF download name, the same the backend sends: `cotizacion-<folio>.pdf`; `cotizacion.pdf` without one. */
export function quotationPdfFileName(quotation: QuotationIdentity): string {
  const folio = quotationFolioOrNull(quotation)
  return folio ? `cotizacion-${folio}.pdf` : 'cotizacion.pdf'
}

/** «Cotización C-202612-000045 creada»; just «Cotización creada» without folio. */
export function quotationCreatedTitle(quotation: QuotationIdentity): string {
  const folio = quotationFolioOrNull(quotation)
  return folio ? `Cotización ${folio} creada` : 'Cotización creada'
}

/**
 * D18 (handoff 56 §12.2): a promotion applied to the units left only, in the seller's words.
 * Units: `appliedUnits`, else `remainingUnits`.
 */
function partialNoticeMessage(name: string, notice: PromotionNotice): string {
  const units = [notice.appliedUnits, notice.remainingUnits].find(
    (value): value is number => typeof value === 'number' && Number.isInteger(value) && value > 0,
  )
  if (units === undefined) return `La promoción ${name} solo alcanzó para una parte de las unidades`
  return `La promoción ${name} solo alcanzó para ${units === 1 ? '1 unidad' : `${units} unidades`}`
}

/** Whether a notice is the D18 partial application (the promotion IS in the totals, capped). */
export function isPartialPromotionNotice(notice: PromotionNotice): boolean {
  return notice.code === 'PROMOTION_CAPACITY_PARTIAL'
}

/**
 * The plain-words notice of a promotion notice (handoff 56 §8 / §12.2):
 *   - PARTIAL (D18): applied up to its capacity — «La promoción «X» solo alcanzó para N unidades».
 *   - INSUFFICIENT: nothing left, left out of the totals and the PDF.
 *   - NOT_QUOTABLE: no longer emitted since D16 (quotations apply every promotion like the POS);
 *     an old payload still reads harmlessly.
 */
export function promotionNoticeMessage(notice: PromotionNotice): string {
  const name = `«${notice.title}»`
  if (notice.code === 'PROMOTION_CAPACITY_PARTIAL') return partialNoticeMessage(name, notice)
  if (notice.code === 'PROMOTION_CAPACITY_INSUFFICIENT') {
    const left = notice.remainingUnits
    if (typeof left === 'number' && left > 0) {
      const units = left === 1 ? 'le queda 1 unidad' : `le quedan ${left} unidades`
      return `${name} no se aplicó: solo ${units} y esta cotización pide más.`
    }
    return `${name} no se aplicó: ya no le alcanzan las unidades para esta cotización.`
  }
  const saving =
    typeof notice.discountCents === 'number' && notice.discountCents > 0
      ? ` (−${formatCentsMXN(notice.discountCents)})`
      : ''
  return `En mostrador también aplica ${name}${saving}; no se refleja en esta cotización ni en su PDF.`
}

/** What a promotion without a usable name reads as (never its internal id). */
const PROMOTION_FALLBACK_TITLE = 'Promoción'

/**
 * COT-06 (handoff 56 §5): the name of an applied promotion. The API now sends the promotion name;
 * an older payload (or a deleted promotion) sent its id, then the active-promotions lookup is used.
 * The internal id is never shown.
 */
export function appliedPromotionTitle(
  promotionId: string,
  apiTitle: string | null | undefined,
  lookupTitle: string | null | undefined,
): string {
  const fromApi = apiTitle?.trim()
  if (fromApi && fromApi !== promotionId) return fromApi
  return lookupTitle?.trim() || PROMOTION_FALLBACK_TITLE
}
