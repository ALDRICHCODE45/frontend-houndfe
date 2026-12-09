import { describe, expect, it } from 'vitest'
import { paymentFilterItems, receiptPaymentState, receiptsTotalText } from '../receipt-payment-state'
import type { GoodsReceiptSummary } from '../../interfaces/goods-receipt.types'

type Input = Pick<GoodsReceiptSummary, 'status' | 'payment'> & { refundDue?: boolean }
const of = (status: Input['status'], payment: Partial<Input['payment']>, refundDue?: boolean): Input =>
  ({ status, payment: { status: 'OWED', dueDate: null, amountCents: 4628, ...payment }, ...(refundDue === undefined ? {} : { refundDue }) })

// Handoff 69 §3.2/§3.3: reversing an owed receipt voids its payment; reversing a paid one keeps PAID and flags a refund.
describe('receipt payment state', () => {
  it('keeps an active receipt as paid or owed, with its due date', () => {
    expect(receiptPaymentState(of('ACTIVE', { status: 'PAID' }))).toMatchObject({ kind: 'paid', label: 'Pagada', tone: 'success', owes: false })
    expect(receiptPaymentState(of('ACTIVE', { status: 'OWED', dueDate: '2026-12-24' }))).toMatchObject({ kind: 'owed', label: 'Por pagar · vence 24 dic 2026', tone: 'warning', owes: true, detail: 'Adeudo $46.28 · vence 24 dic 2026' })
  })
  it('reads VOID as «Revertida · sin adeudo», never as a debt', () => {
    const state = receiptPaymentState(of('REVERSED', { status: 'VOID' }))
    expect(state).toMatchObject({ kind: 'void', label: 'Revertida · sin adeudo', tone: 'neutral', owes: false, detail: 'Sin adeudo (revertida)' })
    expect(state.detail).not.toContain('Adeudo')
  })
  it('treats a reversed receipt still OWED (data before the migration) as without debt too', () => {
    expect(receiptPaymentState(of('REVERSED', { status: 'OWED', dueDate: '2026-12-24' }))).toMatchObject({ kind: 'void', label: 'Revertida · sin adeudo', owes: false })
  })
  it('asks to claim the refund of a reversed receipt that was paid', () => {
    expect(receiptPaymentState(of('REVERSED', { status: 'PAID' }, true))).toMatchObject({
      kind: 'refund', label: 'Revertida · pagada (reclamar reembolso)', tone: 'warning', owes: false, detail: 'Pagada $46.28 · reclama el reembolso al proveedor',
    })
  })
  it('says «Revertida · pagada» when an older answer carries no refundDue', () => {
    expect(receiptPaymentState(of('REVERSED', { status: 'PAID' }))).toMatchObject({ kind: 'reversed-paid', label: 'Revertida · pagada', tone: 'neutral', owes: false })
  })
})

describe('payment filter', () => {
  it('offers «Sin adeudo (revertida)» as VOID (§7)', () => {
    expect(paymentFilterItems.map(item => item.value)).toEqual(['ALL', 'PAID', 'OWED', 'VOID'])
    expect(paymentFilterItems[paymentFilterItems.length - 1]!.label).toBe('Sin adeudo (revertida)')
  })
})

// N8: the totals row adds active receipts only and says so when reversed ones are listed.
describe('receipts total text', () => {
  const row = (status: 'ACTIVE' | 'REVERSED', totalCents: number) => ({ status, totals: { subtotalCents: 0, taxCents: 0, totalCents } })
  it('adds the active receipts', () => {
    expect(receiptsTotalText([row('ACTIVE', 1000), row('ACTIVE', 9272)])).toBe('$102.72')
  })
  it('names the reversed ones instead of a bare $0.00', () => {
    expect(receiptsTotalText([row('REVERSED', 4628), row('REVERSED', 338155)])).toBe('2 revertidas, no suman')
    expect(receiptsTotalText([row('ACTIVE', 1000), row('REVERSED', 4628)])).toBe('$10.00\n1 revertida, no suma')
  })
})
