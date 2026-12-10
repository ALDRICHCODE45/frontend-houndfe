import { describe, expect, it } from 'vitest'
import type { RefundDeductionEntry } from '@/features/POS/sales/interfaces/pending-refund.types'
import {
  addManualDeduction,
  buildDeductionsPatch,
  deductionAmountCents,
  hasDeductionChanges,
  percentAmountCents,
  toEditableDeductions,
  validateDeductions,
} from '../deductions'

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
  reason: 'Política',
  byUser: null,
  at: '2026-12-10T18:02:11.000Z',
}

const GROSS = 89800

describe('percentAmountCents (half up to the cent, §2)', () => {
  it('rounds half up', () => {
    expect(percentAmountCents(89800, 5)).toBe(4490)
    expect(percentAmountCents(1001, 2.5)).toBe(25) // 25.025 → 25
    expect(percentAmountCents(1002, 2.5)).toBe(25) // 25.05 → 25 (half of a cent rounds up only at .5 cent)
    expect(percentAmountCents(101, 50)).toBe(51) // 50.5 → 51
  })
})

describe('editable deductions', () => {
  it('starts unchanged and needs no PATCH', () => {
    const items = toEditableDeductions([SHIPPING])
    expect(hasDeductionChanges(items)).toBe(false)
    expect(deductionAmountCents(items[0]!, GROSS)).toBe(9900)
  })

  it('a changed percent, a removed one and an added manual are changes', () => {
    const changed = toEditableDeductions([PERCENT])
    changed[0]!.percent = 10
    expect(hasDeductionChanges(changed)).toBe(true)
    expect(deductionAmountCents(changed[0]!, GROSS)).toBe(8980)

    expect(hasDeductionChanges(toEditableDeductions([SHIPPING]).slice(1), [SHIPPING])).toBe(true)
    expect(hasDeductionChanges(addManualDeduction(toEditableDeductions([])))).toBe(true)
  })
})

describe('validateDeductions', () => {
  const context = { grossCents: GROSS, settledCents: 40000 }

  it('asks for the general reason and a reason per changed or added item (Log L2)', () => {
    const items = addManualDeduction(toEditableDeductions([SHIPPING]))
    items[1]!.amountCents = 2000
    const errors = validateDeductions(items, { ...context, reason: ' ', original: [SHIPPING] })
    expect(errors.reason).toBe('Escribe el motivo del cambio.')
    expect(errors.items[1]?.reason).toBe('Escribe el motivo de esta deducción.')
    expect(errors.items[0]?.reason).toBeUndefined()
  })

  it('refuses a manual of $0, a percent outside 0.01–100 and more than five', () => {
    const items = addManualDeduction(toEditableDeductions([PERCENT]))
    items[0]!.percent = 0
    items[1]!.amountCents = 0
    const errors = validateDeductions(items, { ...context, reason: 'x', original: [PERCENT] })
    expect(errors.items[0]?.amount).toBe('El porcentaje va de 0.01 a 100.')
    expect(errors.items[1]?.amount).toBe('El monto debe ser mayor que $0.00.')

    let many = toEditableDeductions([])
    for (let i = 0; i < 6; i += 1) many = addManualDeduction(many)
    expect(validateDeductions(many, { ...context, reason: 'x', original: [] }).form).toBe(
      'Puedes registrar hasta 5 deducciones.',
    )
  })

  it('refuses a total above the gross and a net below what was already returned', () => {
    const above = addManualDeduction(toEditableDeductions([]))
    above[0]!.amountCents = 90000
    above[0]!.reason = 'x'
    expect(validateDeductions(above, { ...context, reason: 'x', original: [] }).form).toBe(
      'Las deducciones no pueden sumar más que lo pagado ($898.00).',
    )

    const below = addManualDeduction(toEditableDeductions([]))
    below[0]!.amountCents = 60000
    below[0]!.reason = 'x'
    expect(validateDeductions(below, { ...context, reason: 'x', original: [] }).form).toBe(
      'Ya se devolvieron $400.00; las deducciones no pueden dejar menos que eso.',
    )
  })
})

describe('buildDeductionsPatch (§5.4)', () => {
  it('replaces the whole list with expectedVersion; reasons only on changed or added items', () => {
    const items = addManualDeduction(toEditableDeductions([SHIPPING, PERCENT]))
    items[1]!.percent = 3
    items[1]!.reason = ' Se acordó 3 % '
    items[2]!.amountCents = 2000
    items[2]!.note = ' Bolsa abierta '
    items[2]!.reason = 'Bolsa de regalo abierta'

    expect(buildDeductionsPatch(items, { expectedVersion: 3, reason: ' Acuerdo con el cliente ' })).toEqual({
      expectedVersion: 3,
      reason: 'Acuerdo con el cliente',
      deductions: [
        { kind: 'SHIPPING' },
        { kind: 'PERCENT', percent: 3, reason: 'Se acordó 3 %' },
        { kind: 'MANUAL', amountCents: 2000, note: 'Bolsa abierta', reason: 'Bolsa de regalo abierta' },
      ],
    })
  })

  it('an empty list removes every deduction', () => {
    expect(buildDeductionsPatch([], { expectedVersion: 7, reason: 'Sin cargos' })).toEqual({
      expectedVersion: 7,
      reason: 'Sin cargos',
      deductions: [],
    })
  })
})
