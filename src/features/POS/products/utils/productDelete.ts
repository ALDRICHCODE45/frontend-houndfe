import type { Product } from '../interfaces/product.types'
import { quantityText } from './bulk'

type DeletableProduct = Pick<Product, 'name' | 'type' | 'useStock' | 'quantity' | 'hasVariants' | 'variantStockTotal'> &
  Partial<Pick<Product, 'displayUnit' | 'quantityScale' | 'quantityDisplay' | 'variantStockTotalDisplay'>>

const units = (count: number) => `${count} ${count === 1 ? 'unidad' : 'unidades'}`

/** PRODUCTOS-09: the delete confirmation names the product and says what is lost. */
export function productDeleteConfirmation(product: DeletableProduct): { title: string; description: string } {
  const stock = product.type === 'SERVICE' || !product.useStock
    ? 0
    : Math.max(product.quantity ?? 0, product.hasVariants ? product.variantStockTotal ?? 0 : 0)
  // Live bulk audit A5: a bulk product's stock reads kg («5.250 kg»), never its gram integer.
  const display = stock === product.quantity ? product.quantityDisplay : product.variantStockTotalDisplay
  const amount = product.displayUnit
    ? quantityText({ value: stock, display, scale: product.quantityScale ?? 1000, unit: product.displayUnit })
    : units(stock)
  return {
    title: `¿Eliminar ${product.name}?`,
    description: stock > 0
      ? `Tiene ${amount} en existencia. Se pierden junto con sus movimientos de inventario, precios y fotos. No se puede deshacer.`
      : 'Se eliminan también sus precios y fotos. No se puede deshacer.',
  }
}

const ARCHIVE_OFFER = 'Puedes archivarlo: deja de aparecer en el punto de venta y en la tienda en línea, y su historial se conserva.'

/** Handoff 50 §9: `DELETE /products/:id` answers 409 with one code per kind of history that still points at it. */
const DELETE_CONFLICT_REASONS: Record<string, string> = {
  PRODUCT_HAS_SALES: 'tiene ventas registradas',
  PRODUCT_HAS_QUOTATIONS: 'aparece en cotizaciones',
  PRODUCT_HAS_ORDERS: 'aparece en pedidos registrados',
  PRODUCT_HAS_BACKORDERS: 'tiene pedidos por reposición',
  PRODUCT_HAS_EDITORIAL_CONTENT: 'tiene una ficha de la tienda en línea',
  PRODUCT_IN_USE: 'otros registros lo usan',
}

/**
 * PRODUCTOS-08: a product that history still references cannot be deleted; say why and offer to archive it
 * (handoff 58). The 400 «Invalid relation reference» branch covers a server older than handoff 50.
 */
export function productDeleteBlockedMessage(error: unknown, name: string): string | null {
  const response = (error as { response?: { status?: number; data?: { message?: unknown; error?: unknown } } } | null)?.response
  const code = response?.data?.error
  if (response?.status === 409 && typeof code === 'string' && code in DELETE_CONFLICT_REASONS) {
    return `No se puede eliminar «${name}» porque ${DELETE_CONFLICT_REASONS[code]}. ${ARCHIVE_OFFER}`
  }
  const message = response?.data?.message
  if (response?.status !== 400 || typeof message !== 'string' || !/^invalid relation reference\.?$/i.test(message.trim())) return null
  return `No se puede eliminar «${name}» porque ya tiene ventas u otros movimientos registrados. ${ARCHIVE_OFFER}`
}
