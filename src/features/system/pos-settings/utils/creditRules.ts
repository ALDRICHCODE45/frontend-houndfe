/**
 * «Crédito a clientes» of the branch (handoff 72 §2, customer-credit T1): the choices, their plain
 * explanation and the parsing of the two typed fields. Labels follow the handoff's suggested copy,
 * shortened to «Pedir PIN» in both groups so a phone can read them (live audit H3/L4); the help says
 * who authorizes (a manager).
 */
import type { CreditOverduePolicy, CreditOverLimitPolicy } from '../interfaces/pos-settings.types'

export const OVER_LIMIT_POLICY_ITEMS: ReadonlyArray<{ value: CreditOverLimitPolicy; label: string }> = [
  { value: 'ALLOW', label: 'Permitir' },
  { value: 'WARN', label: 'Avisar' },
  { value: 'ALLOW_WITH_PIN', label: 'Pedir PIN' },
  { value: 'BLOCK', label: 'Bloquear' },
]

export const OVERDUE_POLICY_ITEMS: ReadonlyArray<{ value: CreditOverduePolicy; label: string }> = [
  { value: 'OFF', label: 'No revisar' },
  { value: 'WARN', label: 'Avisar' },
  { value: 'ALLOW_WITH_PIN', label: 'Pedir PIN' },
  { value: 'BLOCK', label: 'Bloquear' },
]

const OVER_LIMIT_HELP: Record<CreditOverLimitPolicy, string> = {
  ALLOW: 'La venta se registra aunque el cliente pase su límite, sin aviso.',
  WARN: 'La venta se registra y quien cobra ve un aviso de que el cliente pasó su límite.',
  ALLOW_WITH_PIN: 'Para registrar la venta, un gerente la autoriza con su PIN.',
  BLOCK: 'No se puede dejar deuda que pase el límite: hay que cobrar más o cobrar completo.',
}

const OVERDUE_HELP: Record<CreditOverduePolicy, string> = {
  OFF: 'La deuda vencida no cambia nada al cobrar.',
  WARN: 'La venta se registra y quien cobra ve un aviso de la deuda vencida.',
  ALLOW_WITH_PIN: 'Para dejar más deuda a un cliente con deuda vencida, un gerente lo autoriza con su PIN.',
  BLOCK: 'Un cliente con deuda vencida no puede dejar más deuda hasta pagar lo vencido.',
}

export const overLimitHelp = (policy: CreditOverLimitPolicy) => OVER_LIMIT_HELP[policy]
export const overdueHelp = (policy: CreditOverduePolicy) => OVERDUE_HELP[policy]

/** Shown when either policy asks for a PIN: the approver needs the permission and their own PIN. */
export const CREDIT_PIN_NOTE =
  'Quien autoriza necesita el permiso «Autorizar ventas a crédito sobre el límite o con deuda vencida» y su PIN personal.'

/** Only sales that leave debt are checked; paid-in-full sales never are. */
export const CREDIT_SCOPE_NOTE =
  'Solo se revisan las ventas que dejan deuda. Cada cliente puede tener su propio límite y plazo en su ficha.'

/** Live audit L4: why the reminder days cannot be edited while reminders are off. */
export const REMINDER_OFFSETS_OFF_REASON = 'Enciende el recordatorio para elegir los días.'

export const CREDIT_DAYS_ERROR = 'Escribe un número entero de días de 1 a 365.'
export const REMINDER_OFFSETS_ERROR =
  'Hasta 5 días distintos entre -30 y 90, separados por comas (por ejemplo: -3, 0, 7).'

export function parseCreditDaysInput(text: string): { value: number } | { error: string } {
  const trimmed = text.trim()
  if (!/^\d{1,3}$/.test(trimmed)) return { error: CREDIT_DAYS_ERROR }
  const value = Number(trimmed)
  return value >= 1 && value <= 365 ? { value } : { error: CREDIT_DAYS_ERROR }
}

/** Empty = no reminders (`[]`). The server stores the list sorted, so it is compared sorted. */
export function parseReminderOffsetsInput(text: string): { value: number[] } | { error: string } {
  const parts = text.split(/[\s,]+/).filter((part) => part.length > 0)
  if (parts.length === 0) return { value: [] }
  if (parts.length > 5 || parts.some((part) => !/^-?\d{1,2}$/.test(part))) return { error: REMINDER_OFFSETS_ERROR }
  const values = parts.map(Number)
  if (values.some((value) => value < -30 || value > 90)) return { error: REMINDER_OFFSETS_ERROR }
  if (new Set(values).size !== values.length) return { error: REMINDER_OFFSETS_ERROR }
  return { value: [...values].sort((a, b) => a - b) }
}

export function formatReminderOffsets(values: readonly number[]): string {
  return values.join(', ')
}
