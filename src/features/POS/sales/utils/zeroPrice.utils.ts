import type { SaleItem } from '../interfaces/sale.types'

/**
 * D9 (owner, VENTAS-06): «Vender a $0.00: bloquearlo, salvo con autorización de gerente».
 *
 * A line priced $0.00 by the catalog (a product or variant without price) is announced in the cart;
 * the server gates a $0.00 TOTAL with a manager approval at the charge (handoff 52 §2). Two $0.00
 * lines are legitimate and never announced: a manual price set through «Cambiar precio» (handoff
 * 44) and the free unit of a promotion (`rewardKind`).
 */
export function zeroPriceItems(items: readonly SaleItem[]): SaleItem[] {
  return items.filter(
    (item) => item.unitPriceCents === 0 && item.priceSource !== 'custom' && !item.rewardKind,
  )
}

/** The cart notice naming the first line without price; null when every line has a price. */
export function zeroPriceBlockMessage(items: readonly SaleItem[]): string | null {
  const blocking = zeroPriceItems(items)
  const first = blocking[0]
  if (!first) return null
  const name = first.variantName ? `${first.productName} · ${first.variantName}` : first.productName
  if (blocking.length === 1) {
    return `${name} no tiene precio ($0.00). Cambia su precio o quítalo; vender en $0.00 pide autorización de un gerente.`
  }
  return `${blocking.length} productos no tienen precio ($0.00), como ${name}. Cambia su precio o quítalos; vender en $0.00 pide autorización de un gerente.`
}
