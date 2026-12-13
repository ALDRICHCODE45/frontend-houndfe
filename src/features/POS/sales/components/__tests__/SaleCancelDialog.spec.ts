// VENTAS-11 / D8: cancelling a sale asks for the reason (the five staff reasons of handoff 06 §3)
// instead of silently sending «Solicitud del cliente», and says that paid money becomes a pending
// refund instead of claiming it was already refunded.

import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import SaleCancelDialog from '../SaleCancelDialog.vue'

const buttonStub = {
  props: ['disabled', 'loading', 'label'],
  emits: ['click'],
  template: '<button v-bind="$attrs" :disabled="disabled" @click="$emit(\'click\')">{{ label }}<slot /></button>',
}

const stubs = {
  Modal: {
    props: ['open', 'title'],
    template: '<div v-if="open"><h2>{{ title }}</h2><slot name="description" /><slot name="body" /><slot name="footer" /></div>',
  },
  UModal: {
    props: ['open', 'title'],
    template: '<div v-if="open"><h2>{{ title }}</h2><slot name="description" /><slot name="body" /><slot name="footer" /></div>',
  },
  Button: buttonStub,
  UButton: buttonStub,
}

function mountDialog(props: Record<string, unknown> = {}) {
  return mount(SaleCancelDialog, {
    props: { open: true, paidCents: 37800, ...props },
    global: { stubs },
  })
}

describe('SaleCancelDialog', () => {
  it('offers the five staff reasons and none is chosen for the cashier', () => {
    const wrapper = mountDialog()

    const labels = wrapper.findAll('[data-testid="sale-cancel-reason"]').map((option) => option.text())
    expect(labels).toEqual([
      'Solicitud del cliente',
      'Error en el pedido',
      'Sin existencias',
      'Venta duplicada',
      'Otro',
    ])
    expect(
      wrapper.findAll('input[type="radio"]').some((radio) => (radio.element as HTMLInputElement).checked),
    ).toBe(false)
  })

  it('keeps «Cancelar venta» disabled until a reason is chosen, then emits it', async () => {
    const wrapper = mountDialog()
    const confirm = wrapper.get('[data-testid="sale-cancel-confirm"]')

    expect(confirm.attributes('disabled')).toBeDefined()
    await confirm.trigger('click')
    expect(wrapper.emitted('confirm')).toBeUndefined()

    await wrapper.get('input[value="ORDER_ERROR"]').setValue(true)
    expect(wrapper.get('[data-testid="sale-cancel-confirm"]').attributes('disabled')).toBeUndefined()
    await wrapper.get('[data-testid="sale-cancel-confirm"]').trigger('click')

    expect(wrapper.emitted('confirm')).toEqual([['ORDER_ERROR', null]])
  })

  // D8 (handoff 58): an optional free-text note for every reason, trimmed, at most 500 characters.
  it('sends the optional note, trimmed, with any reason', async () => {
    const wrapper = mountDialog()
    const note = wrapper.get('[data-testid="sale-cancel-note"]')
    expect(wrapper.text()).toContain('Nota (opcional)')
    expect(note.attributes('maxlength')).toBe('500')
    await wrapper.get('input[value="CUSTOMER_REQUEST"]').setValue(true)
    await note.setValue('  El cliente se llevó otro modelo  ')
    await wrapper.get('[data-testid="sale-cancel-confirm"]').trigger('click')
    expect(wrapper.emitted('confirm')).toEqual([['CUSTOMER_REQUEST', 'El cliente se llevó otro modelo']])
  })

  it('a blank note is no note, and reopening clears it', async () => {
    const wrapper = mountDialog()
    await wrapper.get('input[value="OTHER"]').setValue(true)
    await wrapper.get('[data-testid="sale-cancel-note"]').setValue('   ')
    await wrapper.get('[data-testid="sale-cancel-confirm"]').trigger('click')
    expect(wrapper.emitted('confirm')).toEqual([['OTHER', null]])

    await wrapper.get('[data-testid="sale-cancel-note"]').setValue('algo')
    await wrapper.setProps({ open: false })
    await wrapper.setProps({ open: true })
    expect((wrapper.get('[data-testid="sale-cancel-note"]').element as HTMLTextAreaElement).value).toBe('')
  })

  it('says that the paid money stays as a pending refund', () => {
    const wrapper = mountDialog({ paidCents: 37800 })

    expect(wrapper.get('[data-testid="sale-cancel-refund-note"]').text()).toContain(
      'Lo pagado ($378.00) queda como reembolso pendiente en «Reembolsos».',
    )
  })

  it('says nothing about refunds when nothing was paid', () => {
    const wrapper = mountDialog({ paidCents: 0 })

    expect(wrapper.find('[data-testid="sale-cancel-refund-note"]').exists()).toBe(false)
  })

  it('shows the explanation once (no repeated description)', () => {
    const wrapper = mountDialog()

    const text = wrapper.text()
    const sentence = 'Se cancela la venta completa'
    expect(text.split(sentence).length - 1).toBe(1)
  })

  it('forgets the chosen reason when it is opened again', async () => {
    const wrapper = mountDialog()
    await wrapper.get('input[value="OTHER"]').setValue(true)

    await wrapper.setProps({ open: false })
    await wrapper.setProps({ open: true })

    expect(wrapper.get('[data-testid="sale-cancel-confirm"]').attributes('disabled')).toBeDefined()
  })
})

// linked-customers T3b (handoff 76 §9.7): each store-credit part goes back to the branch it came from.
// L15-L4: the parent asks only when another branch's credit was used and the sources are known; the
// note also covers a source customer deleted since (§9.7: that part stays here, in this customer's balance).
describe('SaleCancelDialog — store credit of linked branches', () => {
  it('says each part returns «a su sucursal», or here when that customer no longer exists', () => {
    const wrapper = mountDialog({ storeCreditReturnNote: true })
    expect(wrapper.get('[data-testid="sale-cancel-store-credit-sources"]').text()).toBe(
      'Lo pagado con saldo a favor vuelve a su sucursal; si el cliente ya no existe allá, queda en el saldo a favor de este cliente aquí.',
    )
  })

  it('says nothing new by default (main)', () => {
    expect(mountDialog().find('[data-testid="sale-cancel-store-credit-sources"]').exists()).toBe(false)
  })
})
