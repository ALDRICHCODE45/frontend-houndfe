/**
 * error.utils — English server messages are shown in Spanish (audit §3.1, §3.13).
 *
 * The backend still answers some failures with English framework or domain
 * texts («Insufficient permissions», «Invalid enum value…», «Invalid relation
 * reference»). Every screen that shows `normalizeApiError(...).message` must
 * read clear Spanish instead, without losing the domain code.
 */
import { describe, expect, it } from 'vitest'
import { normalizeApiError, translateServerMessage } from '../error.utils'

function httpError(status: number, data: Record<string, unknown>) {
  return { isAxiosError: true, response: { status, data } }
}

describe('translateServerMessage', () => {
  it('maps «Insufficient permissions» to a Spanish permission message', () => {
    expect(translateServerMessage('Insufficient permissions')).toBe(
      'Tu rol no tiene permiso para hacer esto. Pide a un administrador que te lo asigne.',
    )
  })

  it('maps Nest «Forbidden resource» to the same permission message', () => {
    expect(translateServerMessage('Forbidden resource')).toBe(
      'Tu rol no tiene permiso para hacer esto. Pide a un administrador que te lo asigne.',
    )
  })

  it('maps «Invalid enum value…» to «choose an option»', () => {
    expect(
      translateServerMessage(
        "Invalid enum value. Expected 'INE' | 'PASSPORT' | 'OTHER', received ''",
      ),
    ).toBe('Elige una opción válida de la lista.')
  })

  it('maps «Invalid relation reference» to a linked-records message', () => {
    expect(translateServerMessage('Invalid relation reference')).toBe(
      'No se puede completar porque este registro está ligado a otros datos, como ventas o movimientos.',
    )
  })

  it('maps «Invalid uuid» to a missing-choice message', () => {
    expect(translateServerMessage('Invalid uuid')).toBe(
      'Falta elegir una opción o la que elegiste ya no existe.',
    )
  })

  it('maps «Required» to a required-fields message', () => {
    expect(translateServerMessage('Required')).toBe('Completa los campos obligatorios.')
  })

  it('maps «Invalid email» to a Spanish email message', () => {
    expect(translateServerMessage('Invalid email')).toBe('Escribe un correo electrónico válido.')
  })

  it('maps «String must contain at least N character(s)» with the number', () => {
    expect(translateServerMessage('String must contain at least 3 character(s)')).toBe(
      'Debe tener al menos 3 caracteres.',
    )
  })

  it('maps «at least 1 character» to «required field»', () => {
    expect(translateServerMessage('String must contain at least 1 character(s)')).toBe(
      'Este campo es obligatorio.',
    )
  })

  it('maps «String must contain at most N character(s)» with the number', () => {
    expect(translateServerMessage('String must contain at most 80 character(s)')).toBe(
      'Debe tener como máximo 80 caracteres.',
    )
  })

  it('maps «Too Many Requests» / ThrottlerException to a wait message', () => {
    const expected = 'Demasiados intentos. Espera un momento y vuelve a intentarlo.'
    expect(translateServerMessage('Too Many Requests')).toBe(expected)
    expect(translateServerMessage('ThrottlerException: Too Many Requests')).toBe(expected)
  })

  it('maps the EMAIL_ALREADY_EXISTS code text to a Spanish message', () => {
    expect(translateServerMessage('EMAIL_ALREADY_EXISTS')).toBe('Ese correo ya lo usa otro usuario.')
  })

  it('maps «Role "X" already exists» keeping the name', () => {
    expect(translateServerMessage('Role "Cashier" already exists')).toBe(
      'Ya existe un rol llamado "Cashier".',
    )
  })

  it('maps «SKU "X" already exists» keeping the SKU', () => {
    expect(translateServerMessage('SKU "AUDIT-PROD-1" already exists')).toBe(
      'Ya existe un producto con el SKU "AUDIT-PROD-1".',
    )
  })

  it('maps «Barcode "X" already exists» keeping the barcode', () => {
    expect(translateServerMessage('Barcode "7509990000011" already exists')).toBe(
      'Ya existe un producto con el código de barras "7509990000011".',
    )
  })

  it('maps «Employee number "X" already exists in this tenant»', () => {
    expect(translateServerMessage('Employee number "AUD-1" already exists in this tenant')).toBe(
      'El número de colaborador "AUD-1" ya está en uso en esta sucursal.',
    )
  })

  it('maps any other «… already exists» to a generic duplicate message', () => {
    expect(translateServerMessage('Thing already exists')).toBe(
      'Ya existe un registro con esos datos.',
    )
  })

  it('strips a «field: » prefix before matching an English message', () => {
    expect(translateServerMessage('documentType: Invalid enum value. Expected A, received B')).toBe(
      'Elige una opción válida de la lista.',
    )
  })

  it('leaves Spanish or unknown messages untouched', () => {
    expect(translateServerMessage('Esta CLABE ya existe en esta sucursal')).toBe(
      'Esta CLABE ya existe en esta sucursal',
    )
    expect(translateServerMessage('Motivo: falta nota')).toBe('Motivo: falta nota')
  })
})

describe('normalizeApiError applies the Spanish translation', () => {
  it('translates a 403 «Insufficient permissions» envelope and keeps the code', () => {
    const result = normalizeApiError(
      httpError(403, { error: 'INSUFFICIENT_PERMISSIONS', message: 'Insufficient permissions' }),
    )
    expect(result).toEqual({
      message: 'Tu rol no tiene permiso para hacer esto. Pide a un administrador que te lo asigne.',
      code: 'INSUFFICIENT_PERMISSIONS',
    })
  })

  it('translates each entry of a Nest string[] and drops repeats', () => {
    const result = normalizeApiError(
      httpError(400, { error: 'Bad Request', message: ['Invalid uuid', 'Invalid uuid', 'Required'] }),
    )
    expect(result.message).toBe(
      'Falta elegir una opción o la que elegiste ya no existe. Completa los campos obligatorios.',
    )
  })

  it('uses the wait message for any 429, whatever the body says', () => {
    const result = normalizeApiError(httpError(429, { message: 'Rate limit hit' }))
    expect(result.message).toBe('Demasiados intentos. Espera un momento y vuelve a intentarlo.')
  })

  it('uses the permission message for a code-only INSUFFICIENT_PERMISSIONS envelope', () => {
    const result = normalizeApiError(httpError(403, { error: 'INSUFFICIENT_PERMISSIONS' }))
    expect(result.message).toBe(
      'Tu rol no tiene permiso para hacer esto. Pide a un administrador que te lo asigne.',
    )
  })

  it('uses the email message for a code-only EMAIL_ALREADY_EXISTS envelope', () => {
    const result = normalizeApiError(httpError(409, { error: 'EMAIL_ALREADY_EXISTS' }))
    expect(result.message).toBe('Ese correo ya lo usa otro usuario.')
  })
})
