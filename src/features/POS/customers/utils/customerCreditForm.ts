/**
 * The customer credit form (handoff 72 §3, customer-credit T1): its initial state from the credit
 * block and the own values, and the PATCH built from what changed only (absent = unchanged, `null`
 * = back to the branch). Pure functions: the card owns the refs.
 */
import type {
  CustomerCreditBlock,
  CustomerCreditSettings,
  UpdateCustomerCreditPayload,
} from '../interfaces/customer.types'

export type CreditValueMode = 'branch' | 'own'

export interface CustomerCreditFormState {
  enabled: boolean
  limitMode: CreditValueMode
  limitCents: number | null
  daysMode: CreditValueMode
  daysText: string
  note: string
}

export const CREDIT_MODE_ITEMS: ReadonlyArray<{ value: CreditValueMode; label: string }> = [
  { value: 'branch', label: 'De la sucursal' },
  { value: 'own', label: 'Propio' },
]

export const CREDIT_NOTE_MAX = 500
export const CREDIT_LIMIT_REQUIRED = 'Escribe el límite del cliente, o elige «De la sucursal».'
export const CREDIT_DAYS_INVALID = 'Escribe un número entero de días de 1 a 365.'

/**
 * Without the own values (an older response) the limit's origin comes from `source` and the days are
 * shown as the branch's; since only changed keys are sent, an untouched field never overwrites them.
 */
export function initialCreditForm(
  credit: CustomerCreditBlock,
  own: CustomerCreditSettings | undefined,
): CustomerCreditFormState {
  const ownLimit = own ? own.creditLimitCents : credit.source === 'CUSTOMER' ? credit.limitCents : null
  const ownDays = own ? own.creditDays : null
  return {
    enabled: own?.creditEnabled ?? credit.enabled,
    limitMode: ownLimit !== null ? 'own' : 'branch',
    limitCents: ownLimit,
    daysMode: ownDays !== null ? 'own' : 'branch',
    daysText: String(ownDays ?? credit.days),
    note: own?.creditNote ?? credit.note ?? '',
  }
}

export interface CreditFormErrors {
  limit: string | null
  days: string | null
  note: string | null
}

function parseDays(text: string): number | null {
  const trimmed = text.trim()
  if (!/^\d{1,3}$/.test(trimmed)) return null
  const value = Number(trimmed)
  return value >= 1 && value <= 365 ? value : null
}

export function creditFormErrors(state: CustomerCreditFormState): CreditFormErrors {
  return {
    limit: state.limitMode === 'own' && state.limitCents === null ? CREDIT_LIMIT_REQUIRED : null,
    days: state.daysMode === 'own' && parseDays(state.daysText) === null ? CREDIT_DAYS_INVALID : null,
    note: state.note.trim().length > CREDIT_NOTE_MAX ? `La nota lleva hasta ${CREDIT_NOTE_MAX} caracteres.` : null,
  }
}

const normalizedNote = (note: string) => (note.trim().length > 0 ? note.trim() : null)

/** The keys that changed against the initial state; `{}` when nothing did. */
export function creditPatch(
  initial: CustomerCreditFormState,
  state: CustomerCreditFormState,
): UpdateCustomerCreditPayload {
  const patch: UpdateCustomerCreditPayload = {}
  if (state.enabled !== initial.enabled) patch.creditEnabled = state.enabled

  const limit = state.limitMode === 'own' ? state.limitCents : null
  const initialLimit = initial.limitMode === 'own' ? initial.limitCents : null
  if (limit !== initialLimit) patch.creditLimitCents = limit

  const days = state.daysMode === 'own' ? parseDays(state.daysText) : null
  const initialDays = initial.daysMode === 'own' ? parseDays(initial.daysText) : null
  if (days !== initialDays) patch.creditDays = days

  const note = normalizedNote(state.note)
  if (note !== normalizedNote(initial.note)) patch.creditNote = note
  return patch
}

/** Handoff 72 §3 / §10: the 403 of a credit field without update:CustomerCredit. */
export const CUSTOMER_CREDIT_FORBIDDEN_MESSAGE =
  'No tienes permiso para cambiar el crédito de los clientes. No se guardó ningún cambio.'

export function customerCreditErrorMessage(error: unknown): string {
  const response = (error as { response?: { status?: unknown; data?: { error?: unknown } } } | null)?.response
  if (response?.data?.error === 'CUSTOMER_CREDIT_FORBIDDEN' || response?.status === 403) {
    return CUSTOMER_CREDIT_FORBIDDEN_MESSAGE
  }
  if (response?.status === 400) return 'Revisa los valores: el límite va desde $0.00 y el plazo de 1 a 365 días.'
  return 'No se pudo guardar el crédito. Revisa tu conexión e intenta de nuevo.'
}
