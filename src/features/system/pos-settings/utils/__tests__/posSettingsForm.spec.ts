import { describe, expect, it } from 'vitest'
import { describeThreshold, parseThresholdInput } from '../posSettingsForm'

describe('parseThresholdInput', () => {
  it.each([
    ['', null],
    ['   ', null],
    ['1', 1],
    ['15', 15],
    [' 99 ', 99],
  ])('%j → %s', (text, value) => {
    expect(parseThresholdInput(text)).toEqual({ value })
  })

  it.each(['0', '100', '12.5', '-3', 'abc', '1e1'])('rejects %j', (text) => {
    expect(parseThresholdInput(text)).toEqual({ error: 'Escribe un número entero de 1 a 99, o déjalo vacío.' })
  })
})

describe('describeThreshold', () => {
  it('explains the current rule', () => {
    expect(describeThreshold(null)).toBe('Nunca se pide gerente para precios o descuentos manuales.')
    expect(describeThreshold(15)).toBe('Se pide gerente cuando un precio o descuento manual baja más de 15 %.')
  })
})
