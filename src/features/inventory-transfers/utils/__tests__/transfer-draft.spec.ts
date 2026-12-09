import { describe, expect, it } from 'vitest'
import { draftFromTransfer, draftIssues, serializeDraft, withProduct } from '../transfer-draft'
import { transfer } from '../../__tests__/fixtures'

describe('transfer draft buffer (handoff 71 §3.1)', () => {
  it('starts empty, or from the draft lines with their source ids', () => {
    expect(draftFromTransfer(null)).toMatchObject({ destTenantId: null, notes: '', lines: [] })
    const buffer = draftFromTransfer(transfer({ status: 'DRAFT', direction: 'OUTGOING' }))
    expect(buffer.destTenantId).toBe('ikaan')
    expect(buffer.notes).toBe('Para el fin de semana')
    expect(buffer.lines.map(line => [line.productId, line.variantId, line.quantity])).toEqual([
      ['p-arena', null, '24'], ['p-croqueta', null, '10'], ['p-arnes', 'v-arnes-m', '6'], ['p-amox', null, '12'],
    ])
  })
  it('asks for the destination, at least one product, integer quantities, the variant and no duplicates', () => {
    const empty = draftFromTransfer(null)
    expect(draftIssues(empty).map(issue => issue.path)).toEqual(['/destTenantId', '/lines'])
    const buffer = { ...empty, destTenantId: 'ikaan', lines: [
      withProduct({ id: 'p', name: 'Arena', hasVariants: false }), withProduct({ id: 'p', name: 'Arena', hasVariants: false }),
      { ...withProduct({ id: 'v', name: 'Arnés', hasVariants: true }) }, { ...withProduct({ id: 'q', name: 'Croqueta', hasVariants: false }), quantity: '1.5' },
      { ...withProduct({ id: 'z', name: 'Cero', hasVariants: false }), quantity: '0' },
    ] }
    expect(draftIssues(buffer)).toEqual([
      { path: '/lines/1', message: 'Arena ya está en el traspaso. Suma la cantidad en un solo renglón.' },
      { path: '/lines/2/variantId', message: 'Elige la variante de Arnés.' },
      { path: '/lines/3/quantity', message: 'Por ahora solo se envían cantidades enteras.' },
      { path: '/lines/4/quantity', message: 'Escribe una cantidad mayor que cero.' },
    ])
  })
  it('keeps the hand-picked lots of a saved draft and checks they still add up', () => {
    const buffer = draftFromTransfer(transfer({ status: 'DRAFT', direction: 'OUTGOING', lines: [{ ...transfer().lines[3]!, requestedLots: [{ lotId: 'lot-2', quantity: 4 }, { lotId: 'lot-1', quantity: 8 }] }] }))
    expect(serializeDraft(buffer).lines).toEqual([{ productId: 'p-amox', variantId: null, quantity: 12, lots: [{ lotId: 'lot-2', quantity: 4 }, { lotId: 'lot-1', quantity: 8 }] }])
    buffer.lines[0]!.quantity = '10'
    expect(draftIssues(buffer)).toEqual([{ path: '/lines/0/quantity', message: 'Los lotes elegidos suman 12. Envía 12 o arma de nuevo el renglón para que salga por caducidad.' }])
  })
  it('serializes integers, the variant and trimmed notes', () => {
    const buffer = { destTenantId: 'ikaan', notes: '  Para el fin de semana ', lines: [
      { ...withProduct({ id: 'p', name: 'Arena', hasVariants: false }), quantity: '06' },
      { ...withProduct({ id: 'v', name: 'Arnés', hasVariants: true }), variantId: 'm', quantity: '2' },
    ] }
    expect(serializeDraft(buffer)).toEqual({ destTenantId: 'ikaan', notes: 'Para el fin de semana', lines: [
      { productId: 'p', variantId: null, quantity: 6 }, { productId: 'v', variantId: 'm', quantity: 2 },
    ] })
  })
})
