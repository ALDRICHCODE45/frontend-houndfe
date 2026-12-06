import { describe, it, expect, vi, beforeEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import GlobalDiscountModal from '../GlobalDiscountModal.vue'

const onApplyGlobalDiscount = vi.fn((_payload: unknown): Promise<unknown> => Promise.resolve())

vi.mock('../../api/approval.api', () => ({
  loadApprovers: vi.fn(async () => ({
    source: 'approvers',
    approvers: [{ id: 'u-ana', name: 'Ana López', hasPin: true, lockedUntil: null }],
  })),
}))

vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ user: { id: 'u-me', name: 'Paola' }, userCan: () => false }),
}))

function approvalRequired(kind = 'DISCOUNT', itemIds = ['item-1']) {
  return Object.assign(new Error('Request failed'), {
    isAxiosError: true,
    response: {
      status: 422,
      data: {
        statusCode: 422,
        error: 'APPROVAL_REQUIRED',
        message: 'APPROVAL_REQUIRED',
        requestedReductionPercent: 30,
        thresholdPercent: 20,
        referencePriceCents: 10000,
        kind,
        itemId: itemIds[0],
        itemIds,
      },
    },
  })
}

const fieldStub = { props: ['error'], template: '<div><slot /><p v-if="error">{{ error }}</p></div>' }
const buttonStub = {
  props: ['label', 'disabled'],
  emits: ['click'],
  template: '<button :disabled="disabled" @click="$emit(\'click\')">{{ label }}<slot /></button>',
}
const inputStub = {
  props: ['modelValue'],
  emits: ['update:modelValue'],
  template: '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
}
const stubs = {
  UModal: { template: '<div><slot name="body" /><slot name="footer" /></div>' },
  Modal: { template: '<div><slot name="body" /><slot name="footer" /></div>' },
  UButton: buttonStub,
  Button: buttonStub,
  UInput: inputStub,
  Input: inputStub,
  UFormField: fieldStub,
  FormField: fieldStub,
  UAlert: { props: ['description'], template: '<p>{{ description }}</p>' },
  Alert: { props: ['description'], template: '<p>{{ description }}</p>' },
  UIcon: { template: '<span />' },
  Icon: { template: '<span />' },
}

function mountModal() {
  return mount(GlobalDiscountModal, {
    props: { open: true, itemCount: 2, hasExistingDiscounts: false, onApplyGlobalDiscount },
    global: { stubs },
  })
}

async function chooseAmount(wrapper: ReturnType<typeof mountModal>) {
  await wrapper.findAll('button').find((button) => button.text() === 'Monto fijo')?.trigger('click')
}

// T22/S18: the one money rule; `70,55` is 70.55, never 7055.
describe('GlobalDiscountModal typed amounts', () => {
  beforeEach(() => {
    onApplyGlobalDiscount.mockClear()
  })

  it.each([
    ['70.55', 7055],
    ['70,55', 7055],
    ['1,234.50', 123450],
  ])('submits an amount typed as %j as %i cents', async (text, cents) => {
    const wrapper = mountModal()
    await chooseAmount(wrapper)
    await wrapper.findAll('input')[0]!.setValue(text)
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(onApplyGlobalDiscount).toHaveBeenCalledWith({ type: 'amount', amountCents: cents, strategy: 'replace' })
  })

  it.each([
    ['12.5', 12.5],
    ['12,5', 12.5],
    ['10', 10],
  ])('submits a percent typed as %j as %d', async (text, percent) => {
    const wrapper = mountModal()
    await wrapper.findAll('input')[0]!.setValue(text)
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(onApplyGlobalDiscount).toHaveBeenCalledWith({ type: 'percentage', percent, strategy: 'replace' })
  })

  it.each(['0,100', '1,23,4', '1.005'])('blocks an amount typed as %j', async (text) => {
    const wrapper = mountModal()
    await chooseAmount(wrapper)
    await wrapper.findAll('input')[0]!.setValue(text)
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(onApplyGlobalDiscount).not.toHaveBeenCalled()
  })

  it('explains an ambiguous comma under the amount', async () => {
    const wrapper = mountModal()
    await chooseAmount(wrapper)
    await wrapper.findAll('input')[0]!.setValue('0,100')
    expect(wrapper.text()).toContain('Escribe el monto con punto para los centavos, por ejemplo 70.55.')
  })
})

describe('GlobalDiscountModal reason and manager approval (handoff 44 §4)', () => {
  beforeEach(() => {
    onApplyGlobalDiscount.mockReset()
    onApplyGlobalDiscount.mockImplementation(() => Promise.resolve())
  })

  it('sends the optional reason trimmed at the top level', async () => {
    const wrapper = mountModal()
    await wrapper.findAll('input')[0]!.setValue('10')
    await wrapper.get('[data-testid="global-discount-reason"]').setValue(' Promo del día ')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(onApplyGlobalDiscount).toHaveBeenCalledWith({ type: 'percentage', percent: 10, strategy: 'replace', reason: 'Promo del día' })
  })

  it('blocks a reason shorter than 3 characters', async () => {
    const wrapper = mountModal()
    expect(wrapper.get('[data-testid="global-discount-reason"]').attributes('maxlength')).toBe('200')
    await wrapper.findAll('input')[0]!.setValue('10')
    await wrapper.get('[data-testid="global-discount-reason"]').setValue('ab')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(onApplyGlobalDiscount).not.toHaveBeenCalled()
  })

  it('opens the manager step on 422 APPROVAL_REQUIRED and re-sends the same body plus reason and approval once', async () => {
    onApplyGlobalDiscount.mockReset()
    onApplyGlobalDiscount.mockRejectedValueOnce(approvalRequired('DISCOUNT', ['item-1', 'item-2']))
    const sent: string[] = []
    onApplyGlobalDiscount.mockImplementationOnce(async (body: unknown) => {
      sent.push(JSON.stringify(body))
    })
    const wrapper = mountModal()
    await wrapper.findAll('input')[0]!.setValue('30')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(onApplyGlobalDiscount).toHaveBeenCalledTimes(1)
    expect(wrapper.get('[data-testid="approval-summary"]').text()).toContain('2 productos pasan el límite')
    expect(wrapper.text()).not.toContain('No se pudo aplicar el descuento')

    await wrapper.get('[data-testid="approver-u-ana"]').trigger('click')
    await wrapper.get('[data-testid="approval-pin"]').setValue('482100')
    await wrapper.get('[data-testid="approval-reason"]').setValue('Liquidación de temporada')
    await wrapper.findAll('button').find((b) => b.text().includes('Autorizar y aplicar'))!.trigger('click')
    await flushPromises()

    expect(onApplyGlobalDiscount).toHaveBeenCalledTimes(2)
    expect(JSON.parse(sent[0]!)).toEqual({
      type: 'percentage',
      percent: 30,
      strategy: 'replace',
      reason: 'Liquidación de temporada',
      approval: { approverUserId: 'u-ana', pin: '482100' },
    })
    expect(wrapper.emitted('update:open')).toEqual([[false]])
    expect(JSON.stringify(wrapper.emitted())).not.toContain('482100')
  })
})

// VENTAS-22: «se aplicará a los 1 producto del carrito».
describe('GlobalDiscountModal count copy', () => {
  it('speaks of the single product without «los 1»', () => {
    const wrapper = mount(GlobalDiscountModal, {
      props: { open: true, itemCount: 1, hasExistingDiscounts: false, onApplyGlobalDiscount },
      global: { stubs },
    })
    expect(wrapper.text()).toContain('El descuento se aplicará al producto del carrito.')
    expect(wrapper.text()).not.toContain('los 1')
  })
})
