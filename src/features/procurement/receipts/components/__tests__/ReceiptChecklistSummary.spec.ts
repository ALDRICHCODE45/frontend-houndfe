import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ReceiptChecklistSummary from '../ReceiptChecklistSummary.vue'
import type { ChecklistSummary } from '../../utils/receipt-checklist'

const summary = (patch: Partial<ChecklistSummary>) => ({ total: 1, complete: 0, short: 0, over: 0, costChanges: 0, units: 0, blockers: [], ...patch }) as ChecklistSummary

// Report 7.7: a green check only when every product is complete.
describe('checklist summary', () => {
  it('shows «0 de 1» as a plain count, without the success check', () => {
    const item = mount(ReceiptChecklistSummary, { props: { summary: summary({}), placement: 'footer' } }).get('[data-testid="summary-complete"]')
    expect(item.classes()).not.toContain('is-ok')
    expect(item.find('.iconify, svg, [name="i-lucide-check"]').exists()).toBe(false)
  })
  it('keeps the success check when everything is complete', () => {
    const item = mount(ReceiptChecklistSummary, { props: { summary: summary({ complete: 1 }), placement: 'footer' } }).get('[data-testid="summary-complete"]')
    expect(item.classes()).toContain('is-ok')
  })
})
