import type { PromotionResponse, PromotionTargetItemFormEntry } from '../interfaces/promotion.types'

/**
 * bulk-selling T5 (S7, handoff 73 §9.5.1): a pack of a bulk product is a `PRODUCTS` target whose
 * `targetId` is the product plus a `presentationId`. Two packs of the same product share the
 * `targetId`, so a target is identified by both.
 */

/** How a promotion type takes packs: never (discounts), required («Lleva X paga Y»), optional (ADVANCED). */
export type PromotionPackMode = 'none' | 'required' | 'optional'

/** One key per target: the product alone, or the product and one of its packs. */
export function targetKey(item: Pick<PromotionTargetItemFormEntry, 'targetId' | 'presentationId'>): string {
  return item.presentationId ? `${item.targetId}:${item.presentationId}` : item.targetId
}

/** Bulk products chosen without a pack (`soldInBulk` and no `presentationId`). */
export function bareBulkEntries(items: readonly PromotionTargetItemFormEntry[]): PromotionTargetItemFormEntry[] {
  return items.filter((item) => item.soldInBulk === true && !item.presentationId)
}

/** «Elige un paquete de «Croqueta a granel»: «Lleva X paga Y» cuenta paquetes, no kilos.» */
export function packRequiredMessage(productName: string): string {
  return `Elige un paquete de «${productName}»: «Lleva X paga Y» cuenta paquetes, no kilos.`
}

/** Drops the bare entry of every product that has at least one pack among `items`. */
export function withoutReplacedBareEntries(items: readonly PromotionTargetItemFormEntry[]): PromotionTargetItemFormEntry[] {
  const packed = new Set(items.filter((item) => item.presentationId).map((item) => item.targetId))
  return items.filter((item) => item.presentationId || !packed.has(item.targetId))
}

/**
 * The packs a saved promotion targets, for its list row: «Paquete: Croqueta a granel · Bolsa 400 g»,
 * two joined with «y», more than two «…y N más». Null when it targets no pack.
 */
export function promotionPackTargetsText(promotion: Pick<PromotionResponse, 'targetItems'>): string | null {
  const names = promotion.targetItems
    .filter((item) => item.presentationId)
    .map((item) => {
      const pack = item.presentationName || 'Paquete'
      return item.productName ? `${item.productName} · ${pack}` : pack
    })
  if (names.length === 0) return null
  if (names.length === 1) return `Paquete: ${names[0]}`
  const list = names.length === 2 ? `${names[0]} y ${names[1]}` : `${names[0]}, ${names[1]} y ${names.length - 2} más`
  return `Paquetes: ${list}`
}
