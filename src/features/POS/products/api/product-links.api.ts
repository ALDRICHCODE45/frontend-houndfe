/**
 * Linked products across branches — backend handoff 75, phase 1.
 *
 *   GET  /product-links/branches              §3.1 branches offered for «También crear en»
 *   POST /product-links/copies                §4.2 «Copiar a» and the retry of one branch
 *   GET  /products/:id/linked                 §3.3 the product in the other branches
 *   GET  /me/preferences/linked-products      §7   «¿Aplicar también en…?» preference
 *   PUT  /me/preferences/linked-products
 *   POST /products/:id/linked/preview         §5.2 phase 2: what an edit would change there
 *   POST /products/:id/linked/apply           §5.3 phase 2: apply it (and «Reintentar» one branch)
 *   GET  /product-links/suggestions           §6.1 phase 3: grouped suggestions with reasons
 *   POST /product-links                       §6.2 link existing (dryRun first), ≤200 groups
 *   PUT  /products/:id/linked/variants        §6.3 pair / unpair variants by hand
 *   DELETE /products/:id/link                 §6.4 unlink this product from the others
 *   POST|GET|DELETE /product-links/dismissals §6.5 «No son el mismo»
 *   GET  /products/:id/link-history           §8.1 phase 4: link history of a product, by cursor
 *
 * `alsoCreateIn` travels on POST /products (`productApi.create`), whose `linkedCopies` is parsed
 * here (`parseLinkedCopiesOutcome`). Every reader is defensive: a malformed item is dropped, an
 * unknown enum falls back to the safest value, ids the user may not see stay `null`.
 */
import { http } from '@/core/shared/api/http'
import {
  LINKED_APPLY_MODES,
  type LinkableBranch,
  type LinkedApplyMode,
  type LinkedApplyRequest,
  type LinkedApplyResult,
  type LinkedApplySkipReason,
  type LinkedApplyWarning,
  type LinkedBranchAccess,
  type LinkedBranchProduct,
  type LinkedBranchStock,
  type LinkedCopiesOutcome,
  type LinkedCopyItemOutcome,
  type LinkedCopyItemRequest,
  type LinkedCopyResult,
  type LinkedCopySkipReason,
  type LinkedFieldPreview,
  type LinkedPreview,
  type LinkedPreviewBranch,
  type LinkedProducts,
  type LinkedProductsPreference,
  type LinkedVariantStock,
  type DismissalPair,
  type DismissalResult,
  type DismissalSkipReason,
  type LinkConfidence,
  type LinkGroupRequest,
  type LinkGroupResult,
  type LinkMatchReason,
  type LinkSkipReason,
  type LinkSuggestion,
  type LinkSuggestionCandidate,
  type LinkSuggestionDismissal,
  type LinkSuggestionsPage,
  type LinkSuggestionsQuery,
  type LinkVariantMatch,
  type LinkVariantMatches,
  type LinkVariantRef,
  type LinkedVariantMap,
  LINK_HISTORY_OPS,
  LINK_HISTORY_STATUSES,
  type LinkHistoryEvent,
  type LinkHistoryPage,
  type LinkHistorySide,
  type LinkedVariantMapItem,
  type ProductDismissal,
  type VariantMatchedBy,
  type VariantPairLink,
} from '../interfaces/product-links.types'

type Raw = Record<string, unknown>

const isRecord = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: unknown): string | null => (typeof value === 'string' && value.length > 0 ? value : null)
const num = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0)
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

const SKIP_REASONS: readonly LinkedCopySkipReason[] = [
  'NOT_A_MEMBER',
  'NO_PERMISSION',
  'TENANT_INACTIVE',
  'ALREADY_LINKED',
  'SKU_TAKEN',
  'BARCODE_TAKEN',
  'VALIDATION',
]

function parseBranch(raw: unknown): LinkableBranch | null {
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

function parseCopyResult(raw: unknown): LinkedCopyResult | null {
  if (!isRecord(raw)) return null
  const tenantId = text(raw.tenantId)
  if (!tenantId) return null
  if (raw.status === 'CREATED') {
    return {
      tenantId,
      status: 'CREATED',
      productId: text(raw.productId),
      warnings: list(raw.warnings).includes('IMAGES_NOT_COPIED') ? ['IMAGES_NOT_COPIED'] : [],
    }
  }
  if (raw.status === 'SKIPPED') {
    const reason = SKIP_REASONS.find((known) => known === raw.reason) ?? 'VALIDATION'
    return {
      tenantId,
      status: 'SKIPPED',
      reason,
      productId: text(raw.productId),
      conflictProductId: text(raw.conflictProductId),
      code: text(raw.code),
      message: text(raw.message),
    }
  }
  // FAILED, or any status this client does not know: the branch was not created and may be retried.
  return { tenantId, status: 'FAILED', reason: 'UNEXPECTED' }
}

/** `linkedCopies` of POST /products (§4.1); `null` when the response has none. */
export function parseLinkedCopiesOutcome(raw: unknown): LinkedCopiesOutcome | null {
  if (!isRecord(raw)) return null
  return {
    groupId: text(raw.groupId),
    results: list(raw.results)
      .map(parseCopyResult)
      .filter((result): result is LinkedCopyResult => result !== null),
  }
}

function parseCopyItem(raw: unknown): LinkedCopyItemOutcome | null {
  if (!isRecord(raw)) return null
  const sourceProductId = text(raw.sourceProductId)
  if (!sourceProductId) return null
  const outcome = parseLinkedCopiesOutcome(raw) ?? { groupId: null, results: [] }
  return { sourceProductId, groupId: outcome.groupId, error: text(raw.error), results: outcome.results }
}

function parseAccess(value: unknown): LinkedBranchAccess {
  return value === 'EDIT' || value === 'READ' ? value : 'NONE'
}

function parseVariantStock(raw: unknown): LinkedVariantStock | null {
  if (!isRecord(raw)) return null
  const variantId = text(raw.variantId)
  if (!variantId) return null
  return {
    variantLinkKey: text(raw.variantLinkKey),
    variantId,
    name: text(raw.name),
    sku: text(raw.sku),
    barcode: text(raw.barcode),
    stockOnHand: num(raw.stockOnHand),
    availableToSell: num(raw.availableToSell),
    stockOnHandDisplay: text(raw.stockOnHandDisplay) ?? String(num(raw.stockOnHand)),
    availableToSellDisplay: text(raw.availableToSellDisplay) ?? String(num(raw.availableToSell)),
  }
}

function parseStock(raw: unknown): LinkedBranchStock | null {
  if (!isRecord(raw)) return null
  return {
    stockOnHand: num(raw.stockOnHand),
    availableToSell: num(raw.availableToSell),
    stockOnHandDisplay: text(raw.stockOnHandDisplay) ?? String(num(raw.stockOnHand)),
    availableToSellDisplay: text(raw.availableToSellDisplay) ?? String(num(raw.availableToSell)),
    displayUnit: raw.displayUnit === 'kg' || raw.displayUnit === 'l' ? raw.displayUnit : null,
    variants: list(raw.variants)
      .map(parseVariantStock)
      .filter((variant): variant is LinkedVariantStock => variant !== null),
  }
}

function parseLinkedBranch(raw: unknown): LinkedBranchProduct | null {
  if (!isRecord(raw)) return null
  const tenantId = text(raw.tenantId)
  if (!tenantId) return null
  const access = parseAccess(raw.access)
  const visible = access !== 'NONE'
  return {
    tenantId,
    name: text(raw.name) ?? 'Sucursal',
    access,
    productId: visible ? text(raw.productId) : null,
    productName: visible ? text(raw.productName) : null,
    archived: visible && typeof raw.archived === 'boolean' ? raw.archived : null,
    stock: visible ? parseStock(raw.stock) : null,
    differingFields: visible ? list(raw.differingFields).filter((key): key is string => typeof key === 'string') : [],
    differingValues: visible && isRecord(raw.differingValues) ? { ...raw.differingValues } : {},
  }
}

const APPLY_SKIP_REASONS: readonly LinkedApplySkipReason[] = [
  'NOT_A_MEMBER',
  'NO_PERMISSION',
  'TENANT_INACTIVE',
  'NOT_LINKED',
  'CONFLICT',
  'VARIANT_NOT_LINKED',
  'SKU_TAKEN',
  'BARCODE_TAKEN',
  'VALIDATION',
]
const APPLY_WARNINGS: readonly LinkedApplyWarning[] = ['COST_NOT_COPIED', 'IMAGES_NOT_COPIED']

/** `{ value, sameAsSource }`, `{ missing: true }` or `{ redacted: true }`; anything else is dropped. */
function parseFieldPreview(raw: unknown): LinkedFieldPreview | null {
  if (!isRecord(raw)) return null
  if (raw.redacted === true) return { kind: 'redacted' }
  if (raw.missing === true) return { kind: 'missing' }
  if (!('value' in raw)) return null
  return { kind: 'value', value: raw.value, sameAsSource: typeof raw.sameAsSource === 'boolean' ? raw.sameAsSource : null }
}

function parseFields(raw: unknown): Record<string, LinkedFieldPreview> {
  const fields: Record<string, LinkedFieldPreview> = {}
  if (!isRecord(raw)) return fields
  for (const [key, value] of Object.entries(raw)) {
    const parsed = parseFieldPreview(value)
    if (parsed) fields[key] = parsed
  }
  return fields
}

function parseSkipReason(value: unknown): LinkedApplySkipReason | null {
  if (value == null) return null
  // An unknown reason still skips that branch: read it as the least privilege.
  return APPLY_SKIP_REASONS.find((known) => known === value) ?? 'NO_PERMISSION'
}

function parsePreviewBranch(raw: unknown): LinkedPreviewBranch | null {
  if (!isRecord(raw)) return null
  const tenantId = text(raw.tenantId)
  if (!tenantId) return null
  const access = parseAccess(raw.access)
  return {
    tenantId,
    name: text(raw.name) ?? 'Sucursal',
    productId: text(raw.productId),
    access,
    token: text(raw.token),
    skipReason: parseSkipReason(raw.skipReason),
    fields: access === 'NONE' ? {} : parseFields(raw.fields),
  }
}

function parseApplyResult(raw: unknown): LinkedApplyResult | null {
  if (!isRecord(raw)) return null
  const tenantId = text(raw.tenantId)
  if (!tenantId) return null
  const keys = (value: unknown) => list(value).filter((key): key is string => typeof key === 'string')
  if (raw.status === 'APPLIED') {
    return {
      tenantId,
      status: 'APPLIED',
      applied: keys(raw.applied),
      excluded: keys(raw.excluded),
      warnings: APPLY_WARNINGS.filter((warning) => list(raw.warnings).includes(warning)),
    }
  }
  if (raw.status === 'UNCHANGED') return { tenantId, status: 'UNCHANGED' }
  if (raw.status === 'SKIPPED') {
    return {
      tenantId,
      status: 'SKIPPED',
      reason: parseSkipReason(raw.reason) ?? 'VALIDATION',
      code: text(raw.code),
      message: text(raw.message),
      fields: isRecord(raw.fields) ? parseFields(raw.fields) : null,
    }
  }
  // FAILED, or a status this client does not know: nothing changed there and it may be retried.
  return { tenantId, status: 'FAILED' }
}

function parseApplyMode(value: unknown): LinkedApplyMode {
  return LINKED_APPLY_MODES.find((mode) => mode === value) ?? 'ASK'
}

// ── §6 phase 3 ───────────────────────────────────────────────────────────────

/** §6.2: at most 200 groups per call; the caller chunks. */
export const LINK_GROUPS_PER_CALL = 200
const SUGGESTIONS_LIMIT = 50

const MATCH_REASONS: readonly LinkMatchReason[] = ['SKU', 'BARCODE', 'BARCODE_TWIN', 'NAME']
const CODE_REASONS: readonly LinkMatchReason[] = ['SKU', 'BARCODE', 'BARCODE_TWIN']
const LINK_SKIP_REASONS: readonly LinkSkipReason[] = [
  'NOT_A_MEMBER',
  'TENANT_INACTIVE',
  'NO_PERMISSION',
  'NOT_FOUND',
  'BRANCH_TWICE',
  'TOO_FEW_MEMBERS',
  'GROUP_CONFLICT',
  'ALREADY_LINKED',
]
const MATCHED_BY: readonly VariantMatchedBy[] = ['BARCODE', 'SKU', 'COMBINATION']
const DISMISSAL_SKIP_REASONS: readonly DismissalSkipReason[] = [
  'NOT_A_MEMBER',
  'NO_PERMISSION',
  'NOT_FOUND',
  'SAME_BRANCH',
  'NOT_SESSION_BRANCH',
]

const strings = (value: unknown) => list(value).filter((item): item is string => typeof item === 'string' && item.length > 0)

function parseDismissedMark(raw: unknown): LinkSuggestionDismissal | null {
  if (!isRecord(raw)) return null
  const id = text(raw.id)
  if (!id) return null
  return { id, byName: isRecord(raw.by) ? text(raw.by.name) : null, at: text(raw.at) }
}

function parseCandidate(raw: unknown): LinkSuggestionCandidate | null {
  if (!isRecord(raw)) return null
  const tenantId = text(raw.tenantId)
  const productId = text(raw.productId)
  if (!tenantId || !productId) return null
  // Server order (strongest first), unknown reasons dropped, each once.
  const reasons = [...new Set(list(raw.reasons))].filter((reason): reason is LinkMatchReason => MATCH_REASONS.includes(reason as LinkMatchReason))
  if (reasons.length === 0) return null
  // EXACT needs a code match (§6.1): a name-only candidate is POSSIBLE whatever the label says.
  const hasCode = reasons.some((reason) => CODE_REASONS.includes(reason))
  const confidence: LinkConfidence = hasCode && raw.confidence !== 'POSSIBLE' ? 'EXACT' : 'POSSIBLE'
  return {
    tenantId,
    branchName: text(raw.name) ?? 'Otra sucursal',
    productId,
    productName: text(raw.productName) ?? 'Producto',
    sku: text(raw.sku),
    barcode: text(raw.barcode),
    groupId: text(raw.groupId),
    reasons,
    confidence,
    dismissed: parseDismissedMark(raw.dismissed),
  }
}

function parseSuggestion(raw: unknown): LinkSuggestion | null {
  if (!isRecord(raw) || !isRecord(raw.product)) return null
  const productId = text(raw.product.productId)
  if (!productId) return null
  const candidates = list(raw.candidates)
    .map(parseCandidate)
    .filter((candidate): candidate is LinkSuggestionCandidate => candidate !== null)
  if (candidates.length === 0) return null
  return {
    product: {
      productId,
      productName: text(raw.product.productName) ?? 'Producto',
      sku: text(raw.product.sku),
      barcode: text(raw.product.barcode),
      groupId: text(raw.product.groupId),
      linkedBranchCount: num(raw.product.linkedBranchCount),
    },
    candidates,
    ambiguousBranches: strings(raw.ambiguousBranches),
  }
}

function parseVariantRef(raw: unknown): LinkVariantRef | null {
  if (!isRecord(raw)) return null
  const tenantId = text(raw.tenantId)
  const variantId = text(raw.variantId)
  if (!tenantId || !variantId) return null
  return { tenantId, variantId, name: text(raw.name) ?? 'Variante' }
}

const variantRefs = (value: unknown) =>
  list(value)
    .map(parseVariantRef)
    .filter((ref): ref is LinkVariantRef => ref !== null)

function parseVariantMatch(raw: unknown): LinkVariantMatch | null {
  if (!isRecord(raw)) return null
  const variants = variantRefs(raw.variants)
  if (variants.length < 2) return null
  return {
    variantLinkKey: text(raw.variantLinkKey),
    matchedBy: MATCHED_BY.find((known) => known === raw.matchedBy) ?? 'COMBINATION',
    variants,
  }
}

function parseVariantMatches(raw: unknown): LinkVariantMatches {
  if (!isRecord(raw)) return { matched: [], unmatched: [] }
  return {
    matched: list(raw.matched)
      .map(parseVariantMatch)
      .filter((match): match is LinkVariantMatch => match !== null),
    unmatched: variantRefs(raw.unmatched),
  }
}

function parseLinkResult(raw: unknown): LinkGroupResult {
  if (!isRecord(raw)) return { status: 'FAILED' }
  if (raw.status === 'LINKED' || raw.status === 'WOULD_LINK') {
    return { status: raw.status, groupId: text(raw.groupId), merged: raw.merged === true, variantMatches: parseVariantMatches(raw.variantMatches) }
  }
  if (raw.status === 'SKIPPED') {
    // An unknown reason still reports the group as not linked: read it as the least privilege.
    const reason = LINK_SKIP_REASONS.find((known) => known === raw.reason) ?? 'NO_PERMISSION'
    return { status: 'SKIPPED', reason, groupId: text(raw.groupId) }
  }
  // FAILED, or a status this client does not know: nothing linked, may be retried.
  return { status: 'FAILED' }
}

function parseVariantMapItem(raw: unknown): LinkedVariantMapItem | null {
  if (!isRecord(raw)) return null
  const variantId = text(raw.variantId)
  if (!variantId) return null
  return {
    variantId,
    name: text(raw.name) ?? 'Variante',
    variantLinkKey: text(raw.variantLinkKey),
    linkedIn: list(raw.linkedIn).flatMap((entry) => {
      if (!isRecord(entry)) return []
      const tenantId = text(entry.tenantId)
      const target = text(entry.variantId)
      return tenantId && target ? [{ tenantId, variantId: target }] : []
    }),
  }
}

function parseDismissalResult(raw: unknown): DismissalResult {
  if (isRecord(raw) && (raw.status === 'DISMISSED' || raw.status === 'ALREADY_DISMISSED')) {
    const id = text(raw.id)
    if (id) return { status: raw.status, id }
    return { status: 'SKIPPED', reason: 'NOT_FOUND' }
  }
  const reason = isRecord(raw) ? DISMISSAL_SKIP_REASONS.find((known) => known === raw.reason) : undefined
  return { status: 'SKIPPED', reason: reason ?? 'NO_PERMISSION' }
}

function parseProductDismissal(raw: unknown): ProductDismissal | null {
  if (!isRecord(raw) || !isRecord(raw.other)) return null
  const id = text(raw.id)
  const tenantId = text(raw.other.tenantId)
  if (!id || !tenantId) return null
  return {
    id,
    other: {
      tenantId,
      branchName: text(raw.other.name) ?? 'Otra sucursal',
      productId: text(raw.other.productId),
      productName: text(raw.other.productName),
    },
    byName: isRecord(raw.by) ? text(raw.by.name) : null,
    at: text(raw.at),
  }
}

// ── §8.1 phase 4 ─────────────────────────────────────────────────────────────

/** §8.1: `limit` 1–50; the screen always asks the most. */
export const LINK_HISTORY_PAGE_SIZE = 50

function parseHistorySide(raw: unknown): LinkHistorySide | null {
  if (!isRecord(raw)) return null
  const tenantId = text(raw.tenantId)
  if (!tenantId) return null
  return { tenantId, name: text(raw.name) ?? 'Sucursal', productId: text(raw.productId), productName: text(raw.productName) }
}

function parseHistoryEvent(raw: unknown): LinkHistoryEvent | null {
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
    op: LINK_HISTORY_OPS.find((known) => known === raw.op) ?? 'UNKNOWN',
    status: LINK_HISTORY_STATUSES.find((known) => known === raw.status) ?? 'UNKNOWN',
    reason: text(raw.reason),
    code: text(raw.code),
    by: isRecord(raw.by) ? { userId: text(raw.by.userId), name: text(raw.by.name) } : null,
    source,
    target: parseHistorySide(raw.target),
    keys: { applied: strings(keys.applied), excluded: strings(keys.excluded) },
    warnings: [...new Set(list(raw.warnings))].filter((warning): warning is LinkedApplyWarning =>
      APPLY_WARNINGS.some((known) => known === warning),
    ),
  }
}

/** §8.1 body; anything malformed reads as an empty last page. */
export function parseLinkHistoryPage(raw: unknown): LinkHistoryPage {
  const body = isRecord(raw) ? raw : {}
  return {
    items: list(body.items)
      .map(parseHistoryEvent)
      .filter((item): item is LinkHistoryEvent => item !== null),
    nextCursor: text(body.nextCursor),
  }
}

export const productLinksApi = {
  /** §3.1: other active branches of the user (never the current one). */
  async listBranches(): Promise<LinkableBranch[]> {
    const { data } = await http.get<unknown>('/product-links/branches')
    return list(isRecord(data) ? data.items : null)
      .map(parseBranch)
      .filter((branch): branch is LinkableBranch => branch !== null)
  },

  /** §4.2: 200 even when no branch is created; idempotent per branch (ALREADY_LINKED). */
  async copy(items: LinkedCopyItemRequest[]): Promise<LinkedCopyItemOutcome[]> {
    const { data } = await http.post<unknown>('/product-links/copies', { items })
    return list(isRecord(data) ? data.items : null)
      .map(parseCopyItem)
      .filter((item): item is LinkedCopyItemOutcome => item !== null)
  },

  /** §3.3: without a group answers `groupId: null, branches: []`. */
  async getLinked(productId: string): Promise<LinkedProducts> {
    const { data } = await http.get<unknown>(`/products/${productId}/linked`)
    if (!isRecord(data)) return { groupId: null, branches: [] }
    return {
      groupId: text(data.groupId),
      branches: list(data.branches)
        .map(parseLinkedBranch)
        .filter((branch): branch is LinkedBranchProduct => branch !== null),
    }
  },

  /** §5.2: read only; without a real group answers `groupId: null, branches: []`. */
  async preview(productId: string, changes: readonly string[]): Promise<LinkedPreview> {
    const { data } = await http.post<unknown>(`/products/${productId}/linked/preview`, { changes })
    const body = isRecord(data) ? data : {}
    const source = isRecord(body.source) ? body.source : {}
    return {
      groupId: text(body.groupId),
      source: {
        values: isRecord(source.values) ? { ...source.values } : {},
        redacted: list(source.redacted).filter((key): key is string => typeof key === 'string'),
      },
      branches: list(body.branches)
        .map(parsePreviewBranch)
        .filter((branch): branch is LinkedPreviewBranch => branch !== null),
    }
  },

  /** §5.3: 200 even when no branch applies; one result per target. */
  async apply(productId: string, body: LinkedApplyRequest): Promise<LinkedApplyResult[]> {
    const { data } = await http.post<unknown>(`/products/${productId}/linked/apply`, body)
    return list(isRecord(data) ? data.results : null)
      .map(parseApplyResult)
      .filter((result): result is LinkedApplyResult => result !== null)
  },

  /** §7: an unknown stored value reads as ASK. */
  async getPreference(): Promise<LinkedProductsPreference> {
    const { data } = await http.get<unknown>('/me/preferences/linked-products')
    return { applyMode: parseApplyMode(isRecord(data) ? data.applyMode : null) }
  },

  async setPreference(applyMode: LinkedApplyMode): Promise<LinkedProductsPreference> {
    const { data } = await http.put<unknown>('/me/preferences/linked-products', { applyMode })
    return { applyMode: isRecord(data) ? parseApplyMode(data.applyMode) : applyMode }
  },

  /** §6.1: one row per proposed group. Unset filters are not sent (server defaults). */
  async suggestions(query: LinkSuggestionsQuery): Promise<LinkSuggestionsPage> {
    const params: Record<string, string | number | boolean> = {
      includePossible: query.includePossible === true,
      includeDismissed: query.includeDismissed === true,
      limit: query.limit ?? SUGGESTIONS_LIMIT,
    }
    const q = query.q?.trim()
    if (q) params.q = q
    if (query.tenantIds?.length) params.tenantIds = query.tenantIds.join(',')
    if (query.cursor) params.cursor = query.cursor
    const { data } = await http.get<unknown>('/product-links/suggestions', { params })
    const body = isRecord(data) ? data : {}
    return {
      items: list(body.items)
        .map(parseSuggestion)
        .filter((item): item is LinkSuggestion => item !== null),
      nextCursor: text(body.nextCursor),
    }
  },

  /** §6.2: one result per group, in order. 200 even when nothing links. */
  async link(groups: readonly LinkGroupRequest[], options: { dryRun: boolean }): Promise<LinkGroupResult[]> {
    if (groups.length > LINK_GROUPS_PER_CALL) throw new Error(`At most ${LINK_GROUPS_PER_CALL} groups per call`)
    const { data } = await http.post<unknown>('/product-links', { dryRun: options.dryRun, groups })
    return list(isRecord(data) ? data.results : null).map(parseLinkResult)
  },

  /** §6.3: all or nothing; 409 LINKED_CONCURRENT_UPDATE may be sent again as is. */
  async pairVariants(productId: string, links: readonly VariantPairLink[]): Promise<LinkedVariantMap> {
    const { data } = await http.put<unknown>(`/products/${productId}/linked/variants`, { links })
    return {
      variants: list(isRecord(data) ? data.variants : null)
        .map(parseVariantMapItem)
        .filter((item): item is LinkedVariantMapItem => item !== null),
    }
  },

  /** §6.4: 204; 404 PRODUCT_NOT_LINKED when it has no group. */
  async unlink(productId: string): Promise<void> {
    await http.delete(`/products/${productId}/link`)
  },

  /** §6.5: one result per pair, in order. */
  async dismiss(pairs: readonly DismissalPair[]): Promise<DismissalResult[]> {
    const { data } = await http.post<unknown>('/product-links/dismissals', { pairs })
    return list(isRecord(data) ? data.results : null).map(parseDismissalResult)
  },

  async listDismissals(productId: string): Promise<ProductDismissal[]> {
    const { data } = await http.get<unknown>('/product-links/dismissals', { params: { productId } })
    return list(isRecord(data) ? data.items : null)
      .map(parseProductDismissal)
      .filter((item): item is ProductDismissal => item !== null)
  },

  /** 204; 404 when it no longer exists (already undone). */
  async undoDismissal(id: string): Promise<void> {
    await http.delete(`/product-links/dismissals/${id}`)
  },

  /** §8.1: newest first, ≤50 per page; keep asking while `nextCursor` is set. */
  async linkHistory(productId: string, cursor?: string | null): Promise<LinkHistoryPage> {
    const params: Record<string, string | number> = { limit: LINK_HISTORY_PAGE_SIZE }
    if (cursor) params.cursor = cursor
    const { data } = await http.get<unknown>(`/products/${productId}/link-history`, { params })
    return parseLinkHistoryPage(data)
  },
}
