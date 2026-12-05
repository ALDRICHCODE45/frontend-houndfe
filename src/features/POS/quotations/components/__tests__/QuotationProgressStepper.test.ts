import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import QuotationProgressStepper from '../QuotationProgressStepper.vue'
import type { QuotationStatus } from '../../interfaces/quotation.types'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'

const STATUSES: QuotationStatus[] = ['DRAFT', 'SENT', 'EXPIRED', 'CANCELLED']

const STEP_LABELS = ['Borrador', 'Enviada', 'Expirada o cancelada']

function mountStepper(status: QuotationStatus) {
  return mount(QuotationProgressStepper, {
    props: { status },
  })
}

beforeEach(() => {
  // Pure presentational component — no mocks required.
})

// T-UI-09 / T-UI-10 — REQ-UI-003 progress stepper (3-state).
// The component receives `status: QuotationStatus` and renders exactly 3
// horizontal nodes with connector lines, applying active/completed/future
// styling per the spec. The status→step index mapping lives in
// `quotation.utils.ts` so this component owns only the visual logic.

describe('QuotationProgressStepper — root contract', () => {
  it.each(STATUSES)(
    'renders the root container with testid "quotation-stepper" for %s',
    (status) => {
      const wrapper = mountStepper(status)
      const root = wrapper.find('[data-testid="quotation-stepper"]')
      expect(root.exists()).toBe(true)
    },
  )

  it.each(STATUSES)('renders exactly 3 step nodes for %s', (status) => {
    const wrapper = mountStepper(status)
    const steps = wrapper.findAll('[data-testid^="stepper-step-"]')
    expect(steps).toHaveLength(3)
  })

  it.each(STATUSES)(
    'renders the 3 step labels (Borrador, Enviada, Expirada o cancelada) for %s',
    (status) => {
      const wrapper = mountStepper(status)
      const text = wrapper.text()
      for (const label of STEP_LABELS) {
        expect(text).toContain(label)
      }
    },
  )
})

describe('QuotationProgressStepper — active step styling', () => {
  it('marks step 0 as active when status is DRAFT', () => {
    const wrapper = mountStepper('DRAFT')
    expect(wrapper.get('[data-testid="stepper-step-0"]').attributes('data-state')).toBe('active')
    expect(wrapper.get('[data-testid="stepper-step-1"]').attributes('data-state')).toBe('future')
    expect(wrapper.get('[data-testid="stepper-step-2"]').attributes('data-state')).toBe('future')
  })

  it('marks step 1 as active when status is SENT (steps 0 = completed, 2 = future)', () => {
    const wrapper = mountStepper('SENT')
    expect(wrapper.get('[data-testid="stepper-step-0"]').attributes('data-state')).toBe('completed')
    expect(wrapper.get('[data-testid="stepper-step-1"]').attributes('data-state')).toBe('active')
    expect(wrapper.get('[data-testid="stepper-step-2"]').attributes('data-state')).toBe('future')
  })

  it('marks step 2 as active when status is EXPIRED', () => {
    const wrapper = mountStepper('EXPIRED')
    expect(wrapper.get('[data-testid="stepper-step-0"]').attributes('data-state')).toBe('completed')
    expect(wrapper.get('[data-testid="stepper-step-1"]').attributes('data-state')).toBe('completed')
    expect(wrapper.get('[data-testid="stepper-step-2"]').attributes('data-state')).toBe('active')
  })

  it('marks step 2 as active when status is CANCELLED (terminal step shared with EXPIRED)', () => {
    const wrapper = mountStepper('CANCELLED')
    expect(wrapper.get('[data-testid="stepper-step-0"]').attributes('data-state')).toBe('completed')
    expect(wrapper.get('[data-testid="stepper-step-1"]').attributes('data-state')).toBe('completed')
    expect(wrapper.get('[data-testid="stepper-step-2"]').attributes('data-state')).toBe('active')
  })
})

describe('QuotationProgressStepper — connector lines', () => {
  it('renders 2 connector lines (one between each pair of nodes)', () => {
    const wrapper = mountStepper('DRAFT')
    const connectors = wrapper.findAll('[data-testid^="stepper-connector-"]')
    expect(connectors).toHaveLength(2)
  })

  it('marks connectors BEFORE the active step as completed (accent color)', () => {
    const wrapper = mountStepper('SENT')
    // step 0 → step 1 is completed (active is step 1, so the 0→1 connector is accent)
    expect(wrapper.get('[data-testid="stepper-connector-0"]').attributes('data-state')).toBe(
      'completed',
    )
    // step 1 → step 2 is future (active is step 1, so the 1→2 connector is neutral)
    expect(wrapper.get('[data-testid="stepper-connector-1"]').attributes('data-state')).toBe(
      'future',
    )
  })

  it('marks both connectors as completed when status is EXPIRED (terminal)', () => {
    const wrapper = mountStepper('EXPIRED')
    expect(wrapper.get('[data-testid="stepper-connector-0"]').attributes('data-state')).toBe(
      'completed',
    )
    expect(wrapper.get('[data-testid="stepper-connector-1"]').attributes('data-state')).toBe(
      'completed',
    )
  })

  it('marks both connectors as future when status is DRAFT (start)', () => {
    const wrapper = mountStepper('DRAFT')
    expect(wrapper.get('[data-testid="stepper-connector-0"]').attributes('data-state')).toBe(
      'future',
    )
    expect(wrapper.get('[data-testid="stepper-connector-1"]').attributes('data-state')).toBe(
      'future',
    )
  })
})

describe('QuotationProgressStepper — visual states via data attributes', () => {
  it('exposes a data-state on every step node so CSS can react without class enumeration', () => {
    const wrapper = mountStepper('CANCELLED')
    for (let i = 0; i < 3; i++) {
      const step = wrapper.get(`[data-testid="stepper-step-${i}"]`)
      const state = step.attributes('data-state')
      expect(state).toMatch(/^(active|completed|future)$/)
    }
  })

  it('exposes renderer hooks for the node, label and connector so the workspace can theme them', () => {
    const wrapper = mountStepper('SENT')

    for (let i = 0; i < 3; i++) {
      const step = wrapper.get(`[data-testid="stepper-step-${i}"]`)
      expect(step.find('.quotations-stepper-node').exists()).toBe(true)
      expect(step.find('.quotations-stepper-label').exists()).toBe(true)
    }
    expect(wrapper.get('[data-testid="stepper-connector-0"]').classes()).toContain(
      'quotations-stepper-connector',
    )
    expect(wrapper.get('[data-testid="stepper-connector-1"]').classes()).toContain(
      'quotations-stepper-connector',
    )

    // Completed steps show a check; no per-feature gold or Coco classes remain.
    const completed = wrapper.get('[data-testid="stepper-step-0"]')
    expect(completed.attributes('data-state')).toBe('completed')
    expect(completed.find('.quotations-stepper-node svg').exists()).toBe(true)
    expect(wrapper.html()).not.toContain('coco')
    expect(wrapper.html()).not.toContain('quotations-gold')
  })

  it('keeps the stepper reactive — updating the status prop re-evaluates active/completed/future', async () => {
    const wrapper = mountStepper('DRAFT')
    expect(wrapper.get('[data-testid="stepper-step-0"]').attributes('data-state')).toBe('active')

    await wrapper.setProps({ status: 'SENT' })
    expect(wrapper.get('[data-testid="stepper-step-0"]').attributes('data-state')).toBe('completed')
    expect(wrapper.get('[data-testid="stepper-step-1"]').attributes('data-state')).toBe('active')

    await wrapper.setProps({ status: 'CANCELLED' })
    expect(wrapper.get('[data-testid="stepper-step-2"]').attributes('data-state')).toBe('active')
  })
})

// T3 / S5 — CONVERTED_TO_SALE is the terminal, won state (stepperIndexFromStatus returns -1 for
// it): the stepper shows the whole flow done, the last step named «Convertida en venta».
describe('QuotationProgressStepper — converted to sale (T3 / S5)', () => {
  it('marks every step and connector as completed', () => {
    const wrapper = mountStepper('CONVERTED_TO_SALE')
    for (let i = 0; i < 3; i++) {
      expect(wrapper.get(`[data-testid="stepper-step-${i}"]`).attributes('data-state')).toBe('completed')
    }
    for (let i = 0; i < 2; i++) {
      expect(wrapper.get(`[data-testid="stepper-connector-${i}"]`).attributes('data-state')).toBe('completed')
    }
  })

  it('names the final step «Convertida en venta» instead of «Expirada o cancelada»', () => {
    const wrapper = mountStepper('CONVERTED_TO_SALE')
    expect(wrapper.get('[data-testid="stepper-step-2"]').text()).toContain('Convertida en venta')
    expect(wrapper.text()).not.toContain('Expirada o cancelada')
  })

  it('keeps «Expirada o cancelada» for the other statuses', () => {
    expect(mountStepper('CANCELLED').get('[data-testid="stepper-step-2"]').text()).toContain(
      'Expirada o cancelada',
    )
  })
})

// COT-16: a quotation cancelled or expired as a draft was never sent; the
// «Enviada» step must not show a check.
describe('QuotationProgressStepper — never sent (COT-16)', () => {
  it.each<QuotationStatus>(['CANCELLED', 'EXPIRED'])(
    'with sent=false, %s leaves «Enviada» unchecked and says it was not sent',
    (status) => {
      const wrapper = mount(QuotationProgressStepper, { props: { status, sent: false } })
      const sentStep = wrapper.get('[data-testid="stepper-step-1"]')
      expect(sentStep.attributes('data-state')).toBe('skipped')
      expect(sentStep.text()).toContain('No enviada')
      expect(wrapper.get('[data-testid="stepper-step-0"]').attributes('data-state')).toBe('completed')
      expect(wrapper.get('[data-testid="stepper-step-2"]').attributes('data-state')).toBe('active')
    },
  )

  it('keeps «Enviada» completed when the quotation was sent (default)', () => {
    const wrapper = mount(QuotationProgressStepper, { props: { status: 'EXPIRED' } })
    expect(wrapper.get('[data-testid="stepper-step-1"]').attributes('data-state')).toBe('completed')
  })
})

// COT-16 (handoff 58): `sentAt` answers whether and when the quotation was sent.
describe('QuotationProgressStepper — sentAt (COT-16, handoff 58)', () => {
  const SENT_AT = '2026-12-03T17:30:00.000Z'

  it.each<QuotationStatus>(['SENT', 'EXPIRED', 'CONVERTED_TO_SALE'])('%s shows «Enviada» with its date', (status) => {
    const wrapper = mount(QuotationProgressStepper, { props: { status, sentAt: SENT_AT } })
    const sentStep = wrapper.get('[data-testid="stepper-step-1"]')
    expect(sentStep.text()).toContain('Enviada')
    expect(sentStep.get('[data-testid="stepper-sent-date"]').text()).toBe(formatShortDateTime(SENT_AT))
    expect(sentStep.attributes('data-state')).not.toBe('skipped')
  })

  it('a known send time wins over the «never sent» guess', () => {
    const wrapper = mount(QuotationProgressStepper, { props: { status: 'CANCELLED', sent: false, sentAt: SENT_AT } })
    const sentStep = wrapper.get('[data-testid="stepper-step-1"]')
    expect(sentStep.attributes('data-state')).toBe('completed')
    expect(sentStep.text()).not.toContain('No enviada')
  })

  it('a sent quotation without a stored time (before the field existed) shows «—»', () => {
    const wrapper = mount(QuotationProgressStepper, { props: { status: 'SENT', sentAt: null } })
    expect(wrapper.get('[data-testid="stepper-sent-date"]').text()).toBe('—')
  })

  it('a draft shows no send date', () => {
    const wrapper = mount(QuotationProgressStepper, { props: { status: 'DRAFT', sentAt: null } })
    expect(wrapper.find('[data-testid="stepper-sent-date"]').exists()).toBe(false)
  })
})
