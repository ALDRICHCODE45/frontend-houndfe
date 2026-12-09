import { describe, expect, it } from 'vitest'
import {
  AXIS_DUPLICATE_MESSAGE,
  COMBINATION_DUPLICATE_MESSAGE,
  PRODUCT_AXIS_SUGGESTIONS,
  axisNameError,
  composeVariantName,
  hasDuplicateCombination,
  isDuplicateCombination,
  normalizeVariantText,
  unusedSuggestions,
  variantAxisErrorMessage,
  variantDisplayName,
  variantValuesFor,
} from '../variantAxes'

const apiError = (status: number, error: string, message = 'server text') => ({
  response: { status, data: { statusCode: status, error, message, timestamp: '2026-12-08T00:00:00.000Z' } },
})

describe('variantAxes — the backend comparison rule (case and accents ignored)', () => {
  it('normalizes «Color», «color» and «Cólor» to the same key', () => {
    expect(normalizeVariantText(' Cólor ')).toBe(normalizeVariantText('color'))
    expect(normalizeVariantText('COLOR')).toBe('color')
  })

  it('collapses repeated internal spaces like the backend axisTextKey («Chico  Azul» = «chico azul»)', () => {
    expect(normalizeVariantText('Chico   Azul')).toBe(normalizeVariantText('chico azul'))
    expect(axisNameError('Color  base', ['color base'])).toBe(AXIS_DUPLICATE_MESSAGE)
    expect(isDuplicateCombination(['Talla  Chica', 'Azul'], [['talla chica', 'azul']])).toBe(true)
    expect(hasDuplicateCombination([['Chico  Azul'], ['chico azul']])).toBe(true)
  })

  it('rejects an axis name already in the product, ignoring case and accents', () => {
    expect(axisNameError('cólor', ['Tamaño', 'Color'])).toBe(AXIS_DUPLICATE_MESSAGE)
    expect(axisNameError('TAMANO', ['Tamaño'])).toBe(AXIS_DUPLICATE_MESSAGE)
    expect(axisNameError('Sabor', ['Tamaño', 'Color'])).toBeNull()
  })

  it('asks for a name and caps it at 50 characters', () => {
    expect(axisNameError('   ', [])).toBe('Escribe el nombre del eje')
    expect(axisNameError('x'.repeat(51), [])).toBe('Máximo 50 caracteres')
    expect(axisNameError('x'.repeat(50), [])).toBeNull()
  })

  it('composes the name with « / » in axis order', () => {
    expect(composeVariantName([' Chico ', 'Azul'])).toBe('Chico / Azul')
  })

  it('finds a repeated combination ignoring case and accents, but allows a repeated value in one axis', () => {
    expect(hasDuplicateCombination([['Chico', 'Azul'], ['chico', 'azul']])).toBe(true)
    expect(hasDuplicateCombination([['Chico', 'Azul'], ['Chico', 'Rojo']])).toBe(false)
    expect(isDuplicateCombination(['Grande', 'Rójo'], [['grande', 'rojo']])).toBe(true)
    expect(isDuplicateCombination(['Grande', 'Verde'], [['grande', 'rojo']])).toBe(false)
  })
})

describe('variantAxes — suggestions are only suggestions', () => {
  it('offers the four product axes, minus the ones already used', () => {
    expect([...PRODUCT_AXIS_SUGGESTIONS]).toEqual(['Tamaño', 'Color', 'Material', 'Estilo'])
    expect(unusedSuggestions(PRODUCT_AXIS_SUGGESTIONS, ['color', 'Sabor'])).toEqual(['Tamaño', 'Material', 'Estilo'])
  })
})

describe('variantAxes — error copy (handoff 68)', () => {
  it('maps the three codes to the suggested copy', () => {
    expect(variantAxisErrorMessage(apiError(409, 'VARIANT_COMBINATION_DUPLICATE'))).toBe(COMBINATION_DUPLICATE_MESSAGE)
    expect(variantAxisErrorMessage(apiError(400, 'PRODUCT_AXIS_DUPLICATE'))).toBe('Ese eje ya existe en el producto')
    expect(variantAxisErrorMessage(apiError(400, 'VARIANT_AXIS_VALUE_MISSING'), { axisName: 'Color' })).toBe(
      'Falta el valor de Color',
    )
  })

  it('names the axis from the server message when the caller does not know it', () => {
    expect(
      variantAxisErrorMessage(apiError(400, 'VARIANT_AXIS_VALUE_MISSING', 'Falta el valor del eje "Material"')),
    ).toBe('Falta el valor de Material')
    expect(variantAxisErrorMessage(apiError(400, 'VARIANT_AXIS_VALUE_MISSING', 'missing'))).toBe(
      'Falta el valor de un eje',
    )
  })

  it('keeps the backend message for a 409 when asked (removing an axis names the clash)', () => {
    const message = 'La combinación "Chico" quedaría repetida en las variantes "Chico / Azul", "chico / Rojo"'
    expect(
      variantAxisErrorMessage(apiError(409, 'VARIANT_COMBINATION_DUPLICATE', message), { preferServerMessage: true }),
    ).toBe(message)
  })

  it('returns null for codes that are not about axes', () => {
    expect(variantAxisErrorMessage(apiError(400, 'SAT_KEY_NOT_FOUND'))).toBeNull()
    expect(variantAxisErrorMessage(new Error('offline'))).toBeNull()
  })
})

describe('variantAxes — readers prefer options or the composed name (T3)', () => {
  it('shows the composed name for a variant with options', () => {
    expect(
      variantDisplayName({
        name: 'Chico / Azul',
        option: 'Tamaño',
        value: 'Chico',
        options: [{ axis: 'Tamaño', value: 'Chico' }, { axis: 'Color', value: 'Azul' }],
      }),
    ).toBe('Chico / Azul')
  })

  it('keeps «Opción: valor» for a legacy variant and the bare name for a names-only one', () => {
    expect(variantDisplayName({ name: 'Grande', option: 'Tamaño', value: 'Grande' })).toBe('Tamaño: Grande')
    expect(variantDisplayName({ name: '1 kg', option: null, value: null, options: [] })).toBe('1 kg')
  })

  it('reads a value per axis by axis name, ignoring case and accents', () => {
    expect(
      variantValuesFor({ options: [{ axis: 'color', value: 'Azul' }, { axis: 'Tamano', value: 'Chico' }] }, [
        'Tamaño',
        'Color',
        'Material',
      ]),
    ).toEqual(['Chico', 'Azul', ''])
  })
})
