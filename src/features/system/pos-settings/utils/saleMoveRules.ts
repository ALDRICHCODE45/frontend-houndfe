/**
 * ODD move-sale T4 (doc 79 §6, §7.2): «Corregir cortes cerrados hasta N días». Empty = no limit
 * (`null`); otherwise an integer 0–3650. The consequence is said in one line.
 */
export const SALE_MOVE_DAYS_MAX = 3650
export const SALE_MOVE_DAYS_ERROR = 'Escribe un número entero de 0 a 3650, o déjalo vacío para no poner límite.'
export const SALE_MOVE_DAYS_HINT = 'De 0 a 3650 días. Déjalo vacío para no poner límite.'
export const SALE_MOVE_CONSEQUENCE =
  'Una venta cuyo corte se cerró hace más días ya no se puede mover a otra sucursal; dentro del límite, el dinero sale como corrección después del corte y el corte no cambia.'

export function parseSaleMoveDays(text: string): { value: number | null } | { error: string } {
  const trimmed = text.trim()
  if (!trimmed) return { value: null }
  if (!/^\d{1,4}$/.test(trimmed)) return { error: SALE_MOVE_DAYS_ERROR }
  const value = Number(trimmed)
  return value <= SALE_MOVE_DAYS_MAX ? { value } : { error: SALE_MOVE_DAYS_ERROR }
}

/** What the saved value means today, in one sentence. */
export function describeSaleMoveDays(value: number | null): string {
  if (value === null) return 'Sin límite: una venta de cualquier corte cerrado se puede mover.'
  if (value === 0) return 'Una venta de un corte ya cerrado no se puede mover.'
  return `Una venta se puede mover hasta ${value === 1 ? '1 día' : `${value} días`} después de cerrar su corte.`
}
