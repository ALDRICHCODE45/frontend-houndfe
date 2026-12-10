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

export const THRESHOLD_INVALID_ERROR = 'Escribe un monto válido, de $0.00 en adelante.'
export const PERCENT_NOT_ALLOWED_ERROR = 'El porcentaje solo aplica con «Descontar un porcentaje».'
export const MODE_INVALID_ERROR = 'Elige una opción válida para las cancelaciones por WhatsApp.'
export const POLICY_INVALID_ERROR = 'Elige una opción válida en «Al reembolsar».'

/** Doc 74 «Diferencias (T2)» #1: the code of each field key, in Spanish. */
const THRESHOLD_COPY: Record<string, string> = { THRESHOLD_REQUIRED: THRESHOLD_REQUIRED_ERROR, INVALID: THRESHOLD_INVALID_ERROR }
const PERCENT_COPY: Record<string, string> = {
  PERCENT_REQUIRED: PERCENT_REQUIRED_ERROR,
  PERCENT_OUT_OF_RANGE: PERCENT_ERROR,
  PERCENT_NOT_ALLOWED: PERCENT_NOT_ALLOWED_ERROR,
  INVALID: PERCENT_ERROR,
}

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null

/**
 * Doc 74 «Diferencias (T2)» #1: only the four new fields answer `{statusCode: 400, error: "VALIDATION",
 * message, fields: {<field>: <code>}}` at the root (also read under `details`, L3). `null` for any
 * other status or an older 400 (the fields of docs 70/72 keep their validation-pipe 400).
 */
function validationFields(err: unknown): Record<string, string> | null {
  if (readApiErrorEnvelope(err).status !== 400) return null
  const body = asRecord(asRecord(asRecord(err)?.response)?.data)
  const fields = asRecord(body?.fields) ?? asRecord(asRecord(body?.details)?.fields)
  if (!fields) return null
  const codes: Record<string, string> = {}
  for (const [field, code] of Object.entries(fields)) codes[field] = typeof code === 'string' ? code : 'INVALID'
  return codes
}

/** `refundDeductionPolicy` alone or `.type` is the choice itself; anything with a percent code is the percent. */
const isPolicyChoice = (field: string, code: string) =>
  (field === 'refundDeductionPolicy' || field === 'refundDeductionPolicy.type') && !code.startsWith('PERCENT_')

/**
 * The field errors the card shows under its inputs. The mode and the policy type have no input of
 * their own: {@link cancellationSaveError} names them. `null` when no field of the card is marked.
 */
export function cancellationFieldErrors(err: unknown): CancellationFieldErrors | null {
  const fields = validationFields(err)
  if (!fields) return null
  const errors: CancellationFieldErrors = {}
  for (const [field, code] of Object.entries(fields)) {
    if (field === 'botCancelApprovalThresholdCents') errors.thresholdError = THRESHOLD_COPY[code] ?? THRESHOLD_REQUIRED_ERROR
    else if (field === 'botCancelApprovalReminderHours') errors.reminderHoursError = REMINDER_HOURS_ERROR
    else if (field.startsWith('refundDeductionPolicy') && !isPolicyChoice(field, code)) errors.percentError = PERCENT_COPY[code] ?? PERCENT_ERROR
  }
  return Object.keys(errors).length > 0 ? errors : null
}

/** What only the save line can say: a choice without an input, or a percent the hidden input cannot show. */
function saveLineOnly(fields: Record<string, string>): string | null {
  if (fields.botCancelMode) return MODE_INVALID_ERROR
  if (Object.entries(fields).some(([field, code]) => isPolicyChoice(field, code))) return POLICY_INVALID_ERROR
  if (Object.values(fields).includes('PERCENT_NOT_ALLOWED')) return PERCENT_NOT_ALLOWED_ERROR
  return null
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
  const fields = validationFields(err)
  if (fields) {
    const only = saveLineOnly(fields)
    if (only) return only
    if (cancellationFieldErrors(err)) return CANCEL_FIELDS_SUMMARY
  }
  const named = [...Object.keys(envelope.fieldErrors), envelope.message ?? ''].join(' ')
  if (/refundDeductionPolicy|percent/.test(named)) return PERCENT_ERROR
  if (/botCancelApprovalThresholdCents/.test(named)) return THRESHOLD_REQUIRED_ERROR
  if (/botCancelApprovalReminderHours/.test(named)) return REMINDER_HOURS_ERROR
  return CANCEL_VALIDATION_FALLBACK
}
