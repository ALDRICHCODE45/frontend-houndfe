import { describe, expect, it } from 'vitest'
import {
  ADMIN_PAYMENT_METHOD_CATEGORY_VALUES,
  adminPaymentMethodCategoryIcon,
  adminPaymentMethodCategoryLabel,
} from '../payment-method-categories'

// D31 (handoff 58): the admin catalog accepts «Vales» (`voucher`) and «Otro»
// (`other`) on create and update, next to the original four.
describe('admin payment-method categories (D31)', () => {
  it('offers the four original categories plus voucher and other, in that order', () => {
    expect([...ADMIN_PAYMENT_METHOD_CATEGORY_VALUES]).toEqual([
      'cash',
      'card_credit',
      'card_debit',
      'transfer',
      'voucher',
      'other',
    ])
  })

  it('labels voucher as «Vales» and other as «Otro»', () => {
    expect(adminPaymentMethodCategoryLabel('voucher')).toBe('Vales')
    expect(adminPaymentMethodCategoryLabel('other')).toBe('Otro')
    expect(adminPaymentMethodCategoryLabel('cash')).toBe('Efectivo')
  })

  it('uses the same icons as the POS payment tiles', () => {
    expect(adminPaymentMethodCategoryIcon('voucher')).toBe('i-lucide-ticket')
    expect(adminPaymentMethodCategoryIcon('other')).toBe('i-lucide-circle-ellipsis')
    expect(adminPaymentMethodCategoryIcon('cash')).toBe('i-lucide-banknote')
  })

  it('falls back to the raw value for an unknown category', () => {
    expect(adminPaymentMethodCategoryLabel('pix')).toBe('pix')
  })
})
