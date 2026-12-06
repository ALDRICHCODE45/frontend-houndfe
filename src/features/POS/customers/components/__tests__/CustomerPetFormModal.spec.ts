/**
 * Audit CLIENTES-10: a field's error goes away as soon as the field is corrected, not only on save.
 * Audit CLIENTES-11: the birth date calendar does not offer future days, opens years back and is
 * announced in Spanish.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { mountWithUApp } from '@/test/mountWithUApp'
import CustomerPetFormModal from '../CustomerPetFormModal.vue'

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.vm.$root?.$?.appContext.app.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})

const q = <T extends HTMLElement = HTMLElement>(selector: string) => document.body.querySelector<T>(selector)
const text = () => document.body.textContent ?? ''

async function mountModal() {
  wrapper = mountWithUApp(CustomerPetFormModal, { attachTo: document.body, props: { open: true } })
  await flushPromises()
  return wrapper
}

type ModalState = { state: { name: string; species: string; speciesOther: string; ageMode: string; birthDate: string } }

async function submit() {
  q<HTMLFormElement>('#customer-pet-form')!.dispatchEvent(new Event('submit', { cancelable: true }))
  await flushPromises()
}

describe('CustomerPetFormModal — errors clear when corrected (CLIENTES-10)', () => {
  it('«Indica qué especie es.» goes away once the species is written', async () => {
    const modal = await mountModal()
    const vm = modal.vm as unknown as ModalState
    vm.state.name = 'Pelusa'
    vm.state.species = 'OTHER'
    await flushPromises()
    await submit()
    expect(text()).toContain('Indica qué especie es.')

    vm.state.speciesOther = 'Conejo'
    await flushPromises()
    expect(text()).not.toContain('Indica qué especie es.')
  })

  it('«La fecha no puede ser futura.» goes away once another date is chosen', async () => {
    const modal = await mountModal()
    const vm = modal.vm as unknown as ModalState
    vm.state.name = 'Pelusa'
    vm.state.ageMode = 'date'
    vm.state.birthDate = '2999-01-01'
    await flushPromises()
    await submit()
    expect(text()).toContain('La fecha no puede ser futura.')

    vm.state.birthDate = '2024-12-15'
    await flushPromises()
    expect(text()).not.toContain('La fecha no puede ser futura.')
  })
})

describe('CustomerPetFormModal — birth date calendar (CLIENTES-11)', () => {
  it('stops at today, opens two years back and is announced as «Fecha de nacimiento»', async () => {
    const modal = await mountModal()
    ;(modal.vm as unknown as ModalState).state.ageMode = 'date'
    await flushPromises()
    q('[data-testid="pet-form-birth-date"]')!.click()
    await flushPromises()

    const calendar = modal.findComponent({ name: 'Calendar' })
    expect(calendar.exists()).toBe(true)
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date())
    expect(String(calendar.props('maxValue'))).toBe(today)
    expect(document.body.innerHTML).toContain('Fecha de nacimiento,')
    expect(document.body.innerHTML).not.toContain('Event Date')
    const opensOn = calendar.props('defaultPlaceholder') as { year: number }
    expect(opensOn.year).toBe(Number(today.slice(0, 4)) - 2)
  })
})
