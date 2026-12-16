/**
 * Linked customers across branches — backend handoff 76, phases 1-2.
 *
 *   GET    /customer-links/branches                 §3.1 the user's other branches
 *   GET    /customers/:id/linked                    §3.3 the customer in the other branches + decisions
 *   POST   /customer-links/copies                   §4.1 «Copiar a sucursales…» (and its retries)
 *   POST   /customers/duplicate-check               §5.1 same phone / email in other branches
 *   POST   /customer-links/decisions                §5.2 «Es el mismo» / «Es otro cliente» / «Decidir después»
 *   DELETE /customer-links/decisions/:id            §5.4 «Deshacer» a DISTINCT (or drop a PENDING)
 *   GET    /customers/:id/linked/:tenantId/prefill  §5.3 «Traer sus datos»
 *   POST   /customer-links                          §5.5 link existing customers
 *   DELETE /customers/:id/link                      §5.5 unlink this customer
 *
 * T4 (phases 2-4):
 *   GET    /customer-links/decisions                §5.4 the possible-duplicates inbox (by cursor)
 *   POST   /customer-links/decisions/:id/resolve    §5.4 «Son el mismo» / «Son distintos»
 *   GET    /customer-links/decisions/:id/compare    §5.4 «Comparar» (T3b part A; read only)
 *   POST   /customers/:id/linked/preview            §6   what an edit would change there
 *   POST   /customers/:id/linked/apply              §6   apply it (and «Reintentar» one branch)
 *   GET|PUT /me/preferences/linked-customers        §6   «¿Aplicar también en…?» preference
 *   GET    /customers/:id/link-history              §7.1 «Historial de sucursales» (by cursor)
 *
 * Every reader is defensive: a malformed item is dropped, an unknown enum falls back to the safest
 * value, and with `NONE` access nothing but the customer's name and the branch survives (S5).
 */
import { http } from '@/core/shared/api/http'
import {
  CUSTOMER_HISTORY_OPS,
  CUSTOMER_HISTORY_STATUSES,
  LINKED_CUSTOMER_APPLY_MODES,
  LINKED_CUSTOMER_FIELDS,
  type CustomerApplyRequest,
  type CustomerApplyResult,
  type CustomerApplySkipReason,
  type CustomerFieldPreview,
  type CustomerHistoryEvent,
  type CustomerHistoryPage,
  type CustomerHistorySide,
  type CustomerLinkedPreview,
  type CustomerPreviewBranch,
  type CustomerPreviewSkipReason,
  type CompareSideAddress,
  type CompareSideFields,
  type CompareSidePhone,
  type DecisionCompare,
  type DecisionCompareSide,
  type InboxPage,
  type InboxPair,
  type InboxStatus,
  type LinkedCustomerApplyMode,
  type LinkedCustomersPreference,
  type CustomerCopyItemOutcome,
  type CustomerCopyItemRequest,
  type CustomerCopyResult,
  type CustomerCopySkipReason,
  type CustomerDuplicateCandidate,
  type CustomerDuplicateMatch,
  type CustomerLinkGroupRequest,
  type CustomerLinkResult,
  type CustomerLinkSkipReason,
  type CustomerPairDecision,
  type CustomerPrefill,
  type DecisionRequest,
  type DecisionResult,
  type DuplicateCheckInput,
  type LinkableCustomerBranch,
  type LinkedCustomerAccess,
  type LinkedCustomerBranch,
  type LinkedCustomerField,
  type LinkedCustomers,
  type MatchedBy,
  type PrefillAddress,
  type PrefillField,
  type PrefillPet,
} from '../interfaces/customer-links.types'

type Raw = Record<string, unknown>

const isRecord = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: unknown): string | null => (typeof value === 'string' && value.length > 0 ? value : null)
const textOrNull = (value: unknown): string | null => (typeof value === 'string' ? value : null)
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const numOrNull = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null)

const isField = (key: unknown): key is LinkedCustomerField =>
  typeof key === 'string' && (LINKED_CUSTOMER_FIELDS as readonly string[]).includes(key)

function parseMatchedBy(value: unknown): MatchedBy[] {
  const out: MatchedBy[] = []
  for (const entry of list(value)) {
    if ((entry === 'PHONE' || entry === 'EMAIL') && !out.includes(entry)) out.push(entry)
  }
  return out
}

function parseAccess(value: unknown): LinkedCustomerAccess {
  return value === 'EDIT' || value === 'READ' ? value : 'NONE'
}

function parseBranch(raw: unknown): LinkableCustomerBranch | null {
  if (!isRecord(raw)) return null
  const tenantId = text(raw.tenantId)
  if (!tenantId) return null
  return {
    tenantId,
    name: text(raw.name) ?? 'Sucursal',
    canRead: raw.canRead === true,
    canCreate: raw.canCreate === true,
    canEdit: raw.canEdit === true,
  }
}

function parseLinkedBranch(raw: unknown): LinkedCustomerBranch | null {
  if (!isRecord(raw)) return null
  const tenantId = text(raw.tenantId)
  if (!tenantId) return null
  const access = parseAccess(raw.access)
  const visible = access !== 'NONE'
  const differingFields = visible ? list(raw.differingFields).filter(isField) : []
  const values = visible && isRecord(raw.differingValues) ? raw.differingValues : {}
  const differingValues: Partial<Record<LinkedCustomerField, unknown>> = {}
  for (const key of differingFields) if (key in values) differingValues[key] = values[key]
  return {
    tenantId,
    name: text(raw.name) ?? 'Sucursal',
    access,
    customerId: visible ? text(raw.customerId) : null,
    customerName: text(raw.customerName) ?? 'Cliente',
    archived: visible && typeof raw.archived === 'boolean' ? raw.archived : null,
    differingFields,
    differingValues,
  }
}

function parseDecision(raw: unknown): CustomerPairDecision | null {
  if (!isRecord(raw) || !isRecord(raw.other)) return null
  const id = text(raw.id)
  const tenantId = text(raw.other.tenantId)
  if (!id || !tenantId) return null
  if (raw.status !== 'DISTINCT' && raw.status !== 'PENDING') return null
  return {
    id,
    status: raw.status,
    other: {
      tenantId,
      name: text(raw.other.name) ?? 'Otra sucursal',
      customerId: text(raw.other.customerId),
      customerName: text(raw.other.customerName) ?? 'Cliente',
    },
    matchedBy: parseMatchedBy(raw.matchedBy),
    byName: isRecord(raw.by) ? text(raw.by.name) : null,
    at: text(raw.at),
  }
}

const COPY_SKIP_REASONS: readonly CustomerCopySkipReason[] = [
  'NOT_A_MEMBER',
  'TENANT_INACTIVE',
  'NO_PERMISSION',
  'ALREADY_LINKED',
  'POSSIBLE_DUPLICATE',
  'AMBIGUOUS_DUPLICATE',
  'VALIDATION',
]

function parseCandidate(raw: unknown): CustomerDuplicateCandidate | null {
  if (!isRecord(raw)) return null
  const customerName = text(raw.customerName)
  if (!customerName) return null
  return { customerId: text(raw.customerId), customerName, matchedBy: parseMatchedBy(raw.matchedBy) }
}

function parseCopyResult(raw: unknown): CustomerCopyResult | null {
  if (!isRecord(raw)) return null
  const tenantId = text(raw.tenantId)
  if (!tenantId) return null
  if (raw.status === 'CREATED' || raw.status === 'LINKED') {
    return { tenantId, status: raw.status, customerId: text(raw.customerId) }
  }
  if (raw.status === 'SKIPPED') {
    return {
      tenantId,
      status: 'SKIPPED',
      // An unknown reason still skips that branch: shown as «no se pudo validar».
      reason: COPY_SKIP_REASONS.find((known) => known === raw.reason) ?? 'VALIDATION',
      customerId: text(raw.customerId),
      candidates: list(raw.candidates)
        .map(parseCandidate)
        .filter((candidate): candidate is CustomerDuplicateCandidate => candidate !== null),
      code: text(raw.code),
      message: text(raw.message),
    }
  }
  // FAILED, or a status this client does not know: nothing was created there; it may be retried.
  return { tenantId, status: 'FAILED' }
}

function parseCopyItem(raw: unknown): CustomerCopyItemOutcome | null {
  if (!isRecord(raw)) return null
  const sourceCustomerId = text(raw.sourceCustomerId)
  if (!sourceCustomerId) return null
  return {
    sourceCustomerId,
    groupId: text(raw.groupId),
    error: text(raw.error),
    results: list(raw.results)
      .map(parseCopyResult)
      .filter((result): result is CustomerCopyResult => result !== null),
  }
}

function parseMatch(raw: unknown): CustomerDuplicateMatch | null {
  if (!isRecord(raw)) return null
  const tenantId = text(raw.tenantId)
  const matchedBy = parseMatchedBy(raw.matchedBy)
  if (!tenantId || matchedBy.length === 0) return null
  const access = parseAccess(raw.access)
  return {
    tenantId,
    branchName: text(raw.branchName) ?? 'Otra sucursal',
    customerId: access === 'NONE' ? null : text(raw.customerId),
    customerName: text(raw.customerName) ?? 'Cliente',
    matchedBy,
    access,
    decision: raw.decision === 'PENDING' ? 'PENDING' : null,
    matchToken: text(raw.matchToken),
    // T4: optional while the backend rolls it out; only an explicit `false` disables «Es el mismo».
    linkable: raw.linkable !== false,
    linkReason: raw.linkable === false ? 'GROUP_CONFLICT' : null,
  }
}

function parsePrefillField(raw: unknown): PrefillField | null {
  if (!isRecord(raw)) return null
  if (raw.redacted === true) return { kind: 'redacted' }
  if (!('value' in raw)) return null
  return { kind: 'value', value: raw.value }
}

function parsePrefillAddress(raw: unknown): PrefillAddress | null {
  if (!isRecord(raw)) return null
  const id = text(raw.id)
  const street = text(raw.street)
  if (!id || !street) return null
  return {
    id,
    street,
    exteriorNumber: textOrNull(raw.exteriorNumber),
    interiorNumber: textOrNull(raw.interiorNumber),
    zipCode: textOrNull(raw.zipCode),
    neighborhood: textOrNull(raw.neighborhood),
    municipality: textOrNull(raw.municipality),
    city: textOrNull(raw.city),
    state: textOrNull(raw.state),
    visualReferences: textOrNull(raw.visualReferences),
    carrierPhone: textOrNull(raw.carrierPhone),
    label: textOrNull(raw.label),
    latitude: numOrNull(raw.latitude),
    longitude: numOrNull(raw.longitude),
  }
}

const PET_SIZES = ['SMALL', 'MEDIUM', 'LARGE', 'GIANT'] as const
const PET_PRECISIONS = ['EXACT', 'MONTH', 'YEAR'] as const

function parsePrefillPet(raw: unknown): PrefillPet | null {
  if (!isRecord(raw)) return null
  const id = text(raw.id)
  const name = text(raw.name)
  if (!id || !name) return null
  return {
    id,
    name,
    species: raw.species === 'DOG' || raw.species === 'CAT' ? raw.species : 'OTHER',
    speciesOther: textOrNull(raw.speciesOther),
    breed: textOrNull(raw.breed),
    size: PET_SIZES.find((size) => size === raw.size) ?? null,
    birthDate: text(raw.birthDate),
    birthDatePrecision: PET_PRECISIONS.find((precision) => precision === raw.birthDatePrecision) ?? null,
    allergies: textOrNull(raw.allergies),
    notes: textOrNull(raw.notes),
  }
}

const LINK_SKIP_REASONS: readonly CustomerLinkSkipReason[] = [
  'NOT_A_MEMBER',
  'TENANT_INACTIVE',
  'NO_PERMISSION',
  'NOT_FOUND',
  'BRANCH_TWICE',
  'TOO_FEW_MEMBERS',
  'SESSION_BRANCH_REQUIRED',
  'GROUP_CONFLICT',
  'ALREADY_LINKED',
]

function parseLinkResult(raw: unknown): CustomerLinkResult {
  if (!isRecord(raw)) return { status: 'FAILED' }
  if (raw.status === 'LINKED' || raw.status === 'WOULD_LINK') {
    return { status: raw.status, groupId: text(raw.groupId), merged: raw.merged === true }
  }
  if (raw.status === 'SKIPPED') {
    // An unknown reason still reports the group as not linked: read as the least privilege.
    return { status: 'SKIPPED', reason: LINK_SKIP_REASONS.find((known) => known === raw.reason) ?? 'NO_PERMISSION', groupId: text(raw.groupId) }
  }
  return { status: 'FAILED' }
}

/** Digits only («+52» → «52», «55 1234-5678» → «5512345678»). */
const digits = (value: string | null | undefined) => (value ?? '').replace(/\D/g, '')

/** The §5.1 body: what cannot be matched is not sent (a phone needs its country code). */
export function duplicateCheckBody(input: DuplicateCheckInput): Record<string, string> {
  const body: Record<string, string> = {}
  const code = digits(input.phoneCountryCode)
  const phone = digits(input.phone)
  if (code && phone) {
    body.phoneCountryCode = code
    body.phone = phone
  }
  const email = input.email?.trim()
  if (email) body.email = email
  if (input.customerId) body.customerId = input.customerId
  return body
}

/** `code` of an API error body, or null. */
export function linkErrorCode(error: unknown): string | null {
  const data = (error as { response?: { data?: unknown } } | null)?.response?.data
  return isRecord(data) ? text(data.code) : null
}

function errorStatus(error: unknown): number | null {
  const status = (error as { response?: { status?: unknown } } | null)?.response?.status
  return typeof status === 'number' ? status : null
}

const DECISION_ERRORS: Record<string, string> = {
  CUSTOMER_NOT_FOUND: 'Ese cliente ya no existe en una de las dos sucursales.',
  NOT_A_MEMBER: 'Ya no perteneces a esa sucursal.',
  TENANT_INACTIVE: 'Esa sucursal está inactiva.',
  NO_PERMISSION: 'Te falta el permiso «Editar clientes» en esta sucursal.',
  LINKED_CONCURRENT_UPDATE: 'Otra persona estaba cambiando estos clientes al mismo tiempo. No se guardó nada.',
  ALREADY_LINKED: 'Ya estaban vinculados.',
  GROUP_CONFLICT: 'No se pudo vincular: quedarían dos clientes de la misma sucursal juntos.',
  CUSTOMERS_DO_NOT_MATCH: 'Ya no comparten teléfono ni correo, así que no hay nada que decidir.',
  INVALID_ARGUMENT: 'La respuesta no es válida. Revisa de nuevo las coincidencias.',
  MATCH_TOKEN_EXPIRED: 'La revisión venció. Vuelve a revisar las coincidencias.',
}

/** §5.2 errors in words; never the server message. */
export function decisionErrorMessage(error: unknown): string {
  const code = linkErrorCode(error)
  if (code && DECISION_ERRORS[code]) return DECISION_ERRORS[code]
  if (errorStatus(error) === 403) return DECISION_ERRORS.NO_PERMISSION!
  return 'No se pudo guardar la respuesta. Reintenta en un momento.'
}

/** HTTP status of an API error, or null (exported for the T4 flows). */
export const linkErrorStatus = errorStatus

const INBOX_ERRORS: Record<string, string> = {
  ...DECISION_ERRORS,
  DECISION_NOT_FOUND: 'Este par ya no está en la bandeja: otra persona ya lo resolvió o lo deshizo.',
  CUSTOMER_NOT_FOUND: 'Uno de los dos clientes ya no existe.',
}

/** §5.4 errors (resolve, undo) in words; never the server message. */
export function inboxErrorMessage(error: unknown): string {
  const code = linkErrorCode(error)
  if (code && INBOX_ERRORS[code]) return INBOX_ERRORS[code]
  const status = errorStatus(error)
  if (status === 403) return INBOX_ERRORS.NO_PERMISSION!
  if (status === 404) return INBOX_ERRORS.DECISION_NOT_FOUND!
  if (status === 409) return 'Uno de los dos clientes cambió al mismo tiempo. No se guardó nada.'
  return 'No se pudo guardar. Reintenta en un momento.'
}

// ── T4 readers ───────────────────────────────────────────────────────────────

/** §5.4 / §7.1: `limit` 1–50; the screens always ask the most. */
export const CUSTOMER_LINK_PAGE_SIZE = 50

const strings = (value: unknown): string[] => list(value).filter((item): item is string => typeof item === 'string' && item.length > 0)

function parseInboxPair(raw: unknown, status: InboxStatus): InboxPair | null {
  if (!isRecord(raw) || !isRecord(raw.customer) || !isRecord(raw.other)) return null
  const id = text(raw.id)
  const customerId = text(raw.customer.customerId)
  const tenantId = text(raw.other.tenantId)
  const matchedBy = parseMatchedBy(raw.matchedBy)
  if (!id || !customerId || !tenantId || matchedBy.length === 0) return null
  return {
    id,
    status: raw.status === 'DISTINCT' || raw.status === 'PENDING' ? raw.status : status,
    matchedBy,
    customer: { customerId, customerName: text(raw.customer.customerName) ?? 'Cliente' },
    other: {
      tenantId,
      name: text(raw.other.name) ?? 'Otra sucursal',
      customerId: text(raw.other.customerId),
      customerName: text(raw.other.customerName) ?? 'Cliente',
    },
    byName: isRecord(raw.by) ? text(raw.by.name) : null,
    at: text(raw.at),
  }
}

function parseComparePhone(raw: unknown): CompareSidePhone | null {
  if (!isRecord(raw)) return null
  if (raw.redacted === true) return { kind: 'redacted' }
  const phone = text(raw.phone)
  return phone ? { kind: 'value', phoneCountryCode: text(raw.phoneCountryCode), phone } : null
}

function parseCompareAddress(raw: unknown): CompareSideAddress | null {
  if (!isRecord(raw)) return null
  return {
    street: text(raw.street),
    exteriorNumber: text(raw.exteriorNumber),
    neighborhood: text(raw.neighborhood),
    city: text(raw.city),
    state: text(raw.state),
    zipCode: text(raw.zipCode),
  }
}

/** §5.4: only the documented fields survive (never money, even if a future server sent some). */
function parseCompareFields(raw: unknown): CompareSideFields {
  const fields = isRecord(raw) ? raw : {}
  const pets = numOrNull(fields.petsCount)
  return {
    phone: parseComparePhone(fields.phone),
    email: text(fields.email),
    rfc: text(fields.rfc),
    firstAddress: parseCompareAddress(fields.firstAddress),
    petsCount: pets !== null && Number.isInteger(pets) && pets >= 0 ? pets : null,
    createdAt: text(fields.createdAt),
    lastPurchaseAt: text(fields.lastPurchaseAt),
  }
}

function parseCompareSide(raw: unknown): DecisionCompareSide | null {
  if (!isRecord(raw)) return null
  const tenantId = text(raw.tenantId)
  if (!tenantId) return null
  const base = { tenantId, branchName: text(raw.branchName) ?? 'Otra sucursal', customerName: text(raw.customerName) ?? 'Cliente' }
  // S5: anything but READ is name and branch only (no id, no fields), whatever else came.
  if (raw.access !== 'READ') return { ...base, access: 'NONE', customerId: null, fields: null }
  return { ...base, access: 'READ', customerId: text(raw.customerId), fields: parseCompareFields(raw.fields) }
}

function parseFieldPreview(raw: unknown): CustomerFieldPreview | null {
  if (!isRecord(raw)) return null
  if (raw.redacted === true) return { kind: 'redacted' }
  if (!('value' in raw)) return null
  return { kind: 'value', value: raw.value, sameAsSource: typeof raw.sameAsSource === 'boolean' ? raw.sameAsSource : null }
}

function parseFieldPreviews(raw: unknown): Record<string, CustomerFieldPreview> {
  const out: Record<string, CustomerFieldPreview> = {}
  if (!isRecord(raw)) return out
  for (const [key, value] of Object.entries(raw)) {
    const parsed = parseFieldPreview(value)
    if (parsed) out[key] = parsed
  }
  return out
}

const PREVIEW_SKIPS: readonly CustomerPreviewSkipReason[] = ['NOT_A_MEMBER', 'TENANT_INACTIVE', 'NO_PERMISSION', 'CUSTOMER_MOVED']

function parsePreviewBranch(raw: unknown): CustomerPreviewBranch | null {
  if (!isRecord(raw)) return null
  const tenantId = text(raw.tenantId)
  if (!tenantId) return null
  const access = parseAccess(raw.access)
  const visible = access !== 'NONE'
  return {
    tenantId,
    name: text(raw.name) ?? 'Sucursal',
    access,
    customerId: visible ? text(raw.customerId) : null,
    customerName: text(raw.customerName) ?? 'Cliente',
    token: visible ? text(raw.token) : null,
    // An unknown reason still means «apply would skip it there».
    skipReason: raw.skipReason == null ? null : (PREVIEW_SKIPS.find((known) => known === raw.skipReason) ?? 'NO_PERMISSION'),
    fields: visible ? parseFieldPreviews(raw.fields) : {},
  }
}

const APPLY_SKIPS: readonly CustomerApplySkipReason[] = ['NOT_A_MEMBER', 'TENANT_INACTIVE', 'NOT_LINKED', 'NO_PERMISSION', 'CONFLICT', 'VALIDATION', 'CUSTOMER_MOVED']

function parseApplyResult(raw: unknown): CustomerApplyResult | null {
  if (!isRecord(raw)) return null
  const tenantId = text(raw.tenantId)
  if (!tenantId) return null
  if (raw.status === 'APPLIED') {
    return {
      tenantId,
      status: 'APPLIED',
      applied: strings(raw.applied),
      excluded: strings(raw.excluded),
      warnings: list(raw.warnings).includes('POSSIBLE_DUPLICATE_THERE') ? ['POSSIBLE_DUPLICATE_THERE'] : [],
    }
  }
  if (raw.status === 'UNCHANGED') return { tenantId, status: 'UNCHANGED' }
  if (raw.status === 'SKIPPED') {
    return {
      tenantId,
      status: 'SKIPPED',
      reason: APPLY_SKIPS.find((known) => known === raw.reason) ?? 'VALIDATION',
      code: text(raw.code),
      fields: isRecord(raw.fields) ? parseFieldPreviews(raw.fields) : null,
    }
  }
  // FAILED, or a status this client does not know: nothing changed there and it may be retried.
  return { tenantId, status: 'FAILED' }
}

/** §6.1 «Nunca»: money keys are never sent (400 LINKED_MONEY_NOT_PROPAGATED, S6). */
const MONEY_KEY = /^(credit|storeCredit|isTrusted$|sales?(:|$))/
export const isLinkedMoneyKey = (key: string) => MONEY_KEY.test(key)
const withoutMoney = (keys: readonly string[]) => keys.filter((key) => !isLinkedMoneyKey(key))

const parseApplyMode = (value: unknown): LinkedCustomerApplyMode =>
  LINKED_CUSTOMER_APPLY_MODES.find((mode) => mode === value) ?? 'ASK'

function parseHistorySide(raw: unknown): CustomerHistorySide | null {
  if (!isRecord(raw)) return null
  const tenantId = text(raw.tenantId)
  if (!tenantId) return null
  return { tenantId, name: text(raw.name) ?? 'Sucursal', customerId: text(raw.customerId), customerName: text(raw.customerName) }
}

function parseHistoryEvent(raw: unknown): CustomerHistoryEvent | null {
  if (!isRecord(raw)) return null
  const id = text(raw.id)
  const at = text(raw.at)
  const source = parseHistorySide(raw.source)
  if (!id || !at || !source) return null
  const keys = isRecord(raw.keys) ? raw.keys : {}
  return {
    id,
    at,
    // An operation or status this client does not know yet is still an event: shown generically.
    op: CUSTOMER_HISTORY_OPS.find((known) => known === raw.op) ?? 'UNKNOWN',
    status: CUSTOMER_HISTORY_STATUSES.find((known) => known === raw.status) ?? 'UNKNOWN',
    reason: text(raw.reason),
    code: text(raw.code),
    byName: isRecord(raw.by) ? text(raw.by.name) : null,
    source,
    target: parseHistorySide(raw.target),
    keys: { applied: strings(keys.applied), excluded: strings(keys.excluded) },
    warnings: list(raw.warnings).includes('POSSIBLE_DUPLICATE_THERE') ? ['POSSIBLE_DUPLICATE_THERE'] : [],
  }
}

export const customerLinksApi = {
  /** §3.1: the other active branches of the user (never the current one). */
  async listBranches(): Promise<LinkableCustomerBranch[]> {
    const { data } = await http.get<unknown>('/customer-links/branches')
    return list(isRecord(data) ? data.items : null)
      .map(parseBranch)
      .filter((branch): branch is LinkableCustomerBranch => branch !== null)
  },

  /** §3.3: without a real group `groupId: null, branches: []`; `decisions` come anyway. */
  async getLinked(customerId: string): Promise<LinkedCustomers> {
    const { data } = await http.get<unknown>(`/customers/${customerId}/linked`)
    if (!isRecord(data)) return { groupId: null, branches: [], decisions: [] }
    return {
      groupId: text(data.groupId),
      branches: list(data.branches)
        .map(parseLinkedBranch)
        .filter((branch): branch is LinkedCustomerBranch => branch !== null),
      decisions: list(data.decisions)
        .map(parseDecision)
        .filter((decision): decision is CustomerPairDecision => decision !== null),
    }
  },

  /** §4.1: 200 even when nothing is created; idempotent per branch (ALREADY_LINKED). */
  async copy(items: CustomerCopyItemRequest[]): Promise<CustomerCopyItemOutcome[]> {
    const { data } = await http.post<unknown>('/customer-links/copies', { items })
    return list(isRecord(data) ? data.items : null)
      .map(parseCopyItem)
      .filter((item): item is CustomerCopyItemOutcome => item !== null)
  },

  /** §5.1: read only, at most 20 matches, other branches only. */
  async duplicateCheck(input: DuplicateCheckInput): Promise<CustomerDuplicateMatch[]> {
    const { data } = await http.post<unknown>('/customers/duplicate-check', duplicateCheckBody(input))
    return list(isRecord(data) ? data.matches : null)
      .map(parseMatch)
      .filter((match): match is CustomerDuplicateMatch => match !== null)
  },

  /** §5.2: the customer here must exist (create it first). */
  async decide(body: DecisionRequest): Promise<DecisionResult> {
    const { data } = await http.post<unknown>('/customer-links/decisions', body)
    const raw = isRecord(data) ? data : {}
    const status = raw.status === 'LINKED' || raw.status === 'DISTINCT' || raw.status === 'PENDING' ? raw.status : body.answer === 'SAME' ? 'LINKED' : body.answer === 'DISTINCT' ? 'DISTINCT' : 'PENDING'
    return { status, groupId: text(raw.groupId), decisionId: text(raw.decisionId) }
  },

  /** §5.4: 204; undoes a DISTINCT (the pair may be asked again) or drops a PENDING. */
  async undoDecision(decisionId: string): Promise<void> {
    await http.delete(`/customer-links/decisions/${decisionId}`)
  },

  /** §5.3: only with `read:Customer` there (403 otherwise); writes nothing. */
  async prefill(customerId: string, tenantId: string): Promise<CustomerPrefill> {
    const { data } = await http.get<unknown>(`/customers/${customerId}/linked/${tenantId}/prefill`)
    const body = isRecord(data) ? data : {}
    const fields: CustomerPrefill['fields'] = {}
    if (isRecord(body.fields)) {
      for (const [key, value] of Object.entries(body.fields)) {
        if (!isField(key)) continue
        const parsed = parsePrefillField(value)
        if (parsed) fields[key] = parsed
      }
    }
    return {
      fields,
      addresses: list(body.addresses)
        .map(parsePrefillAddress)
        .filter((address): address is PrefillAddress => address !== null),
      pets: list(body.pets)
        .map(parsePrefillPet)
        .filter((pet): pet is PrefillPet => pet !== null),
    }
  },

  /** §5.5: one result per group, in order; 200 even when nothing links. */
  async link(groups: readonly CustomerLinkGroupRequest[], options: { dryRun: boolean }): Promise<CustomerLinkResult[]> {
    const { data } = await http.post<unknown>('/customer-links', { dryRun: options.dryRun, groups })
    return list(isRecord(data) ? data.results : null).map(parseLinkResult)
  },

  /** §5.5: 204; 404 CUSTOMER_NOT_LINKED when it has no group. Deletes nothing. */
  async unlink(customerId: string): Promise<void> {
    await http.delete(`/customers/${customerId}/link`)
  },

  /** §5.4: pairs of this branch, newest first, ≤50 per page. */
  async listDecisions(query: { status: InboxStatus; cursor?: string | null }): Promise<InboxPage> {
    const params: Record<string, string | number> = { status: query.status, limit: CUSTOMER_LINK_PAGE_SIZE }
    if (query.cursor) params.cursor = query.cursor
    const { data } = await http.get<unknown>('/customer-links/decisions', { params })
    const body = isRecord(data) ? data : {}
    return {
      items: list(body.items)
        .map((item) => parseInboxPair(item, query.status))
        .filter((item): item is InboxPair => item !== null),
      nextCursor: text(body.nextCursor),
    }
  },

  /** §5.4: both customers of a pair, this branch first; read only (`Cache-Control: no-store`). */
  async compareDecision(decisionId: string): Promise<DecisionCompare> {
    const { data } = await http.get<unknown>(`/customer-links/decisions/${decisionId}/compare`)
    const body = isRecord(data) ? data : {}
    const sides = list(body.sides).map(parseCompareSide)
    const [here, other] = sides
    if (sides.length !== 2 || !here || !other) throw new Error('COMPARE_MALFORMED')
    return {
      decisionId: text(body.decisionId) ?? decisionId,
      status: body.status === 'DISTINCT' ? 'DISTINCT' : 'PENDING',
      matchedBy: parseMatchedBy(body.matchedBy),
      sides: [here, other],
    }
  },

  /** §5.4: «Son el mismo» (links) / «Son distintos» (never asked again). */
  async resolveDecision(decisionId: string, answer: 'SAME' | 'DISTINCT'): Promise<DecisionResult> {
    const { data } = await http.post<unknown>(`/customer-links/decisions/${decisionId}/resolve`, { answer })
    const raw = isRecord(data) ? data : {}
    const status = raw.status === 'LINKED' || raw.status === 'DISTINCT' || raw.status === 'PENDING' ? raw.status : answer === 'SAME' ? 'LINKED' : 'DISTINCT'
    return { status, groupId: text(raw.groupId), decisionId: text(raw.decisionId) }
  },

  /** §6: read only; without a real group `groupId: null, branches: []`. Money keys never leave. */
  async preview(customerId: string, changes: readonly string[]): Promise<CustomerLinkedPreview> {
    const { data } = await http.post<unknown>(`/customers/${customerId}/linked/preview`, { changes: withoutMoney(changes) })
    const body = isRecord(data) ? data : {}
    const source = isRecord(body.source) ? body.source : {}
    return {
      groupId: text(body.groupId),
      source: { values: isRecord(source.values) ? { ...source.values } : {}, redacted: strings(source.redacted) },
      branches: list(body.branches)
        .map(parsePreviewBranch)
        .filter((branch): branch is CustomerPreviewBranch => branch !== null),
    }
  },

  /** §6: 200 even when no branch applies; one result per target, all or nothing per branch. */
  async apply(customerId: string, body: CustomerApplyRequest): Promise<CustomerApplyResult[]> {
    const changes = withoutMoney(body.changes)
    const targets = body.targets.map((target) =>
      target.excludeChanges ? { ...target, excludeChanges: target.excludeChanges.filter((key) => changes.includes(key)) } : target,
    )
    const { data } = await http.post<unknown>(`/customers/${customerId}/linked/apply`, { changes, targets })
    return list(isRecord(data) ? data.results : null)
      .map(parseApplyResult)
      .filter((result): result is CustomerApplyResult => result !== null)
  },

  /** §6: an unknown stored value reads as ASK. */
  async getPreference(): Promise<LinkedCustomersPreference> {
    const { data } = await http.get<unknown>('/me/preferences/linked-customers')
    return { applyMode: parseApplyMode(isRecord(data) ? data.applyMode : null) }
  },

  async setPreference(applyMode: LinkedCustomerApplyMode): Promise<LinkedCustomersPreference> {
    const { data } = await http.put<unknown>('/me/preferences/linked-customers', { applyMode })
    return { applyMode: isRecord(data) ? parseApplyMode(data.applyMode) : applyMode }
  },

  /** §7.1: newest first, ≤50 per page; keep asking while `nextCursor` is set. */
  async linkHistory(customerId: string, cursor?: string | null): Promise<CustomerHistoryPage> {
    const params: Record<string, string | number> = { limit: CUSTOMER_LINK_PAGE_SIZE }
    if (cursor) params.cursor = cursor
    const { data } = await http.get<unknown>(`/customers/${customerId}/link-history`, { params })
    const body = isRecord(data) ? data : {}
    return {
      items: list(body.items)
        .map(parseHistoryEvent)
        .filter((item): item is CustomerHistoryEvent => item !== null),
      nextCursor: text(body.nextCursor),
    }
  },
}
