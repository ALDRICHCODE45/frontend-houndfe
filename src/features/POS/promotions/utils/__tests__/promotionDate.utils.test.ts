import { describe, expect, it } from 'vitest'
import { formatPromotionDate, formatPromotionWindow } from '../promotionDate.utils'

describe('formatPromotionDate', () => {
  const year = new Date().getFullYear()

  it('is short and drops the current year', () => {
    expect(formatPromotionDate(`${year}-09-01T06:00:00.000Z`)).toBe('1 sep')
  })

  it('keeps the year when it differs from the current one', () => {
    expect(formatPromotionDate(`${year + 1}-03-05T06:00:00.000Z`)).toBe(`5 mar ${year + 1}`)
  })

  it('shows the Mexico City day of a stored end-of-day instant (COT-01)', () => {
    // 31 dic 23:59:59.999 local is stored as 1 ene 05:59:59.999Z.
    expect(formatPromotionDate('2027-01-01T05:59:59.999Z')).toBe('31 dic 2026'.replace(` ${year}`, ''))
  })

  it('shows the Mexico City day of a stored start-of-day instant (COT-01)', () => {
    expect(formatPromotionDate(`${year}-04-01T06:00:00.000Z`)).toBe('1 abr')
  })

  it('keeps a bare calendar date as written', () => {
    expect(formatPromotionDate(`${year}-04-01`)).toBe('1 abr')
  })

  it('shows a dash when the date is absent or unreadable', () => {
    expect(formatPromotionDate(null)).toBe('—')
    expect(formatPromotionDate('nope')).toBe('—')
  })
})

describe('formatPromotionWindow (COT-15)', () => {
  const year = new Date().getFullYear()

  it('joins both ends as Mexico City days', () => {
    expect(
      formatPromotionWindow(`${year}-07-01T06:00:00.000Z`, `${year}-07-25T05:59:59.999Z`),
    ).toBe('1 jul – 24 jul')
  })

  it('says «Desde» without an end and «Hasta» without a start', () => {
    expect(formatPromotionWindow(`${year}-07-01T06:00:00.000Z`, null)).toBe('Desde 1 jul')
    expect(formatPromotionWindow(null, `${year}-07-25T05:59:59.999Z`)).toBe('Hasta 24 jul')
  })

  it('shows a dash without a window', () => {
    expect(formatPromotionWindow(null, null)).toBe('—')
  })
})
