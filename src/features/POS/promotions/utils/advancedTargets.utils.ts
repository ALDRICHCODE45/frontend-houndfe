import type {
  PromotionTargetItemFormEntry,
  PromotionTargetType,
  PromotionType,
} from '../interfaces/promotion.types'
import { PROMOTION_TYPE } from '../constants/promotion.constants'

/**
 * Pure helper — ADVANCED promotion disjoint BUY∩GET target check.
 *
 * Returns the list of `{targetType, targetId}` pairs that appear on BOTH the
 * BUY side and the GET side of an ADVANCED promotion. The overlap counts how
 * many times each pair appears on each side (so a duplicate id is reflected).
 *
 * Design decision (advanced-promotion-type): the form warns the user BEFORE
 * submit (via the `overlappingTargets` computed that wraps this helper) but
 * does NOT block submit. Backend `advanced_overlapping_targets` is the
 * authoritative gate.
 *
 * Why a pure helper instead of `zod.superRefine`?
 *   - `superRefine` calls `addIssue` which BLOCKS submit. R-D mandates
 *     non-blocking.
 *   - The helper is also independently testable without mounting the form.
 *
 * The function:
 *   - is deterministic (same inputs → same outputs)
 *   - does NOT mutate its inputs
 *   - returns an empty array when either side is empty (no overlap possible)
 *   - treats different targetTypes on the same id as NOT overlapping
 *     (a PRODUCTS id 'p1' is a different "target" than a VARIANTS id 'p1')
 *   - never throws on null/empty inputs
 */
export interface OverlappingTarget {
  targetType: PromotionTargetType
  targetId: string
  buyCount: number
  getCount: number
}

function countById(items: PromotionTargetItemFormEntry[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const it of items) {
    counts.set(it.targetId, (counts.get(it.targetId) ?? 0) + 1)
  }
  return counts
}

/**
 * Handoff 73 §9.5.1: two entries of the same product clash unless both are packs and the packs
 * differ — the whole product on one side and one of its packs on the other is
 * `advanced_overlapping_targets`; two different packs may go one in BUY and one in GET.
 */
function entriesClash(a: PromotionTargetItemFormEntry, b: PromotionTargetItemFormEntry): boolean {
  if (a.targetId !== b.targetId) return false
  if (a.presentationId && b.presentationId) return a.presentationId === b.presentationId
  return true
}

export function findOverlappingTargets(
  buyType: PromotionTargetType,
  buyItems: PromotionTargetItemFormEntry[],
  getType: PromotionTargetType,
  getItems: PromotionTargetItemFormEntry[],
): OverlappingTarget[] {
  if (buyType !== getType) return []
  if (buyItems.length === 0 || getItems.length === 0) return []

  const buyCounts = countById(buyItems)
  const getCounts = countById(getItems)
  const overlaps: OverlappingTarget[] = []

  for (const [targetId, buyCount] of buyCounts.entries()) {
    const getCount = getCounts.get(targetId)
    if (getCount == null) continue
    const clash = buyItems.some(
      (buy) => buy.targetId === targetId && getItems.some((get) => entriesClash(buy, get)),
    )
    if (clash) overlaps.push({ targetType: buyType, targetId, buyCount, getCount })
  }

  return overlaps
}

/**
 * Pure wrapper that bundles the form-runtime concerns around
 * `findOverlappingTargets`:
 *   - the ADVANCED-only guard (overlap warning is meaningless for other types)
 *   - the empty-string coercion for `buyTargetType` / `getTargetType` (the form
 *     starts with `''` until the user picks a target type, and the cast back
 *     to `PromotionTargetType` only happens here — ONE place)
 *
 * This wrapper is the single source of truth for the BUY∩GET overlap warning
 * surface, consumed by:
 *   - `usePromotionForm.composable` (its `overlappingTargets` computed wraps it)
 *   - `PromotionForm.vue` (its `overlappingTargets` computed wraps it)
 *
 * Keeping the rendered path (the SFC's computed) and the composable path
 * pointed at the same helper guarantees the form's `UAlert` shows exactly
 * what the tests prove.
 */
const OVERLAP_TAIL = 'no puede estar en «Si el cliente compra» y en «El cliente obtiene». Si lo dejas así, la promoción no se podrá guardar.'

const OVERLAP_SUBJECT: Record<PromotionTargetType, string> = {
  PRODUCTS: 'Un mismo producto',
  VARIANTS: 'Una misma variante',
  CATEGORIES: 'Una misma categoría',
  BRANDS: 'Una misma marca',
}

/**
 * Copy of the BUY∩GET overlap alert, named after what both sides hold. With a pack involved
 * (handoff 73 §9.5.1) it says that a product and its packs clash, but two different packs do not.
 */
export function overlapAlertDescription(targetType: PromotionTargetType | '', withPack: boolean): string {
  if (targetType === 'PRODUCTS' && withPack) {
    return 'Un producto y sus paquetes no pueden estar uno en «Si el cliente compra» y otro en «El cliente obtiene»; dos paquetes distintos sí. Si lo dejas así, la promoción no se podrá guardar.'
  }
  const subject = targetType ? OVERLAP_SUBJECT[targetType] : 'Lo mismo'
  return `${subject} ${OVERLAP_TAIL}`
}

export function computeOverlappingTargets(
  promotionType: PromotionType | string,
  buyTargetType: PromotionTargetType | '',
  buyItems: PromotionTargetItemFormEntry[],
  getTargetType: PromotionTargetType | '',
  getItems: PromotionTargetItemFormEntry[],
): OverlappingTarget[] {
  if (promotionType !== PROMOTION_TYPE.ADVANCED) return []
  return findOverlappingTargets(
    buyTargetType as PromotionTargetType,
    buyItems,
    getTargetType as PromotionTargetType,
    getItems,
  )
}