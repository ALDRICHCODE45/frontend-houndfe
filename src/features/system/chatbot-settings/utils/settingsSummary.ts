/**
 * The «Resumen» beside the hours tab: open or closed now (in the configured zone, closed dates included),
 * the next closed date and the weekly attention hours. A local calculation over the draft, so it follows
 * every unsaved edit; the server stays the authority for deadlines.
 */
import {
  CHATBOT_WEEKDAYS,
  type ChatbotOpeningHours,
  type ChatbotSettings,
  type ChatbotWeekday,
} from '../interfaces/chatbot-settings.types'
import { describeDate, shortDateLabel } from './settingsLabels'

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/
const toMinutes = (time: string): number | null => {
  const match = TIME.exec(time)
  return match ? Number(match[1]) * 60 + Number(match[2]) : null
}

/** Minutes of the valid ranges of one day (inverted or incomplete ranges count as zero). */
export function dayMinutes(ranges: ReadonlyArray<{ open: string; close: string }>): number {
  return ranges.reduce((sum, range) => {
    const open = toMinutes(range.open)
    const close = toMinutes(range.close)
    return open !== null && close !== null && close > open ? sum + close - open : sum
  }, 0)
}

export const weekMinutes = (hours: ChatbotOpeningHours): number =>
  hours.days.reduce((sum, day) => sum + dayMinutes(day.ranges), 0)

/** Weekday, `YYYY-MM-DD` and minutes since midnight of `now` in `timeZone` (runtime zone if it is unknown). */
export function localClock(timeZone: string, now: Date): { day: ChatbotWeekday; date: string; minutes: number } {
  const format = (zone?: string) =>
    new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      weekday: 'long',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now)
  let parts: Intl.DateTimeFormatPart[]
  try {
    parts = format(timeZone)
  } catch {
    parts = format(undefined)
  }
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? ''
  const weekday = part('weekday').toUpperCase() as ChatbotWeekday
  return {
    day: CHATBOT_WEEKDAYS.includes(weekday) ? weekday : 'MONDAY',
    date: `${part('year')}-${part('month')}-${part('day')}`,
    minutes: (Number(part('hour')) % 24) * 60 + Number(part('minute')),
  }
}

export interface ScheduleSummary {
  open: boolean
  /** Close time of the range «now» falls in; `null` when closed. */
  closesAt: string | null
  closedToday: boolean
  today: string
  /** «jue 12 nov, 11:05», in the configured zone. */
  nowLabel: string
  nextClosed: { date: string; label: string; relative: string } | null
  weekMinutes: number
}

const pad = (n: number) => String(n).padStart(2, '0')

export function scheduleSummary(settings: ChatbotSettings, now: Date): ScheduleSummary {
  const hours = settings.openingHours
  const clock = localClock(hours.timeZone, now)
  const closedToday = settings.closedDates.includes(clock.date)
  const ranges = hours.days.find((d) => d.day === clock.day)?.ranges ?? []
  const current = closedToday
    ? undefined
    : ranges.find((range) => {
        const open = toMinutes(range.open)
        const close = toMinutes(range.close)
        return open !== null && close !== null && open <= clock.minutes && clock.minutes < close
      })
  const next = [...settings.closedDates].filter((date) => date >= clock.date).sort()[0]
  const described = next ? describeDate(next, clock.date) : null
  return {
    open: Boolean(current),
    closesAt: current?.close ?? null,
    closedToday,
    today: clock.date,
    nowLabel: `${shortDateLabel(clock.date)}, ${pad(Math.floor(clock.minutes / 60))}:${pad(clock.minutes % 60)}`,
    nextClosed: next && described ? { date: next, label: described.label, relative: described.relative } : null,
    weekMinutes: weekMinutes(hours),
  }
}
