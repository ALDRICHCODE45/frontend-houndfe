import { describe, expect, it } from 'vitest'
import type { PendingRefundRow, Refund } from '@/features/POS/sales/interfaces/pending-refund.types'
import { legacyRow, newRefund, t3History } from '../../__tests__/fixtures'
import {
  canceledViaLabel,
  destinationLabel,
  historyActionLabel,
  historyEntryText,
  historyRemovedLines,
  toRefundView,
} from '../refundView'
import type { RefundHistoryEntry } from '@/features/POS/sales/interfaces/pending-refund.types'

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

  it('a store-credit payout reads «Pase de saldo a favor» (T11)', () => {
    const view = toRefundView(
      newRefund({ origin: 'STORE_CREDIT_PAYOUT', sale: null, saleId: null }) as unknown as Refund,
    )
    expect(view.folioLabel).toBe('Pase de saldo a favor')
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

// T10 / doc 74 «Diferencias (T3)» #8: each history entry as one Spanish line, from its before/after.
describe('historyEntryText (T3)', () => {
  const [storeCredited, revealed, settlement, destination, deductions, created] = t3History() as unknown as RefundHistoryEntry[]
  it.each([
    ['CREATED', () => created!, 'Creado'],
    ['DEDUCTIONS_CHANGED', () => deductions!, 'Deducciones cambiadas'],
    ['DESTINATION_CHANGED', () => destination!, 'Destino cambiado: •••• 7891 → •••• 1234'],
    ['SETTLEMENT', () => settlement!, 'Pago registrado $400.00 · Transferencia · SPEI 0012345601'],
    ['BANK_DETAILS_REVEALED', () => revealed!, 'Vio la CLABE'],
    // T11 (doc 74 «Diferencias (T4)» 6): the credited amount comes with it.
    ['STORE_CREDITED', () => storeCredited!, 'Abonado a saldo a favor $399.00'],
  ])('%s', (_action, entry, text) => {
    expect(historyEntryText(entry())).toBe(text)
  })

  it('a destination from or to nothing, or store credit, reads «Sin destino» / «Saldo a favor»', () => {
    const entry = (before: unknown, after: unknown) =>
      ({ ...destination!, before: { destination: before }, after: { destination: after } }) as RefundHistoryEntry
    expect(historyEntryText(entry(null, { type: 'BANK_TRANSFER', clabeLast4: '1234' }))).toBe('Destino cambiado: Sin destino → •••• 1234')
    expect(historyEntryText(entry({ type: 'BANK_TRANSFER', clabeLast4: '7891' }, { type: 'STORE_CREDIT' }))).toBe('Destino cambiado: •••• 7891 → Saldo a favor')
  })
})

// Live check T3 #2: DEDUCTIONS_CHANGED `after.removed[]` {kind, amountCents, percent, reason} (doc 74
// §5.4, «Diferencias (T3)» #8) gives one line per removed item with its own reason.
describe('historyRemovedLines', () => {
  const changed = (removed: unknown): RefundHistoryEntry =>
    ({ at: '2026-12-11T09:10:00.000Z', byUser: { id: 'u1', name: 'Laura' }, action: 'DEDUCTIONS_CHANGED', reason: 'Acuerdo con el cliente',
      before: { deductions: [], netCents: 0 }, after: { deductions: [], netCents: 89800, removed } }) as RefundHistoryEntry

  it('names each removed deduction with its reason', () => {
    expect(
      historyRemovedLines(
        changed([
          { kind: 'PERCENT', amountCents: 8980, percent: 10, reason: 'Cortesía por la demora' },
          { kind: 'SHIPPING', amountCents: 9900, percent: null, reason: 'Cortesía de envío' },
        ]),
      ),
    ).toEqual(['Quitó Cargo por cancelación (10 %): Cortesía por la demora', 'Quitó Envío pagado: Cortesía de envío'])
  })

  it('is empty without removed items, on other entries, and skips malformed ones', () => {
    expect(historyRemovedLines(changed(undefined))).toEqual([])
    expect(historyRemovedLines(changed([{ kind: 'NOPE', reason: 'x' }, { kind: 'MANUAL', amountCents: 100, percent: null, reason: '' }]))).toEqual(['Quitó Ajuste manual'])
    expect(historyRemovedLines({ ...changed([{ kind: 'SHIPPING', reason: 'x' }]), action: 'SETTLEMENT' })).toEqual([])
  })
})

describe('labels', () => {
  it('names the channel and history actions in Spanish', () => {
    expect(canceledViaLabel('BOT')).toBe('WhatsApp')
    expect(canceledViaLabel('POS')).toBe('POS')
    expect(canceledViaLabel('SYSTEM')).toBe('Sistema')
    expect(canceledViaLabel(null)).toBe('—')
    expect(historyActionLabel('BANK_DETAILS_REVEALED')).toBe('Vio la CLABE')
    expect(historyActionLabel('DEDUCTIONS_CHANGED')).toBe('Deducciones cambiadas')
  })
})
