import { describe, expect, it } from 'vitest'
import type { PendingRefundRow, Refund } from '@/features/POS/sales/interfaces/pending-refund.types'
import { legacyRow, newRefund } from '../../__tests__/fixtures'
import {
  canceledViaLabel,
  destinationLabel,
  historyActionLabel,
  toRefundView,
} from '../refundView'

describe('toRefundView', () => {
  it('reads a §5.1 refund as is', () => {
    const view = toRefundView(newRefund() as unknown as Refund)
    expect(view).toMatchObject({
      id: 'cmw4k2a0b0000r9a1x2y3z4w5',
      version: 3,
      status: 'PARTIALLY_SETTLED',
      grossCents: 89800,
      netCents: 79900,
      settledCents: 40000,
      remainingCents: 39900,
      canceledVia: 'BOT',
      folioLabel: 'A-2612-000031',
      customerLabel: 'Juan Pérez',
      capabilities: { deductions: true, destination: true, history: true },
    })
    expect(view.deductions).toHaveLength(1)
  })

  it('fills an old refund with the contract defaults (gross = amount, no deductions, no destination)', () => {
    const view = toRefundView(legacyRow() as unknown as PendingRefundRow)
    expect(view).toMatchObject({
      version: null,
      status: 'PARTIALLY_SETTLED',
      grossCents: 6555,
      netCents: 6555,
      settledCents: 2000,
      remainingCents: 4555,
      deductions: [],
      destination: null,
      canceledVia: null,
      settlements: [],
      folioLabel: 'Venta cancelada',
      customerLabel: 'Sin datos de la venta',
      capabilities: { deductions: false, destination: false, history: false },
    })
  })

  it('labels a walk-in sale and takes the folio found by the join', () => {
    const view = toRefundView(newRefund({ customer: null }) as unknown as Refund)
    expect(view.customerLabel).toBe('Público general')
    const joined = toRefundView(legacyRow() as unknown as PendingRefundRow, {
      folio: 'A-1',
      customerName: null,
    })
    expect(joined).toMatchObject({ folioLabel: 'A-1', customerLabel: 'Público general' })
  })

  it('a store-credit payout reads «Conversión de saldo a favor»', () => {
    const view = toRefundView(
      newRefund({ origin: 'STORE_CREDIT_PAYOUT', sale: null, saleId: null }) as unknown as Refund,
    )
    expect(view.folioLabel).toBe('Conversión de saldo a favor')
  })
})

describe('masked destination (S6)', () => {
  it('shows only the last four, the bank and the holder', () => {
    const label = destinationLabel({
      type: 'BANK_TRANSFER',
      holderName: 'Juan Pérez López',
      bankName: 'BBVA MEXICO',
      clabeLast4: '7891',
    })
    expect(label).toBe('•••• 7891 · BBVA MEXICO · Juan Pérez López')
  })

  it('skips an unknown bank, and names store credit and no destination', () => {
    expect(destinationLabel({ type: 'BANK_TRANSFER', holderName: 'Ana', bankName: null, clabeLast4: '0001' })).toBe(
      '•••• 0001 · Ana',
    )
    expect(destinationLabel({ type: 'STORE_CREDIT' })).toBe('Saldo a favor')
    expect(destinationLabel(null)).toBe('Sin destino')
  })
})

describe('labels', () => {
  it('names the channel and history actions in Spanish', () => {
    expect(canceledViaLabel('BOT')).toBe('WhatsApp')
    expect(canceledViaLabel('POS')).toBe('POS')
    expect(canceledViaLabel('SYSTEM')).toBe('Sistema')
    expect(canceledViaLabel(null)).toBe('—')
    expect(historyActionLabel('BANK_DETAILS_REVEALED')).toBe('Se consultó la CLABE completa')
    expect(historyActionLabel('DEDUCTIONS_CHANGED')).toBe('Deducciones cambiadas')
  })
})
