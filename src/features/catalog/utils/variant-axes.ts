/**
 * Presentations by axis (handoff 68): a product with free-named axes («Tamaño», «Color») shows one
 * choice per axis, and the selected values name exactly one variant. Pure: nothing here knows a
 * price, a branch or the page; it only reads axis names, variant ids and their values.
 */
import { sortVariantsBySize } from './variant-order'

interface AxisInput {
  name: string
  position: number
}

interface VariantInput {
  id: string
  options?: ReadonlyArray<{ axis: string; value: string }> | null
}

export interface VariantAxisValue {
  /** Folded text: «Azul» and «azul» are one value, as the backend compares them. */
  key: string
  /** The text as first published. */
  label: string
}

export interface VariantAxis {
  name: string
  values: VariantAxisValue[]
}

export interface VariantAxisModel {
  axes: VariantAxis[]
  /** Value keys per variant id, in axis order. */
  keysByVariant: Map<string, string[]>
  /** Variant ids in display order. */
  order: string[]
}

function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').trim().toLocaleLowerCase('es-MX')
}

/**
 * The axis model, or null when the list by name must stay: no axes, or data that does not give
 * every variant exactly one value per axis (or two variants share a combination).
 * `variants` come in display order; values keep their first appearance, then size order when
 * every value of the axis reads as a size.
 */
export function buildVariantAxisModel(
  axes: readonly AxisInput[] | null | undefined,
  variants: readonly VariantInput[],
): VariantAxisModel | null {
  if (!axes || axes.length === 0 || variants.length === 0) return null
  const ordered = [...axes].sort((a, b) => a.position - b.position)
  const axisKeys = ordered.map((axis) => fold(axis.name))
  if (new Set(axisKeys).size !== axisKeys.length) return null

  const labels = ordered.map(() => new Map<string, string>())
  const keysByVariant = new Map<string, string[]>()
  const combinations = new Set<string>()
  for (const variant of variants) {
    const byAxis = new Map<string, string>()
    for (const option of variant.options ?? []) {
      if (typeof option?.axis !== 'string' || typeof option.value !== 'string') return null
      byAxis.set(fold(option.axis), option.value.trim())
    }
    const keys: string[] = []
    for (const [index, axisKey] of axisKeys.entries()) {
      const label = byAxis.get(axisKey)
      if (!label) return null
      const key = fold(label)
      if (!labels[index]!.has(key)) labels[index]!.set(key, label)
      keys.push(key)
    }
    const combination = keys.join('\u0000')
    if (combinations.has(combination)) return null
    combinations.add(combination)
    keysByVariant.set(variant.id, keys)
  }

  return {
    axes: ordered.map((axis, index) => ({
      name: axis.name,
      values: sortVariantsBySize(
        [...labels[index]!].map(([key, label]) => ({ key, label, name: label })),
      ).map(({ key, label }) => ({ key, label })),
    })),
    keysByVariant,
    order: variants.map((variant) => variant.id),
  }
}

/**
 * Whether a value can be chosen: some variant has it together with the values selected on the
 * axes before it. Later axes never lock an earlier one, so every variant stays reachable and the
 * buyer is never trapped (choosing a value then moves the later axes to a combination that exists).
 */
export function isAxisValueAvailable(
  model: VariantAxisModel,
  selection: readonly string[],
  axisIndex: number,
  key: string,
): boolean {
  for (const keys of model.keysByVariant.values()) {
    if (keys[axisIndex] !== key) continue
    if (keys.slice(0, axisIndex).every((value, index) => value === selection[index])) return true
  }
  return false
}

/**
 * The variant after choosing `key` on `axisIndex`: the exact combination when it exists;
 * otherwise, among the variants that keep the earlier axes and the new value, the one that keeps
 * the most following values in axis order, preferring one that `isPreferred` accepts (in stock).
 */
export function variantForAxisChoice(
  model: VariantAxisModel,
  selection: readonly string[],
  axisIndex: number,
  key: string,
  isPreferred: (variantId: string) => boolean = () => true,
): string | null {
  const wanted = selection.map((value, index) => (index === axisIndex ? key : value))
  let best: { id: string; score: number; preferred: boolean } | null = null
  for (const id of model.order) {
    const keys = model.keysByVariant.get(id)!
    if (!keys.slice(0, axisIndex + 1).every((value, index) => value === wanted[index])) continue
    let score = 0
    for (let index = axisIndex + 1; index < keys.length && keys[index] === wanted[index]; index++)
      score += 1
    const preferred = isPreferred(id)
    if (
      !best ||
      score > best.score ||
      (score === best.score && preferred && !best.preferred)
    )
      best = { id, score, preferred }
  }
  return best?.id ?? null
}
