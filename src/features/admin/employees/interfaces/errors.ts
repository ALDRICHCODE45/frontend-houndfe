/**
 * Centralized domain error code map for the Employees module.
 *
 * Backend returns error codes in the `error` field of the response body (not `message`).
 * This map converts those codes to user-facing Spanish toast messages.
 */
export type EmployeeDomainErrorCode =
  | 'EMPLOYEE_NOT_FOUND'
  | 'EMPLOYEE_NUMBER_CONFLICT'
  | 'DUPLICATE_EMPLOYEE_NUMBER'
  | 'MANAGER_CYCLE'
  | 'MANAGER_SELF_REFERENCE'
  | 'EMPLOYEE_ALREADY_TERMINATED'
  | 'EMPLOYEE_NOT_TERMINATED'
  | 'TIME_OFF_NOT_FOUND'
  | 'TIME_OFF_INVALID_TRANSITION'
  | 'TIME_OFF_INVALID_DATE_RANGE'
  | 'VACATION_BALANCE_EXCEEDED'
  | 'VACATION_NO_BUSINESS_DAYS'
  | 'EMPLOYEE_DOCUMENT_NOT_FOUND'
  | 'EMERGENCY_CONTACT_NOT_FOUND'
  | 'BATCH_DELETE_NOT_FOUND'
  | 'INSUFFICIENT_PERMISSIONS'

export const EMPLOYEE_ERROR_MAP: Record<EmployeeDomainErrorCode, string> = {
  EMPLOYEE_NOT_FOUND: 'No se encontró el colaborador.',
  EMPLOYEE_NUMBER_CONFLICT: 'Ya existe un colaborador con ese número de empleado.',
  // The code the backend actually sends (EmployeeNumberConflictError).
  DUPLICATE_EMPLOYEE_NUMBER: 'Ya existe un colaborador con ese número de empleado.',
  MANAGER_CYCLE: 'No se puede asignar ese jefe directo porque crearía un ciclo en el organigrama.',
  MANAGER_SELF_REFERENCE: 'Un colaborador no puede ser su propio jefe directo.',
  EMPLOYEE_ALREADY_TERMINATED: 'El colaborador ya se encuentra dado de baja.',
  EMPLOYEE_NOT_TERMINATED: 'El colaborador no está dado de baja.',
  TIME_OFF_NOT_FOUND: 'No se encontró la solicitud de ausencia.',
  TIME_OFF_INVALID_TRANSITION: 'La solicitud de ausencia no permite esa transición de estado.',
  TIME_OFF_INVALID_DATE_RANGE: 'El rango de fechas no es válido. La fecha de fin debe ser posterior o igual a la de inicio.',
  // D21 (handoff 55, 422). The server sentence carries the numbers and wins
  // when present (see SERVER_WORDED_ERROR_CODES); these are the fallbacks.
  VACATION_BALANCE_EXCEEDED: 'La solicitud pide más días hábiles de los que quedan disponibles.',
  VACATION_NO_BUSINESS_DAYS: 'Las fechas elegidas no incluyen días hábiles; no hay vacaciones que descontar.',
  EMPLOYEE_DOCUMENT_NOT_FOUND: 'No se encontró el documento del colaborador.',
  EMERGENCY_CONTACT_NOT_FOUND: 'No se encontró el contacto de emergencia.',
  // ── Batch operation errors (WU-12 employees-batch-operations) ────────────
  //
  // Backend reuses the literal `BATCH_DELETE_NOT_FOUND` for ALL three batch
  // endpoints (delete, terminate, reactivate). Mirror the same quirk that
  // exists in PromotionsView.vue:339 (promotions-batch-end).
  BATCH_DELETE_NOT_FOUND: 'Algunos colaboradores ya no existen. La lista se actualizó.',
  INSUFFICIENT_PERMISSIONS: 'No tienes permisos para realizar esta acción en lote.',
} as const

/**
 * Codes whose server `message` is a Spanish sentence with figures the map
 * cannot know (the shared filter does not forward `details`): «Solo quedan 8
 * días … y la solicitud pide 9 días hábiles.» Show that sentence when it comes.
 */
export const SERVER_WORDED_ERROR_CODES: ReadonlySet<string> = new Set([
  'VACATION_BALANCE_EXCEEDED',
  'VACATION_NO_BUSINESS_DAYS',
])
