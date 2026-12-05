import type { Product } from '../interfaces/product.types'

type DeletableProduct = Pick<Product, 'name' | 'type' | 'useStock' | 'quantity' | 'hasVariants' | 'variantStockTotal'>

const units = (count: number) => `${count} ${count === 1 ? 'unidad' : 'unidades'}`

/** PRODUCTOS-09: the delete confirmation names the product and says what is lost. */
export function productDeleteConfirmation(product: DeletableProduct): { title: string; description: string } {
  const stock = product.type === 'SERVICE' || !product.useStock
    ? 0
    : Math.max(product.quantity ?? 0, product.hasVariants ? product.variantStockTotal ?? 0 : 0)
  return {
    title: `¿Eliminar ${product.name}?`,
    description: stock > 0
      ? `Tiene ${units(stock)} en existencia. Se pierden junto con sus movimientos de inventario, precios y fotos. No se puede deshacer.`
      : 'Se eliminan también sus precios y fotos. No se puede deshacer.',
  }
}

/**
 * PRODUCTOS-08: a product with sales (or other records pointing at it) is refused with a generic
 * 400 «Invalid relation reference» (Prisma P2003, no business code). Blocked on backend: a business
 * code such as PRODUCT_HAS_SALES and an archive endpoint; until then the way out is to stop selling it.
 */
export function productDeleteBlockedMessage(error: unknown, name: string): string | null {
  const response = (error as { response?: { status?: number; data?: { message?: unknown } } } | null)?.response
  const message = response?.data?.message
  if (response?.status !== 400 || typeof message !== 'string' || !/^invalid relation reference\.?$/i.test(message.trim())) return null
  return `No se puede eliminar «${name}» porque ya tiene ventas u otros movimientos registrados. Puedes retirarlo de la venta: deja de aparecer en el punto de venta y en la tienda en línea, y su historial se conserva.`
}
