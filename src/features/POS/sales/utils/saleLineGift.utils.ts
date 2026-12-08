/**
 * zero-price-lines T3 (handoff 67 S4): the errors of «Regalar» and of a gifted line's quantity.
 */

function envelope(error: unknown): Record<string, unknown> | null {
  const data = (error as { response?: { data?: unknown } } | null)?.response?.data
  return data && typeof data === 'object' ? (data as Record<string, unknown>) : null
}

/** `UNKNOWN`: a cause the handoff does not document (never guessed as one of the known ones). */
export type GiftNotApplicableCause = 'LINE_HAS_NO_PRICE' | 'ALREADY_GIFTED' | 'UNKNOWN'

/** `cause` of a `422 GIFT_NOT_APPLICABLE`; null for any other error. */
export function readGiftNotApplicable(error: unknown): GiftNotApplicableCause | null {
  const data = envelope(error)
  if (data?.error !== 'GIFT_NOT_APPLICABLE') return null
  if (data.cause === 'LINE_HAS_NO_PRICE' || data.cause === 'ALREADY_GIFTED') return data.cause
  return 'UNKNOWN'
}

export function giftNotApplicableMessage(cause: GiftNotApplicableCause, label: string): string {
  if (cause === 'LINE_HAS_NO_PRICE') {
    return `«${label}» no tiene precio, así que no se puede regalar. Pide autorización para venderlo en $0.00.`
  }
  if (cause === 'ALREADY_GIFTED') return `«${label}» ya es un regalo.`
  return `No se puede regalar «${label}». Revisa la venta e intenta de nuevo.`
}

/** `422 GIFT_QUANTITY_LOCKED`: raising the quantity of a gifted line (lowering is allowed). */
export function isGiftQuantityLocked(error: unknown): boolean {
  return envelope(error)?.error === 'GIFT_QUANTITY_LOCKED'
}

export function giftQuantityLockedMessage(label: string): string {
  return `«${label}» es un regalo: no puedes subir su cantidad. Quita el regalo, cambia la cantidad y vuelve a regalarlo.`
}
