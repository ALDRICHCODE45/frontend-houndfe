// bot-cancellations-refunds T6 (handoff 74 §8.4): `store_credit` is a fixed tender «Saldo a favor»
// (lowercase on the charge, uppercase on the sale detail), with its label and icon everywhere a
// method is named; the draft and sale customers carry the balance (absent = 0).
import { describe, expect, it } from 'vitest'
import { PAYMENT_METHOD, SALE_DETAIL_PAYMENT_METHOD } from '../../constants/sale.constants'
import { parseSaleDetail } from '../../interfaces/sale-detail.schema'
import { getMethodMeta } from '../paymentMethodMeta'
import {
  STORE_CREDIT_TILE_ICON,
  resolveEntryDisplay,
  storeCreditTile,
  tenderIcon,
  tenderLabel,
  withStoreCreditTile,
  FIXED_METHOD_OPTIONS,
} from '../paymentMethodTile.utils'
import { formatPaymentMethod } from '../salePaymentMethod.utils'

describe('store_credit constants', () => {
  it('lowercase on the charge, uppercase on the detail', () => {
    expect(PAYMENT_METHOD.STORE_CREDIT).toBe('store_credit')
    expect(SALE_DETAIL_PAYMENT_METHOD.STORE_CREDIT).toBe('STORE_CREDIT')
  })
})

describe('store_credit labels and icons', () => {
  it('sale detail payment label and chip', () => {
    expect(getMethodMeta('STORE_CREDIT')).toEqual({ label: 'Saldo a favor', icon: STORE_CREDIT_TILE_ICON })
    expect(formatPaymentMethod('STORE_CREDIT')).toBe('Saldo a favor')
  })

  it('tender label and icon of the charge', () => {
    expect(tenderLabel('store_credit')).toBe('Saldo a favor')
    expect(tenderIcon('store_credit')).toBe(STORE_CREDIT_TILE_ICON)
    expect(resolveEntryDisplay({ method: 'store_credit', amountCents: 100 }, []).label).toBe('Saldo a favor')
  })

  it('the existing labels stay as they were', () => {
    expect(getMethodMeta('CASH').label).toBe('Efectivo')
    expect(formatPaymentMethod('CREDIT')).toBe('Crédito')
    expect(tenderLabel('voucher')).toBe('Vales')
  })
})

describe('store credit tile', () => {
  it('a fixed tile labelled with the available balance', () => {
    expect(storeCreditTile(12500)).toEqual({
      kind: 'fixed',
      value: 'store_credit',
      label: 'Saldo a favor · $125.00 disponible',
      icon: STORE_CREDIT_TILE_ICON,
      paymentMethodId: undefined,
    })
  })

  it('appended only with a balance > 0; the other tiles untouched', () => {
    expect(withStoreCreditTile(FIXED_METHOD_OPTIONS, 0)).toEqual([...FIXED_METHOD_OPTIONS])
    const tiles = withStoreCreditTile(FIXED_METHOD_OPTIONS, 900)
    expect(tiles.slice(0, -1)).toEqual([...FIXED_METHOD_OPTIONS])
    expect(tiles[tiles.length - 1]?.value).toBe('store_credit')
  })
})

describe('sale detail customer balance (§7)', () => {
  const base = { id: 's-1', status: 'CONFIRMED' }
  it('keeps a valid balance', () => {
    const sale = parseSaleDetail({ ...base, customer: { id: 'c-1', name: 'Ana', storeCreditBalanceCents: 900 } })
    expect(sale.customer?.storeCreditBalanceCents).toBe(900)
  })
  it('a malformed balance reads 0; an absent one stays absent (= 0)', () => {
    expect(parseSaleDetail({ ...base, customer: { id: 'c-1', name: 'Ana', storeCreditBalanceCents: 'x' } }).customer?.storeCreditBalanceCents).toBe(0)
    expect(parseSaleDetail({ ...base, customer: { id: 'c-1', name: 'Ana' } }).customer).toEqual({ id: 'c-1', name: 'Ana' })
    expect(parseSaleDetail({ ...base, customer: null }).customer).toBeNull()
  })
})
