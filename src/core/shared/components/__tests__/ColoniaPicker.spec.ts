import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import ColoniaPicker from '../ColoniaPicker.vue'

// jsdom does not implement `scrollIntoView`, which Reka calls on the highlighted item.
if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {}
}

const lastValue = (wrapper: { emitted: (event: string) => unknown[][] | undefined }) => {
  const calls = wrapper.emitted('update:modelValue') ?? []
  return calls[calls.length - 1]
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 50))
const options = () => Array.from(document.querySelectorAll<HTMLElement>('[role="option"]'))
const neighborhoods = ['Providencia 1a Secc', 'Providencia 2a Secc', 'Lomas de Guevara']

function mountPicker(props: Record<string, unknown> = {}) {
  return mount(ColoniaPicker, {
    attachTo: document.body,
    props: { id: 'colonia', name: 'neighborhood', modelValue: '', zipCode: '44630', status: 'idle', neighborhoods: [], ...props },
  })
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('ColoniaPicker (S10, handoff 34 §2)', () => {
  it('idle: a free-text input that keeps the typed colonia', async () => {
    const wrapper = mountPicker({ modelValue: 'Centro', zipCode: '' })
    const input = wrapper.get('input[name="neighborhood"]')
    expect((input.element as HTMLInputElement).value).toBe('Centro')
    await input.setValue('Del Valle')
    expect(lastValue(wrapper)).toEqual(['Del Valle'])
  })

  it('loading: says it is looking up the zip code', () => {
    const wrapper = mountPicker({ status: 'loading' })
    const note = wrapper.get('[data-testid="colonia-picker-note"]')
    expect(note.text()).toBe('Buscando colonias del CP 44630…')
    expect(wrapper.get('[data-testid="colonia-picker"]').attributes('aria-busy')).toBe('true')
  })

  it('503 LOCATIONS_UNAVAILABLE: says why and still lets the user type', async () => {
    const wrapper = mountPicker({ status: 'unavailable', modelValue: 'Centro' })
    expect(wrapper.get('[data-testid="colonia-picker-note"]').text())
      .toContain('Selector de colonias no disponible: falta conectar Envíos Perros')
    const input = wrapper.get('input[name="neighborhood"]')
    await input.setValue('Americana')
    expect(lastValue(wrapper)).toEqual(['Americana'])
  })

  it('no results: says so and falls back to typing', () => {
    const wrapper = mountPicker({ status: 'ready', neighborhoods: [] })
    expect(wrapper.get('[data-testid="colonia-picker-note"]').text()).toBe('No hay colonias para el CP 44630. Escribe la colonia.')
    expect(wrapper.find('input[name="neighborhood"]').exists()).toBe(true)
  })

  it('error: offers Reintentar', async () => {
    const wrapper = mountPicker({ status: 'error' })
    expect(wrapper.get('[data-testid="colonia-picker-note"]').text()).toContain('No se pudieron cargar las colonias.')
    await wrapper.get('[data-testid="colonia-picker-retry"]').trigger('click')
    expect(wrapper.emitted('retry')).toHaveLength(1)
  })

  it('ready: lists the Sepomex colonias and emits the picked one', async () => {
    const wrapper = mountPicker({ status: 'ready', neighborhoods })
    expect(wrapper.find('input[name="neighborhood"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="colonia-picker-note"]').text()).toBe('3 colonias en el CP 44630 (Sepomex).')
    await wrapper.get('[data-slot="base"]').trigger('click')
    await tick()
    expect(options().map((o) => o.textContent?.trim())).toEqual(neighborhoods)
    options()[1]!.click()
    await tick()
    expect(lastValue(wrapper)).toEqual(['Providencia 2a Secc'])
    wrapper.unmount()
  })

  it('ready: a stored colonia missing from the list stays chosen and is marked', async () => {
    const wrapper = mountPicker({ status: 'ready', neighborhoods, modelValue: 'Providencia' })
    expect(wrapper.get('.hf-combobox__text').text()).toBe('Providencia (no está en la lista)')
    await wrapper.get('[data-slot="base"]').trigger('click')
    await tick()
    expect(options()).toHaveLength(4)
    wrapper.unmount()
  })

  it('forwards invalid and describedby to the control', () => {
    const typed = mountPicker({ invalid: true, describedby: 'colonia-message' })
    expect(typed.get('input').attributes('aria-invalid')).toBe('true')
    expect(typed.get('input').attributes('aria-describedby')).toContain('colonia-message')
    const listed = mountPicker({ status: 'ready', neighborhoods, invalid: true, describedby: 'colonia-message' })
    expect(listed.get('[data-slot="base"]').attributes('aria-invalid')).toBe('true')
    expect(listed.get('[data-slot="base"]').attributes('aria-describedby')).toContain('colonia-message')
  })
})
