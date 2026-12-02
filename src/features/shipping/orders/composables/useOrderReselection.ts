import { computed, ref, toValue, type MaybeRefOrGetter } from 'vue'
import { useQueryClient } from '@tanstack/vue-query'
import { saleQueryKeys } from '@/core/shared/constants/query-keys'
import { useSafeTenantId } from '@/features/auth/composables/useSafeTenantId'
import { posOrderApi } from '@/features/shipping/pos-order/api/posOrder.api'
import type { InsuranceChoice, SelectionResponse, ShippingQuote } from '@/features/shipping/pos-order/interfaces/pos-order.types'
import { readShipmentError, reselectErrorMessage, reselectNeedsRequote } from '../utils/shipmentErrors'

export interface ReselectPayload {
  quoteId: string
  optionId: string
  insurance?: InsuranceChoice | null
  /** 3–200 chars, audited as OPTION_CHANGE. */
  reason: string
}

export type RequoteResult = { ok: true; quote: ShippingQuote } | { ok: false; code: string; message: string }
export type ReselectResult =
  | { ok: true; response: SelectionResponse }
  | { ok: false; code: string; message: string; requote: boolean }

/**
 * «Cambiar tarifa» on a charged CARRIER order without an active label (handoff 37 §2.6, owner
 * L17/L18): the draft quote / selection routes on the confirmed sale, `update:Sale` +
 * `create:Shipment`. Destination fixed, `reason` required, the customer charge never changes (the
 * store absorbs any difference; the purchase compares against the original cost). Success refreshes
 * the sale and the lists.
 */
export function useOrderReselection(saleId: MaybeRefOrGetter<string>) {
  const queryClient = useQueryClient()
  const tenantId = useSafeTenantId()
  const quoting = ref(false)
  const selecting = ref(false)

  function refresh() {
    const tenant = tenantId.value
    void queryClient.invalidateQueries({ queryKey: saleQueryKeys.detail(tenant, toValue(saleId)) })
    void queryClient.invalidateQueries({ queryKey: saleQueryKeys.confirmedPrefix(tenant) })
  }

  async function requote(declaredValueCents: number | null = null): Promise<RequoteResult> {
    quoting.value = true
    try {
      const body = declaredValueCents !== null && declaredValueCents > 0 ? { declaredValueCents } : {}
      return { ok: true, quote: await posOrderApi.quote(toValue(saleId), body) }
    } catch (error) {
      const read = readShipmentError(error)
      return { ok: false, code: read.code, message: reselectErrorMessage(read) }
    } finally {
      quoting.value = false
    }
  }

  async function select(payload: ReselectPayload): Promise<ReselectResult> {
    if (selecting.value) return { ok: false, code: 'PENDING', message: '', requote: false }
    selecting.value = true
    try {
      const response = await posOrderApi.select(toValue(saleId), payload)
      refresh()
      return { ok: true, response }
    } catch (error) {
      const read = readShipmentError(error)
      if (read.code === 'SHIPMENT_ALREADY_ACTIVE') refresh()
      return { ok: false, code: read.code, message: reselectErrorMessage(read), requote: reselectNeedsRequote(read.code) }
    } finally {
      selecting.value = false
    }
  }

  return {
    requote,
    select,
    isQuoting: computed(() => quoting.value),
    isSelecting: computed(() => selecting.value),
  }
}
