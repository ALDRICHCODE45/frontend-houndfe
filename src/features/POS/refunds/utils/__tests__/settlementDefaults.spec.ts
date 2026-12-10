// §5.6–§5.7: the settlement defaults (amount = remaining, bank_transfer for a BANK_TRANSFER destination,
// the SPEI reference) and the method list (bank_transfer yes, store_credit never).
import { describe, expect, it } from 'vitest'
import { refundMethodLabel, SETTLEMENT_METHOD_ITEMS } from '../refundLabels'
import { defaultSettlementMethod, referenceLabel, validateSettlementForm } from '../settlementForm'

const BANK = { type: 'BANK_TRANSFER', holderName: 'Juan', bankName: 'BBVA MEXICO', clabeLast4: '7891' } as const

describe('settlement defaults', () => {
  it('pays a BANK_TRANSFER destination by bank_transfer', () => {
    expect(defaultSettlementMethod({ method: 'transfer', destination: BANK })).toBe('bank_transfer')
  })

  it('keeps the original method otherwise, never store_credit', () => {
    expect(defaultSettlementMethod({ method: 'card_debit', destination: null })).toBe('card_debit')
    expect(defaultSettlementMethod({ method: 'store_credit', destination: null })).toBe('cash')
    expect(defaultSettlementMethod({ method: null })).toBe('cash')
    expect(defaultSettlementMethod({ method: 'cash' })).toBe('cash')
  })

  it('names the SPEI reference for bank_transfer and requires it', () => {
    expect(referenceLabel('bank_transfer')).toBe('Folio o clave de rastreo SPEI')
    expect(referenceLabel('cash')).toBe('Referencia (opcional)')
    const now = new Date('2026-12-11T12:00:00Z')
    const values = { amount: '399.00', method: 'bank_transfer', reference: ' ', settledAt: null, useCashSession: false } as const
    expect(validateSettlementForm({ ...values }, { outstandingCents: 39900, now }).reference).toBe(
      'Escribe el folio o la clave de rastreo SPEI.',
    )
    expect(validateSettlementForm({ ...values, method: 'cash' }, { outstandingCents: 39900, now }).reference).toBeUndefined()
  })

  it('offers bank_transfer with its label and never store_credit', () => {
    const values = SETTLEMENT_METHOD_ITEMS.map((item) => item.value)
    expect(values).toContain('bank_transfer')
    expect(values).not.toContain('store_credit')
    expect(refundMethodLabel('bank_transfer')).toBe('Transferencia a la cuenta del cliente')
    expect(refundMethodLabel('store_credit')).toBe('Saldo a favor')
  })
})
