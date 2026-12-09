/**
 * ProductAxesEditor — the product's ordered, free-named axes (handoff 68 S1): the four
 * usual names are suggestions only, names are unique ignoring case and accents, and
 * the owner runs add / rename / reorder / remove.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import ProductAxesEditor from '../ProductAxesEditor.vue'

const axes = [
  { key: 'a1', name: 'Tamaño' },
  { key: 'a2', name: 'Color' },
]

function mountEditor(props: Record<string, unknown> = {}) {
  return mount(ProductAxesEditor, {
    attachTo: document.body,
    props: { axes, suggestions: ['Tamaño', 'Color', 'Material', 'Estilo'], ...props },
  })
}

const button = (wrapper: ReturnType<typeof mountEditor>, label: string) =>
  wrapper.findAll('button').find((item) => item.text() === label || item.attributes('aria-label') === label)

afterEach(() => {
  document.body.innerHTML = ''
})

describe('ProductAxesEditor — names', () => {
  it('lists the axes in order', () => {
    const wrapper = mountEditor()
    expect(wrapper.findAll('[data-testid="axis-row"]').map((row) => row.text())).toEqual([
      expect.stringContaining('Tamaño'),
      expect.stringContaining('Color'),
    ])
  })

  it('suggests only the unused names, and any other name can be typed', async () => {
    const wrapper = mountEditor()
    const chips = wrapper.findAll('[data-testid="axis-suggestions"] button').map((chip) => chip.text())
    expect(chips).toEqual(['Material', 'Estilo'])

    await wrapper.get('input[aria-label="Nombre del eje nuevo"]').setValue('Sabor')
    await button(wrapper, 'Agregar eje')!.trigger('click')
    expect(wrapper.emitted('add')).toEqual([['Sabor']])
  })

  it('a suggestion chip adds that name', async () => {
    const wrapper = mountEditor()
    await button(wrapper, 'Material')!.trigger('click')
    expect(wrapper.emitted('add')).toEqual([['Material']])
  })

  it('blocks a repeated name ignoring case and accents, with the handoff copy', async () => {
    const wrapper = mountEditor()
    await wrapper.get('input[aria-label="Nombre del eje nuevo"]').setValue('cólor')
    await button(wrapper, 'Agregar eje')!.trigger('click')
    expect(wrapper.emitted('add')).toBeUndefined()
    expect(wrapper.get('[data-testid="axis-name-error"]').text()).toBe('Ese eje ya existe en el producto')
  })

  it('shows no limit: twenty-one axes still offer «Agregar eje»', () => {
    const many = Array.from({ length: 21 }, (_, index) => ({ key: `k${index}`, name: `Eje ${index}` }))
    const wrapper = mountEditor({ axes: many })
    expect(button(wrapper, 'Agregar eje')!.attributes('disabled')).toBeUndefined()
  })

  it('renames, rejecting the name of another axis but allowing a case change of itself', async () => {
    const wrapper = mountEditor()
    await button(wrapper, 'Renombrar Tamaño')!.trigger('click')
    const input = wrapper.get('input[aria-label="Nuevo nombre de Tamaño"]')
    await input.setValue('COLOR')
    await button(wrapper, 'Guardar nombre')!.trigger('click')
    expect(wrapper.emitted('rename')).toBeUndefined()
    expect(wrapper.get('[data-testid="axis-name-error"]').text()).toBe('Ese eje ya existe en el producto')

    await input.setValue('TAMAÑO')
    await button(wrapper, 'Guardar nombre')!.trigger('click')
    expect(wrapper.emitted('rename')).toEqual([['a1', 'TAMAÑO']])
  })

  it('removes an axis', async () => {
    const wrapper = mountEditor()
    await button(wrapper, 'Quitar Color')!.trigger('click')
    expect(wrapper.emitted('remove')).toEqual([['a2']])
  })

  it('with a reason to wait, «Agregar eje» and the chips are disabled and the reason is shown', async () => {
    const wrapper = mountEditor({ addDisabledReason: 'Espera a que carguen las variantes para agregar un eje.' })
    expect(button(wrapper, 'Agregar eje')!.attributes('disabled')).toBeDefined()
    expect(button(wrapper, 'Material')!.attributes('disabled')).toBeDefined()
    expect(wrapper.get('[data-testid="axis-add-blocked"]').text()).toBe(
      'Espera a que carguen las variantes para agregar un eje.',
    )
    await wrapper.get('input[aria-label="Nombre del eje nuevo"]').setValue('Sabor')
    await wrapper.get('input[aria-label="Nombre del eje nuevo"]').trigger('keydown.enter')
    expect(wrapper.emitted('add')).toBeUndefined()
  })

  it('locks every action without update rights', () => {
    const wrapper = mountEditor({ disabled: true })
    expect(wrapper.find('input[aria-label="Nombre del eje nuevo"]').exists()).toBe(false)
    expect(button(wrapper, 'Quitar Color')!.attributes('disabled')).toBeDefined()
  })
})

describe('ProductAxesEditor — order', () => {
  it('reorders at once while nothing is saved yet', async () => {
    const wrapper = mountEditor()
    await button(wrapper, 'Subir Color')!.trigger('click')
    expect(wrapper.emitted('reorder')).toEqual([[['a2', 'a1']]])
  })

  // UX audit 5.4 (system «Editor de ejes»): every axis operation is immediate with a confirmation, like
  // adding and removing — no parallel «Guardar orden» bar. The saved order stays on screen until the
  // owner's axes change (a cancelled confirmation leaves nothing moved).
  it('for a saved product, a move asks the owner at once and keeps the saved order on screen', async () => {
    const wrapper = mountEditor({ confirmOrder: true })
    await button(wrapper, 'Bajar Tamaño')!.trigger('click')
    expect(wrapper.emitted('reorder')).toEqual([[['a2', 'a1']]])
    expect(wrapper.findAll('[data-testid="axis-row"]')[0]!.text()).toContain('Tamaño')
    expect(button(wrapper, 'Guardar orden')).toBeUndefined()
    expect(button(wrapper, 'Deshacer orden')).toBeUndefined()
  })
})

describe('ProductAxesEditor — UX audit 5.3 and 5.11', () => {
  it('each row action is a 44px target, and phones get one ⋮ menu per axis', () => {
    const wrapper = mountEditor()
    // Recheck 5.3: scoped CSS never reaches the Nuxt UButton root, so the size is utilities on it.
    for (const label of ['Renombrar Tamaño', 'Subir Color', 'Bajar Tamaño', 'Quitar Color']) {
      expect(button(wrapper, label)!.classes()).toEqual(expect.arrayContaining(['min-w-11', 'min-h-11']))
    }
    expect(wrapper.find('button[aria-label="Acciones del eje Tamaño"]').exists()).toBe(true)
  })

  it('suggestions read as chips (outline), not as plain text', () => {
    const wrapper = mountEditor()
    const chip = wrapper.findAll('[data-testid="axis-suggestions"] button')[0]!
    // Recheck 5.11 / N12: a pill, as utilities on the button itself. 44px at every width: the product
    // form gives every button a control-height target (`#product-detail-form button`), so 36px never applies.
    expect(chip.classes()).toEqual(expect.arrayContaining(['rounded-full', 'min-h-11']))
  })
})
