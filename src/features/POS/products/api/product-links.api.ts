/**
 * Linked products across branches — backend handoff 75, phase 1.
 *
 *   GET  /product-links/branches              §3.1 branches offered for «También crear en»
 *   POST /product-links/copies                §4.2 «Copiar a» and the retry of one branch
 *   GET  /products/:id/linked                 §3.3 the product in the other branches
 *   GET  /me/preferences/linked-products      §7   «¿Aplicar también en…?» preference
 *   PUT  /me/preferences/linked-products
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
  type LinkedBranchAccess,
  type LinkedBranchProduct,
  type LinkedBranchStock,
  type LinkedCopiesOutcome,
  type LinkedCopyItemOutcome,
  type LinkedCopyItemRequest,
  type LinkedCopyResult,
  type LinkedCopySkipReason,
  type LinkedProducts,
  type LinkedProductsPreference,
  type LinkedVariantStock,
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
  }
}

function parseApplyMode(value: unknown): LinkedApplyMode {
  return LINKED_APPLY_MODES.find((mode) => mode === value) ?? 'ASK'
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

  /** §7: an unknown stored value reads as ASK. */
  async getPreference(): Promise<LinkedProductsPreference> {
    const { data } = await http.get<unknown>('/me/preferences/linked-products')
    return { applyMode: parseApplyMode(isRecord(data) ? data.applyMode : null) }
  },

  async setPreference(applyMode: LinkedApplyMode): Promise<LinkedProductsPreference> {
    const { data } = await http.put<unknown>('/me/preferences/linked-products', { applyMode })
    return { applyMode: isRecord(data) ? parseApplyMode(data.applyMode) : applyMode }
  },
}
