import { PERMISSION_DENIED_MESSAGE } from '@/core/shared/utils/error.utils'

/**
 * ODD barcode-assignment (handoff 65 §3.3): the errors of the barcode endpoints in clear Spanish.
 * The same copy for «Asignar a un producto» in the sale and the quick load screen.
 */

interface BarcodeOwner {
  name?: unknown
  variantName?: unknown
}

interface BarcodeErrorBody {
  code?: unknown
  reason?: unknown
  owner?: BarcodeOwner | null
}

export const BARCODE_IN_USE_UNKNOWN_OWNER = 'Este código ya es de otro producto. Intenta de nuevo en un momento.'
export const BARCODE_SAVE_FAILED = 'No se pudo guardar el código. Intenta de nuevo.'

const INVALID_REASONS: Record<string, string> = {
  EMPTY: 'El código está vacío.',
  TOO_LONG: 'El código es demasiado largo (máximo 48 caracteres).',
  CONTROL_CHARACTER: 'El código tiene caracteres que no se permiten.',
  NON_ASCII: 'El código solo puede llevar letras sin acento, números y signos (sin ñ ni acentos).',
  CHECKSUM: 'El código no es válido: el último dígito no coincide. Revisa que se haya leído bien.',
}

const CODE_MESSAGES: Record<string, string> = {
  PRODUCT_HAS_VARIANTS: 'Este producto tiene variantes: elige la variante.',
  PRODUCT_HAS_NO_VARIANTS: 'Este producto ya no tiene variantes: asígnalo al producto.',
  SERVICE_CANNOT_HAVE_BARCODE: 'Los servicios no llevan código de barras.',
  PRODUCT_NOT_FOUND: 'Ese producto ya no existe.',
  VARIANT_NOT_FOUND: 'Esa variante ya no existe.',
  INSUFFICIENT_PERMISSIONS: PERMISSION_DENIED_MESSAGE,
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

/** «Croquetas Perro» or «Arena Grande»: the product name plus the variant name when there is one. */
export function barcodeLineName(name: unknown, variantName: unknown): string {
  return [text(name), text(variantName)].filter(Boolean).join(' ')
}

export function barcodeAssignErrorMessage(error: unknown): string {
  const response = (error as { response?: { status?: number; data?: BarcodeErrorBody } } | null)?.response
  const body = response?.data
  const code = text(body?.code)

  if (code === 'BARCODE_IN_USE') {
    const owner = body?.owner ? barcodeLineName(body.owner.name, body.owner.variantName) : ''
    return owner ? `Este código ya es de «${owner}».` : BARCODE_IN_USE_UNKNOWN_OWNER
  }
  if (code === 'BARCODE_INVALID') {
    const reason = text(body?.reason)
    return (reason && INVALID_REASONS[reason]) || 'El código no es válido.'
  }
  if (code && CODE_MESSAGES[code]) return CODE_MESSAGES[code]
  if (response?.status === 403) return PERMISSION_DENIED_MESSAGE
  return BARCODE_SAVE_FAILED
}
