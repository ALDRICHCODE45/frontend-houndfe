import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import CatalogPriceContextSelector from '../CatalogPriceContextSelector.vue'
import type { PublicCatalogPriceContextDto } from '../../interfaces/public-catalog-price-context.types'

const options: PublicCatalogPriceContextDto[] = [
  { priceListId: 'price-list-publico', name: 'Público', isCatalogDefault: true },
  { priceListId: 'price-list-mayoreo', name: 'Mayoreo', isCatalogDefault: false },
]

const mountSelector = (
  props: Partial<InstanceType<typeof CatalogPriceContextSelector>['$props']> = {},
) =>
  mount(CatalogPriceContextSelector, {
    props: { options, state: 'populated', modelValue: 'price-list-publico', ...props },
  })

const findMenu = (wrapper: ReturnType<typeof mountSelector>) =>
  wrapper.getComponent({ name: 'SelectMenu' })

describe('CatalogPriceContextSelector', () => {
  it('renders nothing until a real branch enables discovery', () => {
    const wrapper = mountSelector({ state: 'idle' })
    expect(wrapper.find('[data-testid="catalog-price-context-selector"]').exists()).toBe(false)
  })

  it('presents only the discovered options with priceListId identity and the accessible Spanish label', () => {
    const wrapper = mountSelector()
    // The discreet header control names itself; there is no separate visible label.
    expect(wrapper.find('[data-testid="catalog-price-context-label"]').exists()).toBe(false)
    expect(findMenu(wrapper).props('items')).toEqual([
      { ...options[0], label: 'Precio regular' },
      { ...options[1], label: 'Mayoreo' },
    ])
    expect(findMenu(wrapper).props('valueKey')).toBe('priceListId')
    expect(findMenu(wrapper).props('labelKey')).toBe('label')
    expect(findMenu(wrapper).props('placeholder')).toBe('Elegir lista de precios')
    expect(wrapper.find('[aria-label="Lista de precios"]').exists()).toBe(true)
    expect(wrapper.get('[aria-label="Lista de precios"]').text()).toContain('Precio regular')
  })

  it('never shows a customer the internal list name: its customer-facing name, else a friendly default', () => {
    const internal: PublicCatalogPriceContextDto[] = [
      { priceListId: 'p', name: 'PUBLICO', isCatalogDefault: true },
      { priceListId: 'm', name: 'MAYOREO', isCatalogDefault: false },
      { priceListId: 'v', name: 'VIP', isCatalogDefault: false, customerFacingName: 'Clientes frecuentes' },
    ]
    const wrapper = mountSelector({ options: internal, modelValue: 'p' })
    expect(wrapper.get('[aria-label="Lista de precios"]').text()).toContain('Precios: Precio regular')
    expect(wrapper.text()).not.toContain('PUBLICO')
    expect(
      (findMenu(wrapper).props('items') as Array<{ label: string }>).map((item) => item.label),
    ).toEqual(['Precio regular', 'Mayoreo', 'Clientes frecuentes'])
    const named = mountSelector({
      options: [{ ...internal[0]!, customerFacingName: 'Precio de mostrador' }],
      modelValue: 'p',
    })
    expect(named.get('[aria-label="Lista de precios"]').text()).toContain('Precios: Precio de mostrador')
  })

  it('names the control inside it as «Precios: <lista>»', () => {
    const wrapper = mountSelector()
    const prefix = wrapper.get('[data-testid="catalog-price-context-prefix"]')
    expect(prefix.text()).toBe('Precios:')
    expect(wrapper.get('[aria-label="Lista de precios"]').text()).toContain('Precios: Precio regular')
    const empty = mountSelector({ modelValue: null })
    expect(empty.get('[aria-label="Lista de precios"]').text()).toContain('Elegir lista de precios')
    expect(empty.find('[data-testid="catalog-price-context-prefix"]').exists()).toBe(false)
  })

  it('shows the Spanish placeholder when no context is selected', () => {
    const wrapper = mountSelector({ modelValue: null })
    expect(findMenu(wrapper).props('placeholder')).toBe('Elegir lista de precios')
    expect(wrapper.get('[aria-label="Lista de precios"]').text()).toContain(
      'Elegir lista de precios',
    )
  })

  it('emits the exact discovered price list id when USelectMenu relays a visitor choice', async () => {
    const wrapper = mountSelector()
    findMenu(wrapper).vm.$emit('update:modelValue', 'price-list-mayoreo')
    await wrapper.vm.$nextTick()
    expect(wrapper.emitted('select')).toEqual([['price-list-mayoreo']])
  })

  it('ignores empty or non-string selections so no unknown context is proposed', async () => {
    const wrapper = mountSelector()
    findMenu(wrapper).vm.$emit('update:modelValue', '')
    findMenu(wrapper).vm.$emit('update:modelValue', null)
    await wrapper.vm.$nextTick()
    expect(wrapper.emitted('select')).toBeUndefined()
  })

  it('keeps the trigger disabled and loading while discovery is in flight', () => {
    const wrapper = mountSelector({ state: 'loading' })
    expect(findMenu(wrapper).props('loading')).toBe(true)
    expect(findMenu(wrapper).props('disabled')).toBe(true)
    expect(
      wrapper.get('[data-testid="catalog-price-context-loading"]').attributes('aria-busy'),
    ).toBeDefined()
    expect(wrapper.find('button[aria-label="Reintentar listas de precios"]').exists()).toBe(false)
  })

  it('keeps the trigger disabled and busy while a manual discovery retry is pending', () => {
    const wrapper = mountSelector({ state: 'retry-pending' })
    expect(findMenu(wrapper).props('loading')).toBe(true)
    expect(findMenu(wrapper).props('disabled')).toBe(true)
    expect(wrapper.get('[data-testid="catalog-price-context-loading"]').text()).toBe(
      'Reintentando listas…',
    )
  })

  it.each([
    ['empty', 'No hay listas de precios publicadas'],
    ['unavailable', 'La lista de precios no está disponible.'],
    ['rate-limit', 'Demasiadas solicitudes. Intenta de nuevo más tarde.'],
    ['server', 'No pudimos cargar las listas de precios.'],
    ['network', 'No se pudo conectar. Inténtalo de nuevo en un momento.'],
  ] as const)(
    'surfaces the %s discovery state with a separate discovery retry',
    async (state, copy) => {
      const wrapper = mountSelector({ state })
      expect(wrapper.get('[data-testid="catalog-price-context-message"]').text()).toBe(copy)
      expect(findMenu(wrapper).props('disabled')).toBe(true)

      const retry = wrapper.get('button[aria-label="Reintentar listas de precios"]')
      expect(retry.text()).toBe('Reintentar')
      await retry.trigger('click')
      expect(wrapper.emitted('retry')).toHaveLength(1)
    },
  )

  it('stays 320px-safe: full-width, non-shrinking, with a 44px trigger and a 44px retry target', () => {
    const wrapper = mountSelector()
    const root = wrapper.get('[data-testid="catalog-price-context-selector"]')
    expect(root.classes()).toEqual(expect.arrayContaining(['w-full', 'min-w-0']))
    expect(findMenu(wrapper).props('ui')).toMatchObject({ base: 'min-h-11' })
    expect(wrapper.get('[aria-label="Lista de precios"]').classes()).toEqual(
      expect.arrayContaining(['min-h-11']),
    )

    const errorWrapper = mountSelector({ state: 'empty' })
    const retry = errorWrapper.get('button[aria-label="Reintentar listas de precios"]')
    expect(retry.classes()).toEqual(expect.arrayContaining(['min-h-11']))
  })

  it('keeps the failed-discovery retry quiet (outline), since the page has no primary here', () => {
    const wrapper = mountSelector({ state: 'server' })
    const retry = wrapper.get('button[aria-label="Reintentar listas de precios"]')
    expect(retry.classes().join(' ')).not.toMatch(/bg-primary/)
  })
})
