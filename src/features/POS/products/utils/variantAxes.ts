/**
 * Variant axes (handoff 68): free-named, ordered axes; one value per axis per variant; the
 * variant name composed with « / ». Pure helpers shared by the product editor's pieces.
 *
 * Comparisons follow the backend rule: case and accents ignored («Color» = «color» = «Cólor»).
 */
import type { VariantOption } from '../interfaces/product.types'

/** Suggestions only (S1): the user can type any other name. */
export const PRODUCT_AXIS_SUGGESTIONS = ['Tamaño', 'Color', 'Material', 'Estilo'] as const
export const SERVICE_AXIS_SUGGESTIONS = ['Duración', 'Horario', 'Frecuencia', 'Zona'] as const

export const AXIS_NAME_MAX = 50
export const VARIANT_VALUE_MAX = 100
export const VARIANT_NAME_SEPARATOR = ' / '

export const COMBINATION_DUPLICATE_MESSAGE = 'Ya existe una variante con esa combinación'
export const AXIS_DUPLICATE_MESSAGE = 'Ese eje ya existe en el producto'
export const AXIS_NAME_REQUIRED_MESSAGE = 'Escribe el nombre del eje'

export function missingAxisValueMessage(axis: string): string {
  return `Falta el valor de ${axis}`
}

/** The key two texts share when the backend treats them as the same (its axisTextKey): accents and case
 * ignored, ends trimmed and repeated inner spaces collapsed («Chico  Azul» = «chico azul»). */
export function normalizeVariantText(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase()
}

/** Null when `name` can be an axis next to `otherNames` (the product's other axes). */
export function axisNameError(name: string, otherNames: readonly string[]): string | null {
  const trimmed = name.trim()
  if (!trimmed) return AXIS_NAME_REQUIRED_MESSAGE
  if (trimmed.length > AXIS_NAME_MAX) return `Máximo ${AXIS_NAME_MAX} caracteres`
  const key = normalizeVariantText(trimmed)
  return otherNames.some((other) => normalizeVariantText(other) === key) ? AXIS_DUPLICATE_MESSAGE : null
}

/** Null when the value can fill a cell; the copy names the axis. */
export function axisValueError(axis: string, value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed) return missingAxisValueMessage(axis)
  if (trimmed.length > VARIANT_VALUE_MAX) return `Máximo ${VARIANT_VALUE_MAX} caracteres`
  return null
}

export function composeVariantName(values: readonly string[]): string {
  return values.map((value) => value.trim()).join(VARIANT_NAME_SEPARATOR)
}

function combinationKey(values: readonly string[]): string {
  return values.map(normalizeVariantText).join('\u0000')
}

export function isDuplicateCombination(candidate: readonly string[], others: readonly (readonly string[])[]): boolean {
  const key = combinationKey(candidate)
  return others.some((other) => combinationKey(other) === key)
}

export function hasDuplicateCombination(combinations: readonly (readonly string[])[]): boolean {
  const keys = combinations.map(combinationKey)
  return new Set(keys).size !== keys.length
}

export function unusedSuggestions(suggestions: readonly string[], usedNames: readonly string[]): string[] {
  const used = new Set(usedNames.map(normalizeVariantText))
  return suggestions.filter((suggestion) => !used.has(normalizeVariantText(suggestion)))
}

/** The variant's value on each axis, in `axisNames` order (`''` where it has none). */
export function variantValuesFor(
  variant: { options?: readonly VariantOption[] | null },
  axisNames: readonly string[],
): string[] {
  const byAxis = new Map((variant.options ?? []).map((option) => [normalizeVariantText(option.axis), option.value]))
  return axisNames.map((axis) => byAxis.get(normalizeVariantText(axis)) ?? '')
}

/**
 * T3: the label of a variant. With axes the composed `name` carries every value; `option`/`value`
 * only hold the first axis, so they are read only for a legacy variant without `options`.
 */
export function variantDisplayName(variant: {
  name: string
  option?: string | null
  value?: string | null
  options?: readonly VariantOption[] | null
}): string {
  if ((variant.options?.length ?? 0) > 0) return variant.name
  const option = variant.option?.trim()
  const value = variant.value?.trim() || variant.name
  return option ? `${option}: ${value}` : value
}

interface AxisErrorOptions {
  /** The axis the caller was filling, when it knows it. */
  axisName?: string
  /** A 409 that names the clashing variants (removing an axis) reads better as the server wrote it. */
  preferServerMessage?: boolean
}

function errorBody(error: unknown): { code?: string; message?: string } {
  const data = (error as { response?: { data?: { error?: unknown; message?: unknown } } } | null)?.response?.data
  return {
    code: typeof data?.error === 'string' ? data.error : undefined,
    message: typeof data?.message === 'string' ? data.message : undefined,
  }
}

/** The axis name quoted in a server message: "Color" or «Color». */
function quotedName(message: string | undefined): string | undefined {
  const match = message?.match(/"([^"]+)"|«([^»]+)»/)
  return match?.[1] ?? match?.[2]
}

const RELOAD_MESSAGE = 'Las variantes o los ejes cambiaron. Recarga el producto e intenta de nuevo.'

/** Spanish copy for the axes error codes (handoff 68 «Códigos de error»); null for any other error. */
export function variantAxisErrorMessage(error: unknown, options: AxisErrorOptions = {}): string | null {
  const { code, message } = errorBody(error)
  switch (code) {
    case 'VARIANT_COMBINATION_DUPLICATE':
      return options.preferServerMessage && message ? message : COMBINATION_DUPLICATE_MESSAGE
    case 'PRODUCT_AXIS_DUPLICATE':
      return AXIS_DUPLICATE_MESSAGE
    case 'VARIANT_AXIS_VALUE_MISSING':
      return missingAxisValueMessage(options.axisName ?? quotedName(message) ?? 'un eje')
    case 'PRODUCT_AXIS_NAME_REQUIRED':
      return AXIS_NAME_REQUIRED_MESSAGE
    case 'PRODUCT_AXES_TOO_MANY':
      return 'El producto ya tiene el máximo de ejes que se puede guardar.'
    case 'PRODUCT_AXES_REQUIRE_VARIANTS':
      return 'Activa «Tiene variantes» y guarda el producto antes de agregar ejes.'
    case 'PRODUCT_AXIS_ORDER_INVALID':
    case 'PRODUCT_AXIS_VARIANT_UNKNOWN':
    case 'VARIANT_AXIS_UNKNOWN':
    case 'VARIANT_AXIS_REPEATED':
      return RELOAD_MESSAGE
    default:
      return null
  }
}
