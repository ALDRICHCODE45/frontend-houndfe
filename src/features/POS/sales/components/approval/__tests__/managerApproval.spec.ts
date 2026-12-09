// Pure helper of the manager approval step (handoff 44 §4).
import { describe, expect, it } from 'vitest'
import {
  approvalErrorMessage,
  approverAvailability,
  describeApprovalRequest,
  formatLockTime,
  isApprovalFlowError,
  isValidPin,
  isValidReason,
  readApprovalError,
  readApprovalRequired,
  sanitizePinInput,
  scrubApprovalRequest,
  withApproval,
} from '../managerApproval'

function axiosError(status: number, data: Record<string, unknown>) {
  return Object.assign(new Error('Request failed'), {
    isAxiosError: true,
    response: { status, data },
    config: { data: '{"customPriceCents":700,"approval":{"approverUserId":"u-1","pin":"4821"}}' },
  })
}

const REQUIRED = {
  statusCode: 422,
  error: 'APPROVAL_REQUIRED',
  message: 'APPROVAL_REQUIRED',
  timestamp: '2026-12-05T16:30:00.000Z',
  requestedReductionPercent: 30,
  thresholdPercent: 20,
  referencePriceCents: 1000,
  kind: 'PRICE_OVERRIDE',
  itemId: 'item-1',
  itemIds: ['item-1'],
}

const NOW = new Date(2026, 11, 5, 12, 0)
const at = (h: number, m: number, day = 5) => new Date(2026, 11, day, h, m).toISOString()

describe('readApprovalError', () => {
  it('reads 422 APPROVAL_REQUIRED with its numbers', () => {
    expect(readApprovalError(axiosError(422, REQUIRED))).toEqual({
      code: 'APPROVAL_REQUIRED',
      details: {
        requestedReductionPercent: 30,
        thresholdPercent: 20,
        referencePriceCents: 1000,
        kind: 'PRICE_OVERRIDE',
        itemId: 'item-1',
        itemIds: ['item-1'],
      },
    })
    expect(readApprovalRequired(axiosError(422, REQUIRED))?.thresholdPercent).toBe(20)
  })

  it('reads remainingAttempts and unlockAt', () => {
    expect(readApprovalError(axiosError(422, { error: 'APPROVAL_PIN_INVALID', remainingAttempts: 3 }))).toEqual({
      code: 'APPROVAL_PIN_INVALID',
      remainingAttempts: 3,
    })
    expect(
      readApprovalError(axiosError(422, { error: 'APPROVAL_PIN_LOCKED', unlockAt: '2026-12-05T16:45:00.000Z' })),
    ).toEqual({ code: 'APPROVAL_PIN_LOCKED', unlockAt: '2026-12-05T16:45:00.000Z' })
  })

  it.each(['APPROVAL_REASON_REQUIRED', 'APPROVAL_NOT_ALLOWED', 'APPROVAL_PIN_NOT_SET'])('reads %s', (code) => {
    expect(readApprovalError(axiosError(422, { error: code, message: code }))).toEqual({ code })
  })

  it('ignores other statuses, other codes and non-axios errors', () => {
    expect(readApprovalError(axiosError(400, { error: 'APPROVAL_REQUIRED' }))).toBeNull()
    expect(readApprovalError(axiosError(422, { error: 'SALE_NOT_FOUND' }))).toBeNull()
    expect(readApprovalError(new Error('boom'))).toBeNull()
    expect(readApprovalError(undefined)).toBeNull()
    expect(readApprovalRequired(axiosError(422, { error: 'APPROVAL_PIN_NOT_SET' }))).toBeNull()
  })

  it('needs the numbers to treat APPROVAL_REQUIRED as an approval prompt', () => {
    expect(readApprovalError(axiosError(422, { error: 'APPROVAL_REQUIRED' }))).toBeNull()
  })

  it('isApprovalFlowError tells the callers which errors the dialog owns', () => {
    expect(isApprovalFlowError(axiosError(422, REQUIRED))).toBe(true)
    expect(isApprovalFlowError(axiosError(422, { error: 'APPROVAL_PIN_INVALID', remainingAttempts: 1 }))).toBe(true)
    expect(isApprovalFlowError(axiosError(422, { error: 'INVALID_PRICE_OVERRIDE_INPUT' }))).toBe(false)
  })
})

describe('approvalErrorMessage (Spanish, inline)', () => {
  it('counts the remaining PIN attempts', () => {
    expect(approvalErrorMessage({ code: 'APPROVAL_PIN_INVALID', remainingAttempts: 3 })).toBe(
      'PIN incorrecto. Quedan 3 intentos antes de que se bloquee 15 minutos.',
    )
    expect(approvalErrorMessage({ code: 'APPROVAL_PIN_INVALID', remainingAttempts: 1 })).toBe(
      'PIN incorrecto. Queda 1 intento antes de que se bloquee 15 minutos.',
    )
    expect(approvalErrorMessage({ code: 'APPROVAL_PIN_INVALID', remainingAttempts: null })).toBe('PIN incorrecto.')
  })

  it('shows until when a PIN is locked and how the manager clears it', () => {
    const message = approvalErrorMessage(
      { code: 'APPROVAL_PIN_LOCKED', unlockAt: at(16, 45) },
      { approverName: 'Ana López', now: NOW },
    )
    expect(message).toBe(
      'El PIN de Ana López está bloqueado hasta las 16:45 por intentos fallidos. Puede desbloquearlo ahora creando un PIN nuevo en Mi perfil.',
    )
  })

  it.each([
    ['APPROVAL_PIN_NOT_SET', 'Ana López todavía no tiene PIN. Puede crearlo en Mi perfil, o elige a otra persona.'],
    ['APPROVAL_NOT_ALLOWED', 'Ana López no puede autorizar precios en esta sucursal. Elige a otra persona.'],
    ['APPROVAL_REASON_REQUIRED', 'Escribe el motivo del cambio (de 3 a 200 caracteres).'],
  ] as const)('maps %s', (code, text) => {
    expect(approvalErrorMessage({ code }, { approverName: 'Ana López' })).toBe(text)
  })

  it('never says that a PIN attempt was used for the checks made before the PIN', () => {
    for (const code of ['APPROVAL_PIN_NOT_SET', 'APPROVAL_NOT_ALLOWED', 'APPROVAL_REASON_REQUIRED'] as const) {
      expect(approvalErrorMessage({ code })).not.toMatch(/intento|bloque/i)
    }
  })

  it('names the approver generically when unknown', () => {
    expect(approvalErrorMessage({ code: 'APPROVAL_NOT_ALLOWED' })).toBe(
      'Esta persona no puede autorizar precios en esta sucursal. Elige a otra persona.',
    )
  })
})

describe('withApproval', () => {
  it('returns the SAME original body plus top-level reason and approval, without touching the original', () => {
    const original = { customPriceCents: 700, reason: 'Cliente frecuente' }
    const body = withApproval(original, '  Igualar precio de otra tienda ', { approverUserId: 'u-1', pin: '0042' })
    expect(body).toEqual({
      customPriceCents: 700,
      reason: 'Igualar precio de otra tienda',
      approval: { approverUserId: 'u-1', pin: '0042' },
    })
    expect(original).toEqual({ customPriceCents: 700, reason: 'Cliente frecuente' })
    expect(Object.keys(body.approval)).toEqual(['approverUserId', 'pin'])
  })
})

describe('scrubApprovalRequest', () => {
  it('blanks the PIN in the sent body and drops the serialized request from the error', () => {
    const body = withApproval({ customPriceCents: 700 }, 'Motivo', { approverUserId: 'u-1', pin: '4821' })
    const error = axiosError(422, { error: 'APPROVAL_PIN_INVALID', remainingAttempts: 4 })
    scrubApprovalRequest(body, error)
    expect(body.approval.pin).toBe('')
    expect(JSON.stringify(error.config)).not.toContain('4821')
  })
})

describe('validation', () => {
  it.each([
    ['0042', true],
    ['123456', true],
    ['123', false],
    ['1234567', false],
    ['12a4', false],
    ['', false],
  ])('isValidPin(%j) = %s', (pin, valid) => {
    expect(isValidPin(pin)).toBe(valid)
  })

  it('keeps only up to 6 digits while typing', () => {
    expect(sanitizePinInput('12-34 5678')).toBe('123456')
  })

  it('accepts a reason of 3 to 200 characters after trimming', () => {
    expect(isValidReason('  ab ')).toBe(false)
    expect(isValidReason('abc')).toBe(true)
    expect(isValidReason('x'.repeat(200))).toBe(true)
    expect(isValidReason('x'.repeat(201))).toBe(false)
  })
})

describe('approverAvailability and formatLockTime', () => {
  it('formats a lock today as the hour and another day with the date', () => {
    expect(formatLockTime(at(16, 45), NOW)).toBe('16:45')
    expect(formatLockTime(at(9, 5, 6), NOW)).toMatch(/6 dic.*09:05/)
  })

  it('disables an approver without PIN or locked, keeps unknown ones selectable', () => {
    expect(approverAvailability({ id: 'a', name: 'A', hasPin: true, lockedUntil: null }, NOW)).toEqual({
      selectable: true,
      note: null,
    })
    expect(approverAvailability({ id: 'a', name: 'A', hasPin: false, lockedUntil: null }, NOW)).toEqual({
      selectable: false,
      note: 'Sin PIN',
    })
    expect(approverAvailability({ id: 'a', name: 'A', hasPin: true, lockedUntil: at(16, 45) }, NOW)).toEqual({
      selectable: false,
      note: 'Bloqueado hasta 16:45',
    })
    expect(approverAvailability({ id: 'a', name: 'A', hasPin: true, lockedUntil: at(11, 0) }, NOW).selectable).toBe(true)
    expect(approverAvailability({ id: 'a', name: 'A', hasPin: null, lockedUntil: null }, NOW)).toEqual({
      selectable: true,
      note: null,
    })
  })
})

describe('describeApprovalRequest', () => {
  it('explains the requested reduction against the threshold and the reference price', () => {
    expect(describeApprovalRequest({ ...REQUIRED, kind: 'PRICE_OVERRIDE', requestedReductionPercent: 16.67 })).toEqual({
      kindLabel: 'Precio manual',
      reduction: '16.67 %',
      threshold: '20 %',
      reference: '$10.00',
      linesNote: null,
    })
  })

  it('names a discount and how many lines pass the limit', () => {
    const summary = describeApprovalRequest({ ...REQUIRED, kind: 'DISCOUNT', itemIds: ['a', 'b', 'c'] })
    expect(summary.kindLabel).toBe('Descuento')
    expect(summary.linesNote).toBe('3 productos pasan el límite; se muestra el de mayor baja.')
  })
})

// Handoff 72 §14: which approval of a charge a PIN failure is about.
describe('readApprovalTarget', () => {
  const fail = (data: Record<string, unknown>, status = 422) => ({ response: { status, data } })

  it('reads the three single-approval targets', async () => {
    const { readApprovalTarget } = await import('../managerApproval')
    for (const target of ['ZERO_TOTAL', 'RESERVED_STOCK', 'CREDIT_LIMIT']) {
      expect(readApprovalTarget(fail({ error: 'APPROVAL_PIN_INVALID', approvalTarget: target }))).toEqual({ target, lineIds: [] })
    }
  })

  it('LINE carries every line sharing the approver + PIN (lineId and lineIds, once)', async () => {
    const { readApprovalTarget } = await import('../managerApproval')
    expect(
      readApprovalTarget(fail({ error: 'APPROVAL_PIN_LOCKED', approvalTarget: 'LINE', lineId: 'a', lineIds: ['a', 'b'] })),
    ).toEqual({ target: 'LINE', lineIds: ['a', 'b'] })
  })

  it('is null when absent (manual price and gift routes), unknown, or not a PIN failure', async () => {
    const { readApprovalTarget } = await import('../managerApproval')
    expect(readApprovalTarget(fail({ error: 'APPROVAL_PIN_INVALID' }))).toBeNull()
    expect(readApprovalTarget(fail({ error: 'APPROVAL_PIN_INVALID', approvalTarget: 'OTHER' }))).toBeNull()
    expect(readApprovalTarget(fail({ error: 'APPROVAL_REASON_REQUIRED', approvalTarget: 'ZERO_TOTAL' }))).toBeNull()
    expect(readApprovalTarget(fail({ error: 'APPROVAL_PIN_INVALID', approvalTarget: 'LINE' }, 409))).toBeNull()
  })
})
