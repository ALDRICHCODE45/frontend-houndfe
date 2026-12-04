/** The «Pedir gerente si el precio baja más de» field: empty = never, else an integer 1–99. */
export const THRESHOLD_ERROR = 'Escribe un número entero de 1 a 99, o déjalo vacío.'

export function parseThresholdInput(text: string): { value: number | null } | { error: string } {
  const trimmed = text.trim()
  if (!trimmed) return { value: null }
  if (!/^\d{1,2}$/.test(trimmed)) return { error: THRESHOLD_ERROR }
  const value = Number(trimmed)
  return value >= 1 && value <= 99 ? { value } : { error: THRESHOLD_ERROR }
}

export function describeThreshold(value: number | null): string {
  return value === null
    ? 'Nunca se pide gerente para precios o descuentos manuales.'
    : `Se pide gerente cuando un precio o descuento manual baja más de ${value} %.`
}
