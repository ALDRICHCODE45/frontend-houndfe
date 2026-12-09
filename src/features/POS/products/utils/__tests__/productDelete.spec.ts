import { describe, expect, it } from 'vitest'
import { productDeleteBlockedMessage, productDeleteConfirmation } from '../productDelete'

const product = { name: 'Audit Producto 3', type: 'PRODUCT' as const, useStock: true, quantity: 4, hasVariants: false, variantStockTotal: null }

// PRODUCTOS-09: deleting says what is lost, with a clear title.
describe('productDeleteConfirmation', () => {
  it('names the product and warns about the units on hand and their movements', () => {
    expect(productDeleteConfirmation(product)).toEqual({
      title: '¿Eliminar Audit Producto 3?',
      description: 'Tiene 4 unidades en existencia. Se pierden junto con sus movimientos de inventario, precios y fotos. No se puede deshacer.',
    })
  })

  it('agrees in number with one unit', () => {
    expect(productDeleteConfirmation({ ...product, quantity: 1 }).description).toMatch(/^Tiene 1 unidad en existencia\./)
  })

  it('counts the variants stock of a product with variants', () => {
    expect(productDeleteConfirmation({ ...product, quantity: 0, hasVariants: true, variantStockTotal: 8 }).description)
      .toMatch(/^Tiene 8 unidades en existencia\./)
  })

  it('without stock, still says it cannot be undone', () => {
    expect(productDeleteConfirmation({ ...product, quantity: 0 }).description)
      .toBe('Se eliminan también sus precios y fotos. No se puede deshacer.')
  })

  it('a service never talks about stock', () => {
    expect(productDeleteConfirmation({ ...product, type: 'SERVICE', useStock: false }).description)
      .toBe('Se eliminan también sus precios y fotos. No se puede deshacer.')
  })
})

// PRODUCTOS-08: a product with sales is refused with 400 «Invalid relation reference» (no business code yet).
describe('productDeleteBlockedMessage', () => {
  const refused = { response: { status: 400, data: { statusCode: 400, message: 'Invalid relation reference' } } }

  it('explains in Spanish why it cannot be deleted and what to do instead', () => {
    expect(productDeleteBlockedMessage(refused, 'Audit Producto 2')).toBe(
      'No se puede eliminar «Audit Producto 2» porque ya tiene ventas u otros movimientos registrados. Puedes archivarlo: deja de aparecer en el punto de venta y en la tienda en línea, y su historial se conserva.',
    )
  })

  // Handoff 50 §9: the server now refuses with 409 and a code per kind of history; the reason is specific.
  const conflict = (error: string) => ({
    response: { status: 409, data: { statusCode: 409, error, message: 'El producto tiene ventas registradas y no se puede eliminar.' } },
  })
  const offer = ' Puedes archivarlo: deja de aparecer en el punto de venta y en la tienda en línea, y su historial se conserva.'

  it.each([
    ['PRODUCT_HAS_SALES', 'No se puede eliminar «Croquetas» porque tiene ventas registradas.'],
    ['PRODUCT_HAS_QUOTATIONS', 'No se puede eliminar «Croquetas» porque aparece en cotizaciones.'],
    ['PRODUCT_HAS_ORDERS', 'No se puede eliminar «Croquetas» porque aparece en pedidos registrados.'],
    ['PRODUCT_HAS_BACKORDERS', 'No se puede eliminar «Croquetas» porque tiene pedidos por reposición.'],
    ['PRODUCT_HAS_EDITORIAL_CONTENT', 'No se puede eliminar «Croquetas» porque tiene una ficha de la tienda en línea.'],
    ['PRODUCT_IN_USE', 'No se puede eliminar «Croquetas» porque otros registros lo usan.'],
  ])('names the reason of %s and offers to archive it', (code, reason) => {
    expect(productDeleteBlockedMessage(conflict(code), 'Croquetas')).toBe(reason + offer)
  })

  it('ignores a 409 with an unrelated code', () => {
    expect(productDeleteBlockedMessage(conflict('SKU_ALREADY_EXISTS'), 'X')).toBeNull()
  })

  it('is null for any other error', () => {
    expect(productDeleteBlockedMessage({ response: { status: 500, data: { message: 'Internal server error' } } }, 'X')).toBeNull()
    expect(productDeleteBlockedMessage(new Error('boom'), 'X')).toBeNull()
  })
})

// Live bulk audit A5: a bulk product's stock reads kg in the delete confirmation.
describe('productDeleteConfirmation — bulk product', () => {
  it('«Tiene 5.250 kg en existencia», never «5250 unidades»', () => {
    const { description } = productDeleteConfirmation({
      name: 'Croqueta', type: 'PRODUCT', useStock: true, quantity: 5250, hasVariants: false, variantStockTotal: null,
      soldInBulk: true, quantityScale: 1000, displayUnit: 'kg', quantityDisplay: '5.250',
    } as never)
    expect(description).toContain('Tiene 5.250 kg en existencia')
    expect(description).not.toContain('5250')
  })
})
