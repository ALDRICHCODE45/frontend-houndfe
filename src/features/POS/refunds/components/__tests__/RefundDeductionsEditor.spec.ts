import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import type { RefundDeductionEntry } from '@/features/POS/sales/interfaces/pending-refund.types'
import { toEditableDeductions, type EditableDeduction } from '../../utils/deductions'
import RefundDeductionsEditor from '../RefundDeductionsEditor.vue'

const SHIPPING: RefundDeductionEntry = {
  kind: 'SHIPPING',
  amountCents: 9900,
  percent: null,
  reason: 'Política de la sucursal',
  byUser: null,
  at: '2026-12-10T18:02:11.000Z',
}
const PERCENT: RefundDeductionEntry = {
  kind: 'PERCENT',
  amountCents: 4490,
  percent: 5,
  reason: 'Bolsa abierta',
  byUser: { id: 'u1', name: 'Laura' },
  at: '2026-12-11T09:10:00.000Z',
}

function mountEditor(editable: boolean, deductions = toEditableDeductions([SHIPPING, PERCENT])) {
  return mount(RefundDeductionsEditor, { props: { gross: 89800, deductions, editable } })
}

function lastList(wrapper: ReturnType<typeof mountEditor>): EditableDeduction[] {
  const events = wrapper.emitted('update:deductions')!
  return events[events.length - 1]![0] as EditableDeduction[]
}

describe('RefundDeductionsEditor', () => {
  it('shows each deduction with its reason, who and when, and the net', () => {
    const wrapper = mountEditor(false)
    const rows = wrapper.findAll('[data-testid="deduction-row"]')
    expect(rows).toHaveLength(2)
    expect(rows[0]!.text()).toContain('Envío pagado')
    expect(rows[0]!.text()).toContain('$99.00')
    expect(rows[0]!.text()).toContain('Política de la sucursal')
    expect(rows[0]!.text()).toContain('Automática')
    expect(rows[1]!.text()).toContain('5 %')
    expect(rows[1]!.text()).toContain('Laura')
    expect(wrapper.get('[data-testid="deductions-net"]').text()).toContain('$754.10')
  })

  it('read only: no inputs, no remove and no add', () => {
    const wrapper = mountEditor(false)
    expect(wrapper.find('input').exists()).toBe(false)
    expect(wrapper.find('[data-testid="deduction-remove"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="deduction-add"]').exists()).toBe(false)
  })

  it('editable: removing one emits the list without it', async () => {
    const wrapper = mountEditor(true)
    await wrapper.findAll('[data-testid="deduction-remove"]')[0]!.trigger('click')
    expect(lastList(wrapper).map((item) => item.kind)).toEqual(['PERCENT'])
  })

  it('editable: a changed percent asks for its reason', async () => {
    const wrapper = mountEditor(true)
    await wrapper.get('[data-testid="deduction-percent"]').setValue('10')
    await wrapper.get('[data-testid="deduction-percent"]').trigger('change')
    const list = lastList(wrapper)
    expect(list[1]!.percent).toBe(10)
    await wrapper.setProps({ deductions: list })
    expect(wrapper.findAll('[data-testid="deduction-reason"]')).toHaveLength(1)
    expect(wrapper.get('[data-testid="deductions-net"]').text()).toContain('$709.20')
  })

  it('editable: «Agregar ajuste manual» adds a MANUAL deduction, up to five', async () => {
    const wrapper = mountEditor(true)
    await wrapper.get('[data-testid="deduction-add"]').trigger('click')
    const list = lastList(wrapper)
    expect(list[list.length - 1]).toMatchObject({ kind: 'MANUAL', amountCents: 0, original: null })

    let five = toEditableDeductions([SHIPPING, PERCENT, SHIPPING, PERCENT, SHIPPING])
    five = five.map((item, index) => ({ ...item, key: `k${index}` }))
    const full = mountEditor(true, five)
    expect(full.find('[data-testid="deduction-add"]').exists()).toBe(false)
  })

  it('editable: typing a manual amount emits it in cents', async () => {
    const wrapper = mountEditor(true, toEditableDeductions([]))
    await wrapper.get('[data-testid="deduction-add"]').trigger('click')
    await wrapper.setProps({ deductions: lastList(wrapper) })
    await wrapper.get('[data-testid="deduction-amount"]').setValue('20.50')
    await wrapper.get('[data-testid="deduction-amount"]').trigger('change')
    expect(lastList(wrapper)[0]!.amountCents).toBe(2050)
  })
})
