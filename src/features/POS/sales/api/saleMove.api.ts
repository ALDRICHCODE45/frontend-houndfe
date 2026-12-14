/**
 * Move a sale to another branch — backend doc 79, phase 1 (ODD move-sale T2).
 *
 *   GET  /sales/:id/move/eligibility[?targetTenantId]   §2
 *   POST /sales/:id/move/preview                        §3, §11 (no effects; 422 MOVE_BLOCKED)
 *
 * Every reader is defensive: a malformed row is dropped, an unknown enum is dropped or falls back
 * to the safest value (a blocked target never reads as movable), an id the person may not see stays
 * null.
 *
 *   POST /sales/:id/move (Idempotency-Key)              §4, §11 phase 2 (T3): the move itself
 */
import { http } from '@/core/shared/api/http'
import type {
  SaleMoveBlocker,
  SaleMoveChangedPart,
  SaleMoveCustomer,
  SaleMoveCustomerCandidate,
  SaleMoveCustomerOption,
  SaleMoveEligibility,
  SaleMoveLine,
  SaleMoveLineTarget,
  SaleMoveLink,
  SaleMoveMethodOption,
  SaleMoveMissing,
  SaleMoveOriginTill,
  SaleMovePayment,
  SaleMovePreview,
  SaleMoveProductCandidate,
  SaleMoveProductMatch,
  SaleMoveProductResolution,
  SaleMoveRequest,
  SaleMoveResult,
  SaleMoveTarget,
  SaleMoveTargetProduct,
  SaleMoveTargetProductPage,
  SaleMoveTargetTill,
  SaleMoveTotals,
  SaleMoveWarning,
} from '../interfaces/sale-move.types'
import { SALE_MOVE_CHANGED_PARTS, SALE_MOVE_WARNINGS } from '../interfaces/sale-move.types'

type Raw = Record<string, unknown>

const isRecord = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: unknown): string | null => (typeof value === 'string' && value.length > 0 ? value : null)
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const int = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0)
const intOrNull = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null)
const oneOf = <T extends string>(allowed: readonly T[], value: unknown): value is T =>
  typeof value === 'string' && (allowed as readonly string[]).includes(value)
const compact = <T>(items: (T | null)[]): T[] => items.filter((item): item is T => item !== null)

/** 422 MOVE_BLOCKED of the preview: the sale or the target cannot take the move (§2, §11). */
export class SaleMoveBlockedError extends Error {
  readonly codes: string[]
  readonly blockers: SaleMoveBlocker[]

  constructor(codes: string[], blockers: SaleMoveBlocker[]) {
    super('MOVE_BLOCKED')
    this.name = 'SaleMoveBlockedError'
    this.codes = codes
    this.blockers = blockers
  }
}

/** Extra fields of a refused move (§11): what changed, what is missing, which resolution is invalid. */
export interface SaleMoveErrorDetails {
  changed?: SaleMoveChangedPart[]
  missing?: SaleMoveMissing
  field?: string | null
  reason?: string | null
}

/**
 * Any other failure: the HTTP status (null = no answer, e.g. network) and the server code, plus the
 * details a move refusal carries (empty for the reads).
 */
export class SaleMoveRequestError extends Error {
  readonly status: number | null
  readonly code: string | null
  readonly changed: SaleMoveChangedPart[]
  readonly missing: SaleMoveMissing | null
  readonly field: string | null
  readonly reason: string | null

  constructor(status: number | null, code: string | null, message = 'SALE_MOVE_REQUEST_FAILED', details: SaleMoveErrorDetails = {}) {
    super(message)
    this.name = 'SaleMoveRequestError'
    this.status = status
    this.code = code
    this.changed = details.changed ?? []
    this.missing = details.missing ?? null
    this.field = details.field ?? null
    this.reason = details.reason ?? null
  }
}

const strings = (value: unknown): string[] => list(value).filter((item): item is string => typeof item === 'string' && item.length > 0)

function errorDetails(data: Raw | null): SaleMoveErrorDetails {
  if (!data) return {}
  const missingRaw = isRecord(data.missing) ? data.missing : null
  return {
    changed: list(data.changed).filter((part): part is SaleMoveChangedPart => oneOf(SALE_MOVE_CHANGED_PARTS, part)),
    missing: missingRaw ? { lines: strings(missingRaw.lines), customer: missingRaw.customer === true, payments: strings(missingRaw.payments) } : undefined,
    field: text(data.field),
    reason: text(data.reason),
  }
}

function parseBlocker(raw: unknown): SaleMoveBlocker | null {
  if (!isRecord(raw)) return null
  const code = text(raw.code)
  return code ? { code, message: text(raw.message) } : null
}

const parseBlockers = (value: unknown) => compact(list(value).map(parseBlocker))

function parseTarget(raw: unknown): SaleMoveTarget | null {
  if (!isRecord(raw)) return null
  const tenantId = text(raw.tenantId)
  if (!tenantId) return null
  const blockers = parseBlockers(raw.blockers)
  return {
    tenantId,
    name: text(raw.name),
    canMoveHere: raw.canMoveHere === true && blockers.length === 0,
    blockers,
  }
}

/** Maps any thrown value to the typed errors above (422 MOVE_BLOCKED → SaleMoveBlockedError). */
export function saleMoveErrorOf(error: unknown): SaleMoveBlockedError | SaleMoveRequestError {
  if (error instanceof SaleMoveBlockedError || error instanceof SaleMoveRequestError) return error
  const response = isRecord(error) && isRecord(error.response) ? error.response : null
  const status = response ? intOrNull(response.status) : null
  const data = response && isRecord(response.data) ? response.data : null
  const code = data ? (text(data.code) ?? text(data.error)) : null
  if (status === 422 && code === 'MOVE_BLOCKED') {
    const blockers = parseBlockers(data?.blockers)
    const codes = list(data?.codes).filter((item): item is string => typeof item === 'string' && item.length > 0)
    const known = new Set(blockers.map((blocker) => blocker.code))
    const fromCodes = codes.filter((item) => !known.has(item)).map((item) => ({ code: item, message: null }))
    const all = [...blockers, ...fromCodes]
    return new SaleMoveBlockedError(all.map((blocker) => blocker.code), all)
  }
  return new SaleMoveRequestError(status, code, 'SALE_MOVE_REQUEST_FAILED', errorDetails(data))
}

const PRODUCT_MATCHES: readonly SaleMoveProductMatch[] = ['SKU', 'BARCODE', 'BARCODE_TWIN', 'NAME']
const PRODUCT_RESOLUTIONS: readonly SaleMoveProductResolution[] = ['COPY', 'LINK_EXISTING']
const CUSTOMER_OPTIONS: readonly SaleMoveCustomerOption[] = ['LINKED', 'LINK_EXISTING', 'COPY', 'NO_CUSTOMER']

function parseProductCandidate(raw: unknown): SaleMoveProductCandidate | null {
  if (!isRecord(raw)) return null
  const productId = text(raw.productId)
  if (!productId) return null
  return {
    productId,
    variantId: text(raw.variantId),
    name: text(raw.name) ?? 'Producto',
    sku: text(raw.sku),
    barcode: text(raw.barcode),
    matchedBy: list(raw.matchedBy).filter((reason): reason is SaleMoveProductMatch => oneOf(PRODUCT_MATCHES, reason)),
    linked: raw.linked === true,
  }
}

function parseLineTarget(raw: unknown): SaleMoveLineTarget {
  const target = isRecord(raw) ? raw : {}
  if (target.status === 'LINKED') {
    const stockOnHand = intOrNull(target.stockOnHand)
    const stockAfter = stockOnHand === null ? null : intOrNull(target.stockAfter)
    return {
      status: 'LINKED',
      productId: text(target.productId),
      variantId: text(target.variantId),
      stockOnHand,
      stockAfter,
      negativeWarning: stockAfter !== null && (target.negativeWarning === true || stockAfter < 0),
    }
  }
  // NOT_LINKED, or a status this screen does not know: the line needs a decision.
  return {
    status: 'NOT_LINKED',
    options: list(target.options).filter((option): option is SaleMoveProductResolution => oneOf(PRODUCT_RESOLUTIONS, option)),
    candidates: compact(list(target.candidates).map(parseProductCandidate)),
  }
}

function parseLine(raw: unknown): SaleMoveLine | null {
  if (!isRecord(raw)) return null
  const lineId = text(raw.lineId)
  if (!lineId) return null
  return {
    lineId,
    name: text(raw.name) ?? 'Producto',
    variantName: text(raw.variantName),
    quantity: int(raw.quantity),
    totalCents: int(raw.totalCents),
    target: parseLineTarget(raw.target),
  }
}

function parseCustomerCandidate(raw: unknown): SaleMoveCustomerCandidate | null {
  if (!isRecord(raw)) return null
  const matchedBy = list(raw.matchedBy).filter((item): item is 'PHONE' | 'EMAIL' => item === 'PHONE' || item === 'EMAIL')
  if (matchedBy.length === 0) return null
  const access = oneOf(['EDIT', 'READ', 'NONE'] as const, raw.access) ? raw.access : 'NONE'
  return {
    customerId: access === 'NONE' ? null : text(raw.customerId),
    customerName: text(raw.customerName) ?? 'Cliente',
    branchName: text(raw.branchName) ?? 'Otra sucursal',
    matchedBy,
    access,
    linkable: raw.linkable !== false,
    linkReason: raw.linkable === false ? 'GROUP_CONFLICT' : null,
    matchToken: text(raw.matchToken),
  }
}

function parseCustomer(raw: unknown): SaleMoveCustomer {
  const customer = isRecord(raw) ? raw : {}
  const status = oneOf(['LINKED', 'NOT_LINKED', 'NONE'] as const, customer.status) ? customer.status : 'NONE'
  if (status === 'NONE') return { status, targetCustomerId: null, name: null, options: [], candidates: [] }
  return {
    status,
    targetCustomerId: text(customer.targetCustomerId),
    name: text(customer.name),
    options: list(customer.options).filter((option): option is SaleMoveCustomerOption => oneOf(CUSTOMER_OPTIONS, option)),
    candidates: compact(list(customer.candidates).map(parseCustomerCandidate)),
  }
}

function parseMethodOption(raw: unknown): SaleMoveMethodOption | null {
  if (!isRecord(raw)) return null
  const paymentMethodId = text(raw.paymentMethodId)
  if (!paymentMethodId) return null
  return {
    paymentMethodId,
    name: text(raw.name) ?? 'Método',
    type: text(raw.type) ?? '',
    suggested: raw.suggested === true,
  }
}

function parsePayment(raw: unknown): SaleMovePayment | null {
  if (!isRecord(raw)) return null
  const paymentId = text(raw.paymentId)
  const method = text(raw.method)
  if (!paymentId || !method) return null
  return {
    paymentId,
    method,
    amountCents: int(raw.amountCents),
    originMethodName: text(raw.originMethodName),
    // Cash has no method to choose (§3); any other method lists ITS options, maybe none (§11).
    targetMethodOptions:
      method === 'CASH' ? null : compact(list(raw.targetMethodOptions).map(parseMethodOption)),
  }
}

function parseOriginTill(raw: unknown): SaleMoveOriginTill | null {
  if (!isRecord(raw)) return null
  const cashSessionId = text(raw.cashSessionId)
  if (!cashSessionId) return null
  return {
    cashSessionId,
    // Anything but OPEN is treated as closed: the cut never reopens (§6).
    status: raw.status === 'OPEN' ? 'OPEN' : 'CLOSED',
    registerName: text(raw.registerName) ?? 'Caja',
  }
}

function parseTargetTill(raw: unknown): SaleMoveTargetTill | null {
  if (!isRecord(raw)) return null
  const cashSessionId = text(raw.cashSessionId)
  if (!cashSessionId) return null
  return { cashSessionId, registerName: text(raw.registerName) ?? 'Caja', openedBy: text(raw.openedBy) }
}

function parseTotals(raw: unknown): SaleMoveTotals {
  const totals = isRecord(raw) ? raw : {}
  return {
    subtotalCents: int(totals.subtotalCents),
    discountCents: int(totals.discountCents),
    totalCents: int(totals.totalCents),
    paidCents: int(totals.paidCents),
    changeDueCents: int(totals.changeDueCents),
  }
}

export function parseSaleMovePreview(raw: unknown): SaleMovePreview {
  const body = isRecord(raw) ? raw : {}
  const token = text(body.token)
  // Without a token the preview cannot be confirmed later: treat it as a failed read.
  if (!token) throw new SaleMoveRequestError(200, 'MOVE_PREVIEW_MALFORMED')
  return {
    token,
    expiresAt: text(body.expiresAt),
    saleId: text(body.saleId),
    folio: text(body.folio),
    targetTenantId: text(body.targetTenantId),
    targetName: text(body.targetName),
    nextFolio: text(body.nextFolio),
    warnings: list(body.warnings).filter((item): item is string => typeof item === 'string' && item.length > 0),
    lines: compact(list(body.lines).map(parseLine)),
    customer: parseCustomer(body.customer),
    payments: compact(list(body.payments).map(parsePayment)),
    originTill: parseOriginTill(body.originTill),
    targetTills: compact(list(body.targetTills).map(parseTargetTill)),
    totals: parseTotals(body.totals),
  }
}

/** The 201 of the move. Without the new sale it is not a usable success (the caller confirms through the sale). */
export function parseSaleMoveResult(raw: unknown): SaleMoveResult {
  const body = isRecord(raw) ? raw : {}
  const originSaleId = text(body.originSaleId)
  const targetSaleId = text(body.targetSaleId)
  if (!originSaleId || !targetSaleId) throw new SaleMoveRequestError(201, 'MOVE_RESULT_MALFORMED')
  return {
    originSaleId,
    targetSaleId,
    targetFolio: text(body.targetFolio),
    warnings: list(body.warnings).filter((item): item is SaleMoveWarning => oneOf(SALE_MOVE_WARNINGS, item)),
  }
}

/** §7 `movedTo` / `movedFrom` of `GET /sales/:id` (phase 4); null when absent or unusable. */
export function parseSaleMoveLink(raw: unknown): SaleMoveLink | null {
  if (!isRecord(raw)) return null
  const by = isRecord(raw.by) ? { userId: text(raw.by.userId), name: text(raw.by.name) } : null
  const link: SaleMoveLink = {
    tenantId: text(raw.tenantId),
    branchName: text(raw.branchName),
    saleId: text(raw.saleId),
    folio: text(raw.folio),
    by,
    at: text(raw.at),
    reason: text(raw.reason),
  }
  return link.branchName || link.folio || link.tenantId ? link : null
}

function parseTargetProduct(raw: unknown): SaleMoveTargetProduct | null {
  if (!isRecord(raw)) return null
  const productId = text(raw.productId)
  if (!productId) return null
  return {
    productId,
    name: text(raw.name) ?? 'Producto',
    variantId: text(raw.variantId),
    variantName: text(raw.variantName),
    sku: text(raw.sku),
    barcode: text(raw.barcode),
    linked: raw.linked === true,
    stock: intOrNull(raw.stock),
  }
}

export const saleMoveApi = {
  /** §2: without a target, the sale's own blockers and every possible target with its blockers. */
  async eligibility(saleId: string, targetTenantId?: string): Promise<SaleMoveEligibility> {
    const params: Record<string, string> = {}
    if (targetTenantId) params.targetTenantId = targetTenantId
    let data: unknown
    try {
      ;({ data } = await http.get<unknown>(`/sales/${saleId}/move/eligibility`, { params }))
    } catch (error) {
      throw saleMoveErrorOf(error)
    }
    const body = isRecord(data) ? data : {}
    const blockers = parseBlockers(body.blockers)
    const targets = compact(list(body.targets).map(parseTarget))
    const target = parseTarget(body.target)
    return {
      canMove: body.canMove === true && blockers.length === 0 && (target ? target.canMoveHere : true),
      blockers,
      targets,
      target,
    }
  },

  /** §3: read only. 422 MOVE_BLOCKED → SaleMoveBlockedError. */
  async preview(saleId: string, targetTenantId: string): Promise<SaleMovePreview> {
    let data: unknown
    try {
      ;({ data } = await http.post<unknown>(`/sales/${saleId}/move/preview`, { targetTenantId }))
    } catch (error) {
      throw saleMoveErrorOf(error)
    }
    return parseSaleMovePreview(data)
  },

  /** §3.1: products (one row per variant) of the destination that a LINK_EXISTING accepts. Read only. */
  async targetProducts(saleId: string, targetTenantId: string, q: string, cursor?: string | null, limit = 20): Promise<SaleMoveTargetProductPage> {
    const params: Record<string, string | number> = { targetTenantId, q: q.trim(), limit }
    if (cursor) params.cursor = cursor
    let data: unknown
    try {
      ;({ data } = await http.get<unknown>(`/sales/${saleId}/move/target-products`, { params }))
    } catch (error) {
      throw saleMoveErrorOf(error)
    }
    const body = isRecord(data) ? data : {}
    return { items: compact(list(body.items).map(parseTargetProduct)), nextCursor: text(body.nextCursor) }
  },

  /**
   * §4, §11: the move, all or nothing. ONE request per call: nothing here retries. The caller owns
   * the Idempotency-Key (the same key with the same body replays the same 201).
   */
  async move(saleId: string, body: SaleMoveRequest, idempotencyKey: string): Promise<SaleMoveResult> {
    let data: unknown
    try {
      ;({ data } = await http.post<unknown>(`/sales/${saleId}/move`, body, { headers: { 'Idempotency-Key': idempotencyKey } }))
    } catch (error) {
      throw saleMoveErrorOf(error)
    }
    return parseSaleMoveResult(data)
  },
}
