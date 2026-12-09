/**
 * ProductAxisAddModal — adding an axis to a saved product asks a value for every
 * variant (handoff 68 «Agregar un eje»); the first axis of a names-only product
 * starts from each variant's current name.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import UApp from '@nuxt/ui/runtime/components/App.vue'
import ProductAxisAddModal from '../ProductAxisAddModal.vue'

const variants = [
  { id: 'v1', label: '1 kg', currentValues: [], prefill: '1 kg' },
  { id: 'v2', label: '2 kg', currentValues: [], prefill: '2 kg' },
]

let emitted: unknown[][] = []

async function mountModal(props: Record<string, unknown> = {}) {
  emitted = []
  const root = mount(
    defineComponent({
      render: () =>
        h(UApp, null, {
          default: () =>
            h(ProductAxisAddModal, {
              open: true,
              initialName: 'Peso',
              existingNames: [],
              variants,
              onSubmit: (payload: unknown) => emitted.push([payload]),
              ...props,
            }),
        }),
    }),
    { attachTo: document.body },
  )
  await flushPromises()
  return root
}

const input = (label: string) => document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!
const submit = () =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === 'Agregar eje')!

async function setValue(label: string, value: string) {
  const el = input(label)
  el.value = value
  el.dispatchEvent(new Event('input', { bubbles: true }))
  await flushPromises()
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('ProductAxisAddModal', () => {
  it('prefills each variant with its current name and sends a value per variant', async () => {
    await mountModal()
    expect(input('Nombre del eje').value).toBe('Peso')
    expect(input('Peso de 1 kg').value).toBe('1 kg')
    expect(input('Peso de 2 kg').value).toBe('2 kg')
    submit().click()
    await flushPromises()
    expect(emitted).toEqual([
      [{ name: 'Peso', values: [{ variantId: 'v1', value: '1 kg' }, { variantId: 'v2', value: '2 kg' }] }],
    ])
  })

  it('requires a value per variant: «Falta el valor de {eje}»', async () => {
    await mountModal()
    await setValue('Peso de 2 kg', '  ')
    submit().click()
    await flushPromises()
    expect(emitted).toEqual([])
    expect(document.body.textContent).toContain('Falta el valor de Peso')
  })

  it('blocks values that would repeat a combination, ignoring case and accents', async () => {
    await mountModal()
    await setValue('Peso de 2 kg', '1 KG')
    submit().click()
    await flushPromises()
    expect(emitted).toEqual([])
    expect(document.body.textContent).toContain('Ya existe una variante con esa combinación')
  })

  it('blocks a name already in the product', async () => {
    await mountModal({ existingNames: ['peso'] })
    submit().click()
    await flushPromises()
    expect(emitted).toEqual([])
    expect(document.body.textContent).toContain('Ese eje ya existe en el producto')
  })

  it('warns that the variant names are recomposed and saved sales keep theirs', async () => {
    await mountModal()
    expect(document.body.textContent).toContain('conservan su texto')
  })
})
