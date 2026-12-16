/**
 * Move a customer to another branch — backend doc 80 §4 (ODD move-user-customer T4).
 *
 *   GET  /customers/:id/move/eligibility[?targetTenantId]   §4.1
 *   POST /customers/:id/move/preview                        §4.2 (no effects; 422 MOVE_BLOCKED)
 *   POST /customers/:id/move (Idempotency-Key)              §4.3 the move, ONE request per call
 *   GET  /customers/:id/linked/:tenantId/sales?cursor=      §4.4 «Ventas en Centro», read only
 *
 * Every reader is defensive (same rules as move-sale): a malformed row is dropped, an unknown mode
 * falls back to the safest one, a destination with a blocker never reads as movable.
 */
import { http } from '@/core/shared/api/http'
import {
  CUSTOMER_MOVE_MODES,
  type CustomerMoveBlocker,
  type CustomerMoveBranchRef,
  type CustomerMoveCopies,
  type CustomerMoveEligibility,
  type CustomerMoveLink,
  type CustomerMoveMatch,
  type CustomerMoveMatchedBy,
  type CustomerMoveMode,
  type CustomerMovePreview,
  type CustomerMoveQuotation,
  type CustomerMoveQuotationMoved,
  type CustomerMoveRequest,
  type CustomerMoveResult,
  type CustomerMoveTarget,
  type CustomerMoveWarning,
  type LinkedBranchSale,
  type LinkedBranchSalesPage,
} from '../interfaces/customer-move.types'

type Raw = Record<string, unknown>

const isRecord = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: unknown): string | null => (typeof value === 'string' && value.length > 0 ? value : null)
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const int = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0)
const intOrNull = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null)
const compact = <T>(items: (T | null)[]): T[] => items.filter((item): item is T => item !== null)
const strings = (value: unknown): string[] => list(value).filter((item): item is string => typeof item === 'string' && item.length > 0)

/** 422 MOVE_BLOCKED (preview or move): the customer or the destination cannot take the move. */
export class CustomerMoveBlockedError extends Error {
  readonly blockers: CustomerMoveBlocker[]

  constructor(blockers: CustomerMoveBlocker[]) {
    super('MOVE_BLOCKED')
    this.name = 'CustomerMoveBlockedError'
    this.blockers = blockers
  }
}

/** Any other failure: HTTP status (null = no answer) and the server code, plus `changed` of a 409 CONFLICT. */
export class CustomerMoveRequestError extends Error {
  readonly status: number | null
  readonly code: string | null
  readonly changed: string[]

  constructor(status: number | null, code: string | null, changed: string[] = []) {
    super(code ?? 'CUSTOMER_MOVE_REQUEST_FAILED')
    this.name = 'CustomerMoveRequestError'
    this.status = status
    this.code = code
    this.changed = changed
  }
}

function parseBranchRef(raw: unknown): CustomerMoveBranchRef | null {
  if (!isRecord(raw)) return null
  const ref = { tenantId: text(raw.tenantId), name: text(raw.name) ?? text(raw.tenantName) }
  return ref.tenantId || ref.name ? ref : null
}

function parseBlocker(raw: unknown): CustomerMoveBlocker | null {
  if (!isRecord(raw)) return null
  const code = text(raw.code)
  if (!code) return null
  // Phase 3 (98cff68d): `cents` and `movedTo` live in `ref`; the top level is still read.
  const ref = isRecord(raw.ref) ? raw.ref : {}
  return { code, message: text(raw.message), cents: intOrNull(ref.cents) ?? intOrNull(raw.cents), movedTo: parseBranchRef(ref.movedTo) ?? parseBranchRef(raw.movedTo) }
}

const parseBlockers = (value: unknown) => compact(list(value).map(parseBlocker))

const isMode = (value: unknown): value is CustomerMoveMode =>
  typeof value === 'string' && (CUSTOMER_MOVE_MODES as readonly string[]).includes(value)

function parseTarget(raw: unknown): CustomerMoveTarget | null {
  if (!isRecord(raw)) return null
  const tenantId = text(raw.tenantId)
  if (!tenantId) return null
  const blockers = parseBlockers(raw.blockers)
  return {
    tenantId,
    name: text(raw.name),
    canMoveHere: raw.canMoveHere === true && blockers.length === 0,
    blockers,
    linkedCustomerId: text(raw.linkedCustomerId),
    mode: isMode(raw.mode) ? raw.mode : null,
  }
}

/** Maps any thrown value to the typed errors above. The code may come as `code` or `error`. */
export function customerMoveErrorOf(error: unknown): CustomerMoveBlockedError | CustomerMoveRequestError {
  if (error instanceof CustomerMoveBlockedError || error instanceof CustomerMoveRequestError) return error
  const response = isRecord(error) && isRecord(error.response) ? error.response : null
  const status = response ? intOrNull(response.status) : null
  const data = response && isRecord(response.data) ? response.data : null
  const code = data ? (text(data.code) ?? text(data.error)) : null
  if (status === 422 && code === 'MOVE_BLOCKED') return new CustomerMoveBlockedError(parseBlockers(data?.blockers))
  return new CustomerMoveRequestError(status, code, strings(data?.changed))
}

export function parseCustomerMoveEligibility(raw: unknown): CustomerMoveEligibility {
  const body = isRecord(raw) ? raw : {}
  const money = isRecord(body.money) ? body.money : {}
  const openDebtCents = Math.max(0, int(money.openDebtCents))
  const storeCreditCents = Math.max(0, int(money.storeCreditCents))
  const blockers = parseBlockers(body.blockers)
  const hasMoney = openDebtCents > 0 || storeCreditCents > 0 || blockers.some((blocker) => blocker.code.startsWith('CUSTOMER_HAS_'))
  // Money always means COPY_AND_LINK (S5): the money never changes branch.
  const mode: CustomerMoveMode = hasMoney ? 'COPY_AND_LINK' : isMode(body.mode) ? body.mode : 'MOVE'
  return {
    mode,
    canMove: body.canMove === true && blockers.length === 0 && mode !== 'COPY_AND_LINK',
    money: { openDebtCents, storeCreditCents },
    blockers,
    targets: compact(list(body.targets).map(parseTarget)),
  }
}

function parseCopies(raw: unknown): CustomerMoveCopies {
  const copies = isRecord(raw) ? raw : {}
  return {
    data: copies.data === true,
    fiscal: copies.fiscal === true,
    commercial: copies.commercial === true,
    notes: copies.notes === true,
    addresses: Math.max(0, int(copies.addresses)),
    pets: Math.max(0, int(copies.pets)),
  }
}

function parseMatch(raw: unknown): CustomerMoveMatch | null {
  if (!isRecord(raw)) return null
  // Phase 3: `customerId` is null without read:Customer there; the name and the reason still show.
  const customerId = text(raw.customerId)
  const name = text(raw.name)
  if (!customerId && !name) return null
  return {
    customerId,
    name: text(raw.name) ?? 'Cliente',
    matchedBy: list(raw.matchedBy)
      .map((item) => (typeof item === 'string' ? item.toLowerCase() : ''))
      .filter((item): item is CustomerMoveMatchedBy => item === 'phone' || item === 'email'),
  }
}

function parseQuotation(raw: unknown): CustomerMoveQuotation | null {
  if (!isRecord(raw)) return null
  const id = text(raw.id)
  if (!id || (raw.status !== 'DRAFT' && raw.status !== 'SENT')) return null
  const movable = raw.movable === true
  const reason = isRecord(raw.reason) && text(raw.reason.code) ? { code: text(raw.reason.code)!, message: text(raw.reason.message) } : null
  return { id, folio: text(raw.folio), status: raw.status, totalCents: int(raw.totalCents), movable, reason: movable ? null : reason }
}

function parseWarning(raw: unknown): CustomerMoveWarning | null {
  if (!isRecord(raw)) return null
  const code = text(raw.code)
  return code ? { code, message: text(raw.message) } : null
}

export function parseCustomerMovePreview(raw: unknown): CustomerMovePreview {
  const body = isRecord(raw) ? raw : {}
  const token = text(body.token)
  if (!token) throw new CustomerMoveRequestError(200, 'MOVE_PREVIEW_MALFORMED')
  const stays = isRecord(body.staysInOrigin) ? body.staysInOrigin : {}
  return {
    token,
    expiresAt: text(body.expiresAt),
    mode: body.mode === 'MOVE' || body.mode === 'USE_LINKED' ? body.mode : null,
    linkedCustomerId: text(body.linkedCustomerId),
    copies: parseCopies(body.copies),
    targetMatches: compact(list(body.targetMatches).map(parseMatch)),
    quotations: compact(list(body.quotations).map(parseQuotation)),
    staysInOrigin: {
      sales: int(stays.sales),
      drafts: int(stays.drafts),
      openOrders: int(stays.openOrders),
      backorders: int(stays.backorders),
      chatbotRequests: int(stays.chatbotRequests),
    },
    warnings: compact(list(body.warnings).map(parseWarning)),
  }
}

function parseMoved(raw: unknown): CustomerMoveQuotationMoved | null {
  if (!isRecord(raw)) return null
  const fromId = text(raw.fromId)
  return fromId ? { fromId, toId: text(raw.toId), toFolio: text(raw.toFolio) } : null
}

/** The 201. Without the destination customer it is not a usable success (the caller reads the customer). */
export function parseCustomerMoveResult(raw: unknown): CustomerMoveResult {
  const body = isRecord(raw) ? raw : {}
  const toCustomerId = text(body.toCustomerId)
  if (!toCustomerId) throw new CustomerMoveRequestError(201, 'MOVE_RESULT_MALFORMED')
  return {
    moveId: text(body.moveId),
    fromCustomerId: text(body.fromCustomerId),
    toCustomerId,
    toTenantId: text(body.toTenantId),
    quotationsMoved: compact(list(body.quotationsMoved).map(parseMoved)),
    quotationsKept: Math.max(0, int(body.quotationsKept)),
    movedAt: text(body.movedAt),
  }
}

/** §4.4 `movedTo` / `movedFrom` of `GET /customers/:id`; null when absent or unusable. */
export function parseCustomerMoveLink(raw: unknown): CustomerMoveLink | null {
  if (!isRecord(raw)) return null
  const by = isRecord(raw.movedBy) ? { id: text(raw.movedBy.id), name: text(raw.movedBy.name) } : null
  const link: CustomerMoveLink = {
    tenantId: text(raw.tenantId),
    tenantName: text(raw.tenantName) ?? text(raw.name),
    customerId: text(raw.customerId),
    movedAt: text(raw.movedAt),
    reason: text(raw.reason),
    movedBy: by && (by.id || by.name) ? by : null,
  }
  return link.tenantId || link.tenantName ? link : null
}

function parseLinkedSale(raw: unknown): LinkedBranchSale | null {
  if (!isRecord(raw)) return null
  const id = text(raw.id)
  if (!id) return null
  return {
    id,
    folio: text(raw.folio),
    status: text(raw.status),
    paymentStatus: text(raw.paymentStatus),
    totalCents: int(raw.totalCents),
    at: text(raw.confirmedAt) ?? text(raw.createdAt),
  }
}

async function call<T>(run: () => Promise<{ data: unknown }>, parse: (data: unknown) => T): Promise<T> {
  let data: unknown
  try {
    ;({ data } = await run())
  } catch (error) {
    throw customerMoveErrorOf(error)
  }
  return parse(data)
}

export const customerMoveApi = {
  /** §4.1: without a target, the customer's own blockers and every possible destination. */
  eligibility(customerId: string, targetTenantId?: string): Promise<CustomerMoveEligibility> {
    const params: Record<string, string> = targetTenantId ? { targetTenantId } : {}
    return call(() => http.get<unknown>(`/customers/${customerId}/move/eligibility`, { params }), parseCustomerMoveEligibility)
  },

  /** §4.2: read only. 422 MOVE_BLOCKED → CustomerMoveBlockedError. */
  preview(customerId: string, targetTenantId: string): Promise<CustomerMovePreview> {
    return call(() => http.post<unknown>(`/customers/${customerId}/move/preview`, { targetTenantId }), parseCustomerMovePreview)
  },

  /** §4.3: all or nothing. ONE request per call; nothing here retries. The caller owns the key. */
  move(customerId: string, body: CustomerMoveRequest, idempotencyKey: string): Promise<CustomerMoveResult> {
    return call(
      () => http.post<unknown>(`/customers/${customerId}/move`, body, { headers: { 'Idempotency-Key': idempotencyKey } }),
      parseCustomerMoveResult,
    )
  },

  /** §4.4: the sales of the linked customer in `tenantId`, read only and paginated. */
  linkedSales(customerId: string, tenantId: string, cursor?: string | null): Promise<LinkedBranchSalesPage> {
    const params: Record<string, string> = cursor ? { cursor } : {}
    return call(
      () => http.get<unknown>(`/customers/${customerId}/linked/${tenantId}/sales`, { params }),
      (data) => {
        const body = isRecord(data) ? data : {}
        return { items: compact(list(body.items).map(parseLinkedSale)), nextCursor: text(body.nextCursor), total: intOrNull(body.total) }
      },
    )
  },
}
