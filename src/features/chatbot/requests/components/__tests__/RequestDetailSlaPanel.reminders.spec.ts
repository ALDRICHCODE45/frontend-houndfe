// T8 (Log L3, handoff 74 §2 / §13-4): a CANCELLATION approval reminds the staff every X hours until
// someone decides; the rail says how many times and how long ago the last one went out
// (`reminderCount` + `lastReminderAt`), with `reminderSentAt` as the fallback of an older backend.
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import RequestDetailSlaPanel from '../RequestDetailSlaPanel.vue'
import { makeCancellationDetail } from '../../utils/detail-fixture'

const NOW = new Date('2026-12-10T20:00:00.000Z')
const stubs = { UIcon: { template: '<span />' }, SlaIndicator: { template: '<div />' } }

function mountPanel(decision: Record<string, unknown>) {
  return mount(RequestDetailSlaPanel, {
    props: { request: makeCancellationDetail(decision as never, { createdAt: '2026-12-10T08:00:00.000Z' }), now: NOW, timeZone: 'America/Mexico_City' },
    global: { stubs },
  })
}

describe('RequestDetailSlaPanel — CANCELLATION reminders', () => {
  it('says how many reminders went out and how long ago the last one was', () => {
    const wrapper = mountPanel({ reminderCount: 3, lastReminderAt: '2026-12-10T18:00:00.000Z', reminderSentAt: '2026-12-10T10:00:00.000Z' })
    expect(wrapper.get('[data-testid="reminder-sent"]').text()).toContain('Se recordó 3 veces · último hace 2 h')
  })

  it('reads one reminder in the singular', () => {
    const wrapper = mountPanel({ reminderCount: 1, lastReminderAt: '2026-12-10T19:30:00.000Z' })
    expect(wrapper.get('[data-testid="reminder-sent"]').text()).toContain('Se recordó 1 vez · último hace 30 min')
  })

  it('falls back to reminderSentAt without the new fields', () => {
    const wrapper = mountPanel({ reminderSentAt: '2026-12-10T10:00:00.000Z' })
    expect(wrapper.get('[data-testid="reminder-sent"]').text()).toContain('Se envió un recordatorio al equipo')
  })

  it('says nothing with no reminder yet (count 0)', () => {
    const wrapper = mountPanel({ reminderCount: 0, lastReminderAt: null, reminderSentAt: null })
    expect(wrapper.find('[data-testid="reminder-sent"]').exists()).toBe(false)
  })
})
