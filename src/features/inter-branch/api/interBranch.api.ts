/**
 * interBranch.api.ts — «Cuentas entre sucursales» (handoff 76 §9.8, linked-customers T3a).
 *
 * - `GET /inter-branch/store-credit/balances` → pairs that owe something, largest first.
 * - `GET /inter-branch/store-credit/movements?tenantId=&cursor=&limit=` → newest first, opaque cursor.
 * - `POST /inter-branch/store-credit/settlements` → records that the debtor paid the creditor (201). It
 *   moves no cash and no store credit.
 * - `GET /inter-branch/store-credit/access` → `{ canRead, readableTenantIds, canSettleIn }` (never 403);
 *   a malformed answer is a failure, so callers keep the session-permission check.
 * Visibility is the server's: branches where the user is a member with read:InterBranchBalance (the
 * session branch neither is needed nor enough). Malformed rows are dropped, never invented.
 */
import { http } from '@/core/shared/api/http'
import type {
  InterBranchAccess,
  InterBranchBalance,
  InterBranchMovement,
  InterBranchMovementsPage,
  InterBranchRef,
  InterBranchSettlementPayload,
  InterBranchSettlementResult,
} from '../interfaces/interBranch.types'

export const INTER_BRANCH_MOVEMENTS_PAGE_SIZE = 50

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object'
const isCents = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

const ids = (value: unknown[]): string[] => value.filter((id): id is string => typeof id === 'string' && id.length > 0)

function mapAccess(data: unknown): InterBranchAccess {
  if (
    !isRecord(data) ||
    typeof data.canRead !== 'boolean' ||
    !Array.isArray(data.readableTenantIds) ||
    !Array.isArray(data.canSettleIn)
  ) {
    throw new Error('INTER_BRANCH_ACCESS_MALFORMED')
  }
  return { canRead: data.canRead, readableTenantIds: ids(data.readableTenantIds), canSettleIn: ids(data.canSettleIn) }
}

function mapRef(value: unknown): InterBranchRef | null {
  if (!isRecord(value) || typeof value.tenantId !== 'string' || typeof value.name !== 'string' || !value.name) return null
  return { tenantId: value.tenantId, name: value.name }
}

function mapBalance(raw: unknown): InterBranchBalance | null {
  if (!isRecord(raw)) return null
  const debtor = mapRef(raw.debtor)
  const creditor = mapRef(raw.creditor)
  if (!debtor || !creditor || !isCents(raw.netCents) || raw.netCents === 0) return null
  return { debtor, creditor, netCents: raw.netCents }
}

export function mapInterBranchMovement(raw: unknown): InterBranchMovement | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || typeof raw.kind !== 'string' || typeof raw.at !== 'string') return null
  const debtor = mapRef(raw.debtor)
  const creditor = mapRef(raw.creditor)
  if (!debtor || !creditor || !isCents(raw.amountCents)) return null
  const sale = isRecord(raw.sale) && typeof raw.sale.id === 'string'
    ? { id: raw.sale.id, folio: typeof raw.sale.folio === 'string' && raw.sale.folio ? raw.sale.folio : null }
    : null
  const customer = isRecord(raw.customer) && typeof raw.customer.name === 'string' && raw.customer.name
    ? { name: raw.customer.name }
    : null
  const by = isRecord(raw.by) && typeof raw.by.id === 'string' && typeof raw.by.name === 'string'
    ? { id: raw.by.id, name: raw.by.name }
    : null
  return {
    id: raw.id,
    kind: raw.kind,
    amountCents: raw.amountCents,
    debtor,
    creditor,
    sale,
    customer,
    note: typeof raw.note === 'string' && raw.note.trim() ? raw.note : null,
    by,
    at: raw.at,
  }
}

export const interBranchApi = {
  async access(): Promise<InterBranchAccess> {
    const { data } = await http.get<unknown>('/inter-branch/store-credit/access')
    return mapAccess(data)
  },

  async balances(): Promise<InterBranchBalance[]> {
    const { data } = await http.get<unknown>('/inter-branch/store-credit/balances')
    const items = isRecord(data) && Array.isArray(data.items) ? data.items : []
    return items.map(mapBalance).filter((row): row is InterBranchBalance => row !== null)
  },

  async movements({ cursor, tenantId }: { cursor?: string | null; tenantId?: string | null }): Promise<InterBranchMovementsPage> {
    const params: Record<string, string | number> = { limit: INTER_BRANCH_MOVEMENTS_PAGE_SIZE }
    if (cursor) params.cursor = cursor
    if (tenantId) params.tenantId = tenantId
    const { data } = await http.get<unknown>('/inter-branch/store-credit/movements', { params })
    const body = isRecord(data) ? data : {}
    const items = Array.isArray(body.items) ? body.items : []
    return {
      items: items.map(mapInterBranchMovement).filter((row): row is InterBranchMovement => row !== null),
      nextCursor: typeof body.nextCursor === 'string' && body.nextCursor ? body.nextCursor : null,
    }
  },

  async settle(payload: InterBranchSettlementPayload): Promise<InterBranchSettlementResult> {
    const note = payload.note?.trim()
    const body = {
      debtorTenantId: payload.debtorTenantId,
      creditorTenantId: payload.creditorTenantId,
      amountCents: payload.amountCents,
      ...(note ? { note } : {}),
    }
    const { data } = await http.post<unknown>('/inter-branch/store-credit/settlements', body)
    const answer = isRecord(data) ? data : {}
    return {
      movement: mapInterBranchMovement(answer.movement),
      netCents: isCents(answer.netCents) ? answer.netCents : null,
    }
  },
}
