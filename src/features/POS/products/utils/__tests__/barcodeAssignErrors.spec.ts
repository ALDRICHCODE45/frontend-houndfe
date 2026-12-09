import { describe, expect, it } from 'vitest'
import { barcodeAssignErrorMessage } from '../barcodeAssignErrors'

function apiError(status: number, data: Record<string, unknown>) {
  return { isAxiosError: true, response: { status, data: { statusCode: status, ...data } } }
}

// Handoff 65 §3.3: every error of the barcode endpoints in clear Spanish.
describe('barcodeAssignErrorMessage', () => {
  it('409 BARCODE_IN_USE names the owner product', () => {
    const error = apiError(409, {
      code: 'BARCODE_IN_USE',
      owner: { productId: 'p2', variantId: null, name: 'Croquetas Perro', variantName: null },
    })
    expect(barcodeAssignErrorMessage(error)).toBe('Este código ya es de «Croquetas Perro».')
  })

  it('409 BARCODE_IN_USE names the owner product and variant', () => {
    const error = apiError(409, {
      code: 'BARCODE_IN_USE',
      owner: { productId: 'p2', variantId: 'v2', name: 'Arena', variantName: 'Grande' },
    })
    expect(barcodeAssignErrorMessage(error)).toBe('Este código ya es de «Arena Grande».')
  })

  it('409 BARCODE_IN_USE without owner gives the generic message', () => {
    const error = apiError(409, { code: 'BARCODE_IN_USE', owner: null })
    expect(barcodeAssignErrorMessage(error)).toBe(
      'Este código ya es de otro producto. Intenta de nuevo en un momento.',
    )
  })

  it.each([
    ['EMPTY', 'El código está vacío.'],
    ['TOO_LONG', 'El código es demasiado largo (máximo 48 caracteres).'],
    ['CONTROL_CHARACTER', 'El código tiene caracteres que no se permiten.'],
    ['NON_ASCII', 'El código solo puede llevar letras sin acento, números y signos (sin ñ ni acentos).'],
    ['CHECKSUM', 'El código no es válido: el último dígito no coincide. Revisa que se haya leído bien.'],
  ])('400 BARCODE_INVALID %s', (reason, message) => {
    expect(barcodeAssignErrorMessage(apiError(400, { code: 'BARCODE_INVALID', reason }))).toBe(message)
  })

  it.each([
    ['PRODUCT_HAS_VARIANTS', 'Este producto tiene variantes: elige la variante.'],
    ['PRODUCT_HAS_NO_VARIANTS', 'Este producto ya no tiene variantes: asígnalo al producto.'],
    ['SERVICE_CANNOT_HAVE_BARCODE', 'Los servicios no llevan código de barras.'],
  ])('422 %s', (code, message) => {
    expect(barcodeAssignErrorMessage(apiError(422, { code }))).toBe(message)
  })

  it.each([
    ['PRODUCT_NOT_FOUND', 'Ese producto ya no existe.'],
    ['VARIANT_NOT_FOUND', 'Esa variante ya no existe.'],
  ])('404 %s', (code, message) => {
    expect(barcodeAssignErrorMessage(apiError(404, { code }))).toBe(message)
  })

  it('403 says the role lacks the permission', () => {
    expect(barcodeAssignErrorMessage(apiError(403, { code: 'INSUFFICIENT_PERMISSIONS' }))).toBe(
      'Tu rol no tiene permiso para hacer esto. Pide a un administrador que te lo asigne.',
    )
  })

  it('anything else (network) gives a retry message', () => {
    expect(barcodeAssignErrorMessage(new Error('network'))).toBe(
      'No se pudo guardar el código. Intenta de nuevo.',
    )
  })
})
