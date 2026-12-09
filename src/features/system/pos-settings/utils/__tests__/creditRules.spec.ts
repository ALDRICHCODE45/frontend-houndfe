// customer-credit T1 (handoff 72 §2): parsing and labels of the «Crédito a clientes» fields.
import { describe, expect, it } from 'vitest'
import {
  OVERDUE_POLICY_ITEMS,
  OVER_LIMIT_POLICY_ITEMS,
  formatReminderOffsets,
  parseCreditDaysInput,
  parseReminderOffsetsInput,
} from '../creditRules'

describe('parseCreditDaysInput', () => {
  it('accepts an integer 1–365', () => {
    expect(parseCreditDaysInput('15')).toEqual({ value: 15 })
    expect(parseCreditDaysInput(' 1 ')).toEqual({ value: 1 })
    expect(parseCreditDaysInput('365')).toEqual({ value: 365 })
  })

  it.each(['', '0', '366', '1.5', 'abc', '-3'])('rejects «%s» (the days are required)', (text) => {
    expect(parseCreditDaysInput(text)).toHaveProperty('error')
  })
})

describe('parseReminderOffsetsInput', () => {
  it('reads comma or space separated days, sorted (the server stores them sorted)', () => {
    expect(parseReminderOffsetsInput('7, -3, 0')).toEqual({ value: [-3, 0, 7] })
    expect(parseReminderOffsetsInput('-3 0 7')).toEqual({ value: [-3, 0, 7] })
  })

  it('empty means no reminder at all', () => {
    expect(parseReminderOffsetsInput('  ')).toEqual({ value: [] })
  })

  it.each([
    ['1, 1', 'repeated'],
    ['1, 2, 3, 4, 5, 6', 'more than 5'],
    ['-31', 'below −30'],
    ['91', 'above 90'],
    ['1.5', 'decimal'],
    ['a', 'not a number'],
  ])('rejects «%s» (%s)', (text) => {
    expect(parseReminderOffsetsInput(text)).toHaveProperty('error')
  })

  it('formats the saved list back for the field', () => {
    expect(formatReminderOffsets([-3, 0, 7])).toBe('-3, 0, 7')
    expect(formatReminderOffsets([])).toBe('')
  })
})

describe('policy choices', () => {
  it('uses the suggested labels of the handoff', () => {
    expect(OVER_LIMIT_POLICY_ITEMS.map((item) => [item.value, item.label])).toEqual([
      ['ALLOW', 'Permitir'],
      ['WARN', 'Avisar'],
      ['ALLOW_WITH_PIN', 'Pedir PIN de gerente'],
      ['BLOCK', 'Bloquear'],
    ])
    expect(OVERDUE_POLICY_ITEMS.map((item) => [item.value, item.label])).toEqual([
      ['OFF', 'No revisar'],
      ['WARN', 'Avisar'],
      ['ALLOW_WITH_PIN', 'Pedir PIN'],
      ['BLOCK', 'Bloquear'],
    ])
  })
})
