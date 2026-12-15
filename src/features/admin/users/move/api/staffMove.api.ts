/**
 * ODD move-user-customer T3 (doc 80 §3): «Mover empleado a otra sucursal».
 *
 *   GET  /users/:userId/move/eligibility[?targetTenantId]   §3.1
 *   POST /users/:userId/move/preview                        §3.2 (no effects; 422 MOVE_BLOCKED)
 *   POST /users/:userId/move (Idempotency-Key)              §3.3 (all or nothing)
 *   GET  /users/:userId/moves                               §3.5 (trail; read after a lost answer)
 *
 * Every reader is defensive: a malformed row is dropped, an unknown value falls back to the safest
 * one (a target with blockers never reads as movable, a role without `grantable: true` is not
 * grantable), and the four work groups always come back in contract order.
 */
import { http } from '@/core/shared/api/http'
import {
  STAFF_MOVE_CHANGED_PARTS,
  STAFF_WORK_KINDS,
  type MovedOutList,
  type MovedOutUser,
  type MovedUserDetail,
  type StaffMoveBlocker,
  type StaffMoveChangedPart,
  type StaffMoveEligibility,
  type StaffMovePreview,
  type StaffMoveRecord,
  type StaffMoveRequest,
  type StaffMoveResult,
  type StaffMoveRole,
  type StaffMoveTarget,
  type StaffMoveTargetRole,
  type StaffMoveWarning,
  type StaffWorkCandidate,
  type StaffWorkGroup,
  type StaffWorkItem,
  type StaffWorkKind,
} from '../interfaces/staff-move.types'

type Raw = Record<string, unknown>

const isRecord = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: unknown): string | null => (typeof value === 'string' && value.trim().length > 0 ? value : null)
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const intOrNull = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null)
const strings = (value: unknown): string[] => list(value).filter((item): item is string => typeof item === 'string' && item.length > 0)
const compact = <T>(items: (T | null)[]): T[] => items.filter((item): item is T => item !== null)
const oneOf = <T extends string>(allowed: readonly T[], value: unknown): value is T =>
  typeof value === 'string' && (allowed as readonly string[]).includes(value)

/** 422 MOVE_BLOCKED: the person or the destination cannot take the move. */
export class StaffMoveBlockedError extends Error {
  readonly blockers: StaffMoveBlocker[]

  constructor(blockers: StaffMoveBlocker[]) {
    super('MOVE_BLOCKED')
    this.name = 'StaffMoveBlockedError'
    this.blockers = blockers
  }
}

/** Any other failure: HTTP status (null = no answer), server code and the details a refusal carries. */
export class StaffMoveRequestError extends Error {
  readonly status: number | null
  readonly code: string | null
  readonly changed: StaffMoveChangedPart[]
  /** `INVALID_REASSIGNEE` / `ACTIVE_ROUTE_REQUIRES_REASSIGN`: the item it is about. */
  readonly item: { kind: StaffWorkKind; id: string } | null
  readonly roleId: string | null

  constructor(
    status: number | null,
    code: string | null,
    details: { changed?: StaffMoveChangedPart[]; item?: { kind: StaffWorkKind; id: string } | null; roleId?: string | null } = {},
  ) {
    super(code ?? 'STAFF_MOVE_REQUEST_FAILED')
    this.name = 'StaffMoveRequestError'
    this.status = status
    this.code = code
    this.changed = details.changed ?? []
    this.item = details.item ?? null
    this.roleId = details.roleId ?? null
  }
}

function parseBlocker(raw: unknown, otherBranches: Array<{ name: string | null }> = []): StaffMoveBlocker | null {
  if (!isRecord(raw)) return null
  const code = text(raw.code)
  if (!code) return null
  const ref = isRecord(raw.ref) ? raw.ref : {}
  return {
    code,
    message: text(raw.message),
    cashSessionId: text(ref.cashSessionId) ?? text(raw.cashSessionId),
    branchNames: code === 'ACCOUNT_MANAGED_ELSEWHERE' ? compact(otherBranches.map((branch) => branch.name)) : [],
  }
}

function itemOf(data: Raw): { kind: StaffWorkKind; id: string } | null {
  const source = isRecord(data.item) ? data.item : data
  const id = text(source.id)
  return oneOf(STAFF_WORK_KINDS, source.kind) && id ? { kind: source.kind, id } : null
}

/** Maps anything thrown to the typed errors above (422 MOVE_BLOCKED → StaffMoveBlockedError). */
export function staffMoveErrorOf(error: unknown): StaffMoveBlockedError | StaffMoveRequestError {
  if (error instanceof StaffMoveBlockedError || error instanceof StaffMoveRequestError) return error
  const response = isRecord(error) && isRecord(error.response) ? error.response : null
  const status = response ? intOrNull(response.status) : null
  const data = response && isRecord(response.data) ? response.data : null
  const code = data ? (text(data.code) ?? (typeof data.error === 'string' && /^[A-Z][A-Z0-9_]*$/.test(data.error) ? data.error : null)) : null
  if (status === 422 && code === 'MOVE_BLOCKED') {
    return new StaffMoveBlockedError(compact(list(data?.blockers).map((blocker) => parseBlocker(blocker))))
  }
  return new StaffMoveRequestError(status, code, {
    changed: data ? list(data.changed).filter((part): part is StaffMoveChangedPart => oneOf(STAFF_MOVE_CHANGED_PARTS, part)) : [],
    item: data ? itemOf(data) : null,
    roleId: data ? text(data.roleId) : null,
  })
}

function parseRole(raw: unknown): StaffMoveRole | null {
  if (!isRecord(raw)) return null
  const id = text(raw.id)
  return id ? { id, name: text(raw.name) ?? 'Rol' } : null
}

function parseTarget(raw: unknown): StaffMoveTarget | null {
  if (!isRecord(raw)) return null
  const tenantId = text(raw.tenantId)
  if (!tenantId) return null
  const blockers = compact(list(raw.blockers).map((blocker) => parseBlocker(blocker)))
  return {
    tenantId,
    name: text(raw.name),
    canMoveHere: raw.canMoveHere === true && blockers.length === 0,
    isMemberAlready: raw.isMemberAlready === true,
    blockers,
  }
}

function parseEligibility(raw: unknown): StaffMoveEligibility {
  const body = isRecord(raw) ? raw : {}
  const otherBranches = compact(
    list(body.otherBranches).map((entry) => {
      if (!isRecord(entry)) return null
      const tenantId = text(entry.tenantId)
      return tenantId ? { tenantId, name: text(entry.name) } : null
    }),
  )
  const blockers = compact(list(body.blockers).map((blocker) => parseBlocker(blocker, otherBranches)))
  const user = isRecord(body.user) && text(body.user.id) ? { id: text(body.user.id)!, name: text(body.user.name), email: text(body.user.email) } : null
  return {
    canMove: body.canMove === true && blockers.length === 0,
    user,
    originRoles: compact(list(body.originRoles).map(parseRole)),
    otherBranches,
    blockers,
    targets: compact(list(body.targets).map(parseTarget)),
  }
}

function parseTargetRole(raw: unknown): StaffMoveTargetRole | null {
  const role = parseRole(raw)
  if (!role || !isRecord(raw)) return null
  const grantable = raw.grantable === true
  return { ...role, grantable, reason: grantable ? null : (text(raw.reason) ?? null) }
}

function parseItem(raw: unknown): StaffWorkItem | null {
  if (!isRecord(raw)) return null
  const id = text(raw.id)
  if (!id) return null
  return { id, title: text(raw.title) ?? 'Pendiente', subtitle: text(raw.subtitle), updatedAt: text(raw.updatedAt), required: raw.required === true }
}

function parseCandidate(raw: unknown): StaffWorkCandidate | null {
  if (!isRecord(raw)) return null
  const userId = text(raw.userId)
  return userId ? { userId, name: text(raw.name) ?? 'Persona' } : null
}

const DEFAULT_LABELS: Record<StaffWorkKind, string> = {
  DRAFT_SALE: 'Borradores',
  QUOTATION: 'Cotizaciones',
  DELIVERY_ROUTE: 'Rutas de reparto',
  CHATBOT_REQUEST: 'Solicitudes del bot',
}

function parseOpenWork(raw: unknown): StaffWorkGroup[] {
  const groups = list(raw).filter(isRecord)
  return STAFF_WORK_KINDS.map((kind) => {
    const group = groups.find((entry) => entry.kind === kind)
    return {
      kind,
      label: (group && text(group.label)) ?? DEFAULT_LABELS[kind],
      items: group ? compact(list(group.items).map(parseItem)) : [],
      candidates: group ? compact(list(group.candidates).map(parseCandidate)) : [],
    }
  })
}

export function parseStaffMovePreview(raw: unknown): StaffMovePreview {
  const body = isRecord(raw) ? raw : {}
  const token = text(body.token)
  if (!token) throw new StaffMoveRequestError(200, 'MOVE_PREVIEW_MALFORMED')
  return {
    token,
    expiresAt: text(body.expiresAt),
    keepOrigin: body.keepOrigin === true,
    targetRoles: compact(list(body.targetRoles).map(parseTargetRole)),
    currentTargetRoleIds: strings(body.currentTargetRoleIds),
    openWork: parseOpenWork(body.openWork),
    warnings: compact(
      list(body.warnings).map((entry): StaffMoveWarning | null => {
        if (!isRecord(entry)) return null
        const code = text(entry.code)
        return code ? { code, message: text(entry.message) } : null
      }),
    ),
  }
}

function parseResult(raw: unknown): StaffMoveResult {
  const body = isRecord(raw) ? raw : {}
  const toTenantId = text(body.toTenantId)
  if (!toTenantId) throw new StaffMoveRequestError(201, 'MOVE_RESULT_MALFORMED')
  return {
    moveId: text(body.moveId),
    fromTenantId: text(body.fromTenantId),
    toTenantId,
    keepOrigin: body.keepOrigin === true,
    reassigned: intOrNull(body.reassigned) ?? 0,
    kept: intOrNull(body.kept) ?? 0,
    movedAt: text(body.movedAt),
  }
}

/** §3.5 item, exact backend shape: `from`/`to` objects, counts, `movedBy {id, name}`. */
function parseRecord(raw: unknown): StaffMoveRecord | null {
  if (!isRecord(raw)) return null
  const id = text(raw.id)
  if (!id) return null
  const from = isRecord(raw.from) ? raw.from : {}
  const to = isRecord(raw.to) ? raw.to : {}
  return {
    id,
    fromTenantId: text(from.tenantId),
    fromName: text(from.name),
    toTenantId: text(to.tenantId),
    toName: text(to.name),
    keepOrigin: raw.keepOrigin === true,
    fromRoleNames: strings(raw.fromRoleNames),
    toRoleNames: strings(raw.toRoleNames),
    reason: text(raw.reason),
    reassigned: intOrNull(raw.reassigned) ?? 0,
    kept: intOrNull(raw.kept) ?? 0,
    movedAt: text(raw.movedAt),
    movedByName: isRecord(raw.movedBy) ? text(raw.movedBy.name) : null,
  }
}

function parseMovedOut(raw: unknown): MovedOutUser | null {
  if (!isRecord(raw)) return null
  const id = text(raw.id)
  if (!id || !isRecord(raw.movedTo)) return null
  return {
    id,
    moveId: text(raw.moveId),
    name: text(raw.name) ?? 'Usuario',
    email: text(raw.email),
    movedToName: text(raw.movedTo.name),
    movedToTenantId: text(raw.movedTo.tenantId),
    movedAt: text(raw.movedAt),
    movedByName: isRecord(raw.movedBy) ? text(raw.movedBy.name) : null,
    readOnly: raw.readOnly === true,
  }
}

export const staffMoveApi = {
  /** §3.1: without a target, the person's own blockers and every destination with its blockers. */
  async eligibility(userId: string, targetTenantId?: string): Promise<StaffMoveEligibility> {
    const params: Record<string, string> = {}
    if (targetTenantId) params.targetTenantId = targetTenantId
    try {
      const { data } = await http.get<unknown>(`/users/${userId}/move/eligibility`, { params })
      return parseEligibility(data)
    } catch (error) {
      throw staffMoveErrorOf(error)
    }
  },

  /** §3.2: read only. 422 MOVE_BLOCKED → StaffMoveBlockedError. */
  async preview(userId: string, body: { targetTenantId: string; keepOrigin: boolean }): Promise<StaffMovePreview> {
    let data: unknown
    try {
      ;({ data } = await http.post<unknown>(`/users/${userId}/move/preview`, body))
    } catch (error) {
      throw staffMoveErrorOf(error)
    }
    return parseStaffMovePreview(data)
  },

  /** §3.3: ONE request per call; nothing here retries. The caller owns the Idempotency-Key. */
  async move(userId: string, body: StaffMoveRequest, idempotencyKey: string): Promise<StaffMoveResult> {
    let data: unknown
    try {
      ;({ data } = await http.post<unknown>(`/users/${userId}/move`, body, { headers: { 'Idempotency-Key': idempotencyKey } }))
    } catch (error) {
      throw staffMoveErrorOf(error)
    }
    return parseResult(data)
  },

  /**
   * §3.5 «Movidos a otra sucursal». A server that rejects the parameter (400) or ignores it (rows
   * without `movedTo`) is reported as not supported, so the screen can say so instead of failing.
   */
  async movedOut(search = ''): Promise<MovedOutList> {
    // Phase 4: only name and email are searched; the server asks for at least 2 characters.
    const params: Record<string, string | number> = { moved: 'out', page: 1, limit: 50 }
    const term = search.trim()
    if (term.length >= 2) params.search = term
    let data: unknown
    try {
      ;({ data } = await http.get<unknown>('/admin/users', { params }))
    } catch (error) {
      const failure = staffMoveErrorOf(error)
      if (failure instanceof StaffMoveRequestError && failure.status === 400) return { supported: false, rows: [] }
      throw failure
    }
    const rows = list(isRecord(data) ? data.data : data)
    const parsed = rows.map(parseMovedOut)
    if (parsed.some((row) => row === null)) return { supported: false, rows: [] }
    return { supported: true, rows: compact(parsed) }
  },

  /** §3.5: the detail of a moved person, read only. */
  async movedDetail(userId: string): Promise<MovedUserDetail> {
    let data: unknown
    try {
      ;({ data } = await http.get<unknown>(`/admin/users/${userId}`))
    } catch (error) {
      throw staffMoveErrorOf(error)
    }
    const body = isRecord(data) ? data : {}
    const movedTo = isRecord(body.movedTo) ? body.movedTo : {}
    return {
      readOnly: body.readOnly === true,
      movedToName: text(movedTo.name),
      movedAt: text(body.movedAt),
      movedByName: isRecord(body.movedBy) ? text(body.movedBy.name) : null,
    }
  },

  /** §3.5: the moves of this person that touch the current branch, newest first. */
  async moves(userId: string): Promise<StaffMoveRecord[]> {
    let data: unknown
    try {
      ;({ data } = await http.get<unknown>(`/users/${userId}/moves`))
    } catch (error) {
      throw staffMoveErrorOf(error)
    }
    return compact(list(isRecord(data) ? data.items : null).map(parseRecord))
  },
}
