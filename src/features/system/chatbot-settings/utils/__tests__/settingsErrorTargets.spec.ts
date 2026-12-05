import { describe, expect, it } from 'vitest'
import { errorTarget, sectionOfTarget } from '../settingsErrorTargets'
import { sectionOfError } from '../settingsValidation'

describe('sectionOfTarget', () => {
  it.each([
    ['sec-hours', 'hours'],
    ['cbs-tz', 'hours'],
    ['dr-MONDAY', 'hours'],
    ['sec-dates', 'dates'],
    ['r-2026-12-25', 'dates'],
    ['s-COMPLAINT-claim', 'sla'],
    ['cbs-margin', 'sla'],
    ['cbs-window', 'extras'],
    ['cbs-template-language', 'extras'],
    ['cbs-start-timeout', 'extras'],
    ['cbs-slot', 'sched'],
    ['cbs-max', 'sched'],
    ['cbs-page', null],
  ])('%s lives in the %s tab', (id, section) => {
    expect(sectionOfTarget(id)).toBe(section)
  })

  it('agrees with sectionOfError for every target of a validation key', () => {
    const keys = ['h:week', 'h:tz', 'h:FRIDAY', 'd:list', 'r:2026-12-25', 's:RESTOCK:resolve', 'x:margin', 'x:window', 'x:template', 'x:templateCost', 'x:templateLanguage', 'x:startTimeout', 'c:slot', 'c:offered', 'c:max']
    for (const key of keys) expect(sectionOfTarget(errorTarget(key).id), key).toBe(sectionOfError(key))
  })
})
