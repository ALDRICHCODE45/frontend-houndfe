import { describe, expect, it } from 'vitest'
import {
  buildVariantAxisModel,
  isAxisValueAvailable,
  variantForAxisChoice,
} from '../variant-axes'

const v = (id: string, ...pairs: Array<[string, string]>) => ({
  id,
  options: pairs.map(([axis, value]) => ({ axis, value })),
})

describe('buildVariantAxisModel', () => {
  it('orders axes by position and values by first appearance, sizes from the smallest up', () => {
    const model = buildVariantAxisModel(
      [
        { name: 'Color', position: 1 },
        { name: 'Tamaño', position: 0 },
      ],
      [
        v('a', ['Tamaño', 'Grande'], ['Color', 'Rojo']),
        v('b', ['Color', 'Azul'], ['Tamaño', 'Chico']),
      ],
    )!
    expect(model.axes.map((axis) => axis.name)).toEqual(['Tamaño', 'Color'])
    expect(model.axes[0]!.values.map((value) => value.label)).toEqual(['Chico', 'Grande'])
    expect(model.axes[1]!.values.map((value) => value.label)).toEqual(['Rojo', 'Azul'])
    expect(model.keysByVariant.get('b')).toEqual(['chico', 'azul'])
  })

  it('compares axis names and values without case or accents, keeping the first text', () => {
    const model = buildVariantAxisModel(
      [{ name: 'Tamaño', position: 0 }],
      [v('a', ['tamano', 'Chico']), v('b', ['TAMAÑO', 'Grande'])],
    )!
    expect(model.axes[0]!.values.map((value) => value.label)).toEqual(['Chico', 'Grande'])
    const shared = buildVariantAxisModel(
      [
        { name: 'Tamaño', position: 0 },
        { name: 'Color', position: 1 },
      ],
      [v('a', ['Tamaño', 'Chico'], ['Color', 'Azul']), v('b', ['Tamaño', 'chico'], ['Color', 'Rojo'])],
    )!
    expect(shared.axes[0]!.values).toEqual([{ key: 'chico', label: 'Chico' }])
  })

  it.each([
    ['no axes', [], [v('a')]],
    ['absent axes', undefined, [v('a')]],
    ['a variant without the value of an axis', [{ name: 'Color', position: 0 }], [v('a')]],
    [
      'a repeated combination',
      [{ name: 'Color', position: 0 }],
      [v('a', ['Color', 'Azul']), v('b', ['Color', 'azul'])],
    ],
    [
      'repeated axis names',
      [
        { name: 'Color', position: 0 },
        { name: 'cólor', position: 1 },
      ],
      [v('a', ['Color', 'Azul'])],
    ],
  ])('keeps the list by name with %s', (_, axes, variants) => {
    expect(buildVariantAxisModel(axes, variants)).toBeNull()
  })
})

describe('axis choices', () => {
  const axes = [
    { name: 'Tamaño', position: 0 },
    { name: 'Color', position: 1 },
    { name: 'Material', position: 2 },
  ]
  const model = buildVariantAxisModel(axes, [
    v('cap', ['Tamaño', 'Chico'], ['Color', 'Azul'], ['Material', 'Piel']),
    v('can', ['Tamaño', 'Chico'], ['Color', 'Azul'], ['Material', 'Nylon']),
    v('crn', ['Tamaño', 'Chico'], ['Color', 'Rojo'], ['Material', 'Nylon']),
    v('gap', ['Tamaño', 'Grande'], ['Color', 'Azul'], ['Material', 'Piel']),
    v('gan', ['Tamaño', 'Grande'], ['Color', 'Azul'], ['Material', 'Nylon']),
  ])!

  it('disables a value only by the axes before it', () => {
    const selection = ['grande', 'azul', 'nylon']
    expect(isAxisValueAvailable(model, selection, 0, 'chico')).toBe(true)
    expect(isAxisValueAvailable(model, selection, 1, 'rojo')).toBe(false)
    expect(isAxisValueAvailable(model, ['chico', 'rojo', 'nylon'], 2, 'piel')).toBe(false)
    expect(isAxisValueAvailable(model, ['chico', 'azul', 'nylon'], 2, 'piel')).toBe(true)
  })

  it('keeps the exact combination, otherwise the most following values, preferring stock', () => {
    expect(variantForAxisChoice(model, ['chico', 'azul', 'nylon'], 0, 'grande')).toBe('gan')
    expect(variantForAxisChoice(model, ['chico', 'rojo', 'nylon'], 0, 'grande')).toBe('gap')
    expect(
      variantForAxisChoice(model, ['chico', 'rojo', 'nylon'], 0, 'grande', (id) => id !== 'gap'),
    ).toBe('gan')
    expect(variantForAxisChoice(model, ['chico', 'azul', 'piel'], 1, 'rojo')).toBe('crn')
    expect(variantForAxisChoice(model, ['grande', 'azul', 'piel'], 1, 'rojo')).toBeNull()
  })
})
