import { isSaleMovedError, SALE_MOVED_TEXT, SALE_MOVED_TITLE } from '../utils/saleMoveTrail.utils'
import { storeCreditCreditedText } from '@/core/shared/payments/storeCredit'
import { computed, readonly, shallowRef, toValue, type MaybeRefOrGetter } from 'vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import type { AxiosError } from 'axios'
import { saleApi } from '../api/sale.api'
import {
  analyticsQueryKeys,
  promotionQueryKeys,
  saleQueryKeys,
} from '@/core/shared/constants/query-keys'
import { useSafeTenantId } from '@/features/auth/composables/useSafeTenantId'
import type {
  SaleCancellationReason,
  SaleCancellationRequest,
  SaleCancellationResponse,
  SaleCancelRefundChoice,
} from '../interfaces/sale.types'
import {
  cancelDestinationValidationError,
  cancelRefundDestinationText,
  cancelRefundError,
  type CancelRefundError,
} from '../utils/saleCancelRefund.utils'
import { formatCentsMXN } from '../utils/currency.utils'
import { lineStockUnit, lineUnitCount, type BulkLineFields } from '../utils/bulkLine.utils'

type SaleDetailItemLike = Pick<BulkLineFields, 'quantity' | 'quantityScale' | 'displayUnit' | 'presentation'> & {
  productId: string
  variantId?: string | null
}
import { invalidateStockReadings } from '@/features/POS/inventory/utils/stockRefresh'
import { normalizeApiError } from '@/core/shared/utils/error.utils'

// useToast is auto-imported by the @nuxt/ui/vite plugin (unplugin-auto-import).
// In tests, stub via vi.mock('@nuxt/ui/composables/useToast').
declare const useToast: () => {
  add: (options: {
    title: string
    description?: string
    color?: 'success' | 'error' | 'warning' | 'primary' | 'neutral'
  }) => void
}

interface DomainErrorResponse {
  error?: string
  code?: string
  message?: string
  details?: { shipmentId?: unknown } | null
}

export interface SaleCancellationOptions {
  /**
   * ODD pos-orders-shipping T7 (handoff 39 §3): the sale has an active carrier label (`409
   * SHIPMENT_ACTIVE { shipmentId }`); nothing was cancelled. The caller may point at the order
   * block's «Cancelar guía».
   */
  onShipmentActive?: (shipmentId: string | null) => void
}

/**
 * PCA-3 (promotion-capacity-alerts): full confirmed-sale cancellation.
 *
 * Backend guide §§2.8–2.9 + §3.3. VENTAS-11: the cashier chooses one of the five staff reasons
 * in the confirmation and `cancelSale(reason)` sends it (no silent `CUSTOMER_REQUEST`).
 *
 * On success the sale is CANCELED and the backend has restored stock and
 * promotion capacity exactly once. We therefore invalidate every slot whose
 * value can change:
 *   - the current sale detail (renders CANCELED),
 *   - every confirmed-sale list slot,
 *   - every pending-refund queue slot,
 *   - the dashboard recent/debt sale slots,
 *   - all active-tenant promotion list/detail/available slots (restored counters),
 *   - the branch sales summary and the branch time-series analytics slots.
 * Tenant isolation is preserved: every key is scoped to the active tenant.
 *
 * Cancellation is idempotent server-side (`sale:cancel:<saleId>`): a replay
 * with the same actor + reason returns the previous result as a normal success.
 * A different actor or reason yields `409 IDEMPOTENCY_KEY_CONFLICT`, which we
 * surface honestly (the units were NOT restored again) while refreshing the
 * affected sale state.
 *
 * `cancelSale()` resolves to the response on success and to `undefined` on any
 * failure (the toast is already dispatched), so the caller can keep the
 * confirmation modal open for recovery.
 *
 * A carrier order with an active label is refused with `409 SHIPMENT_ACTIVE`
 * (handoff 39 §3): «Primero cancela la guía de este pedido», only the sale is
 * re-read, and `options.onShipmentActive` lets the caller point at «Cancelar
 * guía». Every other sale cancels exactly as before.
 */
export function useSaleCancellation(saleId: MaybeRefOrGetter<string>, options: SaleCancellationOptions = {}) {
  const queryClient = useQueryClient()
  const tenantId = useSafeTenantId()
  const toast = useToast()

  function invalidateAffectedSlots() {
    const tenant = tenantId.value
    const id = toValue(saleId)
    for (const queryKey of [
      saleQueryKeys.detail(tenant, id),
      saleQueryKeys.confirmedPrefix(tenant),
      saleQueryKeys.pendingRefundsPrefix(tenant),
      saleQueryKeys.dashboardRecent(tenant),
      saleQueryKeys.dashboardDebt(tenant),
      promotionQueryKeys.all(tenant),
      analyticsQueryKeys.salesSummaryPrefix(tenant),
      analyticsQueryKeys.salesTimeseriesPrefix(tenant),
    ]) {
      void queryClient.invalidateQueries({ queryKey })
    }
    // Handoff 70 §5 / §9: the cancellation releases reserved stock even when the available figure
    // does not change.
    invalidateStockReadings(queryClient, tenant)
  }

  function refreshSaleState() {
    const tenant = tenantId.value
    const id = toValue(saleId)
    void queryClient.invalidateQueries({ queryKey: saleQueryKeys.detail(tenant, id) })
    void queryClient.invalidateQueries({ queryKey: saleQueryKeys.confirmedPrefix(tenant) })
  }

  // VENTAS-11: `refundedCents` is what becomes a PENDING refund (settled later in «Reembolsos»);
  // nothing has been handed back yet, so the copy never says «reembolsados».
  function buildSuccessDescription(data: SaleCancellationResponse): string {
    const parts: string[] = []
    // Handoff 74 §3 (T1+): with the refund summary, its net and where it goes (store credit is paid
    // at once, so it is not «pendiente»); without it (older backend), the gross as before.
    const refund = data.refund
    if (refund && refund.grossCents > 0) {
      const net = formatCentsMXN(refund.netCents)
      const where = refund.destination?.type === 'BANK_TRANSFER' ? 'Transferencia' : cancelRefundDestinationText(refund.destination)
      // Doc 74 «Diferencias (T4)» 6: STORE_CREDIT is credited at once (the refund is SETTLED).
      // Handoff 76 §9.7 / doc 74 «Diferencias (T4)» 6: what was paid with store credit went back at
      // once (`remainingCents` below `netCents`); only the rest is pending.
      const returned = Math.max(0, refund.netCents - Math.max(0, refund.remainingCents))
      if (refund.destination?.type === 'STORE_CREDIT') parts.push(storeCreditCreditedText(refund.netCents, cachedCustomerName()))
      else if (returned > 0) {
        parts.push(`Volvieron ${formatCentsMXN(returned)} al saldo a favor`)
        if (refund.remainingCents > 0) parts.push(`Reembolso pendiente: ${formatCentsMXN(refund.remainingCents)} · ${where}`)
      } else parts.push(`Reembolso pendiente: ${net} · ${where}`)
    } else if (!refund && data.refundedCents > 0) parts.push(`Reembolso pendiente: ${formatCentsMXN(data.refundedCents)}`)
    // The authoritative restored quantity is the SUM of each returned line's
    // `quantity`, never the number of restocked rows.
    const restoredUnits = restoredPieces(data)
    if (restoredUnits > 0) {
      const noun = restoredUnits === 1 ? 'unidad restaurada' : 'unidades restauradas'
      parts.push(`${restoredUnits} ${noun}`)
    }
    return parts.length > 0 ? parts.join(' · ') : 'No había pagos que devolver.'
  }

  /** The customer of the cached sale detail, for the store-credit line. */
  function cachedCustomerName(): string | null {
    const detail = queryClient.getQueryData<{ customer?: { name?: unknown } | null }>(
      saleQueryKeys.detail(tenantId.value, toValue(saleId)),
    )
    return typeof detail?.customer?.name === 'string' ? detail.customer.name : null
  }

  /**
   * Handoff 73 §9.2: `restockedItems[].quantity` is base units (grams on a weight line, packs × base
   * on a presentation line). With the sale detail at hand each line counts as its pieces (a weight
   * line as 1, a presentation line as its packs); a line not found keeps its quantity.
   */
  function restoredPieces(data: SaleCancellationResponse): number {
    const detail = queryClient.getQueryData<{ items?: SaleDetailItemLike[] }>(saleQueryKeys.detail(tenantId.value, toValue(saleId)))
    const lines = [...(detail?.items ?? [])]
    return data.restockedItems.reduce((total, restocked) => {
      const index = lines.findIndex((line) => line.productId === restocked.productId && (line.variantId ?? null) === restocked.variantId)
      if (index < 0) return total + restocked.quantity
      const [line] = lines.splice(index, 1)
      return total + (line && lineStockUnit(line) ? lineUnitCount(line) : restocked.quantity)
    }, 0)
  }

  /** Handoff 74 §11 refund errors of the last attempt, for the dialog to show in place. */
  const refundError = shallowRef<CancelRefundError | null>(null)

  const mutation = useMutation<SaleCancellationResponse, unknown, SaleCancellationRequest>({
    mutationFn: (request: SaleCancellationRequest) => saleApi.cancelSale(toValue(saleId), request),
    onSuccess: (data: SaleCancellationResponse) => {
      invalidateAffectedSlots()
      toast.add({
        title: 'Venta cancelada',
        description: buildSuccessDescription(data),
        color: 'success',
      })
    },
    onError: (error: unknown) => {
      const data = (error as AxiosError<DomainErrorResponse>)?.response?.data
      const code = data?.error

      // ODD move-sale T3 (doc 79 §11): the sale was moved meanwhile; re-read it (read-only now).
      if (isSaleMovedError(error)) {
        refreshSaleState()
        toast.add({ title: SALE_MOVED_TITLE, description: SALE_MOVED_TEXT, color: 'warning' })
        return
      }

      if (code === 'SHIPMENT_ACTIVE' || data?.code === 'SHIPMENT_ACTIVE') {
        // Nothing was cancelled (stock and promotions untouched): re-read only the sale, whose label
        // state may be newer than the screen.
        refreshSaleState()
        toast.add({
          title: 'Primero cancela la guía de este pedido',
          description: 'La venta tiene una guía de paquetería activa. Cancélala en el bloque «Pedido» y después cancela la venta.',
          color: 'warning',
        })
        const shipmentId = data?.details?.shipmentId
        options.onShipmentActive?.(typeof shipmentId === 'string' ? shipmentId : null)
        return
      }

      if (code === 'RESTOCK_TARGET_HAS_VARIANTS') {
        toast.add({
          title: 'No se pudo cancelar la venta',
          description:
            'No se realizó la cancelación porque un producto ahora tiene variantes y no se puede restaurar su stock. La venta permanece sin cambios.',
          color: 'error',
        })
        return
      }

      if (code === 'IDEMPOTENCY_KEY_CONFLICT') {
        // Another actor/reason already canceled this sale. The units were NOT
        // restored again — never imply they were.
        refreshSaleState()
        toast.add({
          title: 'No se pudo completar la cancelación',
          description:
            'La venta ya había sido cancelada por otro usuario o con otro motivo. Actualizamos el estado de la venta.',
          color: 'warning',
        })
        return
      }

      // Handoff 74 §3.2 / §5.5 / §11: deductions, CLABE and store credit refusals. Nothing was
      // cancelled; the dialog stays open and shows the message where it belongs.
      const refundIssue = cancelRefundError(data) ?? cancelDestinationValidationError(error)
      if (refundIssue) {
        refundError.value = refundIssue
        toast.add({ title: 'No se pudo cancelar la venta', description: refundIssue.message, color: 'error' })
        return
      }

      if (code === 'SALE_NOT_CANCELLABLE') {
        refreshSaleState()
        toast.add({
          title: 'No se pudo cancelar la venta',
          description: 'Esta venta ya no se puede cancelar. Actualizamos el estado de la venta.',
          color: 'error',
        })
        return
      }

      if (code === 'SALE_NOT_FOUND') {
        refreshSaleState()
        toast.add({
          title: 'Venta no encontrada',
          description: 'La venta ya no existe o no pertenece a esta sucursal.',
          color: 'error',
        })
        return
      }

      // VENTAS-03 / D8 (handoff 52 §1): delivered counter sales cancel now; shipped sales and
      // delivered orders, bot and carrier sales still answer 409. Retrying never helps, so say why.
      if (code === 'SALE_DELIVERED_CANNOT_CANCEL') {
        toast.add({
          title: 'No se pudo cancelar la venta',
          description:
            'Esta venta ya salió como pedido, venta en línea o envío, así que no se puede cancelar desde aquí. No se cambió nada.',
          color: 'error',
        })
        return
      }

      toast.add({
        title: 'No se pudo cancelar la venta',
        description: normalizeApiError(error, 'Reintenta en unos segundos.').message,
        color: 'error',
      })
    },
  })

  async function cancelSale(
    reason: SaleCancellationReason,
    // D8 (handoff 58): optional note; sent only when it has text.
    cancelNote?: string | null,
    // Handoff 74 §3, §3.2, L3 (T5): the refund choices of the dialog; each only when chosen.
    refund: SaleCancelRefundChoice = {},
  ): Promise<SaleCancellationResponse | undefined> {
    refundError.value = null
    const request: SaleCancellationRequest = cancelNote?.trim() ? { reason, cancelNote: cancelNote.trim() } : { reason }
    if (refund.deductions) request.deductions = refund.deductions
    if (refund.removedDeductions?.length) request.removedDeductions = refund.removedDeductions
    if (refund.refundDestination) request.refundDestination = refund.refundDestination
    try {
      return await mutation.mutateAsync(request)
    } catch {
      // Error already handled by onError — swallow rejection so callers keep
      // the confirmation modal open without a try/catch of their own.
      return undefined
    }
  }

  return {
    cancelSale,
    isPending: computed(() => mutation.isPending.value),
    refundError: readonly(refundError),
    clearRefundError: () => {
      refundError.value = null
    },
  }
}
