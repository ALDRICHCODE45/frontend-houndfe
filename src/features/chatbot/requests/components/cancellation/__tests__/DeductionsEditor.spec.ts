/**
 * DeductionsEditor — the reusable refund deductions editor (handoff 74 L2): expected deductions
 * preloaded, read-only without permission, editable with a reason per changed or added item, and a
 * net that can never go below 0. Mounted through its public props and its `change` event only.
 */
import { describe, expect, it } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import DeductionsEditor from '../DeductionsEditor.vue'
import type { Deduction, DeductionsEditResult } from '../deductions'

const STUBS = {
  UIcon: { template: '<span />' },
  UButton: {
    props: ['label', 'disabled'],
    emits: ['click'],
    template: '<button type="button" :disabled="disabled" @click="$emit(\'click\')"><slot>{{ label }}</slot></button>',
  },
}

const SHIPPING: Deduction = { kind: 'SHIPPING', amountCents: 9900, percent: null }
const PERCENT: Deduction = { kind: 'PERCENT', amountCents: 8980, percent: 10 }

function mountEditor(props: { gross: number; deductions: Deduction[]; editable: boolean; showErrors?: boolean }) {
  return mount(DeductionsEditor, { props, global: { stubs: STUBS } })
}

const byId = (wrapper: VueWrapper, id: string) => wrapper.get(`[data-testid="${id}"]`)
const last = (wrapper: VueWrapper): DeductionsEditResult => {
  const events = wrapper.emitted('change') ?? []
  return events[events.length - 1]![0] as DeductionsEditResult
}

describe('DeductionsEditor — read-only', () => {
  it('shows the expected deductions, the gross and the net, with no inputs', () => {
    const wrapper = mountEditor({ gross: 89800, deductions: [SHIPPING], editable: false })

    expect(wrapper.findAll('[data-testid="deduction-row"]')).toHaveLength(1)
    expect(wrapper.text()).toContain('Envío pagado')
    expect(wrapper.text()).toContain('−$99.00')
    expect(byId(wrapper, 'deductions-gross').text()).toContain('$898.00')
    expect(byId(wrapper, 'deductions-net').text()).toContain('$799.00')
    expect(wrapper.find('input').exists()).toBe(false)
    expect(wrapper.find('[data-testid="deduction-add"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="deduction-remove-0"]').exists()).toBe(false)
  })

  it('names a percent deduction with its percent and says when there is none', () => {
    const withPercent = mountEditor({ gross: 89800, deductions: [PERCENT], editable: false })
    expect(withPercent.text()).toContain('Cargo por cancelación (10 %)')
    expect(withPercent.text()).toContain('−$89.80')

    const none = mountEditor({ gross: 89800, deductions: [], editable: false })
    expect(byId(none, 'deductions-empty').text()).toBe('Sin deducciones.')
    expect(byId(none, 'deductions-net').text()).toContain('$898.00')
  })

  it('emits the unchanged list at once, valid', () => {
    const wrapper = mountEditor({ gross: 89800, deductions: [SHIPPING], editable: false })
    expect(last(wrapper)).toEqual({
      deductions: [{ kind: 'SHIPPING', amountCents: 9900, percent: null }],
      changed: false,
      removedCount: 0,
      valid: true,
      totalCents: 9900,
      netCents: 79900,
    })
  })
})

describe('DeductionsEditor — editable', () => {
  it('changing an amount asks for its reason and emits the item with it', async () => {
    const wrapper = mountEditor({ gross: 89800, deductions: [SHIPPING], editable: true, showErrors: true })
    expect((byId(wrapper, 'deduction-amount-0').element as HTMLInputElement).value).toBe('99.00')
    expect(wrapper.find('[data-testid="deduction-reason-0"]').exists()).toBe(false)

    await byId(wrapper, 'deduction-amount-0').setValue('50')
    expect(last(wrapper).changed).toBe(true)
    expect(last(wrapper).valid).toBe(false)
    expect(wrapper.text()).toContain('Escribe el motivo del cambio.')

    await byId(wrapper, 'deduction-reason-0').setValue('  Se acordó cobrar la mitad  ')
    expect(last(wrapper)).toEqual({
      deductions: [{ kind: 'SHIPPING', amountCents: 5000, percent: null, reason: 'Se acordó cobrar la mitad' }],
      changed: true,
      removedCount: 0,
      valid: true,
      totalCents: 5000,
      netCents: 84800,
    })
    expect(byId(wrapper, 'deductions-net').text()).toContain('$848.00')
  })

  it('a percent deduction edits its percent and recomputes the amount (half up)', async () => {
    const wrapper = mountEditor({ gross: 89800, deductions: [PERCENT], editable: true })
    expect((byId(wrapper, 'deduction-percent-0').element as HTMLInputElement).value).toBe('10')

    await byId(wrapper, 'deduction-percent-0').setValue('5.5')
    await byId(wrapper, 'deduction-reason-0').setValue('Cliente frecuente')
    expect(last(wrapper).deductions).toEqual([
      { kind: 'PERCENT', amountCents: 4939, percent: 5.5, reason: 'Cliente frecuente' },
    ])
  })

  it('removing one leaves the rest, counts the removal and needs no item reason', async () => {
    const wrapper = mountEditor({ gross: 89800, deductions: [SHIPPING, PERCENT], editable: true })
    await byId(wrapper, 'deduction-remove-0').trigger('click')

    const result = last(wrapper)
    expect(result.deductions).toEqual([{ kind: 'PERCENT', amountCents: 8980, percent: 10 }])
    expect(result.changed).toBe(true)
    expect(result.removedCount).toBe(1)
    expect(result.valid).toBe(true)
    expect(result.netCents).toBe(80820)
  })

  it('adds a MANUAL one that needs an amount and a reason', async () => {
    const wrapper = mountEditor({ gross: 89800, deductions: [], editable: true, showErrors: true })
    await byId(wrapper, 'deduction-add').trigger('click')
    expect(last(wrapper).valid).toBe(false)
    expect(wrapper.text()).toContain('Escribe el monto.')
    expect(wrapper.text()).toContain('Escribe el motivo del ajuste.')

    await byId(wrapper, 'deduction-amount-0').setValue('20')
    await byId(wrapper, 'deduction-reason-0').setValue('Bolsa de regalo abierta')
    expect(last(wrapper)).toMatchObject({
      deductions: [{ kind: 'MANUAL', amountCents: 2000, percent: null, reason: 'Bolsa de regalo abierta' }],
      changed: true,
      valid: true,
      netCents: 87800,
    })
  })

  it('the net can never go below 0: deductions above the paid amount are invalid', async () => {
    const wrapper = mountEditor({ gross: 10000, deductions: [SHIPPING], editable: true, showErrors: true })
    await byId(wrapper, 'deduction-amount-0').setValue('101')
    await byId(wrapper, 'deduction-reason-0').setValue('Error de captura')

    expect(last(wrapper).valid).toBe(false)
    expect(last(wrapper).netCents).toBe(0)
    expect(byId(wrapper, 'deductions-total-error').text()).toBe('Las deducciones no pueden pasar de lo pagado ($100.00).')
    expect(byId(wrapper, 'deductions-net').text()).toContain('$0.00')
  })

  it('stops adding at five and can go back to the expected ones', async () => {
    const wrapper = mountEditor({ gross: 89800, deductions: [SHIPPING], editable: true })
    for (let i = 0; i < 4; i += 1) await byId(wrapper, 'deduction-add').trigger('click')
    expect((byId(wrapper, 'deduction-add').element as HTMLButtonElement).disabled).toBe(true)

    await byId(wrapper, 'deduction-reset').trigger('click')
    expect(wrapper.findAll('[data-testid="deduction-row"]')).toHaveLength(1)
    expect(last(wrapper).changed).toBe(false)
    expect(wrapper.find('[data-testid="deduction-reset"]').exists()).toBe(false)
  })

  it('typing the original amount back is not a change', async () => {
    const wrapper = mountEditor({ gross: 89800, deductions: [SHIPPING], editable: true })
    await byId(wrapper, 'deduction-amount-0').setValue('50')
    await byId(wrapper, 'deduction-amount-0').setValue('99')
    expect(last(wrapper).changed).toBe(false)
    expect(wrapper.find('[data-testid="deduction-reason-0"]').exists()).toBe(false)
  })
})
