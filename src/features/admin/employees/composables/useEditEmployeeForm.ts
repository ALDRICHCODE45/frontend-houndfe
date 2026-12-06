/**
 * useEditEmployeeForm — WU-05B
 *
 * Pure form state factory + DTO mapper for the Edit Employee Slideover form.
 *
 * Design decisions:
 * - Pre-fills from an existing Employee object (unlike create which starts blank).
 * - hireDate is editable (AUTH-RRHH-01, handoff 55): past dates allowed.
 * - fullName is split into firstName + lastName: first word → firstName, rest → lastName.
 * - Null fields (email, currentPosition, managerId) become '' so UInput renders placeholder.
 * - managerId is kept as string ('' for no manager) — consistent with UInput UUID entry.
 * - annualVacationDays not stored on Employee (only on CreateDto/UpdateDto) — starts as ''.
 * - editFormStateToDto() strips empty optional strings and validates enum selects.
 * - editFormStateToDto() NEVER includes tenantId.
 *
 * Pure helpers (exported for unit testing — no mocks needed):
 * - buildEditEmployeeFormState(employee) — returns a pre-filled form state object
 * - editFormStateToDto(state)            — maps form state to a valid UpdateEmployeeDto
 *
 * The composable useEditEmployeeForm() wraps these with reactive state for use inside
 * EmployeeUpsertSlideover.vue (edit mode).
 */

import { reactive, watch } from 'vue'
import { z } from 'zod'
import { optionalEmailField, optionalPhoneField, vacationDaysField } from './useCreateEmployeeForm'
import {
  ContractTypeSchema,
  WorkModalitySchema,
  IdentityDocumentTypeSchema,
} from '../interfaces/employee.types'
import type {
  Employee,
  UpdateEmployeeDto,
  ContractType,
  WorkModality,
  IdentityDocumentType,
} from '../interfaces/employee.types'

// ─── Form state shape ─────────────────────────────────────────────────────────

const emptyOr = <T extends z.ZodTypeAny>(schema: T, message: string) =>
  z.string().refine((value) => value === '' || schema.safeParse(value).success, message)

/**
 * Schema for the UI form state (AUTH-RRHH-03), not the API DTO. UForm validates
 * the raw state, where an unselected optional select is '' and an empty manager
 * is '': both mean "not provided" and are dropped by editFormStateToDto, so they
 * must pass here. Every message is Spanish and names the field.
 */
export const EditEmployeeFormSchema = z.object({
  employeeNumber: z.string().trim().min(1, 'Escribe el número de empleado'),
  firstName: z.string().trim().min(1, 'Escribe el nombre'),
  lastName: z.string().trim().min(1, 'Escribe el apellido'),
  hireDate: z.string().min(1, 'Elige la fecha de ingreso'),
  email: optionalEmailField,
  phone: optionalPhoneField,
  dateOfBirth: z.string(),
  nationalId: z.string(),
  nationalIdType: emptyOr(IdentityDocumentTypeSchema, 'Elige un tipo de documento de la lista'),
  contractType: emptyOr(ContractTypeSchema, 'Elige un tipo de contrato de la lista'),
  workModality: emptyOr(WorkModalitySchema, 'Elige una modalidad de la lista'),
  annualVacationDays: vacationDaysField,
  managerId: emptyOr(z.string().uuid(), 'Elige un jefe directo de la lista'),
})

/** Spanish field labels, for the error summary shown by the save button. */
export const EDIT_EMPLOYEE_FIELD_LABELS: Record<string, string> = {
  employeeNumber: 'Número de empleado',
  firstName: 'Nombre(s)',
  lastName: 'Apellido(s)',
  hireDate: 'Fecha de ingreso',
  email: 'Correo electrónico',
  phone: 'Teléfono',
  dateOfBirth: 'Fecha de nacimiento',
  nationalIdType: 'Tipo de documento',
  nationalId: 'Documento',
  contractType: 'Tipo de contrato',
  workModality: 'Modalidad',
  annualVacationDays: 'Días de vacaciones anuales',
  managerId: 'Jefe directo',
}

/**
 * The reactive form state managed inside EditEmployeeSlideover.
 *
 * hireDate is a `YYYY-MM-DD` calendar day (AUTH-RRHH-01).
 * Optional selects use '' for "no selection" / preserves current value.
 * managerId uses '' for "no manager" (vs null in create — UInput consistency).
 * annualVacationDays is '' (string) — cast to number in editFormStateToDto.
 */
export interface EditEmployeeFormState {
  employeeNumber: string
  firstName: string
  lastName: string
  hireDate: string
  email: string
  phone: string
  dateOfBirth: string
  nationalId: string
  nationalIdType: string
  street: string
  exteriorNumber: string
  interiorNumber: string
  zipCode: string
  neighborhood: string
  municipality: string
  city: string
  state: string
  contractType: string
  workModality: string
  currentPosition: string
  currentDepartment: string
  currentSchedule: string
  currentResponsibilities: string
  annualVacationDays: number | null
  managerId: string
}

// ─── Pure helpers ─────────────────────────────────────────────────────────────

/**
 * Split a fullName into [firstName, lastName].
 * Rule: first word → firstName; remaining words joined → lastName.
 *
 * PURE — deterministic, no side effects.
 */
function splitFullName(fullName: string): [string, string] {
  const parts = fullName.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return ['', '']
  const firstName = parts[0] ?? ''
  const lastName = parts.slice(1).join(' ')
  return [firstName, lastName]
}

/**
 * Factory function — returns a form state pre-filled from an existing Employee.
 *
 * PURE — returns a new object on every call (no shared state).
 */
export function buildEditEmployeeFormState(employee: Employee): EditEmployeeFormState {
  const [firstName, lastName] = splitFullName(employee.fullName)
  return {
    employeeNumber: employee.employeeNumber,
    firstName,
    lastName,
    // The calendar day only: a UTC-midnight timestamp keeps its first ten characters.
    hireDate: employee.hireDate ? employee.hireDate.slice(0, 10) : '',
    email: employee.email ?? '',
    phone: employee.phone ?? '',
    dateOfBirth: employee.dateOfBirth ?? '',
    nationalId: employee.nationalId ?? '',
    nationalIdType: employee.nationalIdType ?? '',
    street: employee.street ?? '',
    exteriorNumber: employee.exteriorNumber ?? '',
    interiorNumber: employee.interiorNumber ?? '',
    zipCode: employee.zipCode ?? '',
    neighborhood: employee.neighborhood ?? '',
    municipality: employee.municipality ?? '',
    city: employee.city ?? '',
    state: employee.state ?? '',
    contractType: employee.contractType,
    workModality: employee.workModality,
    currentPosition: employee.currentPosition ?? '',
    currentDepartment: employee.currentDepartment ?? '',
    currentSchedule: employee.currentSchedule ?? '',
    currentResponsibilities: employee.currentResponsibilities ?? '',
    annualVacationDays: employee.annualVacationDays ?? null,
    managerId: employee.managerId ?? '',
  }
}

/**
 * Map edit form state to an UpdateEmployeeDto suitable for PATCH /admin/employees/:id.
 *
 * Rules:
 * - Trims all string fields before including them.
 * - Omits optional fields when the form value is '' or null.
 * - Validates enum selects via Zod safeParse (rejects '' or invalid values).
 * - Casts annualVacationDays from string to integer.
 * - Includes hireDate when set (patchable since handoff 55).
 * - Never includes tenantId.
 *
 * PURE — no side effects, deterministic output.
 */
export function editFormStateToDto(state: EditEmployeeFormState): UpdateEmployeeDto {
  const dto: UpdateEmployeeDto = {}

  // ── Always-included editable text fields ─────────────────────────────────
  if (state.employeeNumber.trim()) dto.employeeNumber = state.employeeNumber.trim()
  if (state.firstName.trim()) dto.firstName = state.firstName.trim()
  if (state.lastName.trim()) dto.lastName = state.lastName.trim()
  if (state.hireDate.trim()) dto.hireDate = state.hireDate.trim()

  // ── Optional string fields — omit when empty ──────────────────────────────
  if (state.email.trim()) dto.email = state.email.trim()
  if (state.phone.trim()) dto.phone = state.phone.trim()
  if (state.dateOfBirth.trim()) dto.dateOfBirth = state.dateOfBirth.trim()
  if (state.nationalId.trim()) dto.nationalId = state.nationalId.trim()
  if (state.street.trim()) dto.street = state.street.trim()
  if (state.exteriorNumber.trim()) dto.exteriorNumber = state.exteriorNumber.trim()
  if (state.interiorNumber.trim()) dto.interiorNumber = state.interiorNumber.trim()
  if (state.zipCode.trim()) dto.zipCode = state.zipCode.trim()
  if (state.neighborhood.trim()) dto.neighborhood = state.neighborhood.trim()
  if (state.municipality.trim()) dto.municipality = state.municipality.trim()
  if (state.city.trim()) dto.city = state.city.trim()
  if (state.state.trim()) dto.state = state.state.trim()
  if (state.currentPosition.trim()) dto.currentPosition = state.currentPosition.trim()
  if (state.currentDepartment.trim()) dto.currentDepartment = state.currentDepartment.trim()
  if (state.currentSchedule.trim()) dto.currentSchedule = state.currentSchedule.trim()
  if (state.currentResponsibilities.trim()) {
    dto.currentResponsibilities = state.currentResponsibilities.trim()
  }

  const nationalIdTypeParsed = IdentityDocumentTypeSchema.safeParse(state.nationalIdType)
  if (nationalIdTypeParsed.success) {
    dto.nationalIdType = nationalIdTypeParsed.data as IdentityDocumentType
  }

  // ── Optional selects — validate against enums before including ────────────
  const contractParsed = ContractTypeSchema.safeParse(state.contractType)
  if (contractParsed.success) dto.contractType = contractParsed.data as ContractType

  const modalityParsed = WorkModalitySchema.safeParse(state.workModality)
  if (modalityParsed.success) dto.workModality = modalityParsed.data as WorkModality

  // ── annualVacationDays — include when set ──────────────────────────────────
  if (state.annualVacationDays != null && state.annualVacationDays >= 0) {
    dto.annualVacationDays = state.annualVacationDays
  }

  // ── managerId — include only when a UUID is provided ─────────────────────
  if (state.managerId.trim()) dto.managerId = state.managerId.trim()

  return dto
}

// ─── Composable ───────────────────────────────────────────────────────────────

/**
 * Reactive form state + reset for use inside EmployeeEditSlideover.vue.
 * Accepts the employee to edit as a getter (MaybeRefOrGetter pattern).
 */
export function useEditEmployeeForm(employeeGetter: () => Employee | null) {
  const state = reactive<EditEmployeeFormState>({
    employeeNumber: '',
    firstName: '',
    lastName: '',
    hireDate: '',
    email: '',
    phone: '',
    dateOfBirth: '',
    nationalId: '',
    nationalIdType: '',
    street: '',
    exteriorNumber: '',
    interiorNumber: '',
    zipCode: '',
    neighborhood: '',
    municipality: '',
    city: '',
    state: '',
    contractType: '',
    workModality: '',
    currentPosition: '',
    currentDepartment: '',
    currentSchedule: '',
    currentResponsibilities: '',
    annualVacationDays: null,
    managerId: '',
  })

  /** The Zod schema passed to Nuxt UI UForm :schema for validation */
  const schema = EditEmployeeFormSchema

  /** Pre-fill the form from the current employee */
  function fillFromEmployee(employee: Employee): void {
    const fresh = buildEditEmployeeFormState(employee)
    Object.assign(state, fresh)
  }

  /** Reset to blank (called when slideover closes) */
  function resetForm(): void {
    Object.assign(state, {
      employeeNumber: '',
      firstName: '',
      lastName: '',
      hireDate: '',
      email: '',
      phone: '',
      dateOfBirth: '',
      nationalId: '',
      nationalIdType: '',
      street: '',
      exteriorNumber: '',
      interiorNumber: '',
      zipCode: '',
      neighborhood: '',
      municipality: '',
      city: '',
      state: '',
      contractType: '',
      workModality: '',
      currentPosition: '',
      currentDepartment: '',
      currentSchedule: '',
      currentResponsibilities: '',
      annualVacationDays: null,
      managerId: '',
    })
  }

  // Auto-fill when the employee reference changes (e.g. user selects different row)
  watch(employeeGetter, (employee) => {
    if (employee) fillFromEmployee(employee)
    else resetForm()
  }, { immediate: true })

  return {
    state,
    schema,
    resetForm,
    fillFromEmployee,
  }
}
