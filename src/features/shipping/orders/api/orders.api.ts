// orders.api.ts — «Pedidos» routes (backend handoff 36). The list is GET /sales filtered to
// orders (`read:Sale`); the handover needs `update:Sale` and an `Idempotency-Key` owned by the
// caller (one per attempt, reused only to retry that attempt). Collecting a balance reuses the
// existing POST /sales/:id/payments flow (DebtPaymentModal).

import { http } from '@/core/shared/api/http'
import type {
  HandoverPayload,
  HandoverResponse,
  OrdersListParams,
  OrdersListResponse,
} from '../interfaces/orders.types'

async function list(params: OrdersListParams, options: { signal?: AbortSignal } = {}): Promise<OrdersListResponse> {
  // `pickupOverdue` and `hasStockShortage` (handoff 70 §8.3) accept the exact string "true"; they
  // travel only when set.
  const { pickupOverdue, hasStockShortage, ...rest } = params
  const wire: Record<string, unknown> = {
    ...rest,
    ...(pickupOverdue === true ? { pickupOverdue: 'true' } : {}),
    ...(hasStockShortage === true ? { hasStockShortage: 'true' } : {}),
  }
  const { data } = await http.get<OrdersListResponse>('/sales', { params: wire, signal: options.signal })
  return data
}

async function handover(saleId: string, payload: HandoverPayload, idempotencyKey: string): Promise<HandoverResponse> {
  const { data } = await http.post<HandoverResponse>(
    `/sales/${encodeURIComponent(saleId)}/handover`,
    payload,
    { headers: { 'Idempotency-Key': idempotencyKey } },
  )
  return data
}

export const ordersApi = { list, handover }
