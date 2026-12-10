// bot-cancellations T2 (handoff 74 §2): parsing, the changed-keys body and the 400 copy of the
// «Cancelaciones y reembolsos» card.
import { describe, expect, it } from 'vitest'
import { posSettingsSchema } from '../../interfaces/pos-settings.types'
import {
  BOT_CANCEL_MODE_ITEMS,
  DEDUCTION_TYPE_ITEMS,
  MODE_INVALID_ERROR,
  PERCENT_ERROR,
  PERCENT_NOT_ALLOWED_ERROR,
  POLICY_INVALID_ERROR,
  REMINDER_HOURS_ERROR,
  THRESHOLD_INVALID_ERROR,
  THRESHOLD_REQUIRED_ERROR,
  cancellationChanges,
  cancellationFieldErrors,
  cancellationSaveError,
  formatPercent,
  parsePercentInput,
  parseReminderHoursInput,
  validateCancellationDraft,
} from '../cancellationRules'

const saved = posSettingsSchema.parse({ manualPriceManagerApprovalPercent: 15, updatedAt: null })

describe('labels', () => {
  it('uses the owner wording for the three modes and the three deduction types', () => {
    expect(BOT_CANCEL_MODE_ITEMS.map((item) => item.label)).toEqual([
      'Cancelar al momento',
      'Pedir aprobación desde un monto',
      'Pedir siempre aprobación',
    ])
    expect(DEDUCTION_TYPE_ITEMS.map((item) => item.label)).toEqual([
      'No descontar',
      'Descontar el envío pagado',
      'Descontar un porcentaje',
    ])
  })
})

describe('parseReminderHoursInput', () => {
  it('accepts an integer 1–168', () => {
    expect(parseReminderHoursInput('1')).toEqual({ value: 1 })
    expect(parseReminderHoursInput(' 24 ')).toEqual({ value: 24 })
    expect(parseReminderHoursInput('168')).toEqual({ value: 168 })
  })

  it.each(['', '0', '169', '1.5', 'abc', '-3'])('rejects «%s»', (text) => {
    expect(parseReminderHoursInput(text)).toEqual({ error: REMINDER_HOURS_ERROR })
  })
})

describe('parsePercentInput', () => {
  it('accepts 0.01–100 with up to two decimals (dot or comma)', () => {
    expect(parsePercentInput('10')).toEqual({ value: 10 })
    expect(parsePercentInput('0.01')).toEqual({ value: 0.01 })
    expect(parsePercentInput('12,5')).toEqual({ value: 12.5 })
    expect(parsePercentInput('100')).toEqual({ value: 100 })
  })

  it.each(['', '0', '0.001', '100.01', '101', 'abc', '-5', '1.234'])('rejects «%s» (required with PERCENT)', (text) => {
    expect(parsePercentInput(text)).toEqual({ error: PERCENT_ERROR })
  })

  it('formats a saved percent back as text', () => {
    expect(formatPercent(12.5)).toBe('12.5')
    expect(formatPercent(null)).toBe('')
  })
})

describe('validateCancellationDraft', () => {
  const base = { mode: 'INSTANT' as const, thresholdCents: null, reminderHoursText: '24', deductionType: 'NONE' as const, percentText: '' }

  it('requires the threshold only with APPROVAL_ABOVE_THRESHOLD (0 is a valid amount)', () => {
    expect(validateCancellationDraft(base).thresholdError).toBeNull()
    expect(validateCancellationDraft({ ...base, mode: 'APPROVAL_ABOVE_THRESHOLD' }).thresholdError).toBe(THRESHOLD_REQUIRED_ERROR)
    expect(validateCancellationDraft({ ...base, mode: 'APPROVAL_ABOVE_THRESHOLD', thresholdCents: 0 }).thresholdError).toBeNull()
  })

  it('checks the percent only with PERCENT', () => {
    expect(validateCancellationDraft({ ...base, percentText: 'x' }).percentError).toBeNull()
    expect(validateCancellationDraft({ ...base, deductionType: 'PERCENT' }).percentError).toBe(PERCENT_ERROR)
    expect(validateCancellationDraft({ ...base, deductionType: 'PERCENT', percentText: '150' }).percentError).toBe(PERCENT_ERROR)
    expect(validateCancellationDraft({ ...base, deductionType: 'PERCENT', percentText: '10' }).percentError).toBeNull()
  })

  it('checks the reminder hours only when approval can be asked', () => {
    expect(validateCancellationDraft({ ...base, reminderHoursText: '0' }).reminderHoursError).toBeNull()
    expect(validateCancellationDraft({ ...base, mode: 'ALWAYS_APPROVAL', reminderHoursText: '0' }).reminderHoursError).toBe(
      REMINDER_HOURS_ERROR,
    )
  })
})

describe('cancellationChanges', () => {
  const draft = { mode: 'INSTANT' as const, thresholdCents: null, reminderHoursText: '24', deductionType: 'NONE' as const, percentText: '' }

  it('is empty while nothing changed', () => {
    expect(cancellationChanges(saved, draft)).toEqual({})
  })

  it('carries only the changed keys', () => {
    expect(cancellationChanges(saved, { ...draft, mode: 'ALWAYS_APPROVAL' })).toEqual({ botCancelMode: 'ALWAYS_APPROVAL' })
    expect(cancellationChanges(saved, { ...draft, mode: 'ALWAYS_APPROVAL', reminderHoursText: '48' })).toEqual({
      botCancelMode: 'ALWAYS_APPROVAL',
      botCancelApprovalReminderHours: 48,
    })
    expect(cancellationChanges(saved, { ...draft, deductionType: 'SHIPPING' })).toEqual({
      refundDeductionPolicy: { type: 'SHIPPING', percent: null },
    })
  })

  it('sends the threshold with its mode; a hidden threshold edit is never sent', () => {
    expect(cancellationChanges(saved, { ...draft, mode: 'APPROVAL_ABOVE_THRESHOLD', thresholdCents: 150000 })).toEqual({
      botCancelMode: 'APPROVAL_ABOVE_THRESHOLD',
      botCancelApprovalThresholdCents: 150000,
    })
    expect(cancellationChanges(saved, { ...draft, thresholdCents: 150000 })).toEqual({})
  })

  it('sends the policy with its percent, and percent null with the other types', () => {
    const percent = posSettingsSchema.parse({
      manualPriceManagerApprovalPercent: null,
      refundDeductionPolicy: { type: 'PERCENT', percent: 10 },
      updatedAt: null,
    })
    const same = { ...draft, deductionType: 'PERCENT' as const, percentText: '10' }
    expect(cancellationChanges(percent, same)).toEqual({})
    expect(cancellationChanges(percent, { ...same, percentText: '12.5' })).toEqual({
      refundDeductionPolicy: { type: 'PERCENT', percent: 12.5 },
    })
    expect(cancellationChanges(percent, { ...same, deductionType: 'NONE' })).toEqual({
      refundDeductionPolicy: { type: 'NONE', percent: null },
    })
  })

  it('ignores the reminder hours with INSTANT (not editable there)', () => {
    expect(cancellationChanges(saved, { ...draft, reminderHoursText: '48' })).toEqual({})
  })
})

// T8 / F7 (Log L3): the settings 400 names each field with a code.
describe('cancellationFieldErrors (400 VALIDATION fields)', () => {
  const validation = (fields: Record<string, string>, nested = false) => ({
    response: { status: 400, data: nested ? { error: 'VALIDATION', details: { fields } } : { error: 'VALIDATION', fields } },
  })

  it('maps each code to Spanish under its field', () => {
    expect(
      cancellationFieldErrors(
        validation({
          botCancelApprovalThresholdCents: 'THRESHOLD_REQUIRED',
          botCancelApprovalReminderHours: 'REMINDER_HOURS_OUT_OF_RANGE',
          'refundDeductionPolicy.percent': 'PERCENT_REQUIRED',
        }),
      ),
    ).toEqual({
      thresholdError: THRESHOLD_REQUIRED_ERROR,
      reminderHoursError: REMINDER_HOURS_ERROR,
      percentError: 'Escribe el porcentaje que se descuenta.',
    })
    expect(cancellationFieldErrors(validation({ refundDeductionPolicy: 'PERCENT_OUT_OF_RANGE' }))).toEqual({
      percentError: PERCENT_ERROR,
    })
  })

  it('reads the fields under details too, and a summary for the save line', () => {
    const err = validation({ botCancelApprovalThresholdCents: 'THRESHOLD_REQUIRED' }, true)
    expect(cancellationFieldErrors(err)).toEqual({ thresholdError: THRESHOLD_REQUIRED_ERROR })
    expect(cancellationSaveError(err)).toBe('Revisa los campos marcados.')
  })

  it('is null for an older backend 400 (the regex fallback answers) and for other statuses', () => {
    expect(cancellationFieldErrors({ response: { status: 400, data: { statusCode: 400, message: 'botCancelApprovalThresholdCents is required' } } })).toBeNull()
    expect(cancellationFieldErrors({ response: { status: 500, data: {} } })).toBeNull()
  })
})

// T9 (doc 74 «Diferencias (T2)» #1): the exact T2 400 at the root, with INVALID and PERCENT_NOT_ALLOWED.
describe('T2 settings 400 (root VALIDATION fields)', () => {
  const t2 = (fields: Record<string, string>) => ({
    response: { status: 400, data: { statusCode: 400, error: 'VALIDATION', message: 'VALIDATION', fields } },
  })

  it('maps refundDeductionPolicy.percent codes to the percent input', () => {
    expect(cancellationFieldErrors(t2({ 'refundDeductionPolicy.percent': 'PERCENT_REQUIRED' }))).toEqual({
      percentError: 'Escribe el porcentaje que se descuenta.',
    })
    expect(cancellationFieldErrors(t2({ 'refundDeductionPolicy.percent': 'PERCENT_OUT_OF_RANGE' }))).toEqual({ percentError: PERCENT_ERROR })
    expect(cancellationFieldErrors(t2({ 'refundDeductionPolicy.percent': 'INVALID' }))).toEqual({ percentError: PERCENT_ERROR })
    expect(cancellationFieldErrors(t2({ 'refundDeductionPolicy.percent': 'PERCENT_NOT_ALLOWED' }))).toEqual({
      percentError: PERCENT_NOT_ALLOWED_ERROR,
    })
  })

  it('PERCENT_NOT_ALLOWED is also said on the save line (the percent input is hidden then)', () => {
    expect(cancellationSaveError(t2({ 'refundDeductionPolicy.percent': 'PERCENT_NOT_ALLOWED' }))).toBe(PERCENT_NOT_ALLOWED_ERROR)
  })

  it('maps INVALID on the threshold and the hours under their fields', () => {
    expect(cancellationFieldErrors(t2({ botCancelApprovalThresholdCents: 'INVALID', botCancelApprovalReminderHours: 'INVALID' }))).toEqual({
      thresholdError: THRESHOLD_INVALID_ERROR,
      reminderHoursError: REMINDER_HOURS_ERROR,
    })
    expect(cancellationSaveError(t2({ botCancelApprovalThresholdCents: 'THRESHOLD_REQUIRED' }))).toBe('Revisa los campos marcados.')
  })

  it('INVALID on the mode or the policy type has no input: the save line names the choice', () => {
    expect(cancellationFieldErrors(t2({ botCancelMode: 'INVALID' }))).toBeNull()
    expect(cancellationSaveError(t2({ botCancelMode: 'INVALID' }))).toBe(MODE_INVALID_ERROR)
    expect(cancellationFieldErrors(t2({ refundDeductionPolicy: 'INVALID' }))).toBeNull()
    expect(cancellationSaveError(t2({ refundDeductionPolicy: 'INVALID' }))).toBe(POLICY_INVALID_ERROR)
    expect(cancellationSaveError(t2({ 'refundDeductionPolicy.type': 'INVALID' }))).toBe(POLICY_INVALID_ERROR)
  })

  it('an older field keeps the old 400 (validation pipe), read by the regex fallback', () => {
    const old = { response: { status: 400, data: { statusCode: 400, error: 'Bad Request', message: ['manualPriceManagerApprovalPercent must not be greater than 100'] } } }
    expect(cancellationFieldErrors(old)).toBeNull()
    expect(cancellationSaveError(old)).toBe('Revisa los datos de cancelaciones y reembolsos e intenta de nuevo.')
  })
})

describe('cancellationSaveError', () => {
  const badRequest = (data: unknown) => ({ response: { status: 400, data } })

  it('maps a 400 on each field to Spanish', () => {
    const field = (property: string, children: unknown[] = []) =>
      badRequest({ statusCode: 400, error: 'Bad Request', message: [{ property, constraints: { x: 'bad' }, children }] })
    expect(cancellationSaveError(field('botCancelApprovalThresholdCents'))).toBe(THRESHOLD_REQUIRED_ERROR)
    expect(cancellationSaveError(field('botCancelApprovalReminderHours'))).toBe(REMINDER_HOURS_ERROR)
    expect(cancellationSaveError(field('refundDeductionPolicy', [{ property: 'percent', constraints: { x: 'bad' } }]))).toBe(PERCENT_ERROR)
  })

  it('maps a 400 named in an English message', () => {
    expect(cancellationSaveError(badRequest({ statusCode: 400, message: 'botCancelApprovalThresholdCents is required for APPROVAL_ABOVE_THRESHOLD' }))).toBe(
      THRESHOLD_REQUIRED_ERROR,
    )
    expect(cancellationSaveError(badRequest({ statusCode: 400, message: 'refundDeductionPolicy.percent must be null' }))).toBe(PERCENT_ERROR)
  })

  it('falls back to a generic Spanish text and explains a 403', () => {
    expect(cancellationSaveError(badRequest({ statusCode: 400, message: 'something else' }))).toBe(
      'Revisa los datos de cancelaciones y reembolsos e intenta de nuevo.',
    )
    expect(cancellationSaveError({ response: { status: 403, data: { error: 'INSUFFICIENT_PERMISSIONS' } } })).toContain('permiso')
    expect(cancellationSaveError(new Error('network'))).toBe('No se pudo guardar. Intenta de nuevo.')
  })
})
