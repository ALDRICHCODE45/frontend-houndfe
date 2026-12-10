import { describe, expect, it } from 'vitest'
import type {
  ConfirmedSaleRow,
  SaleCanceledVia,
  SaleCancellationResponse,
  SaleCancellationRefund,
} from '../sale.types'

// Bot cancellations T1 (handoff 74 §3): `canceledVia` on sale reads and list rows; the cancel
// response gains `canceledVia` and `refund`. Type contract only (`pnpm type-check` enforces it).
describe('canceledVia and the cancel response (handoff 74 §3)', () => {
  it('types the three channels', () => {
    const channels: SaleCanceledVia[] = ['BOT', 'POS', 'SYSTEM']
    expect(channels).toHaveLength(3)
  })

  it('a list row may carry canceledVia (null when not cancelled or before T1)', () => {
    const row: Pick<ConfirmedSaleRow, 'canceledVia'> = { canceledVia: 'BOT' }
    const older: Pick<ConfirmedSaleRow, 'canceledVia'> = {}
    expect(row.canceledVia).toBe('BOT')
    expect(older.canceledVia).toBeUndefined()
  })

  it('the cancel response carries canceledVia and the refund summary', () => {
    const refund: SaleCancellationRefund = {
      refundId: 'cmw4k2a0b',
      grossCents: 89800,
      deductions: [{ kind: 'SHIPPING', amountCents: 9900, percent: null, reason: 'Política de la sucursal', byUser: null, at: '2026-12-10T18:02:11.000Z' }],
      netCents: 79900,
      remainingCents: 79900,
      destination: { type: 'BANK_TRANSFER', holderName: 'Juan Pérez López', bankName: null, clabeLast4: '7891' },
    }
    const response: SaleCancellationResponse = {
      saleId: 'sale-1',
      status: 'CANCELED',
      refundedCents: 89800,
      restockedItems: [],
      canceledAt: '2026-12-10T18:02:11.000Z',
      canceledVia: 'POS',
      refund,
    }
    const nothingPaid: SaleCancellationResponse = { ...response, refundedCents: 0, refund: null }
    const storeCredit: SaleCancellationRefund = { ...refund, destination: { type: 'STORE_CREDIT' } }
    const counter: SaleCancellationRefund = { ...refund, deductions: [], destination: null }
    expect(response.refund?.netCents).toBe(79900)
    expect(nothingPaid.refund).toBeNull()
    expect(storeCredit.destination?.type).toBe('STORE_CREDIT')
    expect(counter.destination).toBeNull()
  })
})
