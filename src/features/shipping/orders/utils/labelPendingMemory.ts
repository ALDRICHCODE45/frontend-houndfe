/**
 * Shipments the provider answered `409 SHIPMENT_LABEL_PENDING` for (handoff 37 §4; ODD
 * pos-orders-shipping T9, risk 1): bought and charged, label still being generated. Kept for the
 * session, per shipment id, so «No se compró» stays hidden when the dialog is reopened or the
 * refreshed sale still lacks `pendingReason`. Never cleared: a resolved shipment is no longer
 * reconcilable, so a stale entry cannot hide anything that should be offered.
 */
import { reactive } from 'vue'

const answered = reactive(new Set<string>())

export function rememberLabelPending(shipmentId: string): void {
  answered.add(shipmentId)
}

export function wasLabelPendingAnswered(shipmentId: string | null | undefined): boolean {
  return !!shipmentId && answered.has(shipmentId)
}
