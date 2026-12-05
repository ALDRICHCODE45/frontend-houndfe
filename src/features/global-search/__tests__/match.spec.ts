import { describe, expect, it } from 'vitest'
import { foldText } from '../utils/fold'
import { editDistance, matchEntry, type TextSegment } from '../utils/match'
import { parseQuery } from '../utils/query'

/**
 * ODD global-search T3a (S2 (5), (6)): local matching for pages and actions is
 * case-, accent- and typo-tolerant, the highlight marks the original text, and
 * the «>» / «#» prefixes pick a scope.
 */

function marked(segments: TextSegment[]): string[] {
  return segments.filter((s) => s.match).map((s) => s.text)
}

describe('foldText', () => {
  it('drops accents and case', () => {
    expect(foldText('Cotización CRÉDITO Ñandú')).toBe('cotizacion credito nandu')
  })
})

describe('matchEntry — accents and case', () => {
  it('finds «Cotizaciones» typing «cotizacion» and highlights the original accented text', () => {
    const result = matchEntry('cotizacion', { title: 'Nueva cotización' })
    expect(result).not.toBeNull()
    expect(marked(result!.title)).toEqual(['cotización'])
    expect(result!.title.map((s) => s.text).join('')).toBe('Nueva cotización')
  })

  it('is case-insensitive («CRO» marks «Cro» in «Croquetas»)', () => {
    const result = matchEntry('CRO', { title: 'Croquetas Pro Plan' })
    expect(marked(result!.title)).toEqual(['Cro'])
  })

  it('folds accents typed by the user too («cajá» finds «Caja»)', () => {
    expect(matchEntry('cajá', { title: 'Caja' })).not.toBeNull()
  })

  it('needs every word of the query («abrir caja» finds «Abrir caja», not «Recepciones de caja»)', () => {
    expect(matchEntry('abrir caja', { title: 'Abrir caja' })).not.toBeNull()
    expect(matchEntry('abrir caja', { title: 'Recepciones de caja' })).toBeNull()
  })

  it('matches the context line and keywords, and says where (context highlight)', () => {
    const viaContext = matchEntry('historial', { title: 'Ventas', context: 'POS · Historial de ventas' })
    expect(viaContext).not.toBeNull()
    expect(marked(viaContext!.context)).toEqual(['Historial'])
    expect(matchEntry('corte', { title: 'Hacer corte de caja', keywords: ['cerrar'] })).not.toBeNull()
    expect(matchEntry('cerrar', { title: 'Hacer corte de caja', keywords: ['cerrar'] })).not.toBeNull()
  })

  it('ranks a title prefix above a context-only match', () => {
    const title = matchEntry('ped', { title: 'Pedidos', context: 'POS' })!
    const context = matchEntry('ped', { title: 'Rutas de entrega', context: 'POS · pedidos de reparto' })!
    expect(title.score).toBeGreaterThan(context.score)
  })
})

describe('matchEntry — typo tolerance', () => {
  it('tolerates one typo in a medium word («cotisacion», «pedidso», «promosiones»)', () => {
    expect(matchEntry('cotisacion', { title: 'Cotizaciones' })).not.toBeNull()
    expect(matchEntry('pedidso', { title: 'Pedidos' })).not.toBeNull()
    expect(matchEntry('promosiones', { title: 'Promociones' })).not.toBeNull()
  })

  it('does not invent matches for short or unrelated words', () => {
    expect(matchEntry('cja', { title: 'Clientes' })).toBeNull()
    expect(matchEntry('xoloitzcuintle', { title: 'Productos' })).toBeNull()
  })

  it('computes a Damerau distance (a swap counts once)', () => {
    expect(editDistance('pedidso', 'pedidos')).toBe(1)
    expect(editDistance('caja', 'caja')).toBe(0)
    expect(editDistance('cotisacion', 'cotizacion')).toBe(1)
  })
})

describe('parseQuery — prefixes', () => {
  it('«>» is the actions scope', () => {
    expect(parseQuery('> abrir')).toEqual({ prefix: 'actions', text: 'abrir' })
    expect(parseQuery('>')).toEqual({ prefix: 'actions', text: '' })
  })

  it('«#» is the folios scope', () => {
    expect(parseQuery('#87')).toEqual({ prefix: 'folios', text: '87' })
  })

  it('anything else has no prefix', () => {
    expect(parseQuery('  caja ')).toEqual({ prefix: null, text: 'caja' })
    expect(parseQuery('a>b')).toEqual({ prefix: null, text: 'a>b' })
  })
})
