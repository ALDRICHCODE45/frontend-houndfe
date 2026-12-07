import { describe, expect, it } from 'vitest'
import { editorialStoreVisibility } from '../editorial-store-visibility'

// D34 (owner, PRODUCTOS-03): «Dejar la opción como está y que el editor avise cuándo la ficha se ve
// y cuándo no.» The switch is the branch setting «Mostrar solo productos con ficha publicada».
const settings = (requires: boolean, catalogPublished = true) => ({ catalogRequiresPublishedEditorial: requires, catalogPublished })

describe('editorialStoreVisibility', () => {
  it('switch off: the store keeps showing the product data, never the published sheet', () => {
    const result = editorialStoreVisibility(settings(false), { published: true })
    expect(result.visible).toBe(false)
    expect(result.tone).toBe('warning')
    expect(result.text).toBe('La tienda en línea no muestra esta ficha: sigue mostrando el nombre y la descripción del producto. Para que se vea, enciende «Mostrar solo productos con ficha publicada» en Configuración › Tienda en línea (al encenderlo, los productos sin ficha publicada salen de la tienda).')
  })

  it('switch on and published: the store shows this sheet', () => {
    const result = editorialStoreVisibility(settings(true), { published: true })
    expect(result).toMatchObject({ visible: true, tone: 'success' })
    expect(result.text).toBe('La tienda en línea muestra la versión publicada de esta ficha. Los cambios del borrador se ven hasta que los publiques.')
  })

  it('switch on and not published: the product is out of the store until it is published', () => {
    const result = editorialStoreVisibility(settings(true), { published: false })
    expect(result).toMatchObject({ visible: false, tone: 'warning' })
    expect(result.text).toBe('Este producto no aparece en la tienda en línea hasta que publiques su ficha.')
  })

  it('the online catalog itself is off: nobody sees the store', () => {
    const result = editorialStoreVisibility(settings(true, false), { published: true })
    expect(result).toMatchObject({ visible: false, tone: 'warning' })
    expect(result.text).toBe('La tienda en línea está apagada: nadie ve esta ficha hasta que se publique el catálogo en Configuración › Tienda en línea.')
  })

  it('unknown setting (no permission or a failed read): says what it depends on', () => {
    const result = editorialStoreVisibility(null, { published: true })
    expect(result).toMatchObject({ visible: null, tone: 'neutral' })
    expect(result.text).toBe('La ficha publicada se ve en la tienda en línea solo si la sucursal tiene encendido «Mostrar solo productos con ficha publicada» (Configuración › Tienda en línea). Si no puedes verlo, pide a un administrador que lo revise.')
  })

  it('gives the publish confirmation what will happen in the store', () => {
    expect(editorialStoreVisibility(settings(true), { published: false }).onPublish)
      .toBe('La tienda en línea mostrará este título y esta descripción.')
    expect(editorialStoreVisibility(settings(false), { published: false }).onPublish)
      .toBe('La tienda en línea seguirá mostrando el nombre y la descripción del producto: esta ficha se verá cuando se encienda «Mostrar solo productos con ficha publicada» en Configuración › Tienda en línea.')
    expect(editorialStoreVisibility(null, { published: false }).onPublish)
      .toBe('La ficha se verá en la tienda en línea solo si la sucursal tiene encendido «Mostrar solo productos con ficha publicada».')
  })
})
