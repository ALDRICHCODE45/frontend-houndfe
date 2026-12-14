/**
 * customer-store-credit.api.ts — the customer's «Saldo a favor» routes (handoff 74 §8.1–§8.3,
 * bot-cancellations-refunds T6).
 *
 * - `GET /customers/:id/store-credit/movements?cursor=&limit=` (read:CustomerStoreCredit): newest
 *   first, opaque cursor, `{items, nextCursor}`. Malformed rows are dropped, never invented.
 * - `POST /customers/:id/store-credit/adjustments` (update:CustomerStoreCredit, Idempotency-Key).
 * - `POST /customers/:id/store-credit/payouts` (update:CustomerStoreCredit, Idempotency-Key): the
 *   answer's `refund` is read only for its id (the refunds screen owns the refund object).
 */
import { http } from '@/core/shared/api/http'
import { parseStoreCreditBalance } from '@/core/shared/payments/storeCredit'
import type {
  StoreCreditAdjustmentPayload,
  StoreCreditAdjustmentResult,
  StoreCreditMovement,
  StoreCreditMovementsPage,
  StoreCreditPayoutPayload,
  StoreCreditPayoutResult,
} from '../interfaces/customer-store-credit.types'

export const STORE_CREDIT_MOVEMENTS_PAGE_SIZE = 20

export const customerStoreCreditQueryKeys = {
  all: (tenantId: string, customerId: string) => ['customer-store-credit', tenantId, customerId] as const,
  movements: (tenantId: string, customerId: string) =>
    [...customerStoreCreditQueryKeys.all(tenantId, customerId), 'movements'] as const,
}

const segment = (id: string) => encodeURIComponent(id)
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object'
const isInt = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value)

function mapSale(value: unknown): StoreCreditMovement['sale'] {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.folio !== 'string') return null
  const branch = value.branch
  // Handoff 76 §9.7: the sale of another branch says which one; own sales keep their old shape.
  if (isRecord(branch) && typeof branch.tenantId === 'string' && typeof branch.name === 'string' && branch.name) {
    return { id: value.id, folio: value.folio, branch: { tenantId: branch.tenantId, name: branch.name } }
  }
  return { id: value.id, folio: value.folio }
}

function mapUser(value: unknown): StoreCreditMovement['byUser'] {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.name !== 'string') return null
  return { id: value.id, name: value.name }
}

export function mapStoreCreditMovement(raw: unknown): StoreCreditMovement | null {
  if (!isRecord(raw)) return null
  if (typeof raw.id !== 'string' || typeof raw.kind !== 'string' || typeof raw.at !== 'string') return null
  if (!isInt(raw.amountCents) || !isInt(raw.balanceAfterCents)) return null
  return {
    id: raw.id,
    kind: raw.kind,
    amountCents: raw.amountCents,
    balanceAfterCents: raw.balanceAfterCents,
    reason: typeof raw.reason === 'string' && raw.reason.trim() ? raw.reason : null,
    sale: mapSale(raw.sale),
    refundId: typeof raw.refundId === 'string' && raw.refundId ? raw.refundId : null,
    byUser: mapUser(raw.byUser),
    at: raw.at,
  }
}

const idempotency = (key: string) => ({ headers: { 'Idempotency-Key': key } })

export const customerStoreCreditApi = {
  async getMovements(
    customerId: string,
    { cursor, limit = STORE_CREDIT_MOVEMENTS_PAGE_SIZE }: { cursor?: string | null; limit?: number } = {},
  ): Promise<StoreCreditMovementsPage> {
    const params: Record<string, string | number> = cursor ? { cursor, limit } : { limit }
    const { data } = await http.get<unknown>(`/customers/${segment(customerId)}/store-credit/movements`, { params })
    const body = isRecord(data) ? data : {}
    const items = Array.isArray(body.items) ? body.items : []
    return {
      items: items.map(mapStoreCreditMovement).filter((row): row is StoreCreditMovement => row !== null),
      nextCursor: typeof body.nextCursor === 'string' && body.nextCursor ? body.nextCursor : null,
    }
  },

  async adjust(
    customerId: string,
    payload: StoreCreditAdjustmentPayload,
    idempotencyKey: string,
  ): Promise<StoreCreditAdjustmentResult> {
    const { data } = await http.post<unknown>(
      `/customers/${segment(customerId)}/store-credit/adjustments`,
      payload,
      idempotency(idempotencyKey),
    )
    const body = isRecord(data) ? data : {}
    return { balanceCents: parseStoreCreditBalance(body.balanceCents), movement: mapStoreCreditMovement(body.movement) }
  },

  async payout(
    customerId: string,
    payload: StoreCreditPayoutPayload,
    idempotencyKey: string,
  ): Promise<StoreCreditPayoutResult> {
    const { data } = await http.post<unknown>(
      `/customers/${segment(customerId)}/store-credit/payouts`,
      payload,
      idempotency(idempotencyKey),
    )
    const body = isRecord(data) ? data : {}
    const refund = isRecord(body.refund) ? body.refund : {}
    return {
      balanceCents: parseStoreCreditBalance(body.balanceCents),
      refundId: typeof refund.id === 'string' && refund.id ? refund.id : null,
    }
  },
}
