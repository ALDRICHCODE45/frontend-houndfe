import { describe, expect, it } from 'vitest'
import { approvalPinErrorMessage, retryAfterText } from '../approvalPin'

function rejection(status: number, data: Record<string, unknown>) {
  return Object.assign(new Error('Request failed'), { isAxiosError: true, response: { status, data } })
}

describe('approvalPinErrorMessage', () => {
  it('maps 422 CURRENT_PASSWORD_INVALID to the password field', () => {
    expect(
      approvalPinErrorMessage(rejection(422, { statusCode: 422, error: 'CURRENT_PASSWORD_INVALID', message: 'CURRENT_PASSWORD_INVALID' })),
    ).toEqual({ field: 'currentPassword', message: 'La contraseña no es correcta.' })
  })

  it('maps 429 APPROVAL_PIN_PASSWORD_RATE_LIMITED with retryAfter', () => {
    expect(
      approvalPinErrorMessage(
        rejection(429, { statusCode: 429, error: 'Too Many Requests', code: 'APPROVAL_PIN_PASSWORD_RATE_LIMITED', retryAfter: 812 }),
      ),
    ).toEqual({
      field: null,
      message: 'Demasiadas contraseñas incorrectas. Intenta de nuevo en 14 minutos.',
    })
  })

  it('maps a 400 and anything else', () => {
    expect(approvalPinErrorMessage(rejection(400, { message: ['pin must match'] })).message).toBe(
      'Revisa los datos: la contraseña es obligatoria y el PIN lleva de 4 a 6 dígitos.',
    )
    expect(approvalPinErrorMessage(new Error('Network Error')).message).toBe(
      'No se pudo guardar el PIN. Revisa tu conexión e intenta de nuevo.',
    )
  })
})

describe('retryAfterText', () => {
  it.each([
    [812, '14 minutos'],
    [60, '1 minuto'],
    [30, '1 minuto'],
    [null, 'unos minutos'],
  ])('%s s → %s', (seconds, text) => {
    expect(retryAfterText(seconds)).toBe(text)
  })
})
