import { computed, ref, toValue, type MaybeRefOrGetter } from 'vue'
import { useQueryClient } from '@tanstack/vue-query'
import { saleQueryKeys } from '@/core/shared/constants/query-keys'
import { useSafeTenantId } from '@/features/auth/composables/useSafeTenantId'
import { newIdempotencyKey } from '@/features/POS/sales/utils/idempotency.utils'
import { shipmentsApi } from '../api/shipments.api'
import type { PurchaseLabelPayload, Shipment } from '../interfaces/shipments.types'
import { purchaseErrorMessage, readShipmentError } from '../utils/shipmentErrors'

export type LabelPurchaseResult =
  | { kind: 'purchased'; shipment: Shipment }
  /** 202: the provider may or may not have made the label. Never retried; a manager reconciles. */
  | { kind: 'unknown'; shipment: Shipment }
  | {
      kind: 'cost_changed'
      /** Totals; `acceptCostCents` must equal `currentCostCents`. */
      quotedCostCents: number
      currentCostCents: number
      /** Handoff 39 §7: shipping vs shipping and insurance vs insurance; `null` when not sent. */
      shipping: CostPair | null
      insurance: CostPair | null
    }
  | { kind: 'balance_due'; openDebtCents: number | null; message: string }
  | { kind: 'error'; code: string; message: string; uncertain: boolean; details: Record<string, unknown> | null }
  /** Nothing was sent (a purchase is in flight, or there is nothing to retry / confirm). */
  | { kind: 'pending' }

export interface CostPair {
  quotedCents: number
  currentCents: number
}

function costPair(value: unknown): CostPair | null {
  const pair = value as { quotedCents?: unknown; currentCents?: unknown } | null | undefined
  return pair && typeof pair.quotedCents === 'number' && typeof pair.currentCents === 'number'
    ? { quotedCents: pair.quotedCents, currentCents: pair.currentCents }
    : null
}

interface Attempt {
  key: string
  payload: PurchaseLabelPayload
  body: string
}

/**
 * «Generar guía» (handoff 37 §2; risk 1: a label spends provider balance).
 *
 * One `Idempotency-Key` per purchase attempt, and an attempt is one body. The key is kept only
 * after an uncertain result (no response, a 5xx without a definite provider code,
 * `IDEMPOTENCY_KEY_IN_FLIGHT`): `retry()` then resends exactly that body with that key, so the
 * backend replays the stored result instead of buying again. Any definite answer drops the attempt;
 * the next `purchase()` is a new attempt.
 *
 * Retry rule after a definite provider error (L18: `502 PROVIDER_ERROR`, provider 4xx such as
 * `PROVIDER_VALIDATION` / `PROVIDER_INSUFFICIENT_BALANCE`, `503 PROVIDER_NOT_CONNECTED` /
 * `PROVIDER_AUTH_FAILED`): nothing was bought, so «Reintentar» is `purchase()` again with a FRESH
 * key. The backend would also re-arm the same key, but a fresh key can never loop on a stored
 * error, and a second label is still impossible: one active shipment per sale (`409
 * SHIPMENT_ALREADY_ACTIVE`) and purchases serialized per sale.
 *
 * `409 SHIPPING_COST_CHANGED` buys nothing: `confirmCostChange()` resends the same body with
 * `acceptCostCents = currentCostCents`, a different body and therefore a new attempt (new key).
 * `202 PURCHASE_UNKNOWN` is never retried here: the order stays blocked until a manager reconciles.
 * Only one request runs at a time; the sale and every sales list are refreshed after each answer.
 */
export function useLabelPurchase(saleId: MaybeRefOrGetter<string>) {
  const queryClient = useQueryClient()
  const tenantId = useSafeTenantId()
  const pending = ref(false)
  /** Kept only while the last result was uncertain. */
  const held = ref<Attempt | null>(null)
  /** The body that met a cost increase, waiting for the cashier's confirmation. */
  let costChange: { payload: PurchaseLabelPayload; currentCostCents: number } | null = null

  function refresh() {
    const tenant = tenantId.value
    void queryClient.invalidateQueries({ queryKey: saleQueryKeys.detail(tenant, toValue(saleId)) })
    void queryClient.invalidateQueries({ queryKey: saleQueryKeys.confirmedPrefix(tenant) })
  }

  async function send(attempt: Attempt): Promise<LabelPurchaseResult> {
    pending.value = true
    held.value = null
    costChange = null
    try {
      const { httpStatus, shipment } = await shipmentsApi.purchase(toValue(saleId), attempt.payload, attempt.key)
      return httpStatus === 202 ? { kind: 'unknown', shipment } : { kind: 'purchased', shipment }
    } catch (error) {
      const { code, details, uncertain } = readShipmentError(error)
      if (uncertain) held.value = attempt
      if (code === 'SHIPPING_COST_CHANGED') {
        const quoted = typeof details?.quotedCostCents === 'number' ? details.quotedCostCents : null
        const current = typeof details?.currentCostCents === 'number' ? details.currentCostCents : null
        if (quoted !== null && current !== null) {
          costChange = { payload: attempt.payload, currentCostCents: current }
          return { kind: 'cost_changed', quotedCostCents: quoted, currentCostCents: current, shipping: costPair(details?.shipping), insurance: costPair(details?.insurance) }
        }
      }
      const message = purchaseErrorMessage(code, details)
      if (code === 'ORDER_BALANCE_DUE') {
        const open = typeof details?.openDebtCents === 'number' ? details.openDebtCents : null
        return { kind: 'balance_due', openDebtCents: open, message }
      }
      return { kind: 'error', code, message, uncertain, details }
    } finally {
      pending.value = false
      refresh()
    }
  }

  function purchase(payload: PurchaseLabelPayload): Promise<LabelPurchaseResult> {
    if (pending.value) return Promise.resolve({ kind: 'pending' })
    const body = JSON.stringify(payload)
    const attempt = held.value && held.value.body === body ? held.value : { key: newIdempotencyKey(), payload, body }
    return send(attempt)
  }

  /** Resends the uncertain attempt: same body, same key. */
  function retry(): Promise<LabelPurchaseResult> {
    if (pending.value || !held.value) return Promise.resolve({ kind: 'pending' })
    return send(held.value)
  }

  /** The cashier accepted the higher cost: same body + `acceptCostCents`, as a new attempt. */
  function confirmCostChange(): Promise<LabelPurchaseResult> {
    if (pending.value || !costChange) return Promise.resolve({ kind: 'pending' })
    const payload: PurchaseLabelPayload = { ...costChange.payload, acceptCostCents: costChange.currentCostCents }
    return send({ key: newIdempotencyKey(), payload, body: JSON.stringify(payload) })
  }

  /** The dialog reopened: forget every attempt. */
  function reset() {
    held.value = null
    costChange = null
  }

  return {
    purchase,
    retry,
    confirmCostChange,
    reset,
    isPending: computed(() => pending.value),
    /** The last result was uncertain: only `retry()` (same body, same key) may follow. */
    uncertain: computed(() => held.value !== null),
  }
}
