import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { analyticsQueryKeys, saleQueryKeys } from '@/core/shared/constants/query-keys'
import { useSafeTenantId } from '@/features/auth/composables/useSafeTenantId'
import { newIdempotencyKey } from '@/features/POS/sales/utils/idempotency.utils'
import { invalidateStockReadings } from '@/features/POS/inventory/utils/stockRefresh'
import {
  readStockShortage,
  type ShortageLine,
  shortageNameFromLines,
  stockShortageMessage,
} from '@/features/POS/sales/utils/saleStock.utils'
import { ordersApi } from '../api/orders.api'
import type { HandoverPayload, HandoverResponse } from '../interfaces/orders.types'
import {
  handoverCloses,
  handoverErrorMessage,
  handoverKeepsAttempt,
  handoverReloads,
  readOrderApiError,
} from '../utils/orderErrors'

// useToast is auto-imported by the @nuxt/ui/vite plugin (unplugin-auto-import).
declare const useToast: () => {
  add: (options: { title: string; description?: string; color?: 'success' | 'error' | 'warning' }) => void
}

export type OrderHandoverResult =
  | { ok: true; response: HandoverResponse }
  | { ok: false; code: 'ORDER_BALANCE_DUE'; openDebtCents: number | null; message: string }
  | { ok: false; code: string; message: string; closes?: true }

/**
 * «Entregar pedido» (handoff 36 §2): POST /sales/:id/handover, optionally paying the open balance
 * in the same transaction.
 *
 * One `Idempotency-Key` per attempt. An attempt is one body: the key is reused only to retry that
 * same body after an uncertain result (network, 5xx, in flight), and dropped after a success, a
 * definite rejection (which writes nothing) or a different body. `resetAttempt()` starts over (the
 * dialog reopened). An already delivered order answers 200 and any payments are ignored, so a retry
 * never charges twice. Success refreshes the sale and every sales list (Pedidos included), and every
 * stock reading (handoff 70 §4: a reserved sale converts its reservation on delivery).
 *
 * Handoff 70 §8.4: a sale with a stock shortage answers `409 SALE_STOCK_SHORTAGE` (nothing delivered);
 * the message says what is missing, naming the product when `lines` makes it certain.
 */
const SHORTAGE_NEXT_STEP = 'Cuando haya stock, usa «Volver a apartar» en la venta.'

export function useOrderHandover(saleId: MaybeRefOrGetter<string>, lines?: MaybeRefOrGetter<readonly ShortageLine[] | undefined>) {
  const queryClient = useQueryClient()
  const tenantId = useSafeTenantId()
  const toast = useToast()
  let attempt: { key: string; body: string } | null = null

  function refresh(withTotals: boolean) {
    const tenant = tenantId.value
    void queryClient.invalidateQueries({ queryKey: saleQueryKeys.detail(tenant, toValue(saleId)) })
    void queryClient.invalidateQueries({ queryKey: saleQueryKeys.confirmedPrefix(tenant) })
    if (withTotals) void queryClient.invalidateQueries({ queryKey: analyticsQueryKeys.salesSummaryPrefix(tenant) })
  }

  function shortageMessage(error: unknown): string | null {
    const shortage = readStockShortage(error)
    if (!shortage) return null
    const resolve = shortageNameFromLines(toValue(lines) ?? [], shortage)
    return `${stockShortageMessage(shortage, resolve)} ${SHORTAGE_NEXT_STEP}`
  }

  const mutation = useMutation<HandoverResponse, unknown, { payload: HandoverPayload; key: string }>({
    mutationFn: ({ payload, key }) => ordersApi.handover(toValue(saleId), payload, key),
  })

  function resetAttempt() {
    attempt = null
  }

  async function handover(payload: HandoverPayload): Promise<OrderHandoverResult> {
    if (mutation.isPending.value) return { ok: false, code: 'PENDING', message: '' }
    const body = JSON.stringify(payload)
    if (!attempt || attempt.body !== body) attempt = { key: newIdempotencyKey(), body }
    try {
      const response = await mutation.mutateAsync({ payload, key: attempt.key })
      attempt = null
      const paid = (response.paymentIds?.length ?? 0) > 0
      refresh(paid)
      invalidateStockReadings(queryClient, tenantId.value)
      toast.add({ title: paid ? 'Saldo cobrado y pedido entregado' : 'Pedido entregado', color: 'success' })
      return { ok: true, response }
    } catch (error) {
      const { code, details } = readOrderApiError(error)
      if (!handoverKeepsAttempt(code)) attempt = null
      if (handoverReloads(code)) refresh(false)
      const message = shortageMessage(error) ?? handoverErrorMessage(code, details)
      if (code === 'ORDER_BALANCE_DUE') {
        const open = typeof details?.openDebtCents === 'number' ? details.openDebtCents : null
        return { ok: false, code, openDebtCents: open, message }
      }
      if (handoverCloses(code)) {
        toast.add({ title: 'No se entregó el pedido', description: message, color: 'error' })
        return { ok: false, code, message, closes: true }
      }
      return { ok: false, code, message }
    }
  }

  return { handover, resetAttempt, isPending: computed(() => mutation.isPending.value) }
}
