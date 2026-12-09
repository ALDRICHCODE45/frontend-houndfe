/**
 * bulk-selling T3 verify fixes (handoff 73 §10.2, §12.13, §12.15): pending shortages never add grams to pieces, a
 * receive row whose proposal has another scale is blocked under every policy, and a draft line without its scale
 * snapshot falls back to the product's scale.
 */
import { describe, expect, it } from 'vitest'
import { draftFromTransfer, serializeDraft } from '../transfer-draft'
import { transferCommandMessage } from '../transfer-errors'
import { nextStep, pendingShortage } from '../transfer-presentation'
import { createReceiveRows, needsDestination, receiveBlockers, serializeReceive, withChoice } from '../transfer-receive'
import { transfer, transferLine } from '../../__tests__/fixtures'

const now = new Date('2026-12-09T20:00:00.000Z')
const bulkShort = transferLine({
  id: 'granel', productName: 'Croqueta granel', unit: 'KILOGRAMO', quantity: 500, quantityScale: 1000, displayUnit: 'kg', quantityDisplay: '0.500',
  receivedQuantity: 400, receivedQuantityDisplay: '0.400', shortageQuantity: 100, shortageQuantityDisplay: '0.100', surplusQuantity: 0,
})
const unitShort = transferLine({ id: 'arena', productName: 'Arena', quantity: 5, receivedQuantity: 3, shortageQuantity: 2, surplusQuantity: 0 })
const withDifferences = (direction: 'OUTGOING' | 'INCOMING', lines = [unitShort, bulkShort]) =>
  transfer({ status: 'RECEIVED_WITH_DIFFERENCES', direction, receivedAt: '2026-12-09T19:00:00.000Z', lines })

describe('pending shortage with a bulk line (finding 1)', () => {
  it('counts only pieces in pendingShortage (grams are never pieces)', () => {
    expect(pendingShortage(withDifferences('OUTGOING'))).toBe(2)
    expect(pendingShortage(withDifferences('OUTGOING', [bulkShort]))).toBe(0)
  })
  it('writes the kg apart in «Qué sigue»', () => {
    expect(nextStep(withDifferences('OUTGOING'), now).text).toBe('Falta resolver 2 piezas y 0.100 kg de Croqueta granel')
    expect(nextStep(withDifferences('OUTGOING', [bulkShort]), now).text).toBe('Falta resolver 0.100 kg de Croqueta granel')
    expect(nextStep(withDifferences('INCOMING'), now).text).toBe('CEDIS resuelve lo que faltó: 2 piezas y 0.100 kg de Croqueta granel')
  })
  it('leaves a resolved bulk shortage out and keeps the unit-only copy as before', () => {
    const resolved = { ...bulkShort, shortageResolution: { action: 'WRITE_OFF' as const, reason: 'x', resolvedAt: '', resolvedBy: null } }
    expect(nextStep(withDifferences('OUTGOING', [unitShort, resolved]), now).text).toBe('Falta resolver 2 piezas')
    expect(nextStep(withDifferences('INCOMING', [unitShort]), now).text).toBe('CEDIS resuelve 2 piezas faltantes')
  })
})

describe('receive under AUTO with a scale mismatch (finding 2)', () => {
  const sent = transfer({ lines: [bulkShort], status: 'SENT' })
  const mismatch = {
    copyPolicy: 'AUTO' as const,
    lines: [{ lineId: 'granel', quantity: 500, quantityScale: 1000, displayUnit: 'kg' as const, quantityDisplay: '0.500', proposal: { mode: 'MATCH' as const, matchedBy: 'BARCODE' as const, productId: 'd-piezas', variantId: null, productName: 'Croqueta en piezas', variantName: null }, lots: [], untrackedQuantity: 500, warnings: ['DESTINATION_SCALE_MISMATCH'] }],
  }
  it('does not default to COPY: the row waits for a choice and blocks «Recibir»', () => {
    const [row] = createReceiveRows(sent, mismatch)
    expect(row!.choice).toBeNull()
    expect(needsDestination(row!)).toBe(true)
    expect(receiveBlockers([row!]).map(blocker => blocker.text)).toEqual(['Elige dónde se guarda Croqueta granel'])
  })
  it('blocks MATCH and COPY too (the copy would land in the same product), and accepts a product of the same scale', () => {
    const [row] = createReceiveRows(sent, mismatch)
    expect(needsDestination(withChoice(row!, 'MATCH'))).toBe(true)
    expect(needsDestination(withChoice(row!, 'COPY'))).toBe(true)
    const picked = { ...withChoice(row!, 'PICK'), pick: { productId: 'd-granel', variantId: null, name: 'Croqueta granel', hasVariants: false, quantityScale: 1000 } }
    expect(needsDestination(picked)).toBe(false)
    expect(serializeReceive([picked], 2).lines).toEqual([{ lineId: 'granel', receivedQuantity: 0.5, destination: { mode: 'PICK', productId: 'd-granel', variantId: null } }])
  })
  it('keeps AUTO defaulting to COPY when there is no mismatch', () => {
    const plain = { ...mismatch, lines: [{ ...mismatch.lines[0]!, proposal: { ...mismatch.lines[0]!.proposal, mode: 'COPY' as const, matchedBy: 'NONE' as const, productId: null }, warnings: [] }] }
    expect(createReceiveRows(sent, plain)[0]!.choice).toBe('COPY')
  })
})

describe('draft line without its scale snapshot (finding 5)', () => {
  it('falls back to the product scale of availableAtSource', () => {
    const line = transferLine({ id: 'old', productName: 'Croqueta granel', unit: 'KILOGRAMO', quantity: 500, availableAtSource: { quantity: 9000, quantityScale: 1000, displayUnit: 'kg', quantityDisplay: '9.000' } })
    const buffer = draftFromTransfer(transfer({ status: 'DRAFT', direction: 'OUTGOING', lines: [line] }))
    expect(buffer.lines[0]).toMatchObject({ quantity: '0.500', bulk: { scale: 1000, unit: 'kg' } })
    expect(serializeDraft(buffer).lines[0]!.quantity).toBe(0.5)
  })
  it('keeps pieces when nothing says the product is bulk', () => {
    const line = transferLine({ id: 'u', quantity: 3, availableAtSource: { quantity: 9, quantityScale: 1, displayUnit: null, quantityDisplay: '9' } })
    expect(draftFromTransfer(transfer({ status: 'DRAFT', direction: 'OUTGOING', lines: [line] })).lines[0]).toMatchObject({ quantity: '3', bulk: null })
  })
})

describe('TRANSFER_SCALE_MISMATCH copy (finding 7)', () => {
  it('holds when no row is marked', () => {
    const text = transferCommandMessage({ response: { status: 409, data: { error: 'TRANSFER_SCALE_MISMATCH' } } }, false, 'receive')
    expect(text).not.toContain('marcado')
    expect(text).toBe('Un producto de esta sucursal se maneja con otra unidad (a granel contra piezas) y no puede recibir uno de los renglones. Revisa dónde se guarda cada producto a granel y elige otro con «Elegir otro producto», o pide que conviertan el producto. No se recibió nada.')
  })
})
