/**
 * Employees API module — WU-02
 *
 * Rules:
 * - NEVER send tenantId in params/body/headers (backend reads from JWT)
 * - Status filter query params are LOWERCASE: 'active' | 'terminated' | 'all'
 * - Backend status enum in Employee objects is UPPERCASE: ACTIVE, ON_LEAVE, TERMINATED
 * - Backend response shape: { data, total, page, limit, pageSize }
 * - mapPaginated adapts to PaginatedResponse<T> consumed by useServerTable
 */

import { http } from '@/core/shared/api/http'
import type { PaginatedResponse, ServerTableParams } from '@/core/shared/types/table.types'
import { uploadMultipart } from '@/core/shared/api/multipart'
import { EMPLOYEE_STATUS_FILTER } from '../constants/employee.constants'
import type { EmployeeStatusFilterValue } from '../constants/employee.constants'
import type {
  Employee,
  EmployeesBackendList,
  CreateEmployeeDto,
  UpdateEmployeeDto,
  TerminateEmployeeDto,
  AddSalaryChangeDto,
  AddPositionChangeDto,
  SalaryChange,
  PositionChange,
  EmployeeDocument,
  TimeOffRequest,
  VacationBalance,
  EmergencyContact,
  ReviewTimeOffDto,
  CreateEmergencyContactDto,
  UpdateEmergencyContactDto,
  CreateTimeOffDto,
} from '../interfaces/employee.types'
import type { SaveWorkCalendarPayload, WorkCalendar } from '../interfaces/workCalendar.types'

// ─── Document query param types ───────────────────────────────────────────────

export interface GetDocumentsParams {
  /** Filter by category */
  category?: string
  /** Documents expiring within N days */
  expiringWithinDays?: number
  /** 1-indexed page number */
  page?: number
  /** Items per page */
  pageSize?: number
}

/** Backend shape for paginated documents list */
export interface DocumentsBackendList {
  data: EmployeeDocument[]
  total: number
  page: number
  limit: number
  pageSize?: number
}

// ─── Query param types ────────────────────────────────────────────────────────

export type EmployeeStatusFilter = EmployeeStatusFilterValue

export interface EmployeesListParams {
  /** Lowercase status filter — NOT the backend enum value */
  status?: EmployeeStatusFilter
  /**
   * Free text, sent as typed (trimmed). AUTH-RRHH-07: the server splits it on
   * spaces and every word must match the first name, last name or employee
   * number, so «Luis Andrade» and «andrade luis» both work.
   */
  search?: string
  /** Filter by manager UUID */
  managerId?: string
  /**
   * 0-based page index (matches `useServerTable`'s `ServerTableParams.pageIndex`).
   * `list()` translates this to the 1-indexed `page` query param the backend expects.
   */
  pageIndex?: number
  /** Number of items per page */
  pageSize?: number
}

// ─── Adapter ──────────────────────────────────────────────────────────────────

/**
 * Adapt the backend { data, total, page, limit, pageSize } shape
 * to PaginatedResponse<T> consumed by useServerTable.
 *
 * Key: pageCount = ceil(total / pageSize) — NOT provided by backend.
 * pageIndex is 0-based; backend page is 1-based.
 */
export function mapPaginated<T>(raw: {
  data: T[]
  total: number
  page: number
  limit: number
  pageSize: number
}): PaginatedResponse<T> {
  return {
    data: raw.data,
    pagination: {
      pageIndex: raw.page - 1,
      pageSize: raw.pageSize,
      totalCount: raw.total,
      pageCount: Math.ceil(raw.total / raw.pageSize),
    },
  }
}

/**
 * Normalize backend employee payloads to the frontend Employee contract.
 *
 * Some backend responses expose firstName/lastName instead of fullName. The list
 * UI relies on fullName for avatars, links, and manager labels, so derive it
 * defensively before rows reach Vue render functions.
 */
export function normalizeEmployee(raw: Employee & {
  firstName?: string | null
  lastName?: string | null
}): Employee {
  const apiFullName = typeof raw.fullName === 'string' ? raw.fullName.trim() : ''
  const derivedFullName = [raw.firstName, raw.lastName]
    .filter((part): part is string => typeof part === 'string' && part.trim() !== '')
    .map((part) => part.trim())
    .join(' ')

  return {
    ...raw,
    fullName: apiFullName || derivedFullName || raw.employeeNumber || 'Colaborador',
  }
}

// ─── Expiring documents adapter (REQ-6) ────────────────────────────────────────

/**
 * Whitelist for server-side sorting on GET /admin/employees-documents/expiring.
 * Spanish column id → backend sortBy. `restante` maps to `expiresAt` because
 * days-remaining is client-derived and monotonic with `expiresAt` for a fixed
 * "now" — sorting by the raw expiry is equivalent. `documento` has no mapping:
 * a lookup miss omits sortBy/sortOrder entirely (also covers empty `sorting`).
 */
export const EXPIRING_DOCUMENTS_SORT_MAP: Record<string, string> = {
  vencimiento: 'expiresAt',
  restante: 'expiresAt',
  categoria: 'category',
  colaborador: 'employeeName',
}

/**
 * Row type for the tenant-wide expiring documents endpoint: an EmployeeDocument
 * with the employee name/number resolved server-side (removes the frontend
 * `listForPicker` >100-cap name-resolution query).
 */
export type ExpiringDocumentItem = EmployeeDocument & {
  fullName: string
  employeeNumber: string
}

/** Backend shape for the paginated expiring documents endpoint. */
export interface ExpiringDocumentsBackendPage {
  data: ExpiringDocumentItem[]
  meta: { total: number; page: number; limit: number; totalPages: number }
}

/**
 * Adapt the backend `{ data, meta: { total, page, limit, totalPages } }` shape
 * to PaginatedResponse<T> consumed by useServerTable. Backend page is 1-based;
 * pageIndex is 0-based. Mirrors users.api.ts meta reader (not employees'
 * flat mapPaginated).
 */
export function mapExpiringDocumentsPaginated(
  raw: ExpiringDocumentsBackendPage,
): PaginatedResponse<ExpiringDocumentItem> {
  return {
    data: raw.data,
    pagination: {
      pageIndex: raw.meta.page - 1,
      pageSize: raw.meta.limit,
      totalCount: raw.meta.total,
      pageCount: raw.meta.totalPages,
    },
  }
}

// ─── API object ───────────────────────────────────────────────────────────────

export const employeesApi = {
  /**
   * GET /admin/employees — paginated employee list with filters.
   *
   * Only sends params that have values (no undefined keys in the request).
   * NEVER sends tenantId. Never sends a sort param (sorting descoped pending
   * backend `sortBy`/`sortOrder` support — see design.md Open Question #1).
   *
   * `pageIndex` is 0-based; this method translates to the 1-indexed `page`
   * query param the backend expects.
   */
  async list(params: EmployeesListParams): Promise<PaginatedResponse<Employee>> {
    // Build clean params object — omit undefined/empty values
    const queryParams: Record<string, unknown> = {
      page: (params.pageIndex ?? 0) + 1,
      pageSize: params.pageSize ?? 10,
    }

    if (params.status && params.status !== EMPLOYEE_STATUS_FILTER.ALL) {
      queryParams.status = params.status
    } else if (params.status === EMPLOYEE_STATUS_FILTER.ALL) {
      // 'all' means no status filter — some backends ignore it, some need it
      // Send it explicitly to communicate intent
      queryParams.status = EMPLOYEE_STATUS_FILTER.ALL
    }

    if (params.search && params.search.trim() !== '') {
      queryParams.search = params.search.trim()
    }

    if (params.managerId) {
      queryParams.managerId = params.managerId
    }

    const { data } = await http.get<EmployeesBackendList>('/admin/employees', {
      params: queryParams,
    })

    return mapPaginated({
      ...data,
      data: data.data.map(normalizeEmployee),
    })
  },

  /**
   * GET /admin/employees/:id — single employee detail.
   */
  async getById(id: string): Promise<Employee> {
    const { data } = await http.get<Employee>(`/admin/employees/${id}`)
    return normalizeEmployee(data)
  },

  /**
   * GET /admin/employees — active employees for manager picker.
   * Returns raw array (no pagination needed for picker use).
   */
  async listForPicker(search: string): Promise<Employee[]> {
    const { data } = await http.get<EmployeesBackendList>('/admin/employees', {
      params: {
        status: EMPLOYEE_STATUS_FILTER.ACTIVE,
        pageSize: 100,
        ...(search.trim() ? { search: search.trim() } : {}),
      },
    })
    return data.data.map(normalizeEmployee)
  },

  /**
   * POST /admin/employees — create a new employee.
   *
   * Requires create:Employee permission. Returns 201 with the created Employee.
   * NEVER sends tenantId — extracted from JWT by TenantContextGuard.
   *
   * Possible domain errors (via EMPLOYEE_ERROR_MAP):
   * - EMPLOYEE_NUMBER_CONFLICT (409): employeeNumber already exists in tenant
   * - EMPLOYEE_NOT_FOUND (404): managerId refers to non-existent employee
   */
  async create(dto: CreateEmployeeDto): Promise<Employee> {
    const { data } = await http.post<Employee>('/admin/employees', dto)
    return normalizeEmployee(data)
  },

  /**
   * PATCH /admin/employees/:id — partial update of an employee.
   *
   * Requires update:Employee permission. Returns 200 with the updated Employee.
   * NEVER sends tenantId.
   *
   * Possible domain errors:
   * - EMPLOYEE_NOT_FOUND (404)
   * - EMPLOYEE_NUMBER_CONFLICT (409): new employeeNumber already taken
   * - MANAGER_SELF_REFERENCE (400): cannot set self as manager
   * - MANAGER_CYCLE (400): would create a cycle in the org chart
   */
  async update(id: string, dto: UpdateEmployeeDto): Promise<Employee> {
    const { data } = await http.patch<Employee>(`/admin/employees/${id}`, dto)
    return normalizeEmployee(data)
  },

  /**
   * POST /admin/employees/:id/terminate — terminate (give baja to) an employee.
   *
   * Requires update:Employee permission. Returns 200 with the updated Employee.
   * Body: { terminationDate, terminationReason } — both required.
   *
   * Possible domain errors:
   * - EMPLOYEE_NOT_FOUND (404)
   * - EMPLOYEE_ALREADY_TERMINATED (409): employee status is already TERMINATED
   */
  async terminate(id: string, dto: TerminateEmployeeDto): Promise<Employee> {
    const { data } = await http.post<Employee>(`/admin/employees/${id}/terminate`, dto)
    return normalizeEmployee(data)
  },

  /**
   * POST /admin/employees/:id/reactivate — reactivate a terminated employee.
   *
   * Requires update:Employee permission. Returns 200 with the updated Employee.
   * No request body (backend ignores body).
   *
   * Possible domain errors:
   * - EMPLOYEE_NOT_FOUND (404)
   * - EMPLOYEE_NOT_TERMINATED (409): employee is not in TERMINATED status
   */
  async reactivate(id: string): Promise<Employee> {
    const { data } = await http.post<Employee>(`/admin/employees/${id}/reactivate`, {})
    return normalizeEmployee(data)
  },

  // ─── Org chart — WU-08 ────────────────────────────────────────────────────

  /**
   * GET /admin/employees/:id/subordinates
   *
   * Requires read:Employee permission.
   * Returns array of direct subordinates (NOT recursive).
   * Salary stripping applied server-side.
   * NEVER sends tenantId.
   */
  async getSubordinates(id: string): Promise<Employee[]> {
    const { data } = await http.get<Employee[]>(`/admin/employees/${id}/subordinates`)
    return data.map(normalizeEmployee)
  },

  /**
   * GET /admin/employees/:id/manager-chain
   *
   * Requires read:Employee permission.
   * Returns array of Employee from direct manager to top (max 50 levels).
   * Salary stripping applied server-side.
   * NEVER sends tenantId.
   */
  async getManagerChain(id: string): Promise<Employee[]> {
    const { data } = await http.get<Employee[]>(`/admin/employees/${id}/manager-chain`)
    return data.map(normalizeEmployee)
  },

  // ─── Salary history — WU-07 ────────────────────────────────────────────────

  /**
   * GET /admin/employees/:employeeId/salary-history
   *
   * Requires read:EmployeeSalary permission.
   * Returns array of EmployeeSalaryHistory ordered by effectiveFrom desc.
   */
  async getSalaryHistory(employeeId: string): Promise<SalaryChange[]> {
    const { data } = await http.get<SalaryChange[]>(
      `/admin/employees/${employeeId}/salary-history`,
    )
    return data
  },

  /**
   * POST /admin/employees/:employeeId/salary-history
   *
   * Requires create:EmployeeSalary permission. Returns 201 with created entry.
   * Atomic operation: creates history row AND updates currentSalaryCents + currency on Employee.
   * NEVER send tenantId.
   */
  async addSalaryChange(employeeId: string, dto: AddSalaryChangeDto): Promise<SalaryChange> {
    const { data } = await http.post<SalaryChange>(
      `/admin/employees/${employeeId}/salary-history`,
      dto,
    )
    return data
  },

  // ─── Position history — WU-07 ──────────────────────────────────────────────

  /**
   * GET /admin/employees/:employeeId/position-history
   *
   * Requires read:Employee permission.
   * Returns array of EmployeePositionHistory ordered by effectiveFrom desc.
   */
  async getPositionHistory(employeeId: string): Promise<PositionChange[]> {
    const { data } = await http.get<PositionChange[]>(
      `/admin/employees/${employeeId}/position-history`,
    )
    return data
  },

  /**
   * POST /admin/employees/:employeeId/position-history
   *
   * Requires update:Employee permission. Returns 201 with created entry.
   * AUTH-RRHH-08: the employee changes only when the change is already in
   * effect; the response carries `scheduled: true` when effectiveFrom is after
   * today (Mexico City).
   * NEVER send tenantId.
   */
  async addPositionChange(employeeId: string, dto: AddPositionChangeDto): Promise<PositionChange> {
    const { data } = await http.post<PositionChange>(
      `/admin/employees/${employeeId}/position-history`,
      dto,
    )
    return data
  },

  // ─── Documents — WU-09 ────────────────────────────────────────────────────

  /**
   * GET /admin/employees/:employeeId/documents
   *
   * Requires read:EmployeeDocument permission.
   * Returns paginated list of EmployeeDocument.
   * Optional filters: category, expiringWithinDays, page, pageSize.
   * NEVER send tenantId.
   */
  async getDocuments(
    employeeId: string,
    params?: GetDocumentsParams,
  ): Promise<DocumentsBackendList> {
    const queryParams: Record<string, unknown> = {
      page: params?.page ?? 1,
      pageSize: params?.pageSize ?? 20,
    }
    if (params?.category) queryParams.category = params.category
    if (params?.expiringWithinDays) queryParams.expiringWithinDays = params.expiringWithinDays

    const { data } = await http.get<DocumentsBackendList>(
      `/admin/employees/${employeeId}/documents`,
      { params: queryParams },
    )
    return data
  },

  /**
   * POST /admin/employees/:employeeId/documents — upload a document.
   *
   * Requires create:EmployeeDocument permission. Returns 201 with created EmployeeDocument.
   * MUST use multipart/form-data (uploadMultipart helper).
   * FormData fields: file (binary), category, expiresAt?, notes?.
   * NEVER send tenantId. NEVER manually set Content-Type.
   */
  async uploadDocument(employeeId: string, formData: FormData): Promise<EmployeeDocument> {
    return uploadMultipart<EmployeeDocument>(
      `/admin/employees/${employeeId}/documents`,
      formData,
    )
  },

  /**
   * GET /admin/employees/:employeeId/documents/:docId/download
   *
   * Requires read:EmployeeDocument permission.
   * Returns { fileId } — caller uses fileId to call downloadFile('/files/' + fileId).
   */
  async downloadDocumentInfo(
    employeeId: string,
    docId: string,
  ): Promise<{ fileId: string }> {
    const { data } = await http.get<{ fileId: string }>(
      `/admin/employees/${employeeId}/documents/${docId}/download`,
    )
    return data
  },

  /**
   * DELETE /admin/employees/:employeeId/documents/:docId
   *
   * Requires delete:EmployeeDocument permission. Returns 204 No Content.
   * Backend best-efforts blob deletion in DO Spaces — logs but does NOT
   * throw if blob delete fails.
   * NEVER send tenantId.
   */
  async deleteDocument(employeeId: string, docId: string): Promise<void> {
    await http.delete(`/admin/employees/${employeeId}/documents/${docId}`)
  },

  /**
   * GET /admin/employees-documents/expiring — Tenant-wide expiring documents
   *
   * Requires read:EmployeeDocument permission.
   * Route uses HYPHEN (employees-documents) and is NOT under /:employeeId — tenant-wide view.
   * SERVER-SIDE pagination/search/sort (backend contract evidence):
   *   - `daysUntilExpiry` (parseInt server-side, default 30)
   *   - `page` = params.pageIndex + 1 (0-based → 1-based)
   *   - `limit` = min(params.pageSize, 100) — backend caps at 100
   *   - `search` omitted when globalFilter < 2 chars (SEARCH_QUERY_TOO_SHORT guard)
   *   - `sortBy`/`sortOrder` from EXPIRING_DOCUMENTS_SORT_MAP whitelist; miss → omitted
   * Response shape: { data, meta: { total, page, limit, totalPages } } — see
   * mapExpiringDocumentsPaginated. Items carry server-resolved fullName/employeeNumber.
   * NEVER send tenantId.
   */
  async getExpiringDocumentsPaginated(
    params: ServerTableParams,
    daysUntilExpiry: number,
  ): Promise<PaginatedResponse<ExpiringDocumentItem>> {
    const queryParams: Record<string, unknown> = {
      daysUntilExpiry,
      page: params.pageIndex + 1,
      limit: Math.min(params.pageSize, 100),
    }

    // Server rejects searches shorter than 2 chars (SEARCH_QUERY_TOO_SHORT);
    // omit `search` to keep the list unfiltered (mirrors users.api.ts).
    if (params.globalFilter && params.globalFilter.length >= 2) {
      queryParams.search = params.globalFilter
    }

    const sort = params.sorting?.[0]
    const sortBy = sort ? EXPIRING_DOCUMENTS_SORT_MAP[sort.id] : undefined
    if (sort && sortBy) {
      queryParams.sortBy = sortBy
      queryParams.sortOrder = sort.desc ? 'desc' : 'asc'
    }

    const { data } = await http.get<ExpiringDocumentsBackendPage>(
      '/admin/employees-documents/expiring',
      { params: queryParams },
    )
    return mapExpiringDocumentsPaginated(data)
  },

  // ─── Time-off — WU-10 ────────────────────────────────────────────────────

  /**
   * GET /admin/employees/:employeeId/time-off
   *
   * Requires read:EmployeeTimeOff permission.
   * Returns paginated list of EmployeeTimeOff.
   * SICK reason is null if caller lacks read:EmployeeTimeOffMedical (Tier 3 stripping).
   * Optional filters: status (TimeOffStatus), year (number), page, pageSize.
   * NEVER send tenantId.
   */
  async getTimeOff(
    employeeId: string,
    params?: {
      status?: string
      year?: number
      page?: number
      pageSize?: number
    },
  ): Promise<{ data: TimeOffRequest[]; total: number; page: number; limit: number }> {
    const queryParams: Record<string, unknown> = {
      page: params?.page ?? 1,
      pageSize: params?.pageSize ?? 50,
    }
    if (params?.status) queryParams.status = params.status
    if (params?.year) queryParams.year = params.year

    const { data } = await http.get<{
      data: TimeOffRequest[]
      total: number
      page: number
      limit: number
    }>(`/admin/employees/${employeeId}/time-off`, { params: queryParams })
    return data
  },

  /**
   * GET /admin/employees/:employeeId/time-off/vacation-balance
   *
   * Requires read:EmployeeTimeOff permission.
   * Returns { year, entitlement, used, pending, remaining, available }, all in
   * business days (D21, handoff 55). `available` = max(0, entitlement − used − pending).
   * Optional year param defaults to current UTC year.
   * NEVER send tenantId.
   */
  async getVacationBalance(
    employeeId: string,
    year?: number,
  ): Promise<VacationBalance> {
    const queryParams: Record<string, unknown> = {}
    if (year) queryParams.year = year

    const { data } = await http.get<VacationBalance>(
      `/admin/employees/${employeeId}/time-off/vacation-balance`,
      { params: queryParams },
    )
    return data
  },

  /**
   * POST /admin/employees/:employeeId/time-off
   *
   * Requires create:EmployeeTimeOff permission. Returns 201 with created EmployeeTimeOff.
   * endDate must be >= startDate (backend: TIME_OFF_INVALID_DATE_RANGE).
   * D21: a VACATION over `available` answers 422 VACATION_BALANCE_EXCEEDED and a
   * range without business days 422 VACATION_NO_BUSINESS_DAYS.
   * Created with status: PENDING.
   * NEVER send tenantId.
   */
  async createTimeOff(employeeId: string, dto: CreateTimeOffDto): Promise<TimeOffRequest> {
    const { data } = await http.post<TimeOffRequest>(
      `/admin/employees/${employeeId}/time-off`,
      dto,
    )
    return data
  },

  /**
   * POST /admin/employees/:employeeId/time-off/:timeOffId/cancel
   *
   * Requires delete:EmployeeTimeOff permission (handoff 59 §1 row 2; it was
   * update before — update now only approves or rejects). Returns 200 OK.
   * A role with update but without delete gets 403.
   * No request body.
   * Only PENDING or future-APPROVED rows can be cancelled.
   * Backend error: TIME_OFF_INVALID_TRANSITION if cancellation is not allowed.
   * NEVER send tenantId.
   */
  async cancelTimeOff(employeeId: string, timeOffId: string): Promise<void> {
    await http.post(
      `/admin/employees/${employeeId}/time-off/${timeOffId}/cancel`,
      {},
    )
  },

  // ─── Time-off review — WU-11 ──────────────────────────────────────────────

  /**
   * POST /admin/employees/:employeeId/time-off/:timeOffId/review
   *
   * Requires update:EmployeeTimeOff permission.
   * Only works if current status is PENDING — backend throws TIME_OFF_INVALID_TRANSITION otherwise.
   * Body: { decision: 'APPROVED' | 'REJECTED', reviewerNotes?: string }
   * Returns 200 with the updated EmployeeTimeOff.
   * NEVER send tenantId.
   */
  async reviewTimeOff(
    employeeId: string,
    timeOffId: string,
    dto: ReviewTimeOffDto,
  ): Promise<TimeOffRequest> {
    const { data } = await http.post<TimeOffRequest>(
      `/admin/employees/${employeeId}/time-off/${timeOffId}/review`,
      dto,
    )
    return data
  },

  /**
   * GET /admin/employees-time-off/pending-approvals
   *
   * Requires read:EmployeeTimeOff permission.
   *
   * Tenant-wide queue of PENDING time-off requests — the manager→subordinates
   * model was removed backend-side; any user with read:EmployeeTimeOff sees
   * the full tenant backlog.
   * - Route uses HYPHEN (employees-time-off) — NOT under /:employeeId.
   * - Ordered by startDate asc.
   * - Medical reason stripping applied server-side.
   * - NEVER send tenantId — taken from the JWT.
   */
  async getPendingApprovals(): Promise<TimeOffRequest[]> {
    const { data } = await http.get<TimeOffRequest[]>(
      '/admin/employees-time-off/pending-approvals',
    )
    return data
  },

  // ─── Work calendar of the branch — handoff 62 (S3) ────────────────────────

  /**
   * GET /admin/employees-work-calendar?year=
   *
   * Requires read:EmployeeTimeOff. The branch comes from the JWT. `year`
   * (2000–2100) only changes `statutoryHolidays` and `companyRestDaysInYear`;
   * without it the server uses the current year in Mexico City.
   */
  async getWorkCalendar(year?: number): Promise<WorkCalendar> {
    const { data } = await http.get<WorkCalendar>('/admin/employees-work-calendar', {
      params: year ? { year } : {},
    })
    return data
  },

  /**
   * PUT /admin/employees-work-calendar?year=
   *
   * Requires update:EmployeeTimeOff. Replaces everything: always send both full
   * lists. Answers the GET shape with `isDefault: false`. Rule errors come as
   * 400 `WORK_CALENDAR_*` with a Spanish `message` that may be shown as sent.
   */
  async saveWorkCalendar(payload: SaveWorkCalendarPayload, year?: number): Promise<WorkCalendar> {
    const { data } = await http.put<WorkCalendar>('/admin/employees-work-calendar', payload, {
      params: year ? { year } : {},
    })
    return data
  },

  // ─── Emergency contacts — WU-11 ────────────────────────────────────────────

  /**
   * GET /admin/employees/:employeeId/emergency-contacts
   *
   * Requires read:EmployeeEmergencyContact permission.
   * Returns full array (no pagination — small number expected per employee).
   * First contact by createdAt asc is the primary — no isPrimary field from backend.
   * NEVER send tenantId.
   */
  async getEmergencyContacts(employeeId: string): Promise<EmergencyContact[]> {
    const { data } = await http.get<EmergencyContact[]>(
      `/admin/employees/${employeeId}/emergency-contacts`,
    )
    return data
  },

  /**
   * POST /admin/employees/:employeeId/emergency-contacts
   *
   * Requires create:EmployeeEmergencyContact permission. Returns 201 with created contact.
   * NEVER send tenantId.
   */
  async createEmergencyContact(
    employeeId: string,
    dto: CreateEmergencyContactDto,
  ): Promise<EmergencyContact> {
    const { data } = await http.post<EmergencyContact>(
      `/admin/employees/${employeeId}/emergency-contacts`,
      dto,
    )
    return data
  },

  /**
   * PATCH /admin/employees/:employeeId/emergency-contacts/:contactId
   *
   * Requires update:EmployeeEmergencyContact permission. Returns 200 with updated contact.
   * Partial update — only provided fields are changed.
   * NEVER send tenantId.
   */
  async updateEmergencyContact(
    employeeId: string,
    contactId: string,
    dto: UpdateEmergencyContactDto,
  ): Promise<EmergencyContact> {
    const { data } = await http.patch<EmergencyContact>(
      `/admin/employees/${employeeId}/emergency-contacts/${contactId}`,
      dto,
    )
    return data
  },

  /**
   * DELETE /admin/employees/:employeeId/emergency-contacts/:contactId
   *
   * Requires delete:EmployeeEmergencyContact permission. Returns 204 No Content.
   * Backend throws EMERGENCY_CONTACT_NOT_FOUND if not found or not owned by employee.
   * NEVER send tenantId.
   */
  async deleteEmergencyContact(employeeId: string, contactId: string): Promise<void> {
    await http.delete(
      `/admin/employees/${employeeId}/emergency-contacts/${contactId}`,
    )
  },

  // ─── Batch operations — WU-12 ──────────────────────────────────────────────

  /**
   * POST /admin/employees/batch-delete — hard-delete N employees in a single
   * atomic transaction. Backend cascade-deletes dependent tables (salary,
   * position, documents, time-off, emergency contacts) — IRREVERSIBLE.
   *
   * Requires batch_delete:Employee permission.
   *
   * Client-side pre-flight guards (kept in lockstep with the server):
   *  - rejects empty arrays (UI never lets the bulk button fire with 0 rows)
   *  - rejects >100 ids (matches the server cap; the UI also disables the
   *    button before the user can click into an invalid state)
   *  - deduplicates ids before posting (server would 400 on dupes anyway)
   *
   * Possible domain errors:
   * - BATCH_DELETE_NOT_FOUND (404): one or more ids no longer exist
   * - INSUFFICIENT_PERMISSIONS (403)
   */
  async batchDelete(ids: string[]): Promise<{ deleted: number }> {
    const uniqueIds = Array.from(new Set(ids))
    if (uniqueIds.length === 0) {
      throw new Error('batchDelete requires at least one id')
    }
    if (uniqueIds.length > 100) {
      throw new Error('batchDelete is capped at 100 ids per request')
    }

    const { data } = await http.post<{ deleted: number }>(
      '/admin/employees/batch-delete',
      { ids: uniqueIds },
    )
    return data
  },

  /**
   * POST /admin/employees/batch-terminate — soft-terminate N employees with
   * a shared `reason` in a single atomic transaction.
   *
   * Requires update:Employee permission.
   *
   * Body: { ids: string[], reason: string } — both required.
   * The reason is a SHARED string applied to ALL selected employees.
   *
   * Client-side pre-flight guards mirror batchDelete. Additionally:
   *  - reason: must be non-empty AFTER trim() — whitespace-only is rejected.
   *
   * Possible domain errors:
   * - BATCH_DELETE_NOT_FOUND (404): one or more ids no longer exist
   * - INSUFFICIENT_PERMISSIONS (403)
   *
   * NOTE: backend reuses the literal `BATCH_DELETE_NOT_FOUND` for ALL three
   * batch endpoints (delete, terminate, reactivate) — see
   * `PromotionsView.vue:339` for the matching quirk in promotions-batch-end.
   */
  async batchTerminate(ids: string[], reason: string): Promise<{ updated: number }> {
    const uniqueIds = Array.from(new Set(ids))
    if (uniqueIds.length === 0) {
      throw new Error('batchTerminate requires at least one id')
    }
    if (uniqueIds.length > 100) {
      throw new Error('batchTerminate is capped at 100 ids per request')
    }
    if (typeof reason !== 'string' || reason.trim() === '') {
      throw new Error('batchTerminate requires a non-empty reason')
    }

    const { data } = await http.post<{ updated: number }>(
      '/admin/employees/batch-terminate',
      { ids: uniqueIds, reason: reason.trim() },
    )
    return data
  },

  /**
   * POST /admin/employees/batch-reactivate — bulk-reactivate N terminated
   * employees in a single atomic transaction.
   *
   * Requires update:Employee permission. No request body other than ids.
   *
   * Client-side pre-flight guards mirror batchDelete.
   *
   * Possible domain errors:
   * - BATCH_DELETE_NOT_FOUND (404): one or more ids no longer exist
   * - INSUFFICIENT_PERMISSIONS (403)
   *
   * NOTE: backend reuses the literal `BATCH_DELETE_NOT_FOUND` for ALL three
   * batch endpoints.
   */
  async batchReactivate(ids: string[]): Promise<{ updated: number }> {
    const uniqueIds = Array.from(new Set(ids))
    if (uniqueIds.length === 0) {
      throw new Error('batchReactivate requires at least one id')
    }
    if (uniqueIds.length > 100) {
      throw new Error('batchReactivate is capped at 100 ids per request')
    }

    const { data } = await http.post<{ updated: number }>(
      '/admin/employees/batch-reactivate',
      { ids: uniqueIds },
    )
    return data
  },

}
