import { describe, expect, it } from 'vitest'
import { arrivedText, countText, extraText, missingText, plural, productsText, piecesText, theseText, thePiecesText } from '../plural'

// Polish 1: one helper for every count of the transfers copy, 1 vs many pinned.
describe('plural helper', () => {
  it('picks the form by count (0 and many are plural)', () => {
    expect([0, 1, 2].map(n => plural(n, 'pieza', 'piezas'))).toEqual(['piezas', 'pieza', 'piezas'])
    expect(countText(1, 'traspaso', 'traspasos')).toBe('1 traspaso')
    expect(countText(3, 'traspaso', 'traspasos')).toBe('3 traspasos')
  })
  it.each([
    [1, '1 pieza', '1 producto', 'Falta 1 pieza', 'Faltó 1 pieza', 'Sobró 1 pieza', 'La pieza regresa', 'esta pieza'],
    [2, '2 piezas', '2 productos', 'Faltan 2 piezas', 'Faltaron 2 piezas', 'Sobraron 2 piezas', 'Las 2 piezas regresan', 'estas 2 piezas'],
  ])('agrees with %i', (n, pieces, products, missing, missed, extra, the, these) => {
    expect(piecesText(n)).toBe(pieces)
    expect(productsText(n)).toBe(products)
    expect(missingText(n)).toBe(missing)
    expect(arrivedText(n, 'missing')).toBe(missed)
    expect(extraText(n)).toBe(extra)
    expect(thePiecesText(n, 'regresa', 'regresan')).toBe(the)
    expect(theseText(n)).toBe(these)
  })
})
