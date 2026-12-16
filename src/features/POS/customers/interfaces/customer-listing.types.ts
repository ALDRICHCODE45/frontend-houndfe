/**
 * customers-module T6 — GET /customers/listing and GET /customers/listing/options (handoff 32,
 * backend doc 31 §2-§3). GET /customers (the POS selector array) keeps its own types in
 * customer.types.ts and does not change.
 */
import type { PaginatedResponse } from '@/core/shared/types/table.types'
import type { CustomerCreditBlock } from './customer.types'

export type CustomerListingSortBy =
  | 'name'
  | 'createdAt'
  | 'openDebt'
  | 'oldestOverdue'
  | 'lastPurchaseAt'
  | 'totalSold'
  | 'salesCount'
  | 'averageTicket'

export type CustomerListingSortOrder = 'asc' | 'desc'

export type CustomerListingOptionField = 'neighborhood' | 'municipality' | 'city' | 'zipCode' | 'fiscalRegime'

export type CustomerListingPetSpecies = 'DOG' | 'CAT' | 'OTHER'

/** Per-customer sales metrics; the key is absent without read:Sale. Amounts in cents. */
export interface CustomerSalesMetrics {
  openDebtCents: number
  overdueDebtCents: number
  overdueCount: number
  /** 'YYYY-MM-DD' (a calendar day, never shifted by the timezone). */
  oldestOverdueDueDate: string | null
  salesCount: number
  totalSoldCents: number
  /** null without sales (GET /sales summary says 0; this route says null on purpose). */
  averageTicketCents: number | null
  /** ISO instant. */
  lastPurchaseAt: string | null
}

export interface CustomerListingAddress {
  id: string
  neighborhood: string | null
  municipality: string | null
  city: string | null
  state: string | null
  zipCode: string | null
}

export interface CustomerListingBackendRow {
  id: string
  firstName: string | null
  lastName: string | null
  businessName: string | null
  phoneCountryCode: string | null
  phone: string | null
  email: string | null
  globalPriceList: { id: string; name: string } | null
  rfc: string | null
  fiscalRegime: string | null
  preferredPaymentMethod?: string | null
  isTrusted: boolean
  createdAt: string
  /** Handoff 49 §1.3: set only on archived customers (listed with `archived=include|only`). */
  archivedAt?: string | null
  primaryAddress: CustomerListingAddress | null
  activePetsCount: number
  petSpecies: CustomerListingPetSpecies[]
  matchedPetName: string | null
  /** Only with a location filter: the oldest address that satisfies every location filter. */
  matchedAddressId?: string
  metrics?: CustomerSalesMetrics
  /** Handoff 72 §4: absent without read:Sale nor read:CustomerCredit. */
  credit?: CustomerCreditBlock
  /** Handoff 74 §7: «Saldo a favor» in cents; absent = 0. */
  storeCreditBalanceCents?: number
  /** Handoff 76 §3.2: OTHER branches of its link group; absent = 0. */
  linkedBranchCount?: number
  /** Backend after 80335f2c: `movedTo { tenantId, name, customerId }` or null. */
  movedTo?: unknown
}

/** Totals of every matching customer. Without read:Sale only `count`. */
export interface CustomerListingFilterSummary {
  count: number
  openDebtCents?: number
  overdueDebtCents?: number
}

export interface CustomerListingBackendResponse {
  data: CustomerListingBackendRow[]
  pagination: { page: number; limit: number; total: number; totalPages: number }
  filterSummary: CustomerListingFilterSummary
}

/** A row of the customers table. */
export interface CustomerListingRow {
  id: string
  firstName: string
  lastName: string | null
  fullName: string
  businessName: string | null
  phoneCountryCode: string | null
  phone: string | null
  email: string | null
  globalPriceListId: string | null
  globalPriceListName: string | null
  rfc: string | null
  fiscalRegime: string | null
  isTrusted: boolean
  createdAt: string
  /** Handoff 49 §1.3: when the customer was archived; `null` for an active one (always mapped). */
  archivedAt?: string | null
  primaryAddress: CustomerListingAddress | null
  activePetsCount: number
  petSpecies: CustomerListingPetSpecies[]
  matchedPetName: string | null
  matchedAddressId?: string
  metrics?: CustomerSalesMetrics
  credit?: CustomerCreditBlock
  /** Handoff 74 §7: «Saldo a favor» in cents; absent = 0. */
  storeCreditBalanceCents?: number
  /**
   * Handoff 76 §3.2: OTHER branches of its link group («En N sucursales» = N + 1); 0 without a
   * real group. Always mapped; optional in the type so hand-built fixtures stay valid.
   */
  linkedBranchCount?: number
  /** ODD move-user-customer T4: archived by a move (read only here); absent otherwise. */
  movedToBranch?: { tenantId: string | null; name: string | null; customerId: string | null }
}

/**
 * Query of GET /customers/listing: paging, search and sort, plus the filter params exactly as the
 * filters schema serializes them (CSV multi values, 'true' / 'false', cents, ISO dates).
 */
export interface CustomerListingParams {
  page: number
  limit: number
  search?: string
  sortBy?: CustomerListingSortBy
  sortOrder?: CustomerListingSortOrder
  [filterParam: string]: string | number | undefined
}

export interface CustomerListingPage extends PaginatedResponse<CustomerListingRow> {
  filterSummary: CustomerListingFilterSummary
}

export interface CustomerListingOption {
  value: string
  customersCount: number
}

export interface CustomerListingOptionsBackendResponse {
  field: CustomerListingOptionField
  data: CustomerListingOption[]
}
