// customer-credit T1 (handoff 72 §4): the credit block texts, per case, with the handoff's suggested copy.
import { describe, expect, it } from 'vitest'
import type { CustomerCreditBlock } from '../../interfaces/customer.types'
import {
  creditAvailableText,
  creditListingText,
  creditOverdueText,
  creditSourceText,
  describeCustomerCredit,
} from '../customerCredit'

const block = (over: Partial<CustomerCreditBlock> = {}): CustomerCreditBlock => ({
  enabled: true,
  limitCents: 10000,
  days: 15,
  note: null,
  openDebtCents: 5000,
  overdueDebtCents: 0,
  availableCents: 5000,
  source: 'BRANCH',
  ...over,
})

describe('creditAvailableText', () => {
  it('with a limit: «Crédito disponible: $50.00 de $100.00 (vence a 15 días)»', () => {
    expect(creditAvailableText(block())).toBe('Crédito disponible: $50.00 de $100.00 (vence a 15 días)')
  })

  it('one day is singular', () => {
    expect(creditAvailableText(block({ days: 1 }))).toBe('Crédito disponible: $50.00 de $100.00 (vence a 1 día)')
  })

  it('without a limit: «Sin límite de crédito»', () => {
    expect(creditAvailableText(block({ limitCents: null, availableCents: null }))).toBe('Sin límite de crédito')
  })

  it('credit disabled: «Sin crédito»', () => {
    expect(creditAvailableText(block({ enabled: false, availableCents: 0 }))).toBe('Sin crédito')
  })
})

describe('creditOverdueText', () => {
  it('«Deuda vencida: $30.00» only when there is overdue debt', () => {
    expect(creditOverdueText(block({ overdueDebtCents: 3000 }))).toBe('Deuda vencida: $30.00')
    expect(creditOverdueText(block())).toBeNull()
  })
})

describe('creditSourceText', () => {
  it('says «(de la sucursal)» for a branch limit and nothing for the customer’s own', () => {
    expect(creditSourceText(block())).toBe('(de la sucursal)')
    expect(creditSourceText(block({ source: 'CUSTOMER' }))).toBeNull()
  })

  it('says nothing without a limit or without credit', () => {
    expect(creditSourceText(block({ limitCents: null, availableCents: null }))).toBeNull()
    expect(creditSourceText(block({ enabled: false }))).toBeNull()
  })
})

describe('creditListingText («Crédito disponible» column)', () => {
  it('shows the available amount, «Sin límite» or «Sin crédito»', () => {
    expect(creditListingText(block())).toBe('$50.00')
    expect(creditListingText(block({ limitCents: null, availableCents: null }))).toBe('Sin límite')
    expect(creditListingText(block({ enabled: false, availableCents: 0 }))).toBe('Sin crédito')
  })

  it('is «—» when the block is absent (no read:Sale nor read:CustomerCredit)', () => {
    expect(creditListingText(undefined)).toBe('—')
  })
})

describe('describeCustomerCredit', () => {
  it('bundles the texts and the tone for a block', () => {
    expect(describeCustomerCredit(block({ overdueDebtCents: 3000 }))).toEqual({
      available: 'Crédito disponible: $50.00 de $100.00 (vence a 15 días)',
      source: '(de la sucursal)',
      overdue: 'Deuda vencida: $30.00',
      overLimit: null,
      exhausted: false,
    })
  })

  it('marks a used-up limit', () => {
    expect(describeCustomerCredit(block({ openDebtCents: 10000, availableCents: 0 })).exhausted).toBe(true)
  })
})

// Live audit L2: over the limit the block says by how much.
describe('creditOverLimitText', () => {
  it('«Pasó su límite por $89.00» only when the open debt is over the limit', async () => {
    const { creditOverLimitText } = await import('../customerCredit')
    expect(creditOverLimitText(block({ limitCents: 10000, openDebtCents: 18900, availableCents: 0 }))).toBe('Pasó su límite por $89.00')
    expect(creditOverLimitText(block({ limitCents: 10000, openDebtCents: 10000, availableCents: 0 }))).toBeNull()
    expect(creditOverLimitText(block({ limitCents: null, availableCents: null }))).toBeNull()
    expect(creditOverLimitText(block({ enabled: false, limitCents: 10000, openDebtCents: 20000 }))).toBeNull()
  })
})
