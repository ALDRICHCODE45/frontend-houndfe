/**
 * Linked customers across branches — backend handoff 76, phases 1-2 (§3, §4, §5).
 *
 * Customers stay per branch (S3): a link group only says «es el mismo cliente». Sales, debt,
 * credit and store credit never travel. Shapes below are what the front end reads after defensive
 * parsing (`api/customer-links.api.ts`), never the raw response. A branch the user cannot read
 * shows the customer's name and the branch, nothing else (S5, §3.3).
 */

// ── §3.1 GET /customer-links/branches ────────────────────────────────────────

/** Another active branch of the user (never the current one). */
export interface LinkableCustomerBranch {
  tenantId: string
  name: string
  /** `read:Customer` there. */
  canRead: boolean
  /** `create:Customer` there: may receive a copy. */
  canCreate: boolean
  /** `update:Customer` there. */
  canEdit: boolean
}

// ── §3.3 GET /customers/:id/linked ───────────────────────────────────────────

export type LinkedCustomerAccess = 'EDIT' | 'READ' | 'NONE'

/** §6.1 scalar keys compared between linked customers. */
export const LINKED_CUSTOMER_FIELDS = [
  'firstName',
  'lastName',
  'phone',
  'email',
  'businessName',
  'rfc',
  'fiscalRegime',
  'fiscalZipCode',
  'billingAddress',
  'comments',
  'globalPriceListId',
  'preferredPaymentMethod',
] as const

export type LinkedCustomerField = (typeof LINKED_CUSTOMER_FIELDS)[number]

export type MatchedBy = 'PHONE' | 'EMAIL'

export interface LinkedCustomerBranch {
  tenantId: string
  /** Branch name. */
  name: string
  access: LinkedCustomerAccess
  /** Null with `NONE`. */
  customerId: string | null
  /** Always present (owner rule S5: name and branch). */
  customerName: string
  /** Null with `NONE`. */
  archived: boolean | null
  /** Empty with `NONE`. */
  differingFields: LinkedCustomerField[]
  /** The value THERE of each differing key; empty with `NONE`. */
  differingValues: Partial<Record<LinkedCustomerField, unknown>>
}

export type CustomerPairDecisionStatus = 'DISTINCT' | 'PENDING'

/** A pair decision of this customer (§3.3 `decisions`), visible on both customers. */
export interface CustomerPairDecision {
  id: string
  status: CustomerPairDecisionStatus
  other: {
    tenantId: string
    /** Branch name. */
    name: string
    /** Only with `read:Customer` there. */
    customerId: string | null
    customerName: string
  }
  matchedBy: MatchedBy[]
  byName: string | null
  at: string | null
}

export interface LinkedCustomers {
  groupId: string | null
  branches: LinkedCustomerBranch[]
  decisions: CustomerPairDecision[]
}

// ── §4.1 POST /customer-links/copies ─────────────────────────────────────────

export const COPY_INCLUDE_GROUPS = ['data', 'fiscal', 'commercial', 'notes', 'addresses', 'pets'] as const
export type CopyIncludeGroup = (typeof COPY_INCLUDE_GROUPS)[number]
export type CopyInclude = Record<CopyIncludeGroup, boolean>

export type CopyOnDuplicate = 'ASK' | 'LINK' | 'CREATE'

export interface CustomerCopyTarget {
  tenantId: string
  include?: Partial<CopyInclude>
  onDuplicate?: CopyOnDuplicate
}

export interface CustomerCopyItemRequest {
  sourceCustomerId: string
  targets: CustomerCopyTarget[]
}

export type CustomerCopySkipReason =
  | 'NOT_A_MEMBER'
  | 'TENANT_INACTIVE'
  | 'NO_PERMISSION'
  | 'ALREADY_LINKED'
  | 'POSSIBLE_DUPLICATE'
  | 'AMBIGUOUS_DUPLICATE'
  | 'VALIDATION'

export interface CustomerDuplicateCandidate {
  /** Only with `read:Customer` there. */
  customerId: string | null
  customerName: string
  matchedBy: MatchedBy[]
}

export type CustomerCopyResult =
  | { tenantId: string; status: 'CREATED'; customerId: string | null }
  | { tenantId: string; status: 'LINKED'; customerId: string | null }
  | {
      tenantId: string
      status: 'SKIPPED'
      reason: CustomerCopySkipReason
      customerId: string | null
      candidates: CustomerDuplicateCandidate[]
      code: string | null
      message: string | null
    }
  | { tenantId: string; status: 'FAILED' }

export interface CustomerCopyItemOutcome {
  sourceCustomerId: string
  groupId: string | null
  /** `NOT_FOUND`: the source is not a customer of the current branch. */
  error: string | null
  results: CustomerCopyResult[]
}

// ── §5.1 POST /customers/duplicate-check ─────────────────────────────────────

export interface DuplicateCheckInput {
  phoneCountryCode?: string | null
  phone?: string | null
  email?: string | null
  /** The customer being edited; null for a new one. */
  customerId?: string | null
}

export interface CustomerDuplicateMatch {
  tenantId: string
  branchName: string
  /** Null with `NONE`: decide with `matchToken`. */
  customerId: string | null
  customerName: string
  matchedBy: MatchedBy[]
  access: LinkedCustomerAccess
  /** `PENDING` only when editing (`customerId` sent). */
  decision: 'PENDING' | null
  matchToken: string | null
  /**
   * T4 (§5.1): «Es el mismo» can be answered. False = linking would put two customers of one branch
   * in the group (`SAME` would answer 409 GROUP_CONFLICT); «Es otro cliente» and «Decidir después»
   * still work. An answer without the flag (older server) reads as true.
   */
  linkable: boolean
  linkReason: 'GROUP_CONFLICT' | null
}

// ── §5.2 POST /customer-links/decisions ──────────────────────────────────────

export type DecisionAnswer = 'SAME' | 'DISTINCT' | 'LATER'

export interface DecisionRequest {
  customerId: string
  other: { tenantId: string; customerId?: string; matchToken?: string }
  answer: DecisionAnswer
}

export interface DecisionResult {
  status: 'LINKED' | 'DISTINCT' | 'PENDING'
  groupId: string | null
  decisionId: string | null
}

// ── §5.3 GET /customers/:id/linked/:tenantId/prefill ─────────────────────────

export type PrefillField = { kind: 'value'; value: unknown } | { kind: 'redacted' }

export interface PrefillAddress {
  id: string
  street: string
  exteriorNumber: string | null
  interiorNumber: string | null
  zipCode: string | null
  neighborhood: string | null
  municipality: string | null
  city: string | null
  state: string | null
  visualReferences: string | null
  carrierPhone: string | null
  label: string | null
  latitude: number | null
  longitude: number | null
}

export interface PrefillPet {
  id: string
  name: string
  species: 'DOG' | 'CAT' | 'OTHER'
  speciesOther: string | null
  breed: string | null
  size: 'SMALL' | 'MEDIUM' | 'LARGE' | 'GIANT' | null
  birthDate: string | null
  birthDatePrecision: 'EXACT' | 'MONTH' | 'YEAR' | null
  allergies: string | null
  notes: string | null
}

export interface CustomerPrefill {
  fields: Partial<Record<LinkedCustomerField, PrefillField>>
  addresses: PrefillAddress[]
  pets: PrefillPet[]
}

// ── §5.5 POST /customer-links ────────────────────────────────────────────────

export interface CustomerLinkGroupRequest {
  members: Array<{ tenantId: string; customerId: string }>
}

export type CustomerLinkSkipReason =
  | 'NOT_A_MEMBER'
  | 'TENANT_INACTIVE'
  | 'NO_PERMISSION'
  | 'NOT_FOUND'
  | 'BRANCH_TWICE'
  | 'TOO_FEW_MEMBERS'
  | 'SESSION_BRANCH_REQUIRED'
  | 'GROUP_CONFLICT'
  | 'ALREADY_LINKED'

export type CustomerLinkResult =
  | { status: 'LINKED' | 'WOULD_LINK'; groupId: string | null; merged: boolean }
  | { status: 'SKIPPED'; reason: CustomerLinkSkipReason; groupId: string | null }
  | { status: 'FAILED' }

// ── §5.4 Possible-duplicates inbox (T4) ──────────────────────────────────────

export type InboxStatus = 'PENDING' | 'DISTINCT'

export interface InboxPair {
  id: string
  status: InboxStatus
  matchedBy: MatchedBy[]
  /** The customer of this branch. */
  customer: { customerId: string; customerName: string }
  other: {
    tenantId: string
    /** Branch name. */
    name: string
    /** Only with `read:Customer` there. */
    customerId: string | null
    customerName: string
  }
  byName: string | null
  /** Resolution date, else creation date. */
  at: string | null
}

export interface InboxPage {
  items: InboxPair[]
  nextCursor: string | null
}

/** §5.4 compare: a phone readable there, hidden (no read:CustomerPhone there) or absent (`null`). */
export type CompareSidePhone = { kind: 'value'; phoneCountryCode: string | null; phone: string } | { kind: 'redacted' }

export interface CompareSideAddress {
  street: string | null
  exteriorNumber: string | null
  neighborhood: string | null
  city: string | null
  state: string | null
  zipCode: string | null
}

/** §5.4 compare `fields`: only with `READ` there; never money, `isTrusted` or sale amounts. */
export interface CompareSideFields {
  phone: CompareSidePhone | null
  email: string | null
  rfc: string | null
  firstAddress: CompareSideAddress | null
  petsCount: number | null
  createdAt: string | null
  lastPurchaseAt: string | null
}

export interface DecisionCompareSide {
  tenantId: string
  branchName: string
  /** `READ` = member with read:Customer there (this branch always); `NONE` = name and branch only. */
  access: 'READ' | 'NONE'
  customerId: string | null
  customerName: string
  fields: CompareSideFields | null
}

/** `GET /customer-links/decisions/:id/compare`: always two sides, this branch first. */
export interface DecisionCompare {
  decisionId: string
  status: InboxStatus
  matchedBy: MatchedBy[]
  sides: [DecisionCompareSide, DecisionCompareSide]
}

// ── §6 Linked edits: preview / apply / preference (T4) ───────────────────────

/** One key in one branch: its value there (and whether it equals the saved source), or hidden. */
export type CustomerFieldPreview =
  | { kind: 'value'; value: unknown; sameAsSource: boolean | null }
  | { kind: 'redacted' }

/** `CUSTOMER_MOVED` (move-user-customer, backend 2cd79164): the customer there was moved to another branch. */
export type CustomerPreviewSkipReason = 'NOT_A_MEMBER' | 'TENANT_INACTIVE' | 'NO_PERMISSION' | 'CUSTOMER_MOVED'

export interface CustomerPreviewBranch {
  tenantId: string
  name: string
  access: LinkedCustomerAccess
  /** Null with `NONE`. */
  customerId: string | null
  customerName: string
  /** Null with `NONE`. */
  token: string | null
  /** Why apply would skip it; null when apply would write there. */
  skipReason: CustomerPreviewSkipReason | null
  /** Empty with `NONE`. */
  fields: Record<string, CustomerFieldPreview>
}

export interface CustomerLinkedPreview {
  groupId: string | null
  source: {
    /** The SAVED source values (before the edit when called before saving). */
    values: Record<string, unknown>
    /** `phone` without `read:CustomerPhone` here. */
    redacted: string[]
  }
  branches: CustomerPreviewBranch[]
}

export interface CustomerApplyTarget {
  tenantId: string
  /** From the preview; omitted on a retry. */
  token?: string
  excludeChanges?: string[]
}

export interface CustomerApplyRequest {
  changes: string[]
  targets: CustomerApplyTarget[]
}

export type CustomerApplySkipReason = 'NOT_A_MEMBER' | 'TENANT_INACTIVE' | 'NOT_LINKED' | 'NO_PERMISSION' | 'CONFLICT' | 'VALIDATION' | 'CUSTOMER_MOVED'

export type CustomerApplyWarning = 'POSSIBLE_DUPLICATE_THERE'

export type CustomerApplyResult =
  | { tenantId: string; status: 'APPLIED'; applied: string[]; excluded: string[]; warnings: CustomerApplyWarning[] }
  | { tenantId: string; status: 'UNCHANGED' }
  | {
      tenantId: string
      status: 'SKIPPED'
      reason: CustomerApplySkipReason
      code: string | null
      /** CONFLICT, only with `read:Customer` there: the current values. */
      fields: Record<string, CustomerFieldPreview> | null
    }
  | { tenantId: string; status: 'FAILED' }

export const LINKED_CUSTOMER_APPLY_MODES = ['ASK', 'ALL_EXCEPT_OWN', 'ALL', 'NEVER'] as const
export type LinkedCustomerApplyMode = (typeof LINKED_CUSTOMER_APPLY_MODES)[number]

export interface LinkedCustomersPreference {
  applyMode: LinkedCustomerApplyMode
}

// ── §7.1 GET /customers/:id/link-history (T4) ────────────────────────────────

export const CUSTOMER_HISTORY_OPS = ['COPY', 'APPLY', 'LINK', 'UNLINK', 'DECISION'] as const
export type CustomerHistoryOp = (typeof CUSTOMER_HISTORY_OPS)[number] | 'UNKNOWN'

export const CUSTOMER_HISTORY_STATUSES = [
  'CREATED',
  'LINKED',
  'SKIPPED',
  'FAILED',
  'APPLIED',
  'UNCHANGED',
  'UNLINKED',
  'DISTINCT',
  'PENDING',
  'RESOLVED_SAME',
  'UNDONE',
] as const
export type CustomerHistoryStatus = (typeof CUSTOMER_HISTORY_STATUSES)[number] | 'UNKNOWN'

export interface CustomerHistorySide {
  tenantId: string
  /** Branch name, always. */
  name: string
  /** Only as a member with `read:Customer` there (always here). */
  customerId: string | null
  /** Null when that side has no customer (a copy not created) or it was deleted. */
  customerName: string | null
}

export interface CustomerHistoryEvent {
  id: string
  at: string
  op: CustomerHistoryOp
  status: CustomerHistoryStatus
  reason: string | null
  code: string | null
  byName: string | null
  source: CustomerHistorySide
  target: CustomerHistorySide | null
  keys: { applied: string[]; excluded: string[] }
  warnings: CustomerApplyWarning[]
}

export interface CustomerHistoryPage {
  items: CustomerHistoryEvent[]
  nextCursor: string | null
}

// ── Form → save: the answers to the duplicate check (sent after the customer exists) ──

export interface LinkedDecisionDraft {
  match: CustomerDuplicateMatch
  answer: DecisionAnswer
}
