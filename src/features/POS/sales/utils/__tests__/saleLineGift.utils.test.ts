// zero-price-lines T3 (handoff 67 S4): GIFT_NOT_APPLICABLE causes and their copy.
import { describe, expect, it } from 'vitest'
import { giftNotApplicableMessage, readGiftNotApplicable } from '../saleLineGift.utils'

const fail = (data: Record<string, unknown>) => ({ response: { status: 422, data } })

describe('readGiftNotApplicable', () => {
  it('reads the two documented causes', () => {
    expect(readGiftNotApplicable(fail({ error: 'GIFT_NOT_APPLICABLE', cause: 'LINE_HAS_NO_PRICE' }))).toBe('LINE_HAS_NO_PRICE')
    expect(readGiftNotApplicable(fail({ error: 'GIFT_NOT_APPLICABLE', cause: 'ALREADY_GIFTED' }))).toBe('ALREADY_GIFTED')
  })

  it('an unknown or missing cause is not read as «ya es un regalo»', () => {
    expect(readGiftNotApplicable(fail({ error: 'GIFT_NOT_APPLICABLE', cause: 'SOMETHING_NEW' }))).toBe('UNKNOWN')
    expect(readGiftNotApplicable(fail({ error: 'GIFT_NOT_APPLICABLE' }))).toBe('UNKNOWN')
    expect(giftNotApplicableMessage('UNKNOWN', 'A')).toBe('No se puede regalar «A». Revisa la venta e intenta de nuevo.')
  })

  it('is null for other errors', () => {
    expect(readGiftNotApplicable(fail({ error: 'GIFT_QUANTITY_LOCKED' }))).toBeNull()
  })
})
