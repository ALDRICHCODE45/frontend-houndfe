import { SERVICE_UNIT_OPTIONS, UNIT_OPTIONS } from '@/core/shared/constants/product-units'

export const FRACTIONAL_UNITS: ReadonlySet<string> = new Set(['KILOGRAMO', 'GRAMO', 'LITRO', 'METRO', 'CENTIMETRO'])
const INTEGER_UNITS: ReadonlySet<string> = new Set(['UNIDAD', 'CAJA', 'BOLSA', 'PAQUETE', 'HORA', 'SESION', 'DIA', 'CONSULTA', 'CURSO'])
const labels = new Map<string, string>([...UNIT_OPTIONS, ...SERVICE_UNIT_OPTIONS].map(option => [option.value, option.label]))
const quantityPattern = /^(0|[1-9][0-9]{0,8})(\.[0-9]{1,3})?$/
const amountPattern = /^(0|[1-9][0-9]{0,11})(\.[0-9]{1,4})?$/

export function quantityRule(unit: string | null | undefined): 'fractional' | 'integer' | 'unknown' {
  if (unit && FRACTIONAL_UNITS.has(unit)) return 'fractional'
  if (unit && INTEGER_UNITS.has(unit)) return 'integer'
  return 'unknown'
}
export function unitLabel(unit: string | null | undefined): string | null {
  return unit ? labels.get(unit) ?? null : null
}
// Running-text unit words (design system 17, report 7.2): «1 unidad», «48 unidades», «2.5 kilogramos».
const unitWords: Readonly<Record<string, readonly [singular: string, plural: string]>> = {
  UNIDAD: ['unidad', 'unidades'], CAJA: ['caja', 'cajas'], BOLSA: ['bolsa', 'bolsas'], METRO: ['metro', 'metros'],
  CENTIMETRO: ['centímetro', 'centímetros'], KILOGRAMO: ['kilogramo', 'kilogramos'], GRAMO: ['gramo', 'gramos'], LITRO: ['litro', 'litros'],
  HORA: ['hora', 'horas'], SESION: ['sesión', 'sesiones'], DIA: ['día', 'días'], CONSULTA: ['consulta', 'consultas'],
  CURSO: ['curso', 'cursos'], PAQUETE: ['paquete', 'paquetes'],
}
/** The quantity as it reads in a sentence or a cell: «48 unidades», «1 caja»; «7» without a known unit, «—» without a quantity. */
export function quantityWithUnit(quantity: string | number | null | undefined, unit: string | null | undefined): string {
  const text = quantity == null ? '' : String(quantity)
  if (!text) return '—'
  const words = unit ? unitWords[unit] : undefined
  if (!words) return text
  return `${text} ${Number(text) === 1 ? words[0] : words[1]}`
}
// JS $ also matches before a trailing newline. Require a full-string match
// without trimming, coercing, or rewriting the caller's decimal string.
function matchesEntire(pattern: RegExp, value: string): boolean {
  return pattern.exec(value)?.[0] === value
}
export function validateOrderQuantity(value: string, unit: string | null | undefined): 'valid' | 'invalid' | 'unknown' {
  // The canonical positive syntax is part of the contract for every line,
  // including lines without a product (unknown unit).
  if (!matchesEntire(quantityPattern, value) || !/[1-9]/.test(value)) return 'invalid'
  const rule = quantityRule(unit)
  // Missing/stale unit metadata defers only the integer/decimal step to the
  // server diagnostic; it never invents a unit rule.
  if (rule === 'unknown') return 'unknown'
  if (rule === 'integer' && value.includes('.')) return 'invalid'
  return 'valid'
}
export function isValidOrderAmount(value: string): boolean {
  return matchesEntire(amountPattern, value)
}
