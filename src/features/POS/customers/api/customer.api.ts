import type { PaginatedResponse, ServerTableParams } from '@/core/shared/types/table.types'
import { http, type TenantContextBlobErrorConfig } from '@/core/shared/api/http'
import {
  customerStatementFallbackFileName,
  customerStatementFileRange,
  isCustomerStatementPdfBlob,
  parseCustomerStatementFileName,
  readCustomerStatementBlobError,
} from '../statement/customerStatementFile'
import type { CustomerStatementRange } from '../statement/customerStatementPeriod'
import { parseContentDispositionFileName } from '@/core/shared/utils/downloadFile'
import { mexicoCityToday } from '@/core/shared/utils/mexicoCityCalendar'
import { parseStoreCreditBalance } from '@/core/shared/payments/storeCredit'
import { parseCustomerMoveLink } from './customer-move.api'
import type { CustomerBulkSelection } from '../bulk/customerBulkSelection'
import type {
  CreateCustomerAddressPayload,
  CreateCustomerPayload,
  Customer,
  CustomerAddress,
  CustomerAddressBackendResponse,
  CustomerBackendListResponse,
  CustomerBackendResponse,
  CustomerCreditBlock,
  CustomerCreditSettings,
  LinkedStoreCredit,
  LinkedStoreCreditBranch,
  SharedCreditBlock,
  SharedCreditBranch,
  CustomerDetail,
  UpdateCustomerAddressPayload,
  UpdateCustomerCreditPayload,
  UpdateCustomerPayload,
} from '../interfaces/customer.types'
import type {
  CustomerListingBackendResponse,
  CustomerListingBackendRow,
  CustomerListingOption,
  CustomerListingOptionField,
  CustomerListingOptionsBackendResponse,
  CustomerListingPage,
  CustomerListingParams,
  CustomerListingRow,
  CustomerListingSortBy,
  CustomerListingSortOrder,
} from '../interfaces/customer-listing.types'

/** Values asked for each filter of the customers table (GET /customers/listing/options max 200). */
const LISTING_OPTIONS_LIMIT = 200

interface CustomerPaginationMeta {
  page: number
  limit: number
  total: number
  totalPages: number
}

function mapCustomer(item: CustomerBackendResponse): Customer {
  const firstName = item.firstName ?? ''
  const lastName = item.lastName ?? null
  const fullName = [firstName, lastName].filter(Boolean).join(' ')

  return {
    id: item.id,
    firstName,
    lastName,
    fullName,
    phoneCountryCode: item.phoneCountryCode ?? null,
    phone: item.phone ?? null,
    email: item.email ?? null,
    globalPriceListId: item.globalPriceListId ?? item.globalPriceList?.id ?? null,
    globalPriceListName: item.globalPriceList?.name ?? null,
    comments: item.comments ?? null,
    matchedPetName: item.matchedPetName ?? null,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  }
}

// customers-module T6: a row of GET /customers/listing. `metrics` stays absent without read:Sale
// (never filled with zeros), so the table can tell «no access» from «no sales».
function mapListingRow(item: CustomerListingBackendRow): CustomerListingRow {
  const firstName = item.firstName ?? ''
  const lastName = item.lastName ?? null
  const personName = [firstName, lastName].filter(Boolean).join(' ')
  const row: CustomerListingRow = {
    id: item.id,
    firstName,
    lastName,
    fullName: personName || item.businessName || '',
    businessName: item.businessName ?? null,
    phoneCountryCode: item.phoneCountryCode ?? null,
    phone: item.phone ?? null,
    email: item.email ?? null,
    globalPriceListId: item.globalPriceList?.id ?? null,
    globalPriceListName: item.globalPriceList?.name ?? null,
    rfc: item.rfc ?? null,
    fiscalRegime: item.fiscalRegime ?? null,
    isTrusted: item.isTrusted === true,
    createdAt: item.createdAt,
    archivedAt: item.archivedAt ?? null,
    primaryAddress: item.primaryAddress ?? null,
    activePetsCount: item.activePetsCount ?? 0,
    petSpecies: item.petSpecies ?? [],
    matchedPetName: item.matchedPetName ?? null,
  }
  if (item.matchedAddressId) row.matchedAddressId = item.matchedAddressId
  if (item.metrics) row.metrics = item.metrics
  // Handoff 72 §4: like `metrics`, the credit block stays absent without access.
  const credit = mapCreditBlock(item.credit)
  if (credit) row.credit = credit
  // Handoff 74 §7: every row carries the balance, no extra permission; absent = 0.
  row.storeCreditBalanceCents = parseStoreCreditBalance(item.storeCreditBalanceCents)
  // Handoff 76 §3.2: «En N sucursales»; absent or malformed = not linked.
  row.linkedBranchCount = parseLinkedBranchCount(item.linkedBranchCount)
  // ODD move-user-customer T4: a row moved to another branch; absent or null = as before.
  const movedTo = parseRowMovedTo(item.movedTo)
  if (movedTo) row.movedToBranch = movedTo
  return row
}

/** Handoff 76 §3.2: a non-negative integer, else 0 (not linked). */
function parseLinkedBranchCount(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : 0
}

function mapAddress(item: CustomerAddressBackendResponse): CustomerAddress {
  return {
    id: item.id,
    customerId: item.customerId,
    street: item.street,
    exteriorNumber: item.exteriorNumber ?? null,
    interiorNumber: item.interiorNumber ?? null,
    zipCode: item.zipCode ?? null,
    neighborhood: item.neighborhood ?? null,
    municipality: item.municipality ?? null,
    city: item.city ?? null,
    state: item.state ?? null,
    // The backend may omit latitude/longitude on legacy rows; normalize missing
    // values to `null` so the AddressMapPicker can v-model against the entity
    // directly (design §5.3).
    latitude: item.latitude ?? null,
    longitude: item.longitude ?? null,
    // Handoff 49 §2 (D26): the same columns the chatbot fills and the delivery route shows.
    visualReferences: item.visualReferences ?? null,
    carrierPhone: item.carrierPhone ?? null,
    label: item.label ?? null,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  }
}

const intOrNull = (value: unknown): number | null =>
  typeof value === 'number' && Number.isInteger(value) ? value : null

const isCents = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

function mapSharedCreditBranch(raw: unknown): SharedCreditBranch | null {
  if (!raw || typeof raw !== 'object') return null
  const row = raw as Record<string, unknown>
  if (typeof row.name !== 'string' || !row.name) return null
  if (row.tenantId !== null && typeof row.tenantId !== 'string') return null
  if (!isCents(row.openDebtCents) || !isCents(row.overdueDebtCents)) return null
  return { tenantId: row.tenantId, name: row.name, openDebtCents: row.openDebtCents, overdueDebtCents: row.overdueDebtCents }
}

/** Handoff 76 §9.6: the group totals, or `undefined` when absent or malformed (never invented). */
function mapSharedCredit(raw: unknown): SharedCreditBlock | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const shared = raw as Record<string, unknown>
  if (!isCents(shared.openDebtCents) || !isCents(shared.overdueDebtCents)) return undefined
  const available = shared.availableCents
  if (available !== null && !(typeof available === 'number' && Number.isSafeInteger(available))) return undefined
  const branches = Array.isArray(shared.branches) ? shared.branches : []
  return {
    openDebtCents: shared.openDebtCents,
    overdueDebtCents: shared.overdueDebtCents,
    availableCents: available,
    branches: branches.map(mapSharedCreditBranch).filter((row): row is SharedCreditBranch => row !== null),
  }
}

/** Handoff 76 §9.7: the per-branch store credit, or `undefined` when absent or malformed. */
export function mapLinkedStoreCredit(raw: unknown): LinkedStoreCredit | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const block = raw as Record<string, unknown>
  if (!isCents(block.totalAvailableCents) || !Array.isArray(block.branches)) return undefined
  const branches: LinkedStoreCreditBranch[] = []
  for (const item of block.branches) {
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    if (typeof row.tenantId !== 'string' || typeof row.name !== 'string' || !isCents(row.balanceCents)) continue
    branches.push({ tenantId: row.tenantId, name: row.name, balanceCents: row.balanceCents, current: row.current === true })
  }
  if (branches.length === 0) return undefined
  return { totalAvailableCents: block.totalAvailableCents, branches }
}

/** Handoff 72 §4: the credit block, or `undefined` when absent or malformed (never invented). */
export function mapCreditBlock(raw: unknown): CustomerCreditBlock | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const block = raw as Record<string, unknown>
  if (typeof block.enabled !== 'boolean' || typeof block.days !== 'number') return undefined
  // Handoff 76 §9.6: only when the server sends it; absent keeps the block exactly as before.
  const shared = mapSharedCredit(block.shared)
  return {
    enabled: block.enabled,
    limitCents: intOrNull(block.limitCents),
    days: block.days,
    note: typeof block.note === 'string' && block.note.length > 0 ? block.note : null,
    openDebtCents: intOrNull(block.openDebtCents) ?? 0,
    overdueDebtCents: intOrNull(block.overdueDebtCents) ?? 0,
    availableCents: intOrNull(block.availableCents),
    source: block.source === 'CUSTOMER' ? 'CUSTOMER' : 'BRANCH',
    ...(shared ? { shared } : {}),
  }
}

/** Handoff 72 §3: the own credit columns, only when the response carries at least one of them. */
function mapCreditSettings(item: CustomerBackendResponse): CustomerCreditSettings | undefined {
  const keys = ['creditEnabled', 'creditLimitCents', 'creditDays', 'creditNote'] as const
  if (!keys.some((key) => key in item)) return undefined
  return {
    creditEnabled: typeof item.creditEnabled === 'boolean' ? item.creditEnabled : null,
    creditLimitCents: intOrNull(item.creditLimitCents),
    creditDays: intOrNull(item.creditDays),
    creditNote: typeof item.creditNote === 'string' && item.creditNote.length > 0 ? item.creditNote : null,
  }
}

function mapCustomerDetail(item: CustomerBackendResponse): CustomerDetail {
  const credit = mapCreditBlock(item.credit)
  const creditSettings = mapCreditSettings(item)
  const linkedStoreCredit = mapLinkedStoreCredit(item.linkedStoreCredit)
  const movedTo = parseCustomerMoveLink(item.movedTo)
  const movedFrom = parseCustomerMoveLink(item.movedFrom)
  return {
    ...mapCustomer(item),
    businessName: item.businessName ?? null,
    fiscalZipCode: item.fiscalZipCode ?? null,
    rfc: item.rfc ?? null,
    fiscalRegime: item.fiscalRegime ?? null,
    billingStreet: item.billingStreet ?? null,
    billingExteriorNumber: item.billingExteriorNumber ?? null,
    billingInteriorNumber: item.billingInteriorNumber ?? null,
    billingZipCode: item.billingZipCode ?? null,
    billingNeighborhood: item.billingNeighborhood ?? null,
    billingMunicipality: item.billingMunicipality ?? null,
    billingCity: item.billingCity ?? null,
    billingState: item.billingState ?? null,
    addresses: (item.addresses ?? []).map(mapAddress),
    ...(typeof item.activePetsCount === 'number' ? { activePetsCount: item.activePetsCount } : {}),
    // Handoff 32 §4: only a real boolean; absent stays unknown, never «not trusted».
    ...(typeof item.isTrusted === 'boolean' ? { isTrusted: item.isTrusted } : {}),
    // Handoff 49 §1.3: absent on older responses, which then read as active.
    archivedAt: item.archivedAt ?? null,
    archivedBy: item.archivedBy ?? null,
    ...(credit ? { credit } : {}),
    ...(creditSettings ? { creditSettings } : {}),
    // Handoff 74 §7: «Saldo a favor», no extra permission; absent or malformed = 0.
    storeCreditBalanceCents: parseStoreCreditBalance(item.storeCreditBalanceCents),
    // Handoff 76 §9.7: only with «Saldo a favor compartido» on and a real group; absent = as before.
    ...(linkedStoreCredit ? { linkedStoreCredit } : {}),
    // Doc 80 §4.4: the move trail; absent or unusable = no keys (exactly as before).
    ...(movedTo ? { movedTo } : {}),
    ...(movedFrom ? { movedFrom } : {}),
  }
}

/**
 * Doc 80 §4.4 (backend 7cef17cf): `movedTo { tenantId, name, customerId }` or null on each
 * `GET /customers?search=` row (moved-archived rows only come with a search); null when unusable.
 */
function parseRowMovedTo(raw: unknown): { tenantId: string | null; name: string | null; customerId: string | null } | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  const str = (field: unknown) => (typeof field === 'string' && field ? field : null)
  const tenantId = str(value.tenantId)
  const name = str(value.name)
  return tenantId || name ? { tenantId, name, customerId: str(value.customerId) } : null
}

function mapPagination(meta: CustomerPaginationMeta): PaginatedResponse<Customer>['pagination'] {
  return {
    pageIndex: meta.page - 1,
    pageSize: meta.limit,
    totalCount: meta.total,
    pageCount: meta.totalPages,
  }
}

function isPaginatedResponse(
  response: CustomerBackendListResponse | CustomerBackendResponse[],
): response is CustomerBackendListResponse {
  return !Array.isArray(response) && Array.isArray(response.data) && !!response.meta
}

function mapArrayResponse<T>(response: T[] | { data: T[] }): T[] {
  return Array.isArray(response) ? response : response.data
}

// The search term is filtered by the server (`GET /customers?search=`, handoff 27
// §4), pets included, so it is never re-filtered here: a customer matched only
// through a pet name has no own field containing the term. Only sorting is local.
function applyLocalSorting(rows: Customer[], params: ServerTableParams): Customer[] {
  const filtered = [...rows]

  if (params.sorting?.length) {
    const sort = params.sorting[0]

    if (sort) {
      filtered.sort((a, b) => {
        const aValue = a[sort.id as keyof Customer]
        const bValue = b[sort.id as keyof Customer]

        if (typeof aValue === 'string' && typeof bValue === 'string') {
          return sort.desc ? bValue.localeCompare(aValue) : aValue.localeCompare(bValue)
        }

        return 0
      })
    }
  }

  return filtered
}

export const customerApi = {
  async getPaginated(params: ServerTableParams): Promise<PaginatedResponse<Customer>> {
    const page = params.pageIndex + 1
    const limit = params.pageSize
    // Trimmed; omitted when empty so a caller without a term gets every customer.
    const search = params.globalFilter?.trim() ?? ''

    const { data } = await http.get<CustomerBackendListResponse | CustomerBackendResponse[]>(
      '/customers',
      {
        params: {
          page,
          limit,
          ...(search ? { search } : {}),
          ...(params.sorting?.[0]
            ? {
                sortBy: params.sorting[0].id,
                sortOrder: params.sorting[0].desc ? 'desc' : 'asc',
              }
            : {}),
        },
      },
    )

    // Handoff 76 §3.2: these rows carry `linkedBranchCount` too.
    const mapItem = (item: CustomerBackendResponse): Customer => {
      const movedTo = parseRowMovedTo(item.movedTo)
      return {
        ...mapCustomer(item),
        linkedBranchCount: parseLinkedBranchCount(item.linkedBranchCount),
        ...(movedTo ? { movedToBranch: movedTo } : {}),
      }
    }
    if (isPaginatedResponse(data)) {
      return {
        data: data.data.map(mapItem),
        pagination: mapPagination(data.meta),
      }
    }

    const rows = data.map(mapItem)
    const filteredRows = applyLocalSorting(rows, params)
    const totalCount = filteredRows.length
    const pageCount = Math.ceil(totalCount / params.pageSize) || 1
    const start = params.pageIndex * params.pageSize
    const pagedRows = filteredRows.slice(start, start + params.pageSize)

    return {
      data: pagedRows,
      pagination: {
        pageIndex: params.pageIndex,
        pageSize: params.pageSize,
        totalCount,
        pageCount,
      },
    }
  },

  /**
   * customers-module T6 (handoff 32 §1): the customers table — server paging, sorting, filters and
   * the totals of the whole filter. `params` go as given (the caller builds them from the filters
   * schema); GET /customers above stays the POS selector array.
   */
  async listCustomersListing(params: CustomerListingParams): Promise<CustomerListingPage> {
    const { data } = await http.get<CustomerListingBackendResponse>('/customers/listing', { params })
    return {
      data: data.data.map(mapListingRow),
      pagination: mapPagination(data.pagination),
      filterSummary: data.filterSummary,
    }
  },

  /** Distinct values of a location or fiscal field with their customer count, most used first. */
  async listCustomerListingOptions(
    field: CustomerListingOptionField,
    q?: string,
  ): Promise<CustomerListingOption[]> {
    const term = q?.trim() ?? ''
    const { data } = await http.get<CustomerListingOptionsBackendResponse>('/customers/listing/options', {
      params: { field, ...(term ? { q: term } : {}), limit: LISTING_OPTIONS_LIMIT },
    })
    return data.data
  },

  async getById(customerId: string): Promise<CustomerDetail> {
    const { data } = await http.get<CustomerBackendResponse>(`/customers/${customerId}`)
    return mapCustomerDetail(data)
  },

  async create(payload: CreateCustomerPayload): Promise<CustomerDetail> {
    const { data } = await http.post<CustomerBackendResponse>('/customers', payload)
    return mapCustomerDetail(data)
  },

  /**
   * Handoff 72 §3: PATCH only the credit keys that changed (absent = unchanged, `null` = back to the
   * branch). Needs update:CustomerCredit; without it the server answers 403 CUSTOMER_CREDIT_FORBIDDEN.
   */
  async updateCredit(customerId: string, payload: UpdateCustomerCreditPayload): Promise<CustomerDetail> {
    const keys = ['creditEnabled', 'creditLimitCents', 'creditDays', 'creditNote'] as const
    const wire: UpdateCustomerCreditPayload = {}
    for (const key of keys) if (payload[key] !== undefined) Object.assign(wire, { [key]: payload[key] })
    const { data } = await http.patch<CustomerBackendResponse>(`/customers/${customerId}`, wire)
    return mapCustomerDetail(data)
  },

  async update(customerId: string, payload: UpdateCustomerPayload): Promise<CustomerDetail> {
    const { data } = await http.patch<CustomerBackendResponse>(`/customers/${customerId}`, payload)
    return mapCustomerDetail(data)
  },

  /** `409 CUSTOMER_HAS_OPEN_DEBT` while the customer owes money (handoff 49 §1.1). */
  async remove(customerId: string): Promise<void> {
    await http.delete(`/customers/${customerId}`)
  },

  /**
   * Handoff 49 §1.2 (D14): hides the customer from the list and the POS pickers; sales, debt, pets
   * and addresses stay. `update:Customer`, no body, idempotent; answers the customer detail.
   */
  async archive(customerId: string): Promise<CustomerDetail> {
    const { data } = await http.post<CustomerBackendResponse>(`/customers/${customerId}/archive`)
    return mapCustomerDetail(data)
  },

  /** Handoff 49 §1.2: undoes «Archivar» (idempotent); answers the customer detail. */
  async restore(customerId: string): Promise<CustomerDetail> {
    const { data } = await http.post<CustomerBackendResponse>(`/customers/${customerId}/restore`)
    return mapCustomerDetail(data)
  },

  // ── Addresses ─────────────────────────────────────────────

  async getAddresses(customerId: string): Promise<CustomerAddress[]> {
    const { data } = await http.get<
      CustomerAddressBackendResponse[] | { data: CustomerAddressBackendResponse[] }
    >(`/customers/${customerId}/addresses`)
    return mapArrayResponse(data).map(mapAddress)
  },

  async createAddress(
    customerId: string,
    payload: CreateCustomerAddressPayload,
  ): Promise<CustomerAddress> {
    const { data } = await http.post<CustomerAddressBackendResponse>(
      `/customers/${customerId}/addresses`,
      payload,
    )
    return mapAddress(data)
  },

  async updateAddress(
    customerId: string,
    addressId: string,
    payload: UpdateCustomerAddressPayload,
  ): Promise<CustomerAddress> {
    const { data } = await http.patch<CustomerAddressBackendResponse>(
      `/customers/${customerId}/addresses/${addressId}`,
      payload,
    )
    return mapAddress(data)
  },

  async removeAddress(customerId: string, addressId: string): Promise<void> {
    await http.delete(`/customers/${customerId}/addresses/${addressId}`)
  },

  /**
   * Handoff 29: the customer account statement PDF for `[from, to)` (`read:Sale`). Downloaded as
   * a Blob; only a 200 real PDF is returned (never a half or JSON file). A JSON error inside the
   * Blob is read so the caller can tell 400 / 404 CUSTOMER_NOT_FOUND / 500 apart.
   */
  async getStatementPdf(
    customerId: string,
    range: CustomerStatementRange,
    options: { signal?: AbortSignal } = {},
  ): Promise<CustomerStatementPdf> {
    try {
      const config: TenantContextBlobErrorConfig = {
        params: { from: range.from, to: range.to },
        responseType: 'blob',
        signal: options.signal,
        tenantContextBlobError: true,
      }
      const response = await http.get<Blob>(
        `/customers/${encodeURIComponent(customerId)}/statement/pdf`,
        config,
      )
      if (response.status !== 200) throw new Error('CUSTOMER_STATEMENT_UNEXPECTED_STATUS')
      const blob = response.data
      if (!(blob instanceof Blob) || !(await isCustomerStatementPdfBlob(blob))) {
        throw new Error('CUSTOMER_STATEMENT_NON_PDF_BODY')
      }
      return {
        blob,
        fileName: parseCustomerStatementFileName(
          response.headers?.['content-disposition'] ?? null,
          customerStatementFallbackFileName(customerId, range),
        ),
      }
    } catch (error) {
      throw await readCustomerStatementBlobError(error)
    }
  },

  /**
   * customers-bulk-actions (handoff 33 §1): the CSV of the selection (read:Customer +
   * export:Customer). Through the authenticated client as a Blob — never a bare link.
   */
  async bulkExportCustomers(
    body: CustomerBulkExportBody,
    options: { signal?: AbortSignal } = {},
  ): Promise<CustomerBulkFile> {
    return postBulkFile('/customers/bulk/export', body, options.signal, {
      extension: '.csv',
      fallback: `clientes-${mexicoCityToday().toString()}.csv`,
    })
  },

  /**
   * customers-bulk-actions (handoff 33 §2): one statement PDF per customer in a ZIP (read:Sale +
   * read:Customer). Synchronous on the server (~10 s for 50); the signal cancels it.
   */
  async bulkCustomerStatements(
    body: CustomerBulkStatementsBody,
    options: { signal?: AbortSignal } = {},
  ): Promise<CustomerBulkFile> {
    return postBulkFile('/customers/bulk/statements', body, options.signal, {
      extension: '.zip',
      // Server name first (handoff 49 §7); this one only without Content-Disposition.
      fallback: `estados-de-cuenta-${customerStatementFileRange(body)}.zip`,
    })
  },
}

/** A bulk POST answered with a file: only a 200 Blob is returned; a JSON error in a Blob is read. */
async function postBulkFile(
  path: string,
  body: CustomerBulkExportBody | CustomerBulkStatementsBody,
  signal: AbortSignal | undefined,
  name: { extension: string; fallback: string },
): Promise<CustomerBulkFile> {
  try {
    const config: TenantContextBlobErrorConfig = {
      responseType: 'blob',
      signal,
      tenantContextBlobError: true,
    }
    const response = await http.post<Blob>(path, body, config)
    if (response.status !== 200 || !(response.data instanceof Blob)) {
      throw new Error('CUSTOMER_BULK_UNEXPECTED_RESPONSE')
    }
    return {
      blob: response.data,
      fileName: parseContentDispositionFileName(
        response.headers?.['content-disposition'] ?? null,
        name.fallback,
        name.extension,
      ),
    }
  } catch (error) {
    throw await readCustomerStatementBlobError(error)
  }
}

export interface CustomerStatementPdf {
  blob: Blob
  fileName: string
}

export interface CustomerBulkExportBody {
  selection: CustomerBulkSelection
  sortBy?: CustomerListingSortBy
  sortOrder?: CustomerListingSortOrder
}

export interface CustomerBulkStatementsBody {
  selection: CustomerBulkSelection
  /** First included day (YYYY-MM-DD, Mexico City). */
  from: string
  /** Exclusive end, as the single statement. */
  to: string
}

export interface CustomerBulkFile {
  blob: Blob
  fileName: string
}
