import { describe, expect, it } from 'vitest'
import {
  expiryCalendarDay,
  mexicoCityDayInDays,
  mexicoCityEndOfDayIso,
} from '../quotationExpiry.utils'

// COT-04: an expiry is the end of a business day in America/Mexico_City
// (UTC-6 all year since 2022, no DST).
describe('mexicoCityEndOfDayIso', () => {
  it('ends the day at 23:59:59.999 local', () => {
    expect(mexicoCityEndOfDayIso('2026-12-20')).toBe('2026-12-21T05:59:59.999Z')
  })

  it('crosses the year end', () => {
    expect(mexicoCityEndOfDayIso('2026-12-31')).toBe('2027-01-01T05:59:59.999Z')
  })

  it('keeps a leap day', () => {
    expect(mexicoCityEndOfDayIso('2028-02-29')).toBe('2028-03-01T05:59:59.999Z')
  })

  it('refuses an impossible or partial date', () => {
    expect(mexicoCityEndOfDayIso('2026-02-30')).toBeNull()
    expect(mexicoCityEndOfDayIso('2026-12-20T00:00:00Z')).toBeNull()
  })
})

describe('expiryCalendarDay', () => {
  it('reads the stored end of day as that same day', () => {
    expect(expiryCalendarDay('2027-01-01T05:59:59.999Z')).toBe('2026-12-31')
  })

  it('reads an old midnight-UTC value as the day it really ends locally', () => {
    expect(expiryCalendarDay('2026-12-20T00:00:00.000Z')).toBe('2026-12-19')
  })

  it('round-trips with mexicoCityEndOfDayIso', () => {
    expect(expiryCalendarDay(mexicoCityEndOfDayIso('2026-07-04'))).toBe('2026-07-04')
  })

  it('returns null without a value', () => {
    expect(expiryCalendarDay(null)).toBeNull()
    expect(expiryCalendarDay('nope')).toBeNull()
  })
})

describe('mexicoCityDayInDays', () => {
  it('counts from the Mexico City day even when UTC is already tomorrow', () => {
    // 5 dic 21:00 local = 6 dic 03:00Z.
    expect(mexicoCityDayInDays(15, Date.parse('2026-12-06T03:00:00.000Z'))).toBe('2026-12-20')
  })

  it('counts across month ends', () => {
    expect(mexicoCityDayInDays(30, Date.parse('2026-08-01T12:00:00.000Z'))).toBe('2026-08-31')
  })
})
