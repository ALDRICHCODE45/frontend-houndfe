import { describe, expect, it } from 'vitest'
import { closeShortfallOf, quantityWithUnit, receivingProgress } from '../order-lines'
import type { PurchaseOrder } from '../../interfaces/purchase-order.types'

// Report 7.2 / design-system expansion 17: «48 unidades», with the unit in plural.
describe('quantity with unit', () => {
  it.each([
    ['48', 'UNIDAD', '48 unidades'], ['1', 'UNIDAD', '1 unidad'], ['12', 'BOLSA', '12 bolsas'], ['2.5', 'KILOGRAMO', '2.5 kilogramos'],
    ['3', 'SESION', '3 sesiones'], ['2', 'DIA', '2 días'], ['4', 'CENTIMETRO', '4 centímetros'], ['7', null, '7'], ['', 'UNIDAD', '—'],
  ])('%s %s → %s', (quantity, unit, expected) => { expect(quantityWithUnit(quantity, unit)).toBe(expected) })
})

const order = {
  lines: [
    { lineId: 'a', productId: 'p1', variantId: null, orderedQuantity: '48', pendingQuantity: '28', receivedQuantity: '20', closedQuantity: '0', informedUnitCost: { amount: '39.90', currency: 'MXN', unit: 'UNIDAD', taxBasis: 'EXCLUDES_TAX' } },
    { lineId: 'b', productId: 'p2', variantId: null, orderedQuantity: '18', pendingQuantity: '0', receivedQuantity: '18', closedQuantity: '0', informedUnitCost: { amount: '120.00', currency: 'MXN', unit: 'UNIDAD', taxBasis: 'EXCLUDES_TAX' } },
    { lineId: 'c', productId: 'p3', variantId: null, orderedQuantity: '5', pendingQuantity: '1', receivedQuantity: '4', closedQuantity: '0', informedUnitCost: { amount: '10.50', currency: 'MXN', unit: 'CAJA', taxBasis: 'INCLUDES_TAX' } },
  ],
  lineDisplaySnapshots: [
    { lineId: 'a', productName: 'Arena aglutinante', variantName: '9 kg', unit: 'UNIDAD' },
    { lineId: 'b', productName: 'Arenero cubierto', variantName: null, unit: 'UNIDAD' },
    { lineId: 'c', productName: 'Galletas', variantName: null, unit: 'CAJA' },
  ],
} as unknown as PurchaseOrder

// Report 7.5: closing with shortfall says exactly what gets cancelled.
describe('close shortfall', () => {
  it('lists only the pending lines with units and the approximate amount, and totals them per tax basis', () => {
    const result = closeShortfallOf(order, null)
    expect(result.lines).toEqual([
      { lineId: 'a', name: 'Arena aglutinante · 9 kg', quantity: '28 unidades', amount: { amount: '1117.20', currency: 'MXN', taxBasis: 'EXCLUDES_TAX' } },
      { lineId: 'c', name: 'Galletas', quantity: '1 caja', amount: { amount: '10.50', currency: 'MXN', taxBasis: 'INCLUDES_TAX' } },
    ])
    expect(result.units).toBe('29')
    expect(result.totals).toEqual([{ amount: '1117.20', currency: 'MXN', taxBasis: 'EXCLUDES_TAX' }, { amount: '10.50', currency: 'MXN', taxBasis: 'INCLUDES_TAX' }])
  })
  it('narrows to the chosen lines', () => {
    const result = closeShortfallOf(order, ['c'])
    expect(result.lines.map(line => line.lineId)).toEqual(['c'])
    expect(result.totals).toEqual([{ amount: '10.50', currency: 'MXN', taxBasis: 'INCLUDES_TAX' }])
  })
  it('leaves the amount out when the line has no cost', () => {
    const noCost = { ...order, lines: [{ ...order.lines[0]!, informedUnitCost: null }] } as PurchaseOrder
    const result = closeShortfallOf(noCost, null)
    expect(result.lines[0]!.amount).toBeNull()
    expect(result.missing).toBe(1)
  })
})

// N13: a line closed before anything arrived says so in a few words.
describe('receiving progress words', () => {
  it('reads «Cerrado sin recibir 18» instead of «Recibido 0 · Pendiente 0 · Cerrado 18»', () => {
    expect(receivingProgress({ receivedQuantity: '0', pendingQuantity: '0', closedQuantity: '18' })).toBe('Cerrado sin recibir 18')
    expect(receivingProgress({ receivedQuantity: '20', pendingQuantity: '0', closedQuantity: '28' })).toBe('Recibido 20 · Pendiente 0 · Cerrado 28')
    expect(receivingProgress({ receivedQuantity: '20', pendingQuantity: '28', closedQuantity: '0' })).toBe('Recibido 20 · Pendiente 28')
  })
})
