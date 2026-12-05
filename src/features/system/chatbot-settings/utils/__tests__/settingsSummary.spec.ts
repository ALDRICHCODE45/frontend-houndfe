import { describe, expect, it } from 'vitest'
import { localClock, scheduleSummary, weekMinutes } from '../settingsSummary'
import { settingsFixture, week } from '../../interfaces/__tests__/chatbot-settings.fixture'

// Thursday 12 Nov 2026, 11:05 in Mexico City (UTC−6).
const THU_1105 = new Date('2026-11-12T17:05:00.000Z')

describe('localClock', () => {
  it('reads the weekday, date and minutes of the instant in the given zone', () => {
    expect(localClock('America/Mexico_City', THU_1105)).toEqual({ day: 'THURSDAY', date: '2026-11-12', minutes: 665 })
    // Same instant, two hours earlier in Tijuana (UTC−8).
    expect(localClock('America/Tijuana', THU_1105)).toEqual({ day: 'THURSDAY', date: '2026-11-12', minutes: 545 })
  })

  it('crosses midnight with the zone', () => {
    expect(localClock('America/Mexico_City', new Date('2026-11-13T05:30:00.000Z'))).toEqual({
      day: 'THURSDAY',
      date: '2026-11-12',
      minutes: 23 * 60 + 30,
    })
  })

  it('an unknown zone falls back to the runtime zone instead of throwing', () => {
    expect(() => localClock('Not/AZone', THU_1105)).not.toThrow()
  })
})

describe('weekMinutes', () => {
  it('adds every valid range and ignores inverted or blank ones', () => {
    expect(weekMinutes(settingsFixture().openingHours)).toBe(4 * 600 + 300 + 180 + 300)
    expect(weekMinutes(week({ MONDAY: [['10:00', '09:00'], ['', '12:00']] }))).toBe(0)
  })
})

describe('scheduleSummary', () => {
  it('open now inside a range: says when it closes today', () => {
    const summary = scheduleSummary(settingsFixture(), THU_1105)
    expect(summary).toMatchObject({ open: true, closesAt: '19:00', today: '2026-11-12', nowLabel: 'jue 12 nov, 11:05' })
  })

  it('closed outside the ranges (Wednesday lunch gap)', () => {
    const wed1500 = new Date('2026-11-11T21:00:00.000Z')
    expect(scheduleSummary(settingsFixture(), wed1500)).toMatchObject({ open: false, closesAt: null })
  })

  it('closed on a closed date even inside the hours', () => {
    const settings = settingsFixture({ closedDates: ['2026-11-12'] })
    expect(scheduleSummary(settings, THU_1105)).toMatchObject({ open: false, closedToday: true })
  })

  it('uses the configured zone: 09:30 in Mexico City is 07:30 in Tijuana, before opening', () => {
    const instant = new Date('2026-11-12T15:30:00.000Z')
    expect(scheduleSummary(settingsFixture(), instant).open).toBe(true)
    expect(scheduleSummary(settingsFixture({ openingHours: { ...settingsFixture().openingHours, timeZone: 'America/Tijuana' } }), instant).open).toBe(false)
  })

  it('names the next closed date from today on (unsorted input), or none', () => {
    const settings = settingsFixture({ closedDates: ['2027-01-01', '2026-09-16', '2026-12-25'] })
    expect(scheduleSummary(settings, THU_1105).nextClosed).toEqual({ date: '2026-12-25', label: 'vie 25 dic 2026', relative: 'en 43 días' })
    expect(scheduleSummary(settingsFixture({ closedDates: ['2026-09-16'] }), THU_1105).nextClosed).toBeNull()
  })

  it('counts the weekly hours of the draft', () => {
    expect(scheduleSummary(settingsFixture(), THU_1105).weekMinutes).toBe(3180)
  })
})
