import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import SupplierForm from '../SupplierForm.vue'

const initial = { displayName: 'Centro', termsText: 'Crédito acordado', status: 'ACTIVE' as const }
describe('supplier form', () => {
  it('preserves content and emits explicit null when terms are cleared', async () => {
    const wrapper = mount(SupplierForm, { props: { initial } })
    await wrapper.get('[name="displayName"]').setValue('  Proveedor Centro  ')
    await wrapper.get('[name="termsText"]').setValue('')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('save')?.[0]).toEqual([{ displayName: '  Proveedor Centro  ', termsText: null, status: 'ACTIVE', contactName: null, phone: null, email: null }])
    wrapper.unmount()
  })
  it('rejects blank and oversized Unicode names without truncating input', async () => {
    const wrapper = mount(SupplierForm, { props: { initial } })
    for (const value of ['   ', '🐾'.repeat(201)]) {
      await wrapper.get('[name="displayName"]').setValue(value)
      await wrapper.get('form').trigger('submit')
      expect(wrapper.emitted('save')).toBeUndefined()
      expect(wrapper.get('[role="alert"]').text()).toContain('nombre')
      expect((wrapper.get('[name="displayName"]').element as HTMLInputElement).value).toBe(value)
    }
    await wrapper.get('[name="displayName"]').setValue('🐾'.repeat(200))
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('save')).toHaveLength(1)
    wrapper.unmount()
  })
  it('rejects oversized terms, accepts 4000 code points and honors busy state', async () => {
    const wrapper = mount(SupplierForm, { props: { initial } })
    await wrapper.get('[name="termsText"]').setValue('a'.repeat(4001))
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('save')).toBeUndefined()
    await wrapper.get('[name="termsText"]').setValue('a'.repeat(4000))
    await wrapper.setProps({ disabled: true })
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('save')).toBeUndefined()
    await wrapper.setProps({ disabled: false })
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('save')).toHaveLength(1)
    wrapper.unmount()
  })
  it('starts from a fresh snapshot on remount and keeps a single primary action', async () => {
    const wrapper = mount(SupplierForm, { props: { initial } })
    await wrapper.get('[name="displayName"]').setValue('Local only')
    expect(wrapper.findAll('button')).toHaveLength(1)
    expect(wrapper.get('button').attributes('type')).toBe('submit')
    expect(wrapper.find('[data-testid="cancel"]').exists()).toBe(false)
    wrapper.unmount()
    const reopened = mount(SupplierForm, { props: { initial } })
    expect((reopened.get('[name="displayName"]').element as HTMLInputElement).value).toBe('Centro')
    reopened.unmount()
  })
  it('carries no permanent help paragraphs or read-only status line', () => {
    const wrapper = mount(SupplierForm, { props: { initial } })
    expect(wrapper.find('p').exists()).toBe(false)
    expect(wrapper.text()).not.toMatch(/Hasta 200|Hasta 4000|hasta 4000|No generan|Estado:/)
    expect(wrapper.get('[name="displayName"]').attributes('aria-describedby')).toBeUndefined()
    wrapper.unmount()
  })
  it.each([
    ['displayName', 200, 180],
    ['termsText', 4000, 3600],
  ])('shows the %s counter only from 90%% of the limit, warning first and danger at the limit', async (field, max, from) => {
    const wrapper = mount(SupplierForm, { props: { initial: { ...initial, termsText: null } } })
    const counter = () => wrapper.find(`[data-field="${field}"]`)
    await wrapper.get(`[name="${field}"]`).setValue('a'.repeat(from - 1))
    expect(counter().exists()).toBe(false)
    await wrapper.get(`[name="${field}"]`).setValue('a'.repeat(from))
    expect(counter().text()).toBe(`${from.toLocaleString('es-MX')} / ${max.toLocaleString('es-MX')}`)
    expect(counter().attributes('aria-live')).toBe('polite')
    expect(counter().classes()).not.toContain('at-limit')
    await wrapper.get(`[name="${field}"]`).setValue('a'.repeat(max))
    expect(counter().classes()).toContain('at-limit')
    wrapper.unmount()
  })
  it('counts code points, not UTF-16 units, so emoji do not trigger the counter early', async () => {
    const wrapper = mount(SupplierForm, { props: { initial } })
    await wrapper.get('[name="displayName"]').setValue('🐾'.repeat(100))
    expect(wrapper.find('[data-field="displayName"]').exists()).toBe(false)
    await wrapper.get('[name="displayName"]').setValue('🐾'.repeat(180))
    expect(wrapper.get('[data-field="displayName"]').text()).toBe('180 / 200')
    wrapper.unmount()
  })
})

// COMPRAS-10: one message per cause, under the field, which is marked invalid and focused.
describe('name validation', () => {
  const submit = async (value: string) => {
    const wrapper = mount(SupplierForm, { props: { initial }, attachTo: document.body })
    await wrapper.get('[name="displayName"]').setValue(value)
    await wrapper.get('form').trigger('submit')
    return wrapper
  }
  it('asks for the name when it is empty or only spaces', async () => {
    const wrapper = await submit('   ')
    const input = wrapper.get('[name="displayName"]')
    expect(wrapper.get('#supplier-name-error').text()).toBe('Escribe el nombre del proveedor.')
    expect(input.attributes('aria-invalid')).toBe('true')
    expect(input.attributes('aria-describedby')).toBe('supplier-name-error')
    expect(document.activeElement).toBe(input.element)
    wrapper.unmount()
  })
  it('says how long the name is when it passes 200 characters', async () => {
    const wrapper = await submit('a'.repeat(201))
    expect(wrapper.get('#supplier-name-error').text()).toBe('El nombre admite hasta 200 caracteres; tiene 201.')
    wrapper.unmount()
  })
  it('clears the mark once the name is fixed', async () => {
    const wrapper = await submit('   ')
    await wrapper.get('[name="displayName"]').setValue('Centro Norte')
    expect(wrapper.find('#supplier-name-error').exists()).toBe(false)
    expect(wrapper.get('[name="displayName"]').attributes('aria-invalid')).toBeUndefined()
    wrapper.unmount()
  })
})

// COMPRAS-09: the panel needs to know when there is something to lose.
describe('unsaved changes', () => {
  it('reports dirty while the buffer differs from the opened supplier', async () => {
    const wrapper = mount(SupplierForm, { props: { initial } })
    await wrapper.get('[name="displayName"]').setValue('Otro')
    expect(wrapper.emitted('dirty')?.slice(-1)[0]).toEqual([true])
    await wrapper.get('[name="displayName"]').setValue('Centro')
    expect(wrapper.emitted('dirty')?.slice(-1)[0]).toEqual([false])
  })
})

// D28 / COMPRAS-06: a repeated name is warned about, and can still be saved.
describe('duplicate name', () => {
  const blank = { displayName: '', termsText: null, status: 'ACTIVE' as const }
  it('warns once about a supplier with the same name, then saves on the second try', async () => {
    const findDuplicate = vi.fn().mockResolvedValue({ displayName: 'Audit Proveedor 1', status: 'ACTIVE' })
    const wrapper = mount(SupplierForm, { props: { initial: blank, findDuplicate } })
    await wrapper.get('[name="displayName"]').setValue(' audit  proveedor 1 ')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(findDuplicate).toHaveBeenCalledWith(' audit  proveedor 1 ')
    expect(wrapper.emitted('save')).toBeUndefined()
    expect(wrapper.get('[data-testid="supplier-duplicate"]').text()).toBe('Ya existe un proveedor llamado «Audit Proveedor 1». Puedes crearlo de todos modos, pero al elegir proveedor se verán dos con el mismo nombre.')
    expect(wrapper.get('button[type="submit"]').text()).toBe('Crear de todos modos')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(findDuplicate).toHaveBeenCalledTimes(1)
    expect(wrapper.emitted('save')).toHaveLength(1)
  })
  it('says when the namesake is archived, and asks again after the name changes', async () => {
    const findDuplicate = vi.fn().mockResolvedValue({ displayName: 'Centro Norte', status: 'ARCHIVED' })
    const wrapper = mount(SupplierForm, { props: { initial, editing: true, findDuplicate } })
    await wrapper.get('[name="displayName"]').setValue('Centro Norte')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('[data-testid="supplier-duplicate"]').text()).toContain('«Centro Norte» (archivado)')
    expect(wrapper.get('button[type="submit"]').text()).toBe('Guardar de todos modos')
    await wrapper.get('[name="displayName"]').setValue('Centro Sur')
    expect(wrapper.find('[data-testid="supplier-duplicate"]').exists()).toBe(false)
    findDuplicate.mockResolvedValue(null)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(findDuplicate).toHaveBeenCalledTimes(2)
    expect(wrapper.emitted('save')).toHaveLength(1)
  })
  it('does not look up an unchanged name, and saves when the lookup fails', async () => {
    const findDuplicate = vi.fn().mockRejectedValue(new Error('offline'))
    const unchanged = mount(SupplierForm, { props: { initial, editing: true, findDuplicate } })
    await unchanged.get('form').trigger('submit')
    await flushPromises()
    expect(findDuplicate).not.toHaveBeenCalled()
    expect(unchanged.emitted('save')).toHaveLength(1)
    const failing = mount(SupplierForm, { props: { initial: blank, findDuplicate } })
    await failing.get('[name="displayName"]').setValue('Nuevo')
    await failing.get('form').trigger('submit')
    await flushPromises()
    expect(failing.emitted('save')).toHaveLength(1)
  })
})

// D29 / COMPRAS-07: contact, phone and email are optional; an empty field is sent as null, never "".
describe('supplier contact details', () => {
  const contact = { ...initial, contactName: 'Laura Méndez', phone: '55 1234 5678', email: 'ventas@centro.mx' }
  it('starts from the saved contact details and sends a cleared field as null', async () => {
    const wrapper = mount(SupplierForm, { props: { initial: contact, editing: true } })
    expect((wrapper.get('[name="contactName"]').element as HTMLInputElement).value).toBe('Laura Méndez')
    expect((wrapper.get('[name="phone"]').element as HTMLInputElement).value).toBe('55 1234 5678')
    expect((wrapper.get('[name="email"]').element as HTMLInputElement).value).toBe('ventas@centro.mx')
    await wrapper.get('[name="email"]').setValue('   ')
    await wrapper.get('[name="contactName"]').setValue('  Laura  ')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('save')?.[0]?.[0]).toMatchObject({ contactName: 'Laura', phone: '55 1234 5678', email: null })
  })
  it('sends null for all three when a new supplier leaves them empty', async () => {
    const wrapper = mount(SupplierForm, { props: { initial: { displayName: '', termsText: null, status: 'ACTIVE' } } })
    await wrapper.get('[name="displayName"]').setValue('Nuevo')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('save')?.[0]?.[0]).toMatchObject({ contactName: null, phone: null, email: null })
  })
  it('marks an email that is not one address and a phone without 7 to 20 digits, and does not save', async () => {
    const wrapper = mount(SupplierForm, { props: { initial }, attachTo: document.body })
    await wrapper.get('[name="email"]').setValue('ventas@centro')
    await wrapper.get('[name="phone"]').setValue('12-34')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('save')).toBeUndefined()
    expect(wrapper.get('#supplier-email-error').text()).toBe('Escribe un solo correo, por ejemplo ventas@proveedor.mx.')
    expect(wrapper.get('#supplier-phone-error').text()).toBe('Escribe un teléfono de 7 a 20 dígitos; puedes usar espacios y + ( ) . - /.')
    expect(wrapper.get('[name="email"]').attributes('aria-invalid')).toBe('true')
    await wrapper.get('[name="phone"]').setValue('+52 (55) 1234-5678')
    await wrapper.get('[name="email"]').setValue('ventas@centro.mx')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('save')?.[0]?.[0]).toMatchObject({ phone: '+52 (55) 1234-5678', email: 'ventas@centro.mx' })
    wrapper.unmount()
  })
  it('reports dirty when only a contact detail changes', async () => {
    const wrapper = mount(SupplierForm, { props: { initial: contact, editing: true } })
    await wrapper.get('[name="phone"]').setValue('55 0000 0000')
    expect(wrapper.emitted('dirty')?.slice(-1)[0]).toEqual([true])
    await wrapper.get('[name="phone"]').setValue('55 1234 5678')
    expect(wrapper.emitted('dirty')?.slice(-1)[0]).toEqual([false])
  })
})
