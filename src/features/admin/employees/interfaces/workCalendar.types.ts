/**
 * Work calendar of the branch (handoff 62, S3 owner decisions 2026-12-06).
 *
 * `workingDays` are ISO weekdays: 1 = Monday … 7 = Sunday (NOT JS getDay(),
 * where Sunday is 0). The branch comes from the JWT; never send tenantId.
 */

/** A rest day of the company: once, or every year from the year of `date`. */
export interface CompanyRestDay {
  /** `YYYY-MM-DD`. */
  date: string
  name: string
  recurring: boolean
}

/** A legal holiday (LFT art. 74) of the requested year. Read-only. */
export interface StatutoryHoliday {
  date: string
  name: string
}

/** What decides whether a day counts as a vacation day (besides LFT art. 74). */
export interface WorkCalendarRules {
  workingDays: number[]
  companyRestDays: CompanyRestDay[]
}

/** GET/PUT /admin/employees-work-calendar response. */
export interface WorkCalendar extends WorkCalendarRules {
  /** True while the branch never saved its calendar (Monday–Friday is used). */
  isDefault: boolean
  year: number
  statutoryHolidays: StatutoryHoliday[]
  /** Company rest days that fall in `year`, recurring ones moved to that year. */
  companyRestDaysInYear: CompanyRestDay[]
  updatedAt: string | null
}

/** PUT body: always both full lists (the PUT replaces everything). */
export interface SaveWorkCalendarPayload {
  workingDays: number[]
  companyRestDays: CompanyRestDay[]
}

/** A rest day row while editing; `key` only identifies the row on screen. */
export interface RestDayDraft {
  key: string
  date: string
  name: string
  recurring: boolean
}

export interface WorkCalendarDraft {
  workingDays: number[]
  restDays: RestDayDraft[]
}

export interface WorkCalendarDraftErrors {
  workingDays?: string
  /** Errors per row key. */
  restDays: Record<string, { date?: string; name?: string }>
}
