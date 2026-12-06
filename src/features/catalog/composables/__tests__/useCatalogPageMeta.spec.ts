import { mount } from '@vue/test-utils'
import { defineComponent, shallowRef } from 'vue'
import { afterEach, describe, expect, it } from 'vitest'
import { useCatalogPageMeta } from '../useCatalogPageMeta'

const meta = (selector: string) => document.head.querySelector(selector)?.getAttribute('content') ?? null

afterEach(() => {
  document.title = ''
  document.head.replaceChildren()
})

describe('useCatalogPageMeta', () => {
  it('sets the tab title, the description and the Open Graph title, and follows changes', async () => {
    document.title = 'HoundFe'
    const page = shallowRef({ title: 'Catálogo de Sucursal Centro · HoundFe', description: 'Productos de Centro.' })
    const wrapper = mount(defineComponent({ setup: () => (useCatalogPageMeta(page), () => null) }))
    expect(document.title).toBe('Catálogo de Sucursal Centro · HoundFe')
    expect(meta('meta[name="description"]')).toBe('Productos de Centro.')
    expect(meta('meta[property="og:title"]')).toBe('Catálogo de Sucursal Centro · HoundFe')
    expect(meta('meta[property="og:description"]')).toBe('Productos de Centro.')

    page.value = { title: 'Arena · Sucursal Centro', description: 'Arena para gato.' }
    await wrapper.vm.$nextTick()
    expect(document.title).toBe('Arena · Sucursal Centro')
    expect(meta('meta[name="description"]')).toBe('Arena para gato.')
    wrapper.unmount()
  })

  it('leaves the app as it found it: the store title never sticks to the system screens', () => {
    document.title = 'HoundFe'
    const existing = document.createElement('meta')
    existing.setAttribute('name', 'description')
    existing.setAttribute('content', 'Sistema')
    document.head.append(existing)
    const wrapper = mount(
      defineComponent({
        setup: () => (useCatalogPageMeta(() => ({ title: 'Arena · Centro', description: 'Arena.' })), () => null),
      }),
    )
    wrapper.unmount()
    expect(document.title).toBe('HoundFe')
    expect(meta('meta[name="description"]')).toBe('Sistema')
    expect(document.head.querySelector('meta[property="og:title"]')).toBeNull()
  })
})
