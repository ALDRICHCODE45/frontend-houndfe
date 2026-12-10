/**
 * «Cancelaciones y reembolsos» of the branch (handoff 74 §2, bot-cancellations T2): the choices, their
 * plain explanation, the parsing of the typed fields, the PUT body with only the changed keys and the
 * Spanish copy of a 400. A field that does not apply to the chosen option (the threshold outside
 * «desde un monto», the hours with «al momento», the percent outside «un porcentaje») is neither
 * validated nor sent: the saved value stays.
 */
import { readApiErrorEnvelope } from '@/core/shared/utils/api-error-envelope'
import { PERMISSION_DENIED_MESSAGE } from '@/core/shared/utils/error.utils'
import type {
  BotCancelMode,
  PosSettings,
  PosSettingsPutBody,
  RefundDeductionPolicy,
  RefundDeductionType,
} from '../interfaces/pos-settings.types'

export const BOT_CANCEL_MODE_ITEMS: ReadonlyArray<{ value: BotCancelMode; label: string }> = [
  { value: 'INSTANT', label: 'Cancelar al momento' },
  { value: 'APPROVAL_ABOVE_THRESHOLD', label: 'Pedir aprobación desde un monto' },
  { value: 'ALWAYS_APPROVAL', label: 'Pedir siempre aprobación' },
]

export const DEDUCTION_TYPE_ITEMS: ReadonlyArray<{ value: RefundDeductionType; label: string }> = [
  { value: 'NONE', label: 'No descontar' },
  { value: 'SHIPPING', label: 'Descontar el envío pagado' },
  { value: 'PERCENT', label: 'Descontar un porcentaje' },
]

const MODE_HELP: Record<BotCancelMode, string> = {
  INSTANT: 'El bot cancela el pedido en cuanto el cliente lo confirma y se crea el reembolso. Así funciona hoy.',
  APPROVAL_ABOVE_THRESHOLD:
    'Si lo pagado es igual o mayor que el monto, la cancelación espera a que el equipo la apruebe o la rechace en «Solicitudes». Si es menor, se cancela al momento.',
  ALWAYS_APPROVAL: 'Toda cancelación de un pedido pagado espera a que el equipo la apruebe o la rechace en «Solicitudes».',
}

const DEDUCTION_HELP: Record<RefundDeductionType, string> = {
  NONE: 'Se devuelve todo lo pagado.',
  SHIPPING: 'Se descuenta el envío cobrado en la venta, sin pasar de lo pagado.',
  PERCENT: 'Se descuenta ese porcentaje de lo pagado, redondeado al centavo.',
}

export const botCancelModeHelp = (mode: BotCancelMode) => MODE_HELP[mode]
export const deductionHelp = (type: RefundDeductionType) => DEDUCTION_HELP[type]

/** Who the mode applies to: only paid orders the customer cancels on WhatsApp (handoff 74 §2, owner S3). */
export const BOT_CANCEL_SCOPE_NOTE =
  'Los pedidos sin pagar se cancelan siempre al momento y las cancelaciones que hace el equipo nunca piden aprobación. Una aprobación pendiente no vence ni se decide sola.'

/** Owner S4: the policy computes an expected deduction on every cancellation, editable with a reason. */
export const DEDUCTION_SCOPE_NOTE =
  'La sucursal calcula este descuento esperado en cada cancelación, del POS y de WhatsApp. Quien tenga el permiso «Cambiar las deducciones de un reembolso» puede cambiarlo con un motivo antes de devolver el dinero.'

export const REMINDER_HOURS_OFF_REASON = 'Solo aplica cuando se pide aprobación.'

export const THRESHOLD_REQUIRED_ERROR = 'Escribe el monto pagado desde el que se pide aprobación.'
export const REMINDER_HOURS_ERROR = 'Escribe un número entero de horas de 1 a 168.'
export const PERCENT_ERROR = 'Escribe un porcentaje de 0.01 a 100, con hasta dos decimales.'
export const PERCENT_REQUIRED_ERROR = 'Escribe el porcentaje que se descuenta.'
export const CANCEL_FIELDS_SUMMARY = 'Revisa los campos marcados.'
export const CANCEL_SAVE_FALLBACK = 'No se pudo guardar. Intenta de nuevo.'
export const CANCEL_VALIDATION_FALLBACK = 'Revisa los datos de cancelaciones y reembolsos e intenta de nuevo.'

export function parseReminderHoursInput(text: string): { value: number } | { error: string } {
  const trimmed = text.trim()
  if (!/^\d{1,3}$/.test(trimmed)) return { error: REMINDER_HOURS_ERROR }
  const value = Number(trimmed)
  return value >= 1 && value <= 168 ? { value } : { error: REMINDER_HOURS_ERROR }
}

/** Required with `PERCENT`: 0.01–100, a dot or a comma, up to two decimals (never rounded). */
export function parsePercentInput(text: string): { value: number } | { error: string } {
  const trimmed = text.trim()
  if (!/^\d{1,3}([.,]\d{1,2})?$/.test(trimmed)) return { error: PERCENT_ERROR }
  const value = Number(trimmed.replace(',', '.'))
  return value >= 0.01 && value <= 100 ? { value } : { error: PERCENT_ERROR }
}

export function formatPercent(value: number | null): string {
  return value === null ? '' : String(value)
}

/** What the card holds: the threshold in cents (HfMoneyInput), the two numbers as typed text. */
export interface CancellationDraft {
  mode: BotCancelMode
  thresholdCents: number | null
  reminderHoursText: string
  deductionType: RefundDeductionType
  percentText: string
}

const asksThreshold = (draft: CancellationDraft) => draft.mode === 'APPROVAL_ABOVE_THRESHOLD'
const asksReminder = (draft: CancellationDraft) => draft.mode !== 'INSTANT'
const asksPercent = (draft: CancellationDraft) => draft.deductionType === 'PERCENT'

export function validateCancellationDraft(draft: CancellationDraft) {
  const hours = parseReminderHoursInput(draft.reminderHoursText)
  const percent = parsePercentInput(draft.percentText)
  return {
    thresholdError: asksThreshold(draft) && draft.thresholdCents === null ? THRESHOLD_REQUIRED_ERROR : null,
    reminderHoursError: asksReminder(draft) && 'error' in hours ? hours.error : null,
    percentError: asksPercent(draft) && 'error' in percent ? percent.error : null,
  }
}

/** Only the keys that differ from what is saved; fields that do not apply, or do not parse, are left out. */
export function cancellationChanges(saved: PosSettings, draft: CancellationDraft): Partial<PosSettingsPutBody> {
  const body: Partial<PosSettingsPutBody> = {}
  if (draft.mode !== saved.botCancelMode) body.botCancelMode = draft.mode
  if (asksThreshold(draft) && draft.thresholdCents !== null && draft.thresholdCents !== saved.botCancelApprovalThresholdCents) {
    body.botCancelApprovalThresholdCents = draft.thresholdCents
  }
  const hours = parseReminderHoursInput(draft.reminderHoursText)
  if (asksReminder(draft) && 'value' in hours && hours.value !== saved.botCancelApprovalReminderHours) {
    body.botCancelApprovalReminderHours = hours.value
  }
  const policy = draftPolicy(draft)
  if (policy && (policy.type !== saved.refundDeductionPolicy.type || policy.percent !== saved.refundDeductionPolicy.percent)) {
    body.refundDeductionPolicy = policy
  }
  return body
}

function draftPolicy(draft: CancellationDraft): RefundDeductionPolicy | null {
  if (!asksPercent(draft)) return { type: draft.deductionType, percent: null }
  const percent = parsePercentInput(draft.percentText)
  return 'value' in percent ? { type: 'PERCENT', percent: percent.value } : null
}

/** The field errors of the card, as `validateCancellationDraft` names them. */
export interface CancellationFieldErrors {
  thresholdError?: string
  reminderHoursError?: string
  percentError?: string
}

const FIELD_CODE_COPY: Record<string, string> = {
  THRESHOLD_REQUIRED: THRESHOLD_REQUIRED_ERROR,
  PERCENT_REQUIRED: PERCENT_REQUIRED_ERROR,
  PERCENT_OUT_OF_RANGE: PERCENT_ERROR,
  REMINDER_HOURS_OUT_OF_RANGE: REMINDER_HOURS_ERROR,
}

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null

/**
 * Log L3 (backend T2): the settings 400 is `{error: "VALIDATION", fields: {<field>: <code>}}` (read
 * under `details` first, L3). Each known field gets its Spanish message by code (an unknown code on
 * a known field gets that field's generic text). `null` when the 400 has no such `fields` (an older
 * backend: {@link cancellationSaveError} keeps its regex fallback) or for any other status.
 */
export function cancellationFieldErrors(err: unknown): CancellationFieldErrors | null {
  const envelope = readApiErrorEnvelope(err)
  if (envelope.status !== 400) return null
  const body = asRecord(asRecord(asRecord(err)?.response)?.data)
  const fields = asRecord(asRecord(body?.details)?.fields) ?? asRecord(body?.fields)
  if (!fields) return null
  const errors: CancellationFieldErrors = {}
  for (const [field, rawCode] of Object.entries(fields)) {
    const copy = typeof rawCode === 'string' ? FIELD_CODE_COPY[rawCode] : undefined
    if (field.startsWith('botCancelApprovalThresholdCents')) errors.thresholdError = copy ?? THRESHOLD_REQUIRED_ERROR
    else if (field.startsWith('botCancelApprovalReminderHours')) errors.reminderHoursError = copy ?? REMINDER_HOURS_ERROR
    else if (field.startsWith('refundDeductionPolicy')) errors.percentError = copy ?? PERCENT_ERROR
  }
  return Object.keys(errors).length > 0 ? errors : null
}

/**
 * Handoff 74 §11: the settings 400. With L3 `fields` the messages go under each field and this line
 * only says so; an older backend is matched by the field it names (validation pipe property or
 * message), never shown in English.
 */
export function cancellationSaveError(err: unknown): string {
  const envelope = readApiErrorEnvelope(err)
  if (envelope.status === 403) return PERMISSION_DENIED_MESSAGE
  if (envelope.status !== 400) return CANCEL_SAVE_FALLBACK
  if (cancellationFieldErrors(err)) return CANCEL_FIELDS_SUMMARY
  const named = [...Object.keys(envelope.fieldErrors), envelope.message ?? ''].join(' ')
  if (/refundDeductionPolicy|percent/.test(named)) return PERCENT_ERROR
  if (/botCancelApprovalThresholdCents/.test(named)) return THRESHOLD_REQUIRED_ERROR
  if (/botCancelApprovalReminderHours/.test(named)) return REMINDER_HOURS_ERROR
  return CANCEL_VALIDATION_FALLBACK
}
