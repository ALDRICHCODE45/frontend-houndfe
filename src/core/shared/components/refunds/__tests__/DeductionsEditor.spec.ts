/**
 * DeductionsEditor — the one refund deductions editor (handoff 74 L2/L3), moved here from the chatbot
 * (`DeductionsEditor.spec`) and the refunds screen (`RefundDeductionsEditor.spec`): expected deductions
 * preloaded, read-only without permission, editable with a reason per changed, added or removed item,
 * and a net that can never go below 0 nor below what was already returned. Mounted through its public
 * props and its `change` event only.
 */
import { describe, expect, it } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import DeductionsEditor from '../DeductionsEditor.vue'
import type { Deduction, DeductionsEditResult } from '@/core/shared/refunds/deductions'

const SHIPPING: Deduction = { kind: 'SHIPPING', amountCents: 9900, percent: null }
const PERCENT: Deduction = { kind: 'PERCENT', amountCents: 8980, percent: 10 }

/** Applied deductions of a refund (§5.1): reason, who and when. */
const APPLIED_SHIPPING: Deduction = {
  kind: 'SHIPPING',
  amountCents: 9900,
  percent: null,
  reason: 'Política de la sucursal',
  byUser: null,
  at: '2026-12-10T18:02:11.000Z',
}
/** T2 #4: a deduction the branch policy applied has no reason and no user. */
const POLICY_SHIPPING: Deduction = {
  kind: 'SHIPPING',
  amountCents: 9900,
  percent: null,
  reason: null,
  byUser: null,
  at: '2026-12-10T18:02:11.000Z',
}
const APPLIED_MANUAL: Deduction = {
  kind: 'MANUAL',
  amountCents: 2000,
  percent: null,
  reason: 'Bolsa de regalo abierta',
  byUser: { id: 'u1', name: 'Laura' },
  at: '2026-12-11T09:10:00.000Z',
}
const APPLIED_PERCENT: Deduction = {
  kind: 'PERCENT',
  amountCents: 4490,
  percent: 5,
  reason: 'Bolsa abierta',
  byUser: { id: 'u1', name: 'Laura' },
  at: '2026-12-11T09:10:00.000Z',
}

interface Props {
  gross: number
  deductions: Deduction[]
  editable: boolean
  showErrors?: boolean
  settledCents?: number
}

function mountEditor(props: Props) {
  return mount(DeductionsEditor, { props })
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

  it('shows each applied deduction with its reason, who and when (refunds)', () => {
    const wrapper = mountEditor({ gross: 89800, deductions: [APPLIED_SHIPPING, APPLIED_PERCENT], editable: false })
    const rows = wrapper.findAll('[data-testid="deduction-row"]')
    // T2 #4: `byUser: null` is the branch policy; an old «Política de la sucursal» reason is not repeated.
    expect(rows[0]!.text()).toContain('Automática · Según la configuración de la sucursal')
    expect(rows[0]!.text()).not.toContain('Política de la sucursal')
    expect(rows[1]!.text()).toContain('5 %')
    expect(rows[1]!.text()).toContain('Laura')
    expect(byId(wrapper, 'deductions-net').text()).toContain('$754.10')
  })

  // T9 / doc 74 «Diferencias (T2)» #4: policy deductions come with `reason: null`, `byUser: null`.
  it('shows a policy deduction as automatic, per the branch settings; a changed one says who, why and when', () => {
    const wrapper = mountEditor({ gross: 89800, deductions: [POLICY_SHIPPING, APPLIED_PERCENT], editable: false })
    const rows = wrapper.findAll('[data-testid="deduction-row"]')
    expect(rows[0]!.text()).toContain('Automática · Según la configuración de la sucursal')
    expect(rows[1]!.text()).toContain('Bolsa abierta')
    expect(rows[1]!.text()).toContain('Laura')
    expect(rows[1]!.text()).toMatch(/11 dic/)
  })

  it('emits the unchanged list at once, valid', () => {
    const wrapper = mountEditor({ gross: 89800, deductions: [SHIPPING], editable: false })
    expect(last(wrapper)).toEqual({
      deductions: [{ kind: 'SHIPPING', amountCents: 9900, percent: null }],
      removed: [],
      changed: false,
      removedCount: 0,
      valid: true,
      totalCents: 9900,
      netCents: 79900,
    })
  })
})

describe('DeductionsEditor — editable', () => {
  it('changing a manual amount asks for its reason and emits the item with it', async () => {
    const wrapper = mountEditor({ gross: 89800, deductions: [APPLIED_MANUAL], editable: true, showErrors: true })
    expect((byId(wrapper, 'deduction-amount-0').element as HTMLInputElement).value).toBe('20.00')
    expect(wrapper.find('[data-testid="deduction-reason-0"]').exists()).toBe(false)

    await byId(wrapper, 'deduction-amount-0').setValue('50')
    expect(last(wrapper).changed).toBe(true)
    expect(last(wrapper).valid).toBe(false)
    expect(wrapper.text()).toContain('Escribe el motivo del cambio.')

    await byId(wrapper, 'deduction-reason-0').setValue('  Se acordó cobrar más  ')
    expect(last(wrapper)).toEqual({
      deductions: [{ kind: 'MANUAL', amountCents: 5000, percent: null, reason: 'Se acordó cobrar más' }],
      removed: [],
      changed: true,
      removedCount: 0,
      valid: true,
      totalCents: 5000,
      netCents: 84800,
    })
    expect(byId(wrapper, 'deductions-net').text()).toContain('$848.00')
  })

  // T9 / doc 74 «Diferencias (T2)» #2: the server always computes SHIPPING (and PERCENT) amounts.
  it('an expected SHIPPING amount can never be typed, even with the permission: keep it or remove it', () => {
    const wrapper = mountEditor({ gross: 89800, deductions: [SHIPPING], editable: true })
    expect(wrapper.find('[data-testid="deduction-amount-0"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('El monto lo calcula el sistema con el envío cobrado.')
    expect(wrapper.find('[data-testid="deduction-remove-0"]').exists()).toBe(true)
    expect(last(wrapper).changed).toBe(false)
  })

  it('a MANUAL one always has its optional note (≤ 200)', async () => {
    const wrapper = mountEditor({ gross: 89800, deductions: [], editable: true })
    await byId(wrapper, 'deduction-add').trigger('click')
    expect(wrapper.find('[data-testid="deduction-note-0"]').exists()).toBe(true)
  })

  it('a percent deduction edits its percent, previews the amount half up and says the server sets it', async () => {
    const wrapper = mountEditor({ gross: 89800, deductions: [PERCENT], editable: true })
    expect((byId(wrapper, 'deduction-percent-0').element as HTMLInputElement).value).toBe('10')
    expect(wrapper.find('[data-testid="deduction-percent-hint-0"]').exists()).toBe(false)

    await byId(wrapper, 'deduction-percent-0').setValue('5.5')
    await byId(wrapper, 'deduction-reason-0').setValue('Cliente frecuente')
    expect(last(wrapper).deductions).toEqual([
      { kind: 'PERCENT', amountCents: 4939, percent: 5.5, reason: 'Cliente frecuente' },
    ])
    expect(byId(wrapper, 'deduction-percent-hint-0').text()).toContain('El sistema calcula el monto final')
  })

  // Live check (Norte) #2: the row label follows the percent being typed, not the original one.
  it('names an edited percent deduction with the percent typed, and the original while the entry is invalid', async () => {
    const wrapper = mountEditor({ gross: 35000, deductions: [{ kind: 'PERCENT', amountCents: 3500, percent: 10 }], editable: true })
    await byId(wrapper, 'deduction-percent-0').setValue('5')
    const row = wrapper.get('[data-testid="deduction-row"]')
    expect(row.text()).toContain('Cargo por cancelación (5 %)')
    expect(row.text()).toContain('−$17.50')
    expect(row.text()).not.toContain('(10 %)')
    await byId(wrapper, 'deduction-percent-0').setValue('')
    expect(wrapper.get('[data-testid="deduction-row"]').text()).toContain('Cargo por cancelación (10 %)')
  })

  it('removing an expected one asks why, emits it as removed and can be undone', async () => {
    const wrapper = mountEditor({ gross: 89800, deductions: [SHIPPING, PERCENT], editable: true, showErrors: true })
    await byId(wrapper, 'deduction-remove-0').trigger('click')

    let result = last(wrapper)
    expect(result.deductions).toEqual([{ kind: 'PERCENT', amountCents: 8980, percent: 10 }])
    expect(result.changed).toBe(true)
    expect(result.removedCount).toBe(1)
    expect(result.valid).toBe(false)
    expect(result.netCents).toBe(80820)
    expect(wrapper.text()).toContain('Escribe por qué la quitas.')

    await byId(wrapper, 'deduction-removed-reason-0').setValue('  No se cobra el envío ')
    result = last(wrapper)
    expect(result.removed).toEqual([{ kind: 'SHIPPING', reason: 'No se cobra el envío' }])
    expect(result.valid).toBe(true)

    await byId(wrapper, 'deduction-restore-0').trigger('click')
    expect(last(wrapper).changed).toBe(false)
    expect(last(wrapper).removed).toEqual([])
    expect(wrapper.findAll('[data-testid="deduction-row"]')).toHaveLength(2)
  })

  it('removing an added one just drops it (no reason)', async () => {
    const wrapper = mountEditor({ gross: 89800, deductions: [], editable: true })
    await byId(wrapper, 'deduction-add').trigger('click')
    await byId(wrapper, 'deduction-remove-0').trigger('click')
    expect(last(wrapper)).toMatchObject({ deductions: [], removed: [], changed: false, valid: true })
    expect(wrapper.find('[data-testid="deduction-removed"]').exists()).toBe(false)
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
    const wrapper = mountEditor({ gross: 10000, deductions: [], editable: true, showErrors: true })
    await byId(wrapper, 'deduction-add').trigger('click')
    await byId(wrapper, 'deduction-amount-0').setValue('101')
    await byId(wrapper, 'deduction-reason-0').setValue('Error de captura')

    expect(last(wrapper).valid).toBe(false)
    expect(last(wrapper).netCents).toBe(0)
    expect(byId(wrapper, 'deductions-total-error').text()).toBe('Las deducciones no pueden pasar de lo pagado ($100.00).')
    expect(byId(wrapper, 'deductions-net').text()).toContain('$0.00')
  })

  it('the net can never go below what was already returned (refunds)', async () => {
    const wrapper = mountEditor({ gross: 89800, deductions: [], editable: true, showErrors: true, settledCents: 40000 })
    await byId(wrapper, 'deduction-add').trigger('click')
    await byId(wrapper, 'deduction-amount-0').setValue('600')
    await byId(wrapper, 'deduction-reason-0').setValue('x')
    expect(last(wrapper).valid).toBe(false)
    expect(byId(wrapper, 'deductions-total-error').text()).toBe(
      'Ya se devolvieron $400.00; las deducciones no pueden dejar menos que eso.',
    )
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
    const wrapper = mountEditor({ gross: 89800, deductions: [APPLIED_MANUAL], editable: true })
    await byId(wrapper, 'deduction-amount-0').setValue('50')
    await byId(wrapper, 'deduction-amount-0').setValue('20')
    expect(last(wrapper).changed).toBe(false)
    expect(wrapper.find('[data-testid="deduction-reason-0"]').exists()).toBe(false)
  })

  it('with a server-computed shipping (§5.4) the shipping amount cannot be typed', () => {
    const wrapper = mountEditor({ gross: 89800, deductions: [APPLIED_SHIPPING], editable: true })
    expect(wrapper.find('[data-testid="deduction-amount-0"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('El monto lo calcula el sistema con el envío cobrado.')
    expect(wrapper.find('[data-testid="deduction-remove-0"]').exists()).toBe(true)
  })

  // F5: new server deductions never wipe local edits silently.
  it('keeps the local edits when the server deductions change, says so and can load them', async () => {
    const wrapper = mountEditor({ gross: 89800, deductions: [PERCENT], editable: true })
    await byId(wrapper, 'deduction-percent-0').setValue('5')
    await wrapper.setProps({ deductions: [SHIPPING] })

    expect(byId(wrapper, 'deductions-server-changed').text()).toContain(
      'Otra persona cambió las deducciones; revisa antes de guardar',
    )
    expect((byId(wrapper, 'deduction-percent-0').element as HTMLInputElement).value).toBe('5')

    await byId(wrapper, 'deductions-load-server').trigger('click')
    expect(wrapper.find('[data-testid="deductions-server-changed"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Envío pagado')
    expect(last(wrapper).changed).toBe(false)
  })

  it('without local edits, new server deductions just replace the list', async () => {
    const wrapper = mountEditor({ gross: 89800, deductions: [SHIPPING], editable: true })
    await wrapper.setProps({ deductions: [PERCENT] })
    expect(wrapper.find('[data-testid="deductions-server-changed"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Cargo por cancelación (10 %)')
  })

  it('a MANUAL carries its note and a changed note is a change', async () => {
    const wrapper = mountEditor({ gross: 89800, deductions: [], editable: true })
    await byId(wrapper, 'deduction-add').trigger('click')
    await byId(wrapper, 'deduction-amount-0').setValue('20.50')
    await byId(wrapper, 'deduction-note-0').setValue(' Bolsa abierta ')
    await byId(wrapper, 'deduction-reason-0').setValue('Ajuste')
    expect(last(wrapper).deductions).toEqual([
      { kind: 'MANUAL', amountCents: 2050, percent: null, note: 'Bolsa abierta', reason: 'Ajuste' },
    ])
  })
})
