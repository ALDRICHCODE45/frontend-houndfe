// T9 (S9; handoff 37 §10): searchable Carta Porte pickers (product code, packaging, unit code) with
// the free-text fallback when the catalog cannot answer. Only the HTTP layer is mocked.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mountWithUApp } from '@/test/mountWithUApp'
import CartaPortePicker from '../CartaPortePicker.vue'

const api = vi.hoisted(() => ({ getCartaPorteProductCodes: vi.fn(), getCartaPortePackagings: vi.fn(), getCartaPorteUnitCodes: vi.fn() }))
vi.mock('../../api/shippingProviders.api', () => ({ shippingProvidersApi: api }))

// jsdom does not implement `scrollIntoView`, which Reka calls on the highlighted item.
if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {}

const unavailable = (reason = 'PROVIDER_NOT_CONNECTED') => ({
  response: { status: 503, data: { statusCode: 503, code: 'CARTA_PORTE_CATALOG_UNAVAILABLE', details: { provider: 'SKYDROPX', reason } } },
})
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const q = <T extends HTMLElement = HTMLElement>(testId: string) => document.body.querySelector<T>(`[data-testid="${testId}"]`)
const options = () => Array.from(document.querySelectorAll<HTMLElement>('[role="option"]'))
const optionTexts = () => options().map((option) => (option.textContent ?? '').trim())
const lastEmit = (events: unknown[][] | undefined) => events?.[events.length - 1]

function mountPicker(props: Record<string, unknown>) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  return mountWithUApp(CartaPortePicker, {
    props: { id: 'cp', label: 'Clave', testId: 'cp', enabled: true, ...props },
    attachTo: document.body,
    global: { plugins: [[VueQueryPlugin, { queryClient }]] },
  })
}

async function open() {
  q('cp-picker')!.querySelector<HTMLElement>('[data-slot="base"]')!.click()
  await wait(50)
  await flushPromises()
}

async function search(value: string) {
  const input = document.querySelector<HTMLInputElement>('.carta-porte-picker__content input')!
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await wait(350)
  await flushPromises()
}

beforeEach(() => {
  vi.clearAllMocks()
  document.body.innerHTML = ''
})
afterEach(() => {
  document.body.innerHTML = ''
})

describe('CartaPortePicker — product code (search)', () => {
  it('names a stored code with its description (exact 8-digit lookup)', async () => {
    api.getCartaPorteProductCodes.mockResolvedValue({ items: [{ code: '10121800', description: 'Alimento para perros y gatos' }], source: 'SKYDROPX' })
    mountPicker({ kind: 'product', modelValue: '10121800' })
    await flushPromises()
    expect(api.getCartaPorteProductCodes).toHaveBeenCalledWith('10121800', expect.anything())
    expect(q('cp-picker')!.textContent).toContain('10121800 · Alimento para perros y gatos')
    expect(q('cp')).toBeNull()
  })

  it('searches from 2 characters (debounced) and picks the code, never the description', async () => {
    api.getCartaPorteProductCodes.mockResolvedValue({
      items: [
        { code: '10121801', description: 'Comida seca para perros' },
        { code: '10121802', description: 'Comida húmeda para perros' },
      ],
      source: 'SKYDROPX',
    })
    const wrapper = mountPicker({ kind: 'product', modelValue: '' })
    await flushPromises()
    expect(api.getCartaPorteProductCodes).not.toHaveBeenCalled()
    await open()
    // Suggested presets before any search (handoff 37 §10).
    expect(optionTexts()).toContain('10121800 · Alimento para perros y gatos')
    await search('p')
    expect(api.getCartaPorteProductCodes).not.toHaveBeenCalled()
    await search('perro')
    expect(api.getCartaPorteProductCodes).toHaveBeenCalledTimes(1)
    expect(api.getCartaPorteProductCodes).toHaveBeenCalledWith('perro', expect.anything())
    expect(optionTexts()).toEqual(['10121801 · Comida seca para perros', '10121802 · Comida húmeda para perros'])
    options()[1]!.click()
    await flushPromises()
    const picker = wrapper.findComponent(CartaPortePicker)
    expect(lastEmit(picker.emitted('update:modelValue'))).toEqual(['10121802'])
  })

  it('503 CARTA_PORTE_CATALOG_UNAVAILABLE falls back to the free-text input with a notice', async () => {
    api.getCartaPorteProductCodes.mockRejectedValue(unavailable())
    const wrapper = mountPicker({ kind: 'product', modelValue: '10121800' })
    await flushPromises()
    const input = q<HTMLInputElement>('cp')!
    expect(input.value).toBe('10121800')
    expect(q('cp-notice')!.textContent).toContain('Catálogo de claves no disponible: Skydropx no está conectado. Escribe la clave de 8 dígitos.')
    input.value = '10121801'
    input.dispatchEvent(new Event('input'))
    await flushPromises()
    expect(lastEmit(wrapper.findComponent(CartaPortePicker).emitted('update:modelValue'))).toEqual(['10121801'])
  })

  it('without permission (enabled false) it is a plain input and nothing is asked', async () => {
    mountPicker({ kind: 'product', modelValue: '10121800', enabled: false })
    await flushPromises()
    expect(q<HTMLInputElement>('cp')!.value).toBe('10121800')
    expect(q('cp-notice')).toBeNull()
    expect(api.getCartaPorteProductCodes).not.toHaveBeenCalled()
  })
})

describe('CartaPortePicker — packaging and unit (lists)', () => {
  it('packaging: one read of the whole catalog, the stored code kept when missing, picks the code', async () => {
    api.getCartaPortePackagings.mockResolvedValue({ items: [{ code: '4G', name: 'Caja de cartón' }, { code: '1A', name: 'Tambor de acero' }], source: 'SKYDROPX' })
    const wrapper = mountPicker({ kind: 'packaging', modelValue: 'ZZ' })
    await flushPromises()
    expect(api.getCartaPortePackagings).toHaveBeenCalledTimes(1)
    expect(q('cp-picker')!.textContent).toContain('ZZ (no está en la lista)')
    await open()
    expect(optionTexts()).toContain('4G · Caja de cartón')
    options().find((option) => option.textContent?.includes('4G'))!.click()
    await flushPromises()
    expect(lastEmit(wrapper.findComponent(CartaPortePicker).emitted('update:modelValue'))).toEqual(['4G'])
  })

  it('packaging 503 → free text with the reason', async () => {
    api.getCartaPortePackagings.mockRejectedValue(unavailable('PROVIDER_TIMEOUT'))
    mountPicker({ kind: 'packaging', modelValue: '4G' })
    await flushPromises()
    expect(q<HTMLInputElement>('cp')!.value).toBe('4G')
    expect(q('cp-notice')!.textContent).toContain('El catálogo de Skydropx no respondió.')
  })

  it('unit: a failed read keeps a list (the static SAT codes), never free text', async () => {
    api.getCartaPorteUnitCodes.mockRejectedValue(new Error('network'))
    mountPicker({ kind: 'unit', modelValue: 'H87' })
    await flushPromises()
    expect(q('cp')).toBeNull()
    expect(q('cp-picker')!.textContent).toContain('H87 · Pieza')
  })

  it('a clear label adds an option that empties the value', async () => {
    api.getCartaPorteUnitCodes.mockResolvedValue({ items: [{ code: 'H87', name: 'Pieza' }], source: 'SAT' })
    const wrapper = mountPicker({ kind: 'unit', modelValue: 'H87', clearLabel: 'Sin valor por defecto' })
    await flushPromises()
    await open()
    options().find((option) => option.textContent?.includes('Sin valor por defecto'))!.click()
    await flushPromises()
    expect(lastEmit(wrapper.findComponent(CartaPortePicker).emitted('update:modelValue'))).toEqual([''])
  })
})
