import { describe, expect, it } from 'vitest'
import type { BranchTransfer, TransferLine } from '../../interfaces/transfer.types'
import { listAmount } from '../transfer-presentation'

const unit = { id: 'l1', productName: 'Arnés', quantity: 3, quantityScale: 1 } as unknown as TransferLine
const bulk = { id: 'l2', productName: 'Croqueta granel', quantity: 500, quantityScale: 1000, displayUnit: 'kg', quantityDisplay: '0.500' } as unknown as TransferLine
const transfer = (lines: TransferLine[], totalQuantity: number) => ({ lines, totalQuantity }) as unknown as BranchTransfer

// Live check of 68052b6f: the list showed a 0.500 kg transfer as «1 pieza» (totalQuantity counts a bulk line as 1, §12.15).
describe('listAmount', () => {
  it('unit lines only: the plain piece count, as before', () => {
    expect(listAmount(transfer([unit], 3))).toEqual({ figure: '3', text: null })
  })
  it('a bulk line reads in kg, never as one piece', () => {
    expect(listAmount(transfer([bulk], 1))).toEqual({ figure: null, text: '0.500 kg de Croqueta granel' })
  })
  it('a mix names the pieces and the kg', () => {
    expect(listAmount(transfer([unit, bulk], 4))).toEqual({ figure: null, text: '3 piezas y 0.500 kg de Croqueta granel' })
  })
})
