/**
 * useCreateEmployeeForm — WU-04C
 *
 * Pure form state factory + DTO mapper for the Create Employee Slideover form.
 *
 * Design decisions:
 * - All optional fields use '' (empty string) as the initial value so Nuxt UI's
 *   UInput / USelect renders the placeholder correctly without controlled/uncontrolled conflicts.
 * - managerId uses null (not '') to represent "no manager selected".
 * - annualVacationDays is kept as string in the form (type="number" UInput returns string).
 *   formStateToDto() casts it to integer before sending to the backend.
 * - formStateToDto() strips empty optional strings — the backend treats their absence
 *   as "not provided" (undefined). Sending '' would fail backend validation.
 *
 * Pure helpers (exported for unit testing — no mocks needed):
 * - buildCreateEmployeeFormState() — returns a fresh form state object
 * - formStateToDto(state)          — maps form state to a valid CreateEmployeeDto
 *
 * The composable useCreateEmployeeForm() wraps these helpers with reactive state
 * for use inside CreateEmployeeSlideover.vue.
 */

import { reactive } from 'vue'
import { z } from 'zod'
import {
  ContractTypeSchema,
  WorkModalitySchema,
} from '../interfaces/employee.types'
import type { CreateEmployeeDto, ContractType, WorkModality } from '../interfaces/employee.types'

// ─── Form validation schema ───────────────────────────────────────────────────

/**
 * Schema for the UI form state, not the API DTO.
 *
 * Nuxt UI validates the raw form state before `onSubmit` runs. The API DTO schema
 * cannot be used directly here because the form intentionally stores empty
 * optional selects as '' and an empty manager as null for placeholder behavior.
 */
/** Digits, spaces, +, -, dots and parentheses, with 7 to 15 digits (E.164 maximum). */
const PHONE_PATTERN = /^\+?[\d\s().-]+$/
export const PHONE_MESSAGE = 'Teléfono no válido: usa solo números, espacios, +, - y paréntesis'

export function isValidPhone(value: string): boolean {
  const trimmed = value.trim()
  if (trimmed === '') return true
  const digits = trimmed.replace(/\D/g, '').length
  return PHONE_PATTERN.test(trimmed) && digits >= 7 && digits <= 15
}

/** Optional email: '' (not provided) or a valid address, in Spanish. */
export const optionalEmailField = z.string().trim().refine(
  (value) => value === '' || z.string().email().safeParse(value).success,
  'Correo no válido',
)

/** Optional phone: '' (not provided) or a plausible phone number, in Spanish. */
export const optionalPhoneField = z.string().refine(isValidPhone, PHONE_MESSAGE)

/** Vacation days: empty, or a whole number of days from 0 to 365. */
export const vacationDaysField = z
  .number({ message: 'Escribe un número de días' })
  .int('Escribe un número entero de días')
  .min(0, 'Los días de vacaciones no pueden ser negativos')
  .max(365, 'Los días de vacaciones no pueden pasar de 365')
  .nullable()

export const CreateEmployeeFormSchema = z.object({
  employeeNumber: z.string().trim().min(1, 'Escribe el número de empleado'),
  firstName: z.string().trim().min(1, 'Escribe el nombre'),
  lastName: z.string().trim().min(1, 'Escribe el apellido'),
  hireDate: z.string().min(1, 'Elige la fecha de ingreso'),
  email: optionalEmailField,
  phone: optionalPhoneField,
  // AUTH-RRHH-06: the backend saves PERMANENT/ONSITE when these are absent,
  // so the form asks for them instead of letting a default be invented.
  contractType: z.string().refine(
    (value) => ContractTypeSchema.safeParse(value).success,
    'Elige el tipo de contrato',
  ),
  workModality: z.string().refine(
    (value) => WorkModalitySchema.safeParse(value).success,
    'Elige la modalidad',
  ),
  currentPosition: z.string(),
  currentDepartment: z.string(),
  annualVacationDays: vacationDaysField,
  managerId: z.string().uuid('Elige un jefe directo de la lista').nullable(),
})

// ─── Form state shape ─────────────────────────────────────────────────────────

/**
 * The reactive form state managed inside CreateEmployeeSlideover.
 *
 * Required fields are '' (will fail Zod min(1) if left empty — shows UForm error).
 * Optional selects are '' so USelect renders its placeholder.
 * managerId is null when no manager is selected.
 * annualVacationDays is '' (string) — cast to number in formStateToDto.
 */
export interface CreateEmployeeFormState {
  // Required
  employeeNumber: string
  firstName: string
  lastName: string
  hireDate: string
  // Optional strings
  email: string
  phone: string
  // Optional selects ('' = no selection)
  contractType: string
  workModality: string
  // Optional text fields
  currentPosition: string
  currentDepartment: string
  // Optional number field (UInputNumber binds number | null)
  annualVacationDays: number | null
  // Optional reference (null = no manager selected)
  managerId: string | null
}

// ─── Pure helpers ─────────────────────────────────────────────────────────────

/**
 * Factory function — returns a fresh CreateEmployeeFormState with default values.
 *
 * PURE — returns a new object on every call (no shared state).
 */
export function buildCreateEmployeeFormState(): CreateEmployeeFormState {
  return {
    employeeNumber: '',
    firstName: '',
    lastName: '',
    hireDate: '',
    email: '',
    phone: '',
    contractType: '',
    workModality: '',
    currentPosition: '',
    currentDepartment: '',
    annualVacationDays: null,
    managerId: null,
  }
}

/**
 * Map form state to a CreateEmployeeDto suitable for the API.
 *
 * Rules:
 * - Trims all string fields before including them.
 * - Omits optional fields when the form value is '' or null.
 * - Casts annualVacationDays from string to integer (parseInt base-10).
 * - Never includes tenantId.
 *
 * PURE — no side effects, deterministic output.
 */
export function formStateToDto(state: CreateEmployeeFormState): CreateEmployeeDto {
  const dto: CreateEmployeeDto = {
    employeeNumber: state.employeeNumber.trim(),
    firstName: state.firstName.trim(),
    lastName: state.lastName.trim(),
    hireDate: state.hireDate.trim(),
  }

  // ── Optional string fields — omit when empty ──────────────────────────────
  if (state.email.trim()) dto.email = state.email.trim()
  if (state.phone.trim()) dto.phone = state.phone.trim()
  if (state.currentPosition.trim()) dto.currentPosition = state.currentPosition.trim()
  if (state.currentDepartment.trim()) dto.currentDepartment = state.currentDepartment.trim()

  // ── Optional selects — validate against enums before including ────────────
  const contractParsed = ContractTypeSchema.safeParse(state.contractType)
  if (contractParsed.success) dto.contractType = contractParsed.data as ContractType

  const modalityParsed = WorkModalitySchema.safeParse(state.workModality)
  if (modalityParsed.success) dto.workModality = modalityParsed.data as WorkModality

  // ── annualVacationDays — include when set ──────────────────────────────────
  if (state.annualVacationDays != null && state.annualVacationDays >= 0) {
    dto.annualVacationDays = state.annualVacationDays
  }

  // ── managerId — include only when a UUID is selected ─────────────────────
  if (state.managerId) dto.managerId = state.managerId

  return dto
}

// ─── Composable ───────────────────────────────────────────────────────────────

/**
 * Reactive form state + reset for use inside CreateEmployeeSlideover.vue.
 */
export function useCreateEmployeeForm() {
  const state = reactive<CreateEmployeeFormState>(buildCreateEmployeeFormState())

  /** The Zod schema passed to Nuxt UI UForm :schema for validation */
  const schema = CreateEmployeeFormSchema

  /** Reset all fields to their initial values */
  function resetForm(): void {
    const fresh = buildCreateEmployeeFormState()
    Object.assign(state, fresh)
  }

  return {
    state,
    schema,
    resetForm,
  }
}
