/**
 * linked-customers T2 (board 01, S1, S3, S5): the duplicate check inside the customer form.
 * Without `linkedChecks` (single-branch user, the sale path) the form asks nothing and looks the
 * same; with it, the inline panel explains each match and the answers travel with the save.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import CustomerUpsertSlideover from '../CustomerUpsertSlideover.vue'
import { customerLinksApi } from '../../api/customer-links.api'
import type { CustomerDuplicateMatch } from '../../interfaces/customer-links.types'

vi.mock('../../api/customer-links.api', () => ({ customerLinksApi: { duplicateCheck: vi.fn() } }))

const stubs = {
  USlideover: { template: '<div><slot name="body" /><slot name="footer" /></div>' },
  UTabs: { template: '<div><slot name="content" v-bind="{ item: { value: \'basic\' } }" /></div>' },
  UModal: { template: '<div />' },
  UForm: { props: ['state'], emits: ['submit'], template: '<form @submit.prevent="$emit(\'submit\', { data: state })"><slot /></form>' },
  UFormField: { template: '<label><slot /></label>' },
  UInput: {
    props: ['modelValue', 'type', 'inputmode'],
    template: '<input :value="modelValue" :type="type" :inputmode="inputmode" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
  USelect: { template: '<select />' },
  UTextarea: { template: '<textarea />' },
  UButton: {
    props: ['label', 'type', 'form', 'loading', 'disabled', 'icon', 'color', 'variant'],
    template: '<button :type="type || \'button\'" :disabled="loading || disabled" v-bind="$attrs" @click="$emit(\'click\')">{{ label }}<slot /></button>',
  },
  UIcon: { template: '<span />' },
  HfSwitchRow: { template: '<div />' },
  AddressModal: { template: '<div />' },
  ConfirmModal: { template: '<div />' },
  CustomerPetsSection: { template: '<div />' },
  AddressLocationStatus: { template: '<span />' },
  RowActionsMenu: { template: '<span />' },
}

// Nuxt UI components resolve as `UX` and `X`.
for (const [key, stub] of Object.entries({ ...stubs })) {
  if (key.startsWith('U')) Object.assign(stubs, { [key.slice(1)]: stub })
}

const norte: CustomerDuplicateMatch = {
  tenantId: 'n', branchName: 'Sucursal Norte', customerId: 'c-n', customerName: 'Roberto Pérez Gómez',
  matchedBy: ['PHONE'], access: 'EDIT', decision: null, matchToken: 'tok-n',
}
const poniente: CustomerDuplicateMatch = {
  tenantId: 'p', branchName: 'Sucursal Poniente', customerId: null, customerName: 'Roberto Pérez',
  matchedBy: ['EMAIL'], access: 'NONE', decision: null, matchToken: 'tok-p',
}

let wrapper: VueWrapper | undefined
function mountForm(linkedChecks?: boolean) {
  wrapper = mount(CustomerUpsertSlideover, {
    props: { open: true, mode: 'create', ...(linkedChecks === undefined ? {} : { linkedChecks }) },
    global: { stubs },
  })
  return wrapper
}
const phoneInput = () => wrapper!.find('input[inputmode="tel"]')
const emailInput = () => wrapper!.find('input[type="email"]')
const nameInput = () => wrapper!.findAll('input')[0]!
const button = (text: string) => wrapper!.findAll('button').find((b) => b.text().trim() === text)!

async function typeAndWait(input: ReturnType<typeof phoneInput>, value: string) {
  await input.setValue(value)
  await vi.advanceTimersByTimeAsync(400)
  await flushPromises()
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.mocked(customerLinksApi.duplicateCheck).mockReset().mockResolvedValue([norte])
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  vi.useRealTimers()
})

describe('CustomerUpsertSlideover · duplicate check (board 01)', () => {
  it('without linkedChecks (single branch, sale path) asks nothing and keeps the same form', async () => {
    mountForm()
    await typeAndWait(phoneInput(), '5512345678')
    await typeAndWait(emailInput(), 'roberto@mail.mx')
    expect(customerLinksApi.duplicateCheck).not.toHaveBeenCalled()
    expect(wrapper!.find('[data-testid="customer-duplicate-matches"]').exists()).toBe(false)
    expect(wrapper!.find('[data-testid="customer-duplicate-summary"]').exists()).toBe(false)
    expect(button('Crear cliente').exists()).toBe(true)
    await nameInput().setValue('Roberto')
    await wrapper!.find('form').trigger('submit')
    const created = wrapper!.emitted('create')!
    expect(created).toHaveLength(1)
    expect(created[0]).toHaveLength(1)
  })

  it('says why it matches, under the phone, and never blocks creating', async () => {
    mountForm(true)
    await typeAndWait(phoneInput(), '55 1234 5678')
    expect(customerLinksApi.duplicateCheck).toHaveBeenCalledTimes(1)
    const panel = wrapper!.get('[data-testid="customer-duplicate-matches"]')
    expect(panel.attributes('role')).toBe('status')
    expect(panel.attributes('data-field')).toBe('phone')
    expect(panel.text()).toContain('Este teléfono ya está en otra sucursal.')
    expect(panel.text()).toContain('Mismo teléfono que Roberto Pérez Gómez en Sucursal Norte')
    expect(wrapper!.get('[data-testid="customer-duplicate-summary"]').text()).toContain('1 coincidencia en otras sucursales sin decidir. Si creas así, queda en Posibles duplicados.')
    expect(button('Crear cliente').attributes('disabled')).toBeUndefined()
  })

  it('«Es el mismo» changes the primary, and the answer travels with the create', async () => {
    mountForm(true)
    await nameInput().setValue('Roberto')
    await typeAndWait(phoneInput(), '5512345678')
    await wrapper!.get('[data-testid="duplicate-same"]').trigger('click')
    expect(wrapper!.text()).toContain('Se vinculará con Roberto Pérez Gómez (Sucursal Norte) al crear.')
    expect(wrapper!.text()).toContain('Después podrás traer sus datos')
    expect(button('Crear y vincular').exists()).toBe(true)
    await wrapper!.find('form').trigger('submit')
    expect(wrapper!.emitted('create')![0]![1]).toEqual([{ match: norte, answer: 'SAME' }])
  })

  it('a match left open is sent as «Decidir después»; one without access says so (S5)', async () => {
    vi.mocked(customerLinksApi.duplicateCheck).mockResolvedValue([poniente])
    mountForm(true)
    await nameInput().setValue('Roberto')
    await typeAndWait(emailInput(), 'roberto@mail.mx')
    const panel = wrapper!.get('[data-testid="customer-duplicate-matches"]')
    expect(panel.attributes('data-field')).toBe('email')
    expect(panel.text()).toContain('cuyos clientes no puedes ver')
    expect(panel.text()).toContain('solo ves el nombre y la sucursal')
    await wrapper!.find('form').trigger('submit')
    expect(wrapper!.emitted('create')![0]![1]).toEqual([{ match: poniente, answer: 'LATER' }])
  })

  it('«Es otro cliente» then «Deshacer» asks again', async () => {
    mountForm(true)
    await typeAndWait(phoneInput(), '5512345678')
    await wrapper!.get('[data-testid="duplicate-distinct"]').trigger('click')
    expect(wrapper!.text()).toContain('Es otro cliente: Roberto Pérez Gómez (Sucursal Norte).')
    const undo = wrapper!.findAll('button').find((b) => b.text().includes('Deshacer'))!
    await undo.trigger('click')
    expect(wrapper!.find('[data-testid="duplicate-same"]').exists()).toBe(true)
  })

  it('a failed check says it in words and creating still works', async () => {
    vi.mocked(customerLinksApi.duplicateCheck).mockRejectedValue(new Error('500'))
    mountForm(true)
    await nameInput().setValue('Roberto')
    await typeAndWait(phoneInput(), '5512345678')
    expect(wrapper!.get('[data-testid="customer-duplicate-failed"]').text()).toContain('No pudimos revisar otras sucursales; puedes crear igual.')
    await wrapper!.find('form').trigger('submit')
    expect(wrapper!.emitted('create')).toHaveLength(1)
    expect(wrapper!.emitted('create')![0]).toHaveLength(1)
  })
})
