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
      'No se puede eliminar «Audit Producto 2» porque ya tiene ventas u otros movimientos registrados. Puedes retirarlo de la venta: deja de aparecer en el punto de venta y en la tienda en línea, y su historial se conserva.',
    )
  })

  it('is null for any other error', () => {
    expect(productDeleteBlockedMessage({ response: { status: 500, data: { message: 'Internal server error' } } }, 'X')).toBeNull()
    expect(productDeleteBlockedMessage(new Error('boom'), 'X')).toBeNull()
  })
})
