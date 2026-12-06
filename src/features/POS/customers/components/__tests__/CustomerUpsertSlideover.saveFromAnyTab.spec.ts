/**
 * Audit CLIENTES-02: «Guardar cambios» / «Crear cliente» did nothing on «Datos de facturación» or
 * «Mascotas» because the footer button targeted a form that only existed on «Datos básicos».
 * Real Nuxt UI (tabs, form, slideover) so the button-to-form wiring is exercised for real.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { mountWithUApp } from '@/test/mountWithUApp'
import CustomerUpsertSlideover from '../CustomerUpsertSlideover.vue'
import type { CustomerDetail } from '../../interfaces/customer.types'

const customer: CustomerDetail = {
  id: 'c-1', firstName: 'Ana', lastName: 'López', fullName: 'Ana López', phoneCountryCode: '+52',
  phone: '5512345678', email: null, globalPriceListId: null, globalPriceListName: null, comments: null,
  businessName: null, fiscalZipCode: null, rfc: null, fiscalRegime: null, billingStreet: null,
  billingExteriorNumber: null, billingInteriorNumber: null, billingZipCode: null, billingNeighborhood: null,
  billingMunicipality: null, billingCity: null, billingState: null, addresses: [],
  createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
}

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.vm.$root?.$?.appContext.app.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})

const q = <T extends HTMLElement = HTMLElement>(selector: string) => document.body.querySelector<T>(selector)
const button = (label: string) =>
  [...document.body.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === label)
const tab = (label: string) =>
  [...document.body.querySelectorAll<HTMLElement>('[role="tab"]')].find((t) => t.textContent?.includes(label))

async function type(selector: string, value: string) {
  const input = q<HTMLInputElement>(selector)
  if (!input) throw new Error(`missing ${selector}`)
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await flushPromises()
}

async function openTab(label: string) {
  const trigger = tab(label)
  if (!trigger) throw new Error(`missing tab ${label}`)
  trigger.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }))
  trigger.dispatchEvent(new FocusEvent('focus'))
  trigger.click()
  await flushPromises()
}

async function mountEditor(props: Record<string, unknown>) {
  wrapper = mountWithUApp(CustomerUpsertSlideover, { attachTo: document.body, props: { open: true, ...props } })
  await flushPromises()
  return wrapper
}

async function submitFromFooter(label: string) {
  button(label)!.click()
  // UForm validates asynchronously before emitting.
  await new Promise((done) => setTimeout(done, 0))
  await flushPromises()
}

describe('CustomerUpsertSlideover — the footer saves from any tab (CLIENTES-02)', () => {
  it('«Crear cliente» from «Datos de facturación» creates the customer with the fiscal data', async () => {
    const editor = await mountEditor({ mode: 'create' })
    await type('input[placeholder="Ej: Juan"]', 'Rosa')
    await openTab('Datos de facturación')
    await type('input[placeholder="Ej: ACME S.A. de C.V."]', 'Rosa SA')

    await submitFromFooter('Crear cliente')

    const created = editor.emitted('create')
    expect(created).toHaveLength(1)
    expect(created![0]![0]).toMatchObject({ firstName: 'Rosa', businessName: 'Rosa SA' })
  })

  it('«Guardar cambios» from «Datos de facturación» saves the edit', async () => {
    const editor = await mountEditor({ mode: 'edit', customer })
    await openTab('Datos de facturación')
    await type('input[placeholder="Ej: ACME S.A. de C.V."]', 'López SA')

    await submitFromFooter('Guardar cambios')

    const edited = editor.emitted('edit')
    expect(edited).toHaveLength(1)
    expect(edited![0]![0]).toMatchObject({ businessName: 'López SA' })
  })

  it('a missing basic field while on «Datos de facturación» brings «Datos básicos» back with its error', async () => {
    const editor = await mountEditor({ mode: 'create' })
    await openTab('Datos de facturación')

    await submitFromFooter('Crear cliente')

    expect(editor.emitted('create')).toBeUndefined()
    expect(tab('Datos básicos')?.getAttribute('aria-selected')).toBe('true')
    expect(q('input[placeholder="Ej: Juan"]')).not.toBeNull()
  })
})
