// Centralized query keys — ALL module query keys defined here
// NEVER define query keys locally in hooks/composables

import type {
  PosCatalogSearchParams,
  ListSalesParams,
  CustomerSalesHistoryParams,
} from '@/features/POS/sales/interfaces/sale.types'
import type { BranchSalesSummaryQuery } from '@/features/analytics/interfaces/branch-sales-summary.types'
import type { BranchSalesTimeseriesQuery } from '@/features/analytics/interfaces/branch-sales-timeseries.types'
import type { PendingRefundsQuery } from '@/features/POS/sales/interfaces/pending-refund.types'
import type { BackorderListParams } from '@/features/POS/backorders/interfaces/backorder.types'

export const productQueryKeys = {
  paginated: (tenantId: string) => ['products', tenantId, 'paginated'] as const,
  detail: (tenantId: string, productId: string) =>
    ['products', tenantId, 'detail', productId] as const,
  categories: (tenantId: string) => ['products', tenantId, 'categories'] as const,
  brands: (tenantId: string) => ['products', tenantId, 'brands'] as const,
  variants: (tenantId: string, productId: string) =>
    ['products', tenantId, 'variants', productId] as const,
  lots: (tenantId: string, productId: string) => ['products', tenantId, 'lots', productId] as const,
  globalPriceLists: () => ['price-lists', 'global'] as const,
  priceLists: (tenantId: string, productId: string) =>
    ['products', tenantId, 'price-lists', productId] as const,
  images: (tenantId: string, productId: string) =>
    ['products', tenantId, 'images', productId] as const,
  variantPrices: (tenantId: string, productId: string, variantId: string) =>
    ['products', tenantId, 'variant-prices', productId, variantId] as const,
  // ODD barcode-assignment T3 (handoff 65 §7): lines without a barcode, per filter set.
  barcodeQueue: (tenantId: string, filters: { search: string; categoryId: string | null }) =>
    ['products', tenantId, 'barcode-queue', filters] as const,
  // linked-products T3 (handoff 75 §3.3): the product in the other branches of its link group.
  linkedAll: (tenantId: string) => ['products', tenantId, 'linked'] as const,
  linked: (tenantId: string, productId: string) => ['products', tenantId, 'linked', productId] as const,
  // linked-products T4 (handoff 75 §7): the user's «¿Aplicar también en…?» preference. Per user and
  // for every branch (server-side), so no tenant in the key.
  linkedPreference: (userId: string) => ['me', userId, 'preferences', 'linked-products'] as const,
  // linked-products T5 (handoff 75 §6.1, §6.5): «Vincular con otras sucursales» suggestions (one
  // infinite query per filter set) and the «No son el mismo» dismissals of one product.
  linkSuggestionsAll: (tenantId: string) => ['products', tenantId, 'link-suggestions'] as const,
  linkSuggestions: (
    tenantId: string,
    filters: { q: string; tenantIds: readonly string[]; includePossible: boolean; includeDismissed: boolean },
  ) => ['products', tenantId, 'link-suggestions', filters] as const,
  linkDismissals: (tenantId: string, productId: string) => ['products', tenantId, 'link-dismissals', productId] as const,
  // linked-products T7 (handoff 75 §8.1): the link history of one product (infinite, by cursor).
  linkHistoryAll: (tenantId: string) => ['products', tenantId, 'link-history'] as const,
  linkHistory: (tenantId: string, productId: string) => ['products', tenantId, 'link-history', productId] as const,
}

/**
 * SAT c_ClaveProdServ catalog query keys.
 * Search term lives in the key (trimmed) so TanStack auto-aborts
 * stale in-flight requests when the user keeps typing.
 * Detail keys never include tenant — backend resolves tenant from the JWT.
 */
export const satKeyQueryKeys = {
  search: (term: string) => ['sat-keys', 'search', term] as const,
  detail: (key: string) => ['sat-keys', 'detail', key] as const,
}

export const adminUserQueryKeys = {
  paginated: (tenantId: string) => ['admin', 'users', tenantId, 'paginated'] as const,
  detail: (tenantId: string, userId: string) =>
    ['admin', 'users', tenantId, 'detail', userId] as const,
}

export const adminRoleQueryKeys = {
  paginated: (tenantId: string) => ['admin', 'roles', tenantId, 'paginated'] as const,
  detail: (tenantId: string, roleId: string) =>
    ['admin', 'roles', tenantId, 'detail', roleId] as const,
  permissions: () => ['admin', 'permissions', 'grouped'] as const,
}

export const customerQueryKeys = {
  paginated: (tenantId: string) => ['customers', tenantId, 'paginated'] as const,
  detail: (tenantId: string, customerId: string) =>
    ['customers', tenantId, 'detail', customerId] as const,
  addresses: (tenantId: string, customerId: string) =>
    ['customers', tenantId, 'addresses', customerId] as const,
  // linked-customers T2 (handoff 76 §3.3): the customer in the other branches of its link group,
  // plus its «mismo / distinto» decisions. `linkedAll` refreshes every customer's after a copy.
  linkedAll: (tenantId: string) => ['customers', tenantId, 'linked'] as const,
  linked: (tenantId: string, customerId: string) =>
    ['customers', tenantId, 'linked', customerId] as const,
  // linked-customers T4 (handoff 76 §6): the user's «¿Aplicar también en…?» preference for customers.
  // Per user and server-side (it follows the person to every branch and device).
  linkedPreference: (userId: string) => ['me', userId, 'preferences', 'linked-customers'] as const,
  // linked-customers T4 (handoff 76 §7.1): «Historial de sucursales» of one customer (infinite, by cursor).
  linkHistory: (tenantId: string, customerId: string) =>
    ['customers', tenantId, 'link-history', customerId] as const,
  // linked-customers T4 (handoff 76 §5.4): the possible-duplicates inbox of the branch, per tab.
  duplicatesInboxAll: (tenantId: string) => ['customers', tenantId, 'duplicates-inbox'] as const,
  duplicatesInbox: (tenantId: string, status: 'PENDING' | 'DISTINCT') =>
    ['customers', tenantId, 'duplicates-inbox', status] as const,
}

export const promotionQueryKeys = {
  /**
   * PCA-2: active-tenant promotion prefix. Prefix-matches EVERY promotion
   * list/detail/available slot so a successful charge (a capacity mutation)
   * refreshes all of them in one call. Use this for cross-slot invalidation;
   * use `paginated`/`detail`/`available` for reads and exact-slot writes.
   */
  all: (tenantId: string) => ['promotions', tenantId] as const,
  botEligibilityCapabilities: (tenantId: string) =>
    ['promotions', tenantId, 'bot-eligibility-capabilities'] as const,
  paginated: (tenantId: string) => ['promotions', tenantId, 'paginated'] as const,
  detail: (tenantId: string, promotionId: string) =>
    ['promotions', tenantId, 'detail', promotionId] as const,
  /** ACTIVE promotions of one method, for quotation detail pickers. */
  available: (tenantId: string, method: 'MANUAL' | 'AUTOMATIC') =>
    ['promotions', tenantId, 'available', method] as const,
}

export const saleQueryKeys = {
  drafts: (tenantId: string) => ['sales', tenantId, 'drafts'] as const,
  confirmed: (tenantId: string, params: ListSalesParams = {}) =>
    ['sales', tenantId, 'confirmed', params] as const,
  /**
   * PCA-2: confirmed-sale list prefix. TanStack prefix-matches array keys, so
   * this refetches EVERY confirmed-list slot (all page/filter permutations)
   * after a successful charge, without the trailing-params mismatch that
   * `confirmed(tenantId)` (trailing `{}`) would have.
   */
  confirmedPrefix: (tenantId: string) => ['sales', tenantId, 'confirmed'] as const,
  // ODD dashboard-operational-insights OI-5B1: the pending-refund queue is its
  // OWN cache slot. 'pending-refunds' keeps it disjoint from 'confirmed' (the
  // confirmed-sales list) and tenant + page + limit participate in the key so two
  // tenants or two pages can never share a cached payload. Tenant is cache
  // isolation only — it is never sent to the API (the backend resolves it from
  // the JWT) and the backend queue order stays authoritative.
  pendingRefunds: (tenantId: string, params: PendingRefundsQuery) =>
    ['sales', tenantId, 'pending-refunds', params.page, params.limit] as const,
  // PCA-3: pending-refund queue prefix. TanStack prefix-matches array keys, so
  // this invalidates EVERY page/limit slot of the queue in one call after a
  // successful sale cancellation (the canceled sale may no longer owe a
  // refund). Kept SEPARATE from `pendingRefunds(tenantId, {...})` because that
  // key's trailing page/limit would not prefix-match a different page slot.
  pendingRefundsPrefix: (tenantId: string) => ['sales', tenantId, 'pending-refunds'] as const,
  // T19: folio and customer of the cancelled sales behind one page of pending refunds
  // (joined by saleId from `GET /sales?status=CANCELED`, handoff 06 §9). Under the
  // pending-refunds prefix so a settlement or a cancellation refreshes it with the list.
  pendingRefundSales: (tenantId: string, saleIds: readonly string[]) =>
    ['sales', tenantId, 'pending-refunds', 'sales', ...saleIds] as const,
  // ODD dashboard-operational-insights OI-5B2 S1: the two fixed-slot dashboard
  // sales queries. 'dashboard-recent' and 'dashboard-debt' are their OWN cache
  // namespaces, disjoint from 'confirmed' (the caller-driven list) and from
  // 'pending-refunds'. Each request is FIXED (page 1 / limit 5 plus the fixed
  // status/payment filters), so no params participate: only tenant isolation
  // does. Tenant is cache isolation only — it is never sent to the API (the
  // backend resolves it from the JWT).
  dashboardRecent: (tenantId: string) => ['sales', tenantId, 'dashboard-recent'] as const,
  dashboardDebt: (tenantId: string) => ['sales', tenantId, 'dashboard-debt'] as const,
  detail: (tenantId: string, saleId: string) => ['sales', tenantId, 'detail', saleId] as const,
  posCatalog: (tenantId: string, p: PosCatalogSearchParams = {}) =>
    [
      'sales',
      tenantId,
      'pos-catalog',
      p.q ?? '',
      p.limit ?? 25,
      p.offset ?? 0,
      p.categoryId ?? null,
      p.brandId ?? null,
    ] as const,
  // promotions-in-sale (A.3): cache key for "Promociones disponibles" list.
  // Tenant-scoped (cache isolate per tenant); draftId-scoped (one cache slot
  // per active draft). Used by useApplicablePromotions + invalidateQueries
  // after EVERY draft mutation so auto promos never get stale.
  applicablePromotions: (tenantId: string, draftId: string) =>
    ['sales', tenantId, 'applicable-promotions', draftId] as const,
  // sdd custom-payment-methods S4A (REQ-PT-003): POS catalog projection of
  // active payment methods for the charge modal tile grid. Tenant-scoped.
  // Invalidated by S5A dispatch on PAYMENT_METHOD_NOT_FOUND /
  // INACTIVE_PAYMENT_METHOD so the cashier sees the updated tile set on
  // the next open.
  paymentMethods: (tenantId: string) => ['sales', tenantId, 'payment-methods'] as const,
  // sdd customer-sales-history S1: prefix for invalidating all customer-history
  // slots for a given tenant/customer pair. Never sends status or customerIncludeNull.
  // The prefix omits params so page changes (different keys) are invalidated together.
  customerHistoryPrefix: (tenantId: string, customerId: string) =>
    ['sales', tenantId, 'customer-history', customerId] as const,
  customerHistory: (tenantId: string, customerId: string, params: CustomerSalesHistoryParams) =>
    ['sales', tenantId, 'customer-history', customerId, params] as const,
  /** Handoff 28 §4: GET /customers/:customerId/sales-monthly?months=N. */
  customerMonthly: (tenantId: string, customerId: string, months: number) =>
    ['sales', tenantId, 'customer-monthly', customerId, months] as const,
  /** «Cobrar todo» (handoff 30): every months slot of one customer's monthly chart. */
  customerMonthlyPrefix: (tenantId: string, customerId: string) =>
    ['sales', tenantId, 'customer-monthly', customerId] as const,
}

// ─── Quotations module query keys (sdd-quotations-crud S1, REQ-QTN-015) ──────
//
// Tenant-scoped per the convention used by every other POS module. The cache
// contract: `useQuotationDetail` reads from `detail(tenantId, id)`; after every
// mutation `useQuotationDraft` writes the backend's full QuotationResponseDto
// back into that slot via `setQueryData`. The list cache uses `list(tenantId,
// params)` — params is the QuotationListParams object, so TanStack Query
// treats different filter combinations as distinct cache slots and auto-bumps
// them as the user changes filters.

export const quotationQueryKeys = {
  list: (tenantId: string, params: Record<string, unknown> = {}) =>
    ['quotations', tenantId, 'list', params] as const,
  detail: (tenantId: string, quotationId: string) =>
    ['quotations', tenantId, 'detail', quotationId] as const,
}

export const usersQueryKeys = {
  assignable: () => ['users', 'assignable'] as const,
  assignableDrivers: () => ['users', 'assignable-drivers'] as const,
}

/**
 * Notification configuration (tenant-admin screen at
 * /sistema/configuracion/notificaciones). Cache is scoped per tenantId so
 * switching tenants does not bleed the form.
 */
export const notificationConfigQueryKeys = {
  config: (tenantId: string) => ['notification-config', tenantId] as const,
}

// sdd online-catalog-backoffice WU2A — tenant-scoped key for
// GET / PATCH /tenants/:tenantId/catalog-settings. The single 'detail' slot is
// the ONLY invalidation target after a successful settings PATCH (REQ-7,
// REQ-18). No broad invalidation of POS price lists or any public-catalog key.
export const catalogSettingsQueryKeys = {
  detail: (tenantId: string) => ['catalog-settings', tenantId] as const,
}

export const adminTenantQueryKeys = {
  list: (includeInactive: boolean) => ['admin', 'tenants', { includeInactive }] as const,
  detail: (tenantId: string) => ['admin', 'tenants', 'detail', tenantId] as const,
}

export const adminTenantMembershipQueryKeys = {
  list: (tenantId: string) => ['admin', 'tenant-memberships', tenantId, 'list'] as const,
  detail: (tenantId: string, membershipId: string) =>
    ['admin', 'tenant-memberships', tenantId, 'detail', membershipId] as const,
  roles: (tenantId: string) => ['admin', 'tenant-memberships', tenantId, 'roles'] as const,
  eligible: (tenantId: string, params: { search?: string; page?: number } = {}) =>
    [
      'admin',
      'tenant-memberships',
      tenantId,
      'eligible',
      { search: params.search ?? '', page: params.page ?? 1 },
    ] as const,
}

// ─── Employees module query keys ──────────────────────────────────────────────

export const employeeQueryKeys = {
  paginated: (tenantId: string) => ['employees', tenantId, 'paginated'] as const,
  detail: (tenantId: string, id: string) => ['employees', tenantId, 'detail', id] as const,
  managerChain: (tenantId: string, id: string) =>
    ['employees', tenantId, 'manager-chain', id] as const,
  subordinates: (tenantId: string, id: string) =>
    ['employees', tenantId, 'subordinates', id] as const,
  activeForPicker: (tenantId: string, search: string) =>
    ['employees', tenantId, 'picker', search] as const,
}

export const employeeSalaryQueryKeys = {
  history: (tenantId: string, employeeId: string) =>
    ['employees', tenantId, 'salary-history', employeeId] as const,
}

export const employeeDocumentQueryKeys = {
  list: (tenantId: string, employeeId: string) =>
    ['employees', tenantId, 'documents', employeeId] as const,
  expiring: (tenantId: string, days: 30 | 60 | 90) =>
    ['employees', tenantId, 'documents-expiring', days] as const,
}

export const employeeTimeOffQueryKeys = {
  list: (tenantId: string, employeeId: string, year: number, status?: string) =>
    ['employees', tenantId, 'time-off', employeeId, { year, status }] as const,
  balance: (tenantId: string, employeeId: string, year: number) =>
    ['employees', tenantId, 'time-off-balance', employeeId, year] as const,
  /**
   * Tenant-wide pending approvals. Backend returns the full tenant queue
   * (no managerId on the route — the manager→subordinates model is gone),
   * so the cache key is scoped only per tenant. The current user is implicit
   * in the JWT and does NOT participate in the key.
   */
  pending: (tenantId: string) => ['employees', tenantId, 'time-off-pending'] as const,
}

export const employeeEmergencyContactQueryKeys = {
  list: (tenantId: string, employeeId: string) =>
    ['employees', tenantId, 'emergency-contacts', employeeId] as const,
}

export const employeePositionQueryKeys = {
  history: (tenantId: string, employeeId: string) =>
    ['employees', tenantId, 'position-history', employeeId] as const,
}

// ─── Payment-details admin module (sdd payment-details-admin S1, REQ-PD-007) ──
//
// Tenant-scoped per the convention used by every other admin module. The
// `list` key is the prefix used for invalidation on every successful mutation:
// TanStack Query prefix-matches array keys, so
//   invalidateQueries({ queryKey: adminPaymentDetailQueryKeys.list(tenantId) })
// refetches all page/filter/sort cache slots in one call. `detail` is
// registered for parity/future detail views; the current slice does not fetch
// it (the list carries all DTO fields).

export const adminPaymentDetailQueryKeys = {
  list: (tenantId: string) => ['admin', 'payment-details', tenantId, 'list'] as const,
  detail: (tenantId: string, id: string) =>
    ['admin', 'payment-details', tenantId, 'detail', id] as const,
}

// ─── Payment-methods admin module (sdd custom-payment-methods S1, REQ-PM-010) ─
//
// Tenant-scoped per the convention used by every other admin module. The `list`
// key is the prefix used for invalidation on every successful mutation:
// TanStack Query prefix-matches array keys, so
//   invalidateQueries({ queryKey: adminPaymentMethodQueryKeys.list(tenantId) })
// refetches all page/filter/sort cache slots in one call. `detail` is
// registered for parity/future detail views; the current slice does not fetch
// it (the list carries all DTO fields).

export const adminPaymentMethodQueryKeys = {
  list: (tenantId: string) => ['admin', 'payment-methods', tenantId, 'list'] as const,
  detail: (tenantId: string, id: string) =>
    ['admin', 'payment-methods', tenantId, 'detail', id] as const,
}

// ─── Delivery-routes module query keys (sdd delivery-routes S1a, REQ-AUTH-DR-005) ──
//
// Tenant-scoped per the convention used by every other POS module. Three slots:
//   - list(tenantId, params):     the fetch slot for `useServerTable` etc.
//                                  params is the filter snapshot (status, etc.).
//   - listPrefix(tenantId):       the cross-slot invalidation prefix — TanStack
//                                  prefix-matches array keys, so
//                                  invalidateQueries({queryKey:listPrefix(t)})
//                                  refetches EVERY list(tenantId, {...params})
//                                  slot in one call. Kept SEPARATE from
//                                  list(tenantId, {}) because the latter's
//                                  trailing `{}` suffix would NOT prefix-match
//                                  a list(tenantId, {status:'ACTIVE'}) slot.
//   - detail(tenantId, id):       the single route detail slot.

export const deliveryRouteQueryKeys = {
  list: (tenantId: string, params: Record<string, unknown> = {}) =>
    ['delivery-routes', tenantId, 'list', params] as const,
  listPrefix: (tenantId: string) => ['delivery-routes', tenantId, 'list'] as const,
  detail: (tenantId: string, id: string) => ['delivery-routes', tenantId, 'detail', id] as const,
}

// ─── Driver cash custody (ODD owner-decisions-permissions T4, handoff 63) ────────────
//
// Every slot is scoped by tenant AND user: a same-tenant user switch never reads another
// principal's cash figures. `all(tenantId)` is the invalidation prefix after a handover or a
// receipt (my balance, the pending handovers and the custody list all move together).
export const driverCashQueryKeys = {
  all: (tenantId: string) => ['driver-cash', tenantId] as const,
  mine: (tenantId: string, userId: string) => ['driver-cash', tenantId, 'me', userId] as const,
  handovers: (tenantId: string, userId: string, status: 'PENDING' | 'RECEIVED') =>
    ['driver-cash', tenantId, 'handovers', userId, status] as const,
  custody: (tenantId: string, userId: string) => ['driver-cash', tenantId, 'custody', userId] as const,
}

// ─── Analytics module query keys (ODD branch-sales-summary A1) ───────────────
//
// Tenant-scoped. `salesSummaryPrefix` is the stable invalidation prefix that
// strict-prefix-matches EVERY date range for the active tenant; `salesSummary`
// is the exact fetch slot, keyed on both calendar boundaries so two ranges can
// never share a cached payload.
export const analyticsQueryKeys = {
  salesSummaryPrefix: (tenantId: string) => ['analytics', tenantId, 'sales-summary'] as const,
  salesSummary: (tenantId: string, params: BranchSalesSummaryQuery) =>
    ['analytics', tenantId, 'sales-summary', params.from, params.to] as const,
  // ODD dashboard-operational-insights OI-4: the daily series is its OWN cache
  // slot. 'sales-timeseries' keeps it disjoint from 'sales-summary', and tenant
  // + both boundaries + interval participate in the key so two windows can
  // never share a cached payload. Tenant is cache isolation only — it is never
  // sent to the API (the backend resolves it from the JWT).
  salesTimeseries: (tenantId: string, params: BranchSalesTimeseriesQuery) =>
    ['analytics', tenantId, 'sales-timeseries', params.from, params.to, params.interval] as const,
  // PCA-3: time-series prefix. TanStack prefix-matches array keys, so a
  // successful sale cancellation refetches EVERY daily-series window for the
  // active tenant (the restored units change the series) without the trailing
  // from/to/interval that `salesTimeseries(tenantId, {...})` requires.
  salesTimeseriesPrefix: (tenantId: string) => ['analytics', tenantId, 'sales-timeseries'] as const,
}

// ─── Payment-methods POS projection (sdd custom-payment-methods S4A) ──────────
//
// The POS catalog tile grid (`useSalePaymentMethods`) reads from this key. The
// `sale` prefix colocates the cache slot with the rest of the sale lifecycle
// (drafts / confirmed / detail). Tenant-scoped per the convention. The
// `paymentMethods` slot is invalidated by S5A when the catalog surfaces a
// `PAYMENT_METHOD_NOT_FOUND` or `INACTIVE_PAYMENT_METHOD` mid-charge so the
// cashier sees the updated state on the next open.

// ─── Backorders / «Pedidos por reposición» (ODD restock-backorder T1) ─────────
//
// Tenant is cache isolation only (the branch comes from the token). Everything lives under
// `all(tenant)`, so one invalidation after a cancel refreshes the list, the nav badge count and
// the detail. `reservedCount` is the lightest list page, read for `counts.RESERVED`.
export const backorderQueryKeys = {
  all: (tenantId: string) => ['backorders', tenantId] as const,
  list: (tenantId: string, params: BackorderListParams = {}) =>
    ['backorders', tenantId, 'list', params] as const,
  reservedCount: (tenantId: string) => ['backorders', tenantId, 'reserved-count'] as const,
  detail: (tenantId: string, id: string) => ['backorders', tenantId, 'detail', id] as const,
}

// ─── Linked customers money (linked-customers T3a, handoff 76 §9.4, §9.8) ────────
//
// The business switch is one row for the whole business; the tenant is cache isolation only (the GET
// needs read:Customer in the session branch). «Cuentas entre sucursales» shows what the user can see
// in ANY branch (read:InterBranchBalance), still cached per session; balances and movements share the
// prefix so a settlement refreshes both.
export const linkedMoneySettingsQueryKeys = {
  detail: (tenantId: string) => ['business-settings', tenantId, 'linked-customers'] as const,
}

export const interBranchQueryKeys = {
  all: (tenantId: string) => ['inter-branch', tenantId] as const,
  balances: (tenantId: string) => ['inter-branch', tenantId, 'balances'] as const,
  /**
   * GET …/access (§9.8, L13-F1): cached for the session; the shared cache is cleared on a branch
   * switch, so the next read asks again.
   */
  /** Per user too: on a shared terminal one user's answer is never another's (linked-customers S6). */
  access: (tenantId: string, userId: string) => ['inter-branch', tenantId, 'access', userId] as const,
  /** `branchTenantId` null = every pair the user can see. */
  movements: (tenantId: string, branchTenantId: string | null) =>
    ['inter-branch', tenantId, 'movements', branchTenantId ?? 'all'] as const,
}

// ODD move-sale T2 (doc 79 §2, §3): per branch, person and sale; the preview also per target.
// Outside the 'sales' prefix on purpose: a broad sales invalidation must not re-run a preview
// (a new token) while the person is reviewing it.
export const saleMoveQueryKeys = {
  sale: (tenantId: string, userId: string, saleId: string) => ['sale-move', tenantId, userId, saleId] as const,
  eligibility: (tenantId: string, userId: string, saleId: string) =>
    ['sale-move', tenantId, userId, saleId, 'eligibility'] as const,
  preview: (tenantId: string, userId: string, saleId: string, targetTenantId: string) =>
    ['sale-move', tenantId, userId, saleId, 'preview', targetTenantId] as const,
}
