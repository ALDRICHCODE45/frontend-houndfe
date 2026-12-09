/**
 * ProductVariantsTable with axes (handoff 68): one column per axis, one required value
 * per cell, and the composed name read-only.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import ProductVariantsTable, { type ProductVariantRow } from '../ProductVariantsTable.vue'

const row: ProductVariantRow = {
  id: 'v1',
  label: 'Chico / Azul',
  sku: '',
  barcode: '',
  quantity: 0,
  priceCents: 0,
  deleteName: 'Chico / Azul',
  options: ['Chico', 'Azul'],
}

function mountTable(props: Record<string, unknown> = {}) {
  return mount(ProductVariantsTable, {
    attachTo: document.body,
    props: {
      rows: [row],
      pending: false,
      showStock: false,
      canUpdate: true,
      canDelete: true,
      axes: ['Tamaño', 'Color'],
      ...props,
    },
  })
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('ProductVariantsTable — axes columns', () => {
  it('adds a heading and a cell per axis, in axis order', () => {
    const wrapper = mountTable()
    const headings = wrapper.findAll('thead th').map((th) => th.text())
    expect(headings).toEqual(expect.arrayContaining(['Tamaño', 'Color']))
    expect(headings.indexOf('Tamaño')).toBeLessThan(headings.indexOf('Color'))
    expect(wrapper.findAll('[data-area="axis"]').map((cell) => cell.text())).toEqual(['Chico', 'Azul'])
  })

  it('says the name is composed from the values', () => {
    const wrapper = mountTable()
    expect(wrapper.get('thead').text()).toContain('Se arma con los valores')
    expect(wrapper.get('[data-area="name"]').text()).toContain('Chico / Azul')
  })

  // UX audit 5.5: an empty value is pending (neutral, with a hint) until a create attempt; only then red.
  it('a pending row edits each value in its cell; an empty one is required but not red before an attempt', async () => {
    const wrapper = mountTable({ pending: true, rows: [{ ...row, options: ['Chico', ''] }] })
    const color = wrapper.get('input[aria-label="Color de Chico / Azul"]')
    expect(color.attributes('aria-invalid')).toBeUndefined()
    expect(color.attributes('aria-required')).toBe('true')
    expect(wrapper.get('[data-testid="variant-axis-pending-hint"]').text()).toBe('Escribe el Color de cada variante.')
    await color.setValue('Rojo')
    expect(wrapper.emitted('update-option')).toEqual([['v1', 1, 'Rojo']])
  })

  it('after a create attempt an empty value is marked invalid', () => {
    const wrapper = mountTable({ pending: true, showAxisErrors: true, rows: [{ ...row, options: ['Chico', ''] }] })
    expect(wrapper.get('input[aria-label="Color de Chico / Azul"]').attributes('aria-invalid')).toBe('true')
  })

  // Recheck N13: after the attempt the explanation stays with the table, in the danger tone, not only a toast.
  it('after a create attempt the hint stays, in the danger tone, as an alert', () => {
    const wrapper = mountTable({ pending: true, showAxisErrors: true, rows: [{ ...row, options: ['Chico', ''] }] })
    const hint = wrapper.get('[data-testid="variant-axis-pending-hint"]')
    expect(hint.text()).toBe('Escribe el Color de cada variante.')
    expect(hint.attributes('data-tone')).toBe('danger')
    expect(hint.attributes('role')).toBe('alert')
  })

  it('without axes the table keeps its legacy columns', () => {
    const wrapper = mountTable({ axes: undefined, rows: [{ ...row, options: undefined, label: 'Tamaño: Grande' }] })
    expect(wrapper.findAll('[data-area="axis"]')).toHaveLength(0)
    expect(wrapper.get('thead').text()).not.toContain('Se arma con los valores')
  })
})
