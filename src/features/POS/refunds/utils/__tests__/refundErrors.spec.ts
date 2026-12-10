import { describe, expect, it } from 'vitest'
import { ZodError } from 'zod'
import { apiError } from '../../__tests__/fixtures'
import { isRefundsEndpointMissing, mapRefundError } from '../refundErrors'

describe('mapRefundError (§11)', () => {
  it.each([
    [404, { error: 'REFUND_NOT_FOUND' }, 'REFUND_NOT_FOUND', 'No encontramos este reembolso en esta sucursal.'],
    [404, { error: 'BANK_DETAILS_NOT_FOUND' }, 'BANK_DETAILS_NOT_FOUND', 'Este reembolso no tiene una cuenta bancaria registrada.'],
    [409, { error: 'VERSION_CONFLICT', currentVersion: 5 }, 'VERSION_CONFLICT', 'Otra persona cambió este reembolso. Actualizamos los datos; revisa y vuelve a intentar.'],
    [409, { error: 'REFUND_ALREADY_SETTLED' }, 'REFUND_ALREADY_SETTLED', 'Este reembolso ya se pagó completo; ya no se puede cambiar.'],
    [422, { error: 'CLABE_INVALID' }, 'CLABE_INVALID', 'La CLABE no es válida; revisa los 18 dígitos.'],
    [422, { error: 'DEDUCTIONS_EXCEED_GROSS', grossCents: 89800 }, 'DEDUCTIONS_EXCEED_GROSS', 'Las deducciones no pueden sumar más que lo pagado ($898.00).'],
    [422, { error: 'REFUND_NET_BELOW_SETTLED', settledCents: 40000 }, 'REFUND_NET_BELOW_SETTLED', 'Ya se devolvieron $400.00; las deducciones no pueden dejar menos que eso.'],
    [422, { error: 'SETTLEMENT_EXCEEDS_REFUND', remainingCents: 39900 }, 'SETTLEMENT_EXCEEDS_REFUND', 'El monto es mayor que lo pendiente ($399.00). Revisa el monto.'],
    [422, { error: 'STORE_CREDIT_INSUFFICIENT', availableCents: 12500 }, 'STORE_CREDIT_INSUFFICIENT', 'El saldo a favor disponible es $125.00.'],
    [422, { error: 'STORE_CREDIT_CUSTOMER_REQUIRED' }, 'STORE_CREDIT_CUSTOMER_REQUIRED', 'Para abonar a saldo a favor, la venta necesita un cliente.'],
    [422, { error: 'STORE_CREDIT_NOT_AVAILABLE' }, 'STORE_CREDIT_NOT_AVAILABLE', 'El saldo a favor todavía no está disponible. Elige transferencia a la cuenta del cliente.'],
    [403, { error: 'REFUND_DEDUCTION_FORBIDDEN' }, 'REFUND_DEDUCTION_FORBIDDEN', 'No tienes permiso para cambiar las deducciones.'],
    [400, { error: 'REFUND_DEDUCTION_REASON_REQUIRED' }, 'REFUND_DEDUCTION_REASON_REQUIRED', 'Escribe el motivo de cada deducción que cambies o agregues.'],
    // T9 / doc 74 «Diferencias (T2)» #3.
    [400, { statusCode: 400, error: 'REFUND_DEDUCTION_INVALID', message: 'REFUND_DEDUCTION_INVALID' }, 'REFUND_DEDUCTION_INVALID', 'Revisa las deducciones: un ajuste manual necesita un monto de al menos $0.01 y el porcentaje va de 0.01 a 100.'],
    [403, { error: 'INSUFFICIENT_PERMISSIONS' }, 'INSUFFICIENT_PERMISSIONS', 'No tienes permiso para hacer este cambio.'],
  ])('%i %o → %s', (status, body, code, message) => {
    const info = mapRefundError(apiError(status, body))
    expect(info.code).toBe(code)
    expect(info.message).toBe(message)
  })

  it('keeps the detail values of the body (top level or under details)', () => {
    expect(mapRefundError(apiError(409, { error: 'VERSION_CONFLICT', currentVersion: 5 })).currentVersion).toBe(5)
    expect(
      mapRefundError(apiError(422, { error: 'SETTLEMENT_EXCEEDS_REFUND', details: { remainingCents: 100 } })).remainingCents,
    ).toBe(100)
  })

  // Handoff 74 L3: error details always come under `details`; the top level is only a fallback.
  it('reads `details` first when both carry a value', () => {
    const info = mapRefundError(
      apiError(409, { error: 'VERSION_CONFLICT', currentVersion: 1, details: { currentVersion: 7 } }),
    )
    expect(info.currentVersion).toBe(7)
    expect(
      mapRefundError(apiError(422, { error: 'DEDUCTIONS_EXCEED_GROSS', grossCents: 1, details: { grossCents: 89800 } })).message,
    ).toBe('Las deducciones no pueden sumar más que lo pagado ($898.00).')
  })

  it('refetches after a conflict, a settled refund, a gone refund or a lowered balance', () => {
    for (const code of ['VERSION_CONFLICT', 'REFUND_ALREADY_SETTLED', 'REFUND_NOT_FOUND', 'REFUND_NET_BELOW_SETTLED']) {
      expect(mapRefundError(apiError(409, { error: code })).refetch).toBe(true)
    }
    expect(mapRefundError(apiError(422, { error: 'CLABE_INVALID' })).refetch).toBe(false)
  })

  it('places validation errors on fields and never shows a server string', () => {
    const info = mapRefundError(
      apiError(400, {
        statusCode: 400,
        error: 'Bad Request',
        message: [{ property: 'holderName', constraints: { length: 'holderName must be longer' } }],
      }),
    )
    expect(info.code).toBe('VALIDATION')
    // T10 / T3 #10: the holder 400 has no own code; the field names the Spanish copy.
    expect(info.message).toBe('Escribe el nombre del titular (2 a 120 caracteres).')
    expect(info.fieldErrors.holderName).toBe('Revisa este dato.')
  })

  it('reads a plain 403, a bad response and a network failure', () => {
    expect(mapRefundError(apiError(403, { message: 'Forbidden' })).code).toBe('INSUFFICIENT_PERMISSIONS')
    expect(mapRefundError(new ZodError([])).code).toBe('RESPONSE_INVALID')
    expect(mapRefundError(new Error('offline')).code).toBe('NETWORK')
  })

  // F6: a 5xx is the server's fault, not the connection's.
  it('reads a 5xx as a server error and keeps «No pudimos conectar» for network failures', () => {
    const server = mapRefundError(apiError(503, {}))
    expect(server.code).toBe('SERVER')
    expect(server.message).toBe('El servidor no pudo completar la operación. Intenta de nuevo en unos minutos.')
    expect(server.message).not.toContain('conectar')
    expect(mapRefundError(apiError(500, { message: 'Internal' })).code).toBe('SERVER')
    expect(mapRefundError(new Error('offline')).message).toBe('No pudimos conectar. Revisa tu conexión e intenta de nuevo.')
  })
})

// T10 / doc 74 «Diferencias (T3)» #10/#11: the destination 400 has no own code; details win.
describe('mapRefundError — T3', () => {
  it('a 400 REFUND_DEDUCTION_INVALID with details.removedKind names the deduction', () => {
    const info = mapRefundError(apiError(400, { statusCode: 400, error: 'REFUND_DEDUCTION_INVALID', message: 'x', removedKind: 'PERCENT', details: { removedKind: 'SHIPPING' } }))
    expect(info.code).toBe('REFUND_DEDUCTION_INVALID')
    expect(info.message).toBe('La deducción que quitaste (Envío pagado) no está en el reembolso o sigue en la lista. Actualiza y vuelve a intentar.')
  })

  it('a validation 400 on the destination names the holder or the reason in Spanish', () => {
    const holder = mapRefundError(apiError(400, { statusCode: 400, error: 'Bad Request', message: [{ property: 'destination', children: [{ property: 'holderName', constraints: { length: 'holderName must be longer than or equal to 2 characters' } }] }] }))
    expect(holder.code).toBe('VALIDATION')
    expect(holder.message).toBe('Escribe el nombre del titular (2 a 120 caracteres).')
    const reason = mapRefundError(apiError(400, { statusCode: 400, error: 'Bad Request', message: [{ property: 'reason', constraints: { isNotEmpty: 'reason should not be empty' } }] }))
    expect(reason.message).toBe('Escribe el motivo del cambio (1 a 500 caracteres).')
  })

  it('a 400 with only an English string (unknown member) is still a validation error, never «recarga»', () => {
    const info = mapRefundError(apiError(400, { statusCode: 400, error: 'Bad Request', message: 'property foo should not exist' }))
    expect(info.code).toBe('VALIDATION')
    expect(info.message).toBe('Revisa los datos marcados e intenta de nuevo.')
  })
})

describe('isRefundsEndpointMissing (phase fallback, §12)', () => {
  it('is true for a route-level 404', () => {
    expect(isRefundsEndpointMissing(apiError(404, { statusCode: 404, error: 'Not Found', message: 'Cannot GET' }))).toBe(true)
    expect(isRefundsEndpointMissing(apiError(404, { error: 'SALE_NOT_FOUND' }))).toBe(true)
  })

  // T10 / T3 #5: an unknown filter value is a real 400 now; it must never send the screen to /pending.
  it('is false for a 400 (backend T3 validation), whatever its shape', () => {
    expect(isRefundsEndpointMissing(apiError(400, { statusCode: 400, error: 'Bad Request', message: 'status must be one of …' }))).toBe(false)
    expect(isRefundsEndpointMissing(apiError(400, { statusCode: 400, error: 'Bad Request', message: [{ property: 'status', constraints: { isEnum: 'x' } }] }))).toBe(false)
  })

  it('is false for REFUND_NOT_FOUND, other statuses, network errors and bad payloads', () => {
    expect(isRefundsEndpointMissing(apiError(404, { error: 'REFUND_NOT_FOUND' }))).toBe(false)
    expect(isRefundsEndpointMissing(apiError(500, {}))).toBe(false)
    expect(isRefundsEndpointMissing(apiError(403, {}))).toBe(false)
    expect(isRefundsEndpointMissing(new Error('offline'))).toBe(false)
    expect(isRefundsEndpointMissing(new ZodError([]))).toBe(false)
  })
})
