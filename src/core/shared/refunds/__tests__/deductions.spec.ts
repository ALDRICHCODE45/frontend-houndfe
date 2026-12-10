/**
 * Pure rules of the one deductions editor (moved from refunds `utils/deductions.spec` and the chatbot
 * `cancellation/deductions`): half-up percent, the reconciled validation and the two wire bodies.
 */
import { describe, expect, it } from 'vitest'
import {
  evaluateRows,
  newManualRow,
  percentAmountCents,
  rowsFrom,
  toCancellationDeductions,
  toRefundPatchDeductions,
  type Deduction,
  type DeductionsEditResult,
} from '../deductions'

const SHIPPING: Deduction = { kind: 'SHIPPING', amountCents: 9900, percent: null }
const PERCENT: Deduction = { kind: 'PERCENT', amountCents: 4490, percent: 5 }
const GROSS = 89800

describe('percentAmountCents (half up to the cent, §2)', () => {
  it('rounds half up', () => {
    expect(percentAmountCents(89800, 500)).toBe(4490)
    expect(percentAmountCents(1001, 250)).toBe(25) // 25.025 → 25
    expect(percentAmountCents(1002, 250)).toBe(25) // 25.05 → 25
    expect(percentAmountCents(101, 5000)).toBe(51) // 50.5 → 51
  })
})

describe('evaluateRows', () => {
  it('starts unchanged and valid', () => {
    const { result } = evaluateRows(GROSS, rowsFrom([SHIPPING, PERCENT]))
    expect(result).toMatchObject({ changed: false, valid: true, totalCents: 14390, netCents: 75410, removed: [] })
  })

  it('refuses a manual of $0, a percent outside 0.01–100 and more than five', () => {
    const rows = [...rowsFrom([PERCENT]), newManualRow()]
    rows[0]!.percentText = '0'
    rows[1]!.amountText = '0'
    const { rowErrors } = evaluateRows(GROSS, rows)
    expect(rowErrors[rows[0]!.key]?.percent).toBe('Escribe un porcentaje entre 0.01 y 100.')
    expect(rowErrors[rows[1]!.key]?.amount).toBeDefined()

    const many = Array.from({ length: 6 }, () => {
      const row = newManualRow()
      row.amountText = '1'
      row.reason = 'x'
      return row
    })
    expect(evaluateRows(GROSS, many).totalError).toBe('Puedes registrar hasta 5 deducciones.')
  })

  it('an edited percent previews its amount; an untouched one keeps the server amount', () => {
    const rows = rowsFrom([{ kind: 'PERCENT', amountCents: 4491, percent: 5 }])
    expect(evaluateRows(GROSS, rows).result.deductions[0]!.amountCents).toBe(4491)
    rows[0]!.percentText = '10'
    rows[0]!.reason = 'Acuerdo'
    expect(evaluateRows(GROSS, rows).result.deductions[0]).toEqual({ kind: 'PERCENT', amountCents: 8980, percent: 10, reason: 'Acuerdo' })
  })
})

function edited(overrides: Partial<DeductionsEditResult>): DeductionsEditResult {
  return { deductions: [], removed: [], changed: true, removedCount: 0, valid: true, totalCents: 0, netCents: GROSS, ...overrides }
}

describe('toCancellationDeductions (§3.2 / §4.2)', () => {
  it('sends kind and amount, percent only on PERCENT, reasons only on changed or added items', () => {
    expect(
      toCancellationDeductions(
        edited({
          deductions: [
            { kind: 'SHIPPING', amountCents: 5000, percent: null, reason: 'Se acordó la mitad' },
            { kind: 'PERCENT', amountCents: 4490, percent: 5 },
            { kind: 'MANUAL', amountCents: 2000, percent: null, reason: 'Bolsa abierta' },
          ],
        }),
      ),
    ).toEqual({
      deductions: [
        { kind: 'SHIPPING', amountCents: 5000, reason: 'Se acordó la mitad' },
        { kind: 'PERCENT', amountCents: 4490, percent: 5 },
        { kind: 'MANUAL', amountCents: 2000, reason: 'Bolsa abierta' },
      ],
    })
  })

  it('adds removedDeductions only when an expected one was removed (L3)', () => {
    expect(
      toCancellationDeductions(edited({ removed: [{ kind: 'SHIPPING', reason: 'Sin envío' }], removedCount: 1 })),
    ).toEqual({ deductions: [], removedDeductions: [{ kind: 'SHIPPING', reason: 'Sin envío' }] })
  })
})

describe('toRefundPatchDeductions (§5.4)', () => {
  it('SHIPPING without amount, PERCENT with percent, MANUAL with amount and note', () => {
    expect(
      toRefundPatchDeductions(
        edited({
          deductions: [
            { kind: 'SHIPPING', amountCents: 9900, percent: null },
            { kind: 'PERCENT', amountCents: 2694, percent: 3, reason: 'Se acordó 3 %' },
            { kind: 'MANUAL', amountCents: 2000, percent: null, note: 'Bolsa abierta', reason: 'Bolsa de regalo abierta' },
          ],
          removed: [{ kind: 'PERCENT', reason: 'Quitado' }],
        }),
      ),
    ).toEqual({
      deductions: [
        { kind: 'SHIPPING' },
        { kind: 'PERCENT', percent: 3, reason: 'Se acordó 3 %' },
        { kind: 'MANUAL', amountCents: 2000, note: 'Bolsa abierta', reason: 'Bolsa de regalo abierta' },
      ],
      removedDeductions: [{ kind: 'PERCENT', reason: 'Quitado' }],
    })
  })
})
