import { describe, expect, it } from 'vitest'
import { listingPageMeta, productPageMeta } from '../page-meta'

describe('listingPageMeta', () => {
  it('names the branch in the title and says what the page offers', () => {
    expect(listingPageMeta({ branchName: 'Sucursal Centro' })).toEqual({
      title: 'Catálogo de Sucursal Centro · HoundFe',
      description:
        'Productos, precios y disponibilidad de Sucursal Centro. Precios en pesos mexicanos (MXN).',
    })
  })

  it('puts the category or the search first, so tabs and history tell them apart', () => {
    expect(
      listingPageMeta({ branchName: 'Sucursal Centro', categoryName: 'Alimento para perro' }).title,
    ).toBe('Alimento para perro · Sucursal Centro')
    expect(listingPageMeta({ branchName: 'Sucursal Centro', search: '  croqueta   perro ' }).title).toBe(
      'Buscar «croqueta perro» · Sucursal Centro',
    )
  })

  it('without a branch, invites to choose one; a branch it cannot find says so', () => {
    expect(listingPageMeta({ branchName: null })).toEqual({
      title: 'Catálogo en línea · HoundFe',
      description: 'Elige una sucursal para ver sus productos, precios y disponibilidad.',
    })
    expect(listingPageMeta({ branchName: null, branchMissing: true }).title).toBe(
      'Catálogo no encontrado · HoundFe',
    )
  })
})

describe('productPageMeta', () => {
  it('titles the page «product · branch» and describes it with its own text, without markup', () => {
    expect(
      productPageMeta({
        productName: 'Croqueta Pro Plan Gato Esterilizado 3 kg',
        branchName: 'Sucursal Centro',
        description: 'Alimento seco <b>para gato</b>\n esterilizado.',
      }),
    ).toEqual({
      title: 'Croqueta Pro Plan Gato Esterilizado 3 kg · Sucursal Centro',
      description: 'Alimento seco para gato esterilizado.',
    })
  })

  it('cuts a long description at 160 characters and falls back to a sentence without one', () => {
    const long = productPageMeta({ productName: 'Arena', branchName: 'Sucursal Centro', description: 'a'.repeat(300) })
    expect(long.description).toHaveLength(160)
    expect(long.description.endsWith('…')).toBe(true)
    expect(
      productPageMeta({ productName: 'Arena', branchName: 'Sucursal Centro', description: '  ' }).description,
    ).toBe('Arena en Sucursal Centro: precio y disponibilidad.')
  })

  it('names the missing product page plainly while there is no product', () => {
    expect(productPageMeta({ productName: null, branchName: 'Sucursal Centro' }).title).toBe(
      'Catálogo de Sucursal Centro · HoundFe',
    )
    expect(productPageMeta({ productName: null, branchName: null, notFound: true }).title).toBe(
      'Producto no disponible · HoundFe',
    )
  })
})
