/**
 * `useConvertQuotationToSale` — quotation → POS sale draft (backend handoff 23 §2, odd T3 / S4).
 *
 * `convert(id)` calls `POST /quotations/:id/convert-to-sale` with a fresh `Idempotency-Key` per
 * press (a second press while one is pending is ignored). On `201`:
 *   - the detail cache takes the converted quotation, and the quotation list, the detail and the
 *     POS drafts (`saleQueryKeys.drafts`) are invalidated;
 *   - the new draft becomes the POS active tab: it is put into the POS drafts cache (appended, or
 *     replaced when already there) BEFORE navigating, and its id is written to
 *     `POS_ACTIVE_TAB_STORAGE_KEY`, so `SalesView` finds it when it mounts (odd D6: with only an
 *     invalidation the POS read the stale list and opened the previous draft). The drafts stay
 *     invalidated, so the POS still rereads the full list;
 *   - `suppressedPromotions` (automatic promotions vetoed to keep the exact quoted total) is kept
 *     for that draft (`rememberSuppressedPromotions`): GET /sales/drafts does not expose vetoes, and
 *     «Promociones disponibles» offers them with «Aplicar» (odd T3b / S5).
 * On a rejection, `failure` holds the decoded code (`decodeQuotationConversionError`) and the
 * detail is refreshed (it may have been converted by someone else meanwhile); copy for the UI comes
 * from `conversionFailureCopy`.
 *
 * Manager approval (handoff 44 §4.2, odd pos-sale-ux-redesign T4h2): `422 APPROVAL_REQUIRED` is not a
 * failure. `approvalRequest` holds its numbers (and the empty original body) for ManagerApprovalDialog,
 * and `convertWithApproval({ reason, approval })` re-sends ONCE with the SAME Idempotency-Key. An
 * approval error is re-thrown for the dialog to explain; any other error closes the step and lands
 * in `failure`. Nothing is retried automatically and the PIN is never kept here.
 *
 * Expired promotions (backend handoff 60, odd owner-decisions-permissions S2): `409
 * EXPIRED_PROMOTIONS` (nothing written) is a question, not a failure. `expiredPromotions` holds the
 * list for the dialog; `resolveExpiredPromotions(honor)` retries ONCE with `{ honorExpiredPromotions }`
 * and a NEW Idempotency-Key (the flag is part of the key's fingerprint: the same key with another
 * flag is IDEMPOTENCY_KEY_CONFLICT). That retry may still ask for the manager (respected discounts
 * become manual discounts): the approval step then re-sends the same flag with the retry's key.
 * `cancelExpiredPromotions()` forgets the question and sends nothing.
 * When the sale opens after dropping them (`honorExpiredPromotions: false`, also after the manager
 * step), a toast says so (T7 / L11): the total may have gone up and the user must know why.
 * Respecting the quoted price shows nothing new.
 */
import { customerMovedMessage } from '@/features/POS/sales/utils/customerMovedError'
import { computed, ref, shallowRef } from 'vue'
import { useQueryClient } from '@tanstack/vue-query'
import { useRouter } from 'vue-router'
import { useToast } from '@nuxt/ui/composables/useToast'
import { quotationQueryKeys, saleQueryKeys } from '@/core/shared/constants/query-keys'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { POS_ACTIVE_TAB_STORAGE_KEY } from '@/features/POS/sales/constants/sale.constants'
import { rememberSuppressedPromotions } from '@/features/POS/sales/composables/useSuppressedPromotions'
import {
  isApprovalFlowError,
  readApprovalRequired,
} from '@/features/POS/sales/components/approval/managerApproval'
import type { ApprovalRequiredDetails } from '@/features/POS/sales/interfaces/approval.types'
import type { Sale } from '@/features/POS/sales/interfaces/sale.types'
import { quotationApi } from '../api/quotation.api'
import type {
  ConvertQuotationToSalePayload,
  ConvertQuotationToSaleResponse,
  ExpiredPromotion,
  QuotationConversionFailure,
  QuotationResponseDto,
  UnavailableLine,
} from '../interfaces/quotation.types'
import {
  decodeQuotationConversionError,
  readExpiredPromotions,
} from '../utils/quotation-conversion.errors'
import { quotationDisplayStatus } from '../utils/quotation.utils'

/** Where the POS sale workspace lives (`pos-sales`). */
const POS_SALES_PATH = '/pos/ventas/nueva'

/** T7 (L11): shown once the sale opens after «Quitar las promociones vencidas». */
export const EXPIRED_PROMOTIONS_DROPPED_NOTICE =
  'Se quitaron las promociones vencidas; la venta usa los precios de hoy.'

/** The confirm dialog's rule (backend owner rule «Exacto por defecto, se ajusta después»): the sale
 *  opens at the exact quoted total, no new automatic promotions; the cashier adjusts it in the POS. */
export const CONVERT_TO_SALE_RULE =
  'Se abre una venta con los precios y descuentos cotizados. Después puedes ajustarla en el punto de venta.'

/**
 * Convertible (handoff 23 §2-§3): DRAFT or SENT and not expired (the backend's `effectiveStatus`
 * already reads an expired draft as EXPIRED; a SENT one is also checked locally against
 * `expiresAt`). A discarded sale draft sends the quotation back to SENT (handoff 23 §3,
 * 2026-12-09), so a converted one is never convertible. Permissions are the caller's job
 * (create:Sale + update:Quotation).
 */
export function canConvertQuotation(quotation: QuotationResponseDto): boolean {
  // COT-03: an expired draft or sent quotation (API or local expiry) is not convertible.
  const status = quotationDisplayStatus(quotation)
  return status === 'DRAFT' || status === 'SENT'
}

export interface ConversionFailureCopy {
  title: string
  description: string
  /** One line per unavailable product, with its reason (QUOTATION_LINES_UNAVAILABLE). */
  lines: string[]
  /** Sale to open with «Ver venta» (QUOTATION_ALREADY_CONVERTED). */
  saleId: string | null
  /** Pressing again can succeed (network, still in flight, unknown). */
  retryable: boolean
}

function lineReason(line: UnavailableLine): string {
  switch (line.reason) {
    case 'INSUFFICIENT_STOCK':
      return line.availableQuantity === null
        ? 'stock insuficiente'
        : `stock insuficiente (pides ${line.requestedQuantity}, hay ${line.availableQuantity})`
    case 'PRODUCT_NOT_FOUND':
      return 'el producto ya no existe'
    case 'VARIANT_NOT_FOUND':
      return 'la variante ya no existe'
    case 'PRODUCT_NOT_SELLABLE':
      return 'ya no se vende en el punto de venta'
    default:
      return 'no está disponible'
  }
}

function lineLabel(line: UnavailableLine): string {
  const name = line.variantName ? `${line.productName} · ${line.variantName}` : line.productName
  return `${name}: ${lineReason(line)}`
}

function copy(
  title: string,
  description: string,
  extra: Partial<Pick<ConversionFailureCopy, 'lines' | 'saleId' | 'retryable'>> = {},
): ConversionFailureCopy {
  return { title, description, lines: [], saleId: null, retryable: false, ...extra }
}

/** Spanish copy for a decoded `convert-to-sale` rejection. */
export function conversionFailureCopy(failure: QuotationConversionFailure): ConversionFailureCopy {
  switch (failure.code) {
    case 'QUOTATION_EXPIRED':
      return copy('La cotización venció', 'Renuévala para venderla con precios vigentes.')
    case 'QUOTATION_CANCELLED':
      return copy(
        'La cotización está cancelada',
        'Una cotización cancelada no se puede convertir en venta.',
      )
    case 'QUOTATION_ALREADY_CONVERTED':
      return copy('Ya se convirtió en venta', 'Esta cotización ya generó una venta.', {
        saleId: failure.saleId,
      })
    case 'QUOTATION_HAS_NO_ITEMS':
      return copy(
        'La cotización no tiene productos',
        'Agrega productos antes de convertirla en venta.',
      )
    case 'QUOTATION_LINES_UNAVAILABLE':
      return copy(
        'Algunos productos no se pueden vender',
        'Edita la cotización o vende los productos disponibles desde el punto de venta.',
        { lines: failure.lines.map(lineLabel) },
      )
    case 'IDEMPOTENCY_KEY_IN_FLIGHT':
      return copy('La conversión sigue en proceso', 'Espera unos segundos e inténtalo de nuevo.', {
        retryable: true,
      })
    case 'FORBIDDEN':
      return copy(
        'No tienes permiso para convertir cotizaciones en venta',
        'Pide a un administrador el permiso de crear ventas y editar cotizaciones.',
      )
    case 'NETWORK':
      return copy(
        'No se pudo conectar',
        'No sabemos si la venta se creó. Inténtalo de nuevo: nunca se crea una venta doble.',
        { retryable: true },
      )
    case 'ENTITY_NOT_FOUND':
      return copy(
        'No encontramos la cotización',
        'Pudo haberse eliminado o pertenece a otra sucursal.',
      )
    case 'CONCURRENT_UPDATE_CONFLICT':
      return copy('Otra operación usaba esta cotización', 'No se creó la venta. Inténtalo de nuevo: nunca se crea una venta doble.', {
        retryable: true,
      })
    case 'CUSTOMER_MOVED':
      return copy('El cliente se movió a otra sucursal', customerMovedMessage(failure))
    case 'RESPONSE_INVALID':
      return copy(
        'La venta se creó, pero no pudimos mostrarla',
        'Abre el punto de venta para continuar con ella.',
      )
    default:
      return copy('No se pudo convertir en venta', 'Inténtalo de nuevo en un momento.', {
        retryable: true,
      })
  }
}

/** The POS drafts list with `sale` in it: replaced in place when present, appended otherwise. */
function withDraft(drafts: Sale[] | undefined, sale: Sale): Sale[] {
  const current = drafts ?? []
  return current.some((draft) => draft.id === sale.id)
    ? current.map((draft) => (draft.id === sale.id ? sale : draft))
    : [...current, sale]
}

export function useConvertQuotationToSale() {
  const queryClient = useQueryClient()
  const router = useRouter()
  const authStore = useAuthStore()
  const toast = useToast()
  const tenantId = computed(() => authStore.currentTenantId ?? '')

  const pending = ref(false)
  const failure = ref<QuotationConversionFailure | null>(null)
  /** §4.2: what the manager must approve, plus the original (empty) body the dialog re-sends. */
  const approvalRequest = shallowRef<{ details: ApprovalRequiredDetails; body: object } | null>(null)
  // The attempt waiting for approval: its quotation and Idempotency-Key (reused on the re-send).
  let approvalAttempt: { quotationId: string; idempotencyKey: string } | null = null
  /** Handoff 60: the quoted promotions that expired, while the user chooses (`null` otherwise). */
  const expiredPromotions = shallowRef<ExpiredPromotion[] | null>(null)
  // The quotation whose conversion is waiting for that choice.
  let expiredAttempt: { quotationId: string } | null = null

  function reset(): void {
    failure.value = null
  }

  function cancelApproval(): void {
    approvalRequest.value = null
    approvalAttempt = null
  }

  function cancelExpiredPromotions(): void {
    expiredPromotions.value = null
    expiredAttempt = null
  }

  /** Resolves `true` when the sale draft was created and the POS was opened. */
  async function convert(quotationId: string): Promise<boolean> {
    if (pending.value) return false
    failure.value = null
    cancelApproval()
    cancelExpiredPromotions()
    return await attempt(quotationId)
  }

  /**
   * The user's answer to `409 EXPIRED_PROMOTIONS`: one retry with `{ honorExpiredPromotions }` and a
   * NEW Idempotency-Key. Resolves `false` without sending anything when no choice is pending.
   */
  async function resolveExpiredPromotions(honor: boolean): Promise<boolean> {
    const waiting = expiredAttempt
    if (!waiting || pending.value) return false
    cancelExpiredPromotions()
    return await attempt(waiting.quotationId, { honorExpiredPromotions: honor })
  }

  /** One request with a fresh key; routes the rejection to approval, the expired choice or failure. */
  async function attempt(
    quotationId: string,
    body?: ConvertQuotationToSalePayload,
  ): Promise<boolean> {
    pending.value = true
    const detailKey = quotationQueryKeys.detail(tenantId.value, quotationId)
    // One key per attempt: the backend turns a double conversion into
    // QUOTATION_ALREADY_CONVERTED, so a new press never creates a second sale.
    const idempotencyKey = crypto.randomUUID()
    let response: ConvertQuotationToSaleResponse
    try {
      response = body
        ? await quotationApi.convertToSale(quotationId, idempotencyKey, body)
        : await quotationApi.convertToSale(quotationId, idempotencyKey)
    } catch (error) {
      pending.value = false
      const details = readApprovalRequired(error)
      if (details) {
        // Nothing was created and the quotation stays DRAFT/SENT: ask for the manager. The
        // re-send keeps this attempt's body (the expired-promotions flag, if any) and key.
        approvalAttempt = { quotationId, idempotencyKey }
        approvalRequest.value = { details, body: { ...body } }
        return false
      }
      const expired = readExpiredPromotions(error)
      if (expired) {
        // Nothing was written: ask the user whether to respect the quoted price.
        expiredAttempt = { quotationId }
        expiredPromotions.value = expired
        return false
      }
      failure.value = decodeQuotationConversionError(error)
      void queryClient.invalidateQueries({ queryKey: detailKey })
      return false
    }

    return await openConvertedSale(quotationId, response, body)
  }

  /**
   * The manager dialog's one re-send: `{ reason, approval }` with the SAME Idempotency-Key.
   * Rejects for the dialog on an approval error; any other error closes the step into `failure`.
   */
  async function convertWithApproval(body: object): Promise<boolean> {
    const attempt = approvalAttempt
    if (!attempt || pending.value) throw new Error('No conversion waiting for approval')
    pending.value = true
    const detailKey = quotationQueryKeys.detail(tenantId.value, attempt.quotationId)
    let response: ConvertQuotationToSaleResponse
    try {
      response = await quotationApi.convertToSale(
        attempt.quotationId,
        attempt.idempotencyKey,
        body as ConvertQuotationToSalePayload,
      )
    } catch (error) {
      pending.value = false
      if (!isApprovalFlowError(error)) {
        cancelApproval()
        failure.value = decodeQuotationConversionError(error)
        void queryClient.invalidateQueries({ queryKey: detailKey })
      }
      throw error
    }
    cancelApproval()
    return await openConvertedSale(attempt.quotationId, response, body as ConvertQuotationToSalePayload)
  }

  async function openConvertedSale(
    quotationId: string,
    response: ConvertQuotationToSaleResponse,
    body?: ConvertQuotationToSalePayload,
  ): Promise<boolean> {
    pending.value = true
    const detailKey = quotationQueryKeys.detail(tenantId.value, quotationId)
    queryClient.setQueryData(detailKey, response.quotation)
    void queryClient.invalidateQueries({ queryKey: quotationQueryKeys.list(tenantId.value) })
    void queryClient.invalidateQueries({ queryKey: detailKey })
    const draftsKey = saleQueryKeys.drafts(tenantId.value)
    queryClient.setQueryData(
      draftsKey,
      withDraft(queryClient.getQueryData<Sale[]>(draftsKey), response.sale),
    )
    void queryClient.invalidateQueries({ queryKey: draftsKey })
    rememberSuppressedPromotions(response.sale.id, response.suppressedPromotions ?? [])
    localStorage.setItem(POS_ACTIVE_TAB_STORAGE_KEY, response.sale.id)
    try {
      await router.push(POS_SALES_PATH)
    } finally {
      pending.value = false
    }
    if (body?.honorExpiredPromotions === false) {
      toast.add({ title: EXPIRED_PROMOTIONS_DROPPED_NOTICE, color: 'info', icon: 'i-lucide-badge-percent' })
    }
    return true
  }

  return {
    convert,
    isPending: computed(() => pending.value),
    failure,
    reset,
    approvalRequest,
    convertWithApproval,
    cancelApproval,
    expiredPromotions,
    resolveExpiredPromotions,
    cancelExpiredPromotions,
  }
}
