/**
 * Linked products across branches — backend handoff 75 (phase 1: §3, §4, §7).
 *
 * Every branch keeps its own product (price, stock, SKU… may differ); a link group only says
 * «this is the same product». The stock never propagates. Shapes below are what the front end
 * reads after defensive parsing (`api/product-links.api.ts`), never the raw response.
 */
import type { BulkDisplayUnit } from './bulk.types'

// ── §3.1 GET /product-links/branches ─────────────────────────────────────────

/** Another active branch the user belongs to (never the current one). */
export interface LinkableBranch {
  tenantId: string
  name: string
  /** `read:Product` there. */
  canRead: boolean
  /** `create:Product` there: may receive a copy. */
  canCreate: boolean
  /** `update:Product` there: may receive an applied edit (phase 2). */
  canEdit: boolean
}

// ── §4.1 / §4.2 copy targets ─────────────────────────────────────────────────

export type LinkedCopyMode = 'SAME' | 'CUSTOM'

/** `ref.index` = position in the POST /products body `variants` (alta only); `sourceVariantId` otherwise. */
export type LinkedVariantRef = { index: number } | { sourceVariantId: string }

/** Per-variant fields a branch may change (§4.1). */
export interface LinkedVariantOverrides {
  sku?: string
  barcode?: string
  minQuantity?: number
  purchaseNetCostCents?: number | null
  priceCents?: number
}

export interface LinkedVariantTarget {
  ref: LinkedVariantRef
  /** Empty / null = 0. Base units (g / ml) for a bulk product. */
  initialStock?: number | null
  overrides?: LinkedVariantOverrides
}

/**
 * Product-level fields a branch may change with `CUSTOM` (any CreateProductDto field except
 * `quantity`, `lots`, `axes`, `variants`, `hasVariants`). Only the ones the form offers are typed.
 */
export interface LinkedProductOverrides {
  name?: string
  sku?: string
  barcode?: string
  location?: string
  priceCents?: number
  minQuantity?: number
  sellInPos?: boolean
  includeInOnlineCatalog?: boolean
}

export interface LinkedLotInline {
  lotNumber: string
  quantity?: number
  expirationDate: string
  manufactureDate?: string
}

/** One target branch: `alsoCreateIn[]` of POST /products and `targets[]` of POST /product-links/copies. */
export interface LinkedCopyTarget {
  tenantId: string
  mode: LinkedCopyMode
  overrides?: LinkedProductOverrides
  /** Products without variants or lots. Empty / null = 0. Base units for a bulk product. */
  initialStock?: number | null
  variants?: LinkedVariantTarget[]
  lots?: LinkedLotInline[]
}

// ── §4.1 / §4.2 per-branch results ───────────────────────────────────────────

export type LinkedCopySkipReason =
  | 'NOT_A_MEMBER'
  | 'NO_PERMISSION'
  | 'TENANT_INACTIVE'
  | 'ALREADY_LINKED'
  | 'SKU_TAKEN'
  | 'BARCODE_TAKEN'
  | 'VALIDATION'

export type LinkedCopyWarning = 'IMAGES_NOT_COPIED'

export type LinkedCopyResult =
  | { tenantId: string; status: 'CREATED'; productId: string | null; warnings: LinkedCopyWarning[] }
  | {
      tenantId: string
      status: 'SKIPPED'
      reason: LinkedCopySkipReason
      /** ALREADY_LINKED: the group's product there; null without `read:Product` there. */
      productId: string | null
      /** SKU_TAKEN / BARCODE_TAKEN: who holds the code there; null without `read:Product` there. */
      conflictProductId: string | null
      /** VALIDATION: what POST /products would answer there. */
      code: string | null
      message: string | null
    }
  | { tenantId: string; status: 'FAILED'; reason: 'UNEXPECTED' }

/** `linkedCopies` of POST /products and one item of POST /product-links/copies. */
export interface LinkedCopiesOutcome {
  groupId: string | null
  results: LinkedCopyResult[]
}

export interface LinkedCopyItemOutcome extends LinkedCopiesOutcome {
  sourceProductId: string
  /** `NOT_FOUND`: the source is not a product of the current branch. */
  error: string | null
}

export interface LinkedCopyItemRequest {
  sourceProductId: string
  targets: LinkedCopyTarget[]
}

// ── §3.3 GET /products/:id/linked ────────────────────────────────────────────

export type LinkedBranchAccess = 'EDIT' | 'READ' | 'NONE'

export interface LinkedVariantStock {
  variantLinkKey: string | null
  variantId: string
  stockOnHand: number
  availableToSell: number
  stockOnHandDisplay: string
  availableToSellDisplay: string
}

export interface LinkedBranchStock {
  stockOnHand: number
  availableToSell: number
  stockOnHandDisplay: string
  availableToSellDisplay: string
  displayUnit: BulkDisplayUnit | null
  variants: LinkedVariantStock[]
}

export interface LinkedBranchProduct {
  tenantId: string
  name: string
  access: LinkedBranchAccess
  productId: string | null
  productName: string | null
  archived: boolean | null
  /** Only with `READ` / `EDIT`. */
  stock: LinkedBranchStock | null
  /** §5.1 keys whose value there differs from here; empty with `NONE`. */
  differingFields: string[]
  /**
   * Phase 2: the value THERE of exactly each differing key, in the preview's value shape (§5.2):
   * scalars as they are, `purchaseCost` `{ mode, netCents, grossCents }`, prices
   * `{ priceCents, tiers }` or null. Empty with `NONE` or from an older backend.
   */
  differingValues: Record<string, unknown>
}

export interface LinkedProducts {
  groupId: string | null
  branches: LinkedBranchProduct[]
}

// ── §5.2 POST /products/:id/linked/preview ───────────────────────────────────

/** One key in one branch: its value there (and whether it equals the saved source), not linked, or hidden. */
export type LinkedFieldPreview =
  | { kind: 'value'; value: unknown; sameAsSource: boolean | null }
  | { kind: 'missing' }
  | { kind: 'redacted' }

/** Why apply would skip (or skipped) a branch (§5.3). */
export type LinkedApplySkipReason =
  | 'NOT_A_MEMBER'
  | 'NO_PERMISSION'
  | 'TENANT_INACTIVE'
  | 'NOT_LINKED'
  | 'CONFLICT'
  | 'VARIANT_NOT_LINKED'
  | 'SKU_TAKEN'
  | 'BARCODE_TAKEN'
  | 'VALIDATION'

export interface LinkedPreviewBranch {
  tenantId: string
  name: string
  productId: string | null
  access: LinkedBranchAccess
  /** Opaque; summarises that branch's current values of exactly the asked keys. */
  token: string | null
  skipReason: LinkedApplySkipReason | null
  /** Empty with `NONE`. */
  fields: Record<string, LinkedFieldPreview>
}

export interface LinkedPreview {
  groupId: string | null
  source: {
    /** The SAVED source values (before the edit when called before saving). */
    values: Record<string, unknown>
    /** Cost keys hidden without `read:ProductCost` here. */
    redacted: string[]
  }
  branches: LinkedPreviewBranch[]
}

// ── §5.3 POST /products/:id/linked/apply ─────────────────────────────────────

export interface LinkedApplyTarget {
  tenantId: string
  /** From the preview; omitted on a retry. */
  token?: string
  excludeChanges?: string[]
}

export interface LinkedApplyRequest {
  changes: string[]
  targets: LinkedApplyTarget[]
}

export type LinkedApplyWarning = 'COST_NOT_COPIED' | 'IMAGES_NOT_COPIED'

export type LinkedApplyResult =
  | { tenantId: string; status: 'APPLIED'; applied: string[]; excluded: string[]; warnings: LinkedApplyWarning[] }
  | { tenantId: string; status: 'UNCHANGED' }
  | {
      tenantId: string
      status: 'SKIPPED'
      reason: LinkedApplySkipReason
      /** VALIDATION: what that edit would answer there. */
      code: string | null
      message: string | null
      /** CONFLICT, only with `read:Product` there: the current values. */
      fields: Record<string, LinkedFieldPreview> | null
    }
  | { tenantId: string; status: 'FAILED' }

// ── §7 preference ────────────────────────────────────────────────────────────

export const LINKED_APPLY_MODES = ['ASK', 'ALL_EXCEPT_OWN', 'ALL', 'NEVER'] as const
export type LinkedApplyMode = (typeof LINKED_APPLY_MODES)[number]

export interface LinkedProductsPreference {
  applyMode: LinkedApplyMode
}
