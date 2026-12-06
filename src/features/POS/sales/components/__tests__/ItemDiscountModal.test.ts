import { describe, it, expect, vi, beforeEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import ItemDiscountModal from '../ItemDiscountModal.vue'
import type { SaleItem } from '../../interfaces/sale.types'

const onApplyDiscount = vi.fn()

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

const stubs = {
  UModal: { template: '<div><slot name="body" /><slot name="footer" /></div>' },
  Modal: { template: '<div><slot name="body" /><slot name="footer" /></div>' },
  UButton: { props: ['label', 'disabled'], emits: ['click'], template: '<button :disabled="disabled" @click="$emit(\'click\')">{{ label }}</button>' },
  Button: { props: ['label', 'disabled'], emits: ['click'], template: '<button :disabled="disabled" @click="$emit(\'click\')">{{ label }}</button>' },
  UInput: { props: ['modelValue'], emits: ['update:modelValue'], template: '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />' },
  Input: { props: ['modelValue'], emits: ['update:modelValue'], template: '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />' },
  UFormField: { template: '<div><slot /></div>' },
  FormField: { template: '<div><slot /></div>' },
  UAlert: { props: ['description'], template: '<p>{{ description }}</p>' },
  Alert: { props: ['description'], template: '<p>{{ description }}</p>' },
  UIcon: { template: '<i />' },
  Icon: { template: '<i />' },
}

const item: SaleItem = {
  id: 'item-1', productId: 'prod-1', variantId: null, productName: 'Aspirina', variantName: null,
  quantity: 1, unitPriceCents: 10000, unitPriceCurrency: 'MXN',
}

describe('ItemDiscountModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    onApplyDiscount.mockReset()
  })

  it('submits amount mode converting currency units to cents', async () => {
    const wrapper = mount(ItemDiscountModal, { props: { open: true, item, onApplyDiscount }, global: { stubs } })
    expect(wrapper.text()).toContain('Resumen del ítem')
    expect(wrapper.text()).toContain('Modo de descuento')
    await wrapper.findAll('input')[0]!.setValue('50.50')
    await wrapper.find('form').trigger('submit')
    expect(onApplyDiscount).toHaveBeenCalledWith('item-1', { type: 'amount', amountCents: 5050 })
  })

  it('submits percentage mode with percent value', async () => {
    const wrapper = mount(ItemDiscountModal, { props: { open: true, item, onApplyDiscount }, global: { stubs } })
    await wrapper.findAll('button').find((button) => button.text() === 'Porcentaje')?.trigger('click')
    await wrapper.findAll('input')[0]!.setValue('10')
    await wrapper.find('form').trigger('submit')
    expect(onApplyDiscount).toHaveBeenCalledWith('item-1', { type: 'percentage', percent: 10 })
  })

  it('blocks submit when amount exceeds unit price', async () => {
    const wrapper = mount(ItemDiscountModal, { props: { open: true, item, onApplyDiscount }, global: { stubs } })
    await wrapper.findAll('input')[0]!.setValue('150')
    await wrapper.find('form').trigger('submit')
    expect(onApplyDiscount).not.toHaveBeenCalled()
  })

  it('blocks submit when percentage exceeds 100', async () => {
    const wrapper = mount(ItemDiscountModal, { props: { open: true, item, onApplyDiscount }, global: { stubs } })
    await wrapper.findAll('button').find((button) => button.text() === 'Porcentaje')?.trigger('click')
    await wrapper.findAll('input')[0]!.setValue('101')
    await wrapper.find('form').trigger('submit')
    expect(onApplyDiscount).not.toHaveBeenCalled()
  })

  it('includes title in payload when provided', async () => {
    const wrapper = mount(ItemDiscountModal, { props: { open: true, item, onApplyDiscount }, global: { stubs } })
    await wrapper.findAll('input')[0]!.setValue('20')
    await wrapper.findAll('input')[1]!.setValue('Promo especial')
    await wrapper.find('form').trigger('submit')
    expect(onApplyDiscount).toHaveBeenCalledWith('item-1', { type: 'amount', amountCents: 2000, title: 'Promo especial' })
  })

  // T22/S18: one money rule; `70,55` is 70.55, never 7055.
  it.each([
    ['70.55', 7055],
    ['70,55', 7055],
    ['1,234.50', 123450],
  ])('submits an amount typed as %j as %i cents', async (text, cents) => {
    const wrapper = mount(ItemDiscountModal, {
      props: { open: true, item: { ...item, unitPriceCents: 200000 }, onApplyDiscount },
      global: { stubs },
    })
    await wrapper.findAll('input')[0]!.setValue(text)
    await wrapper.find('form').trigger('submit')
    expect(onApplyDiscount).toHaveBeenCalledWith('item-1', { type: 'amount', amountCents: cents })
  })

  it.each([
    ['12.5', 12.5],
    ['12,5', 12.5],
  ])('submits a percent typed as %j as %d', async (text, percent) => {
    const wrapper = mount(ItemDiscountModal, { props: { open: true, item, onApplyDiscount }, global: { stubs } })
    await wrapper.findAll('button').find((button) => button.text() === 'Porcentaje')?.trigger('click')
    await wrapper.findAll('input')[0]!.setValue(text)
    await wrapper.find('form').trigger('submit')
    expect(onApplyDiscount).toHaveBeenCalledWith('item-1', { type: 'percentage', percent })
  })

  it.each(['1,234', '0,100', '1.005'])('blocks an amount typed as %j that does not fit the price or the rule', async (text) => {
    const wrapper = mount(ItemDiscountModal, { props: { open: true, item, onApplyDiscount }, global: { stubs } })
    await wrapper.findAll('input')[0]!.setValue(text)
    await wrapper.find('form').trigger('submit')
    expect(onApplyDiscount).not.toHaveBeenCalled()
  })

  it('explains an ambiguous comma under the amount', async () => {
    const wrapper = mount(ItemDiscountModal, {
      props: { open: true, item, onApplyDiscount },
      global: { stubs: { ...stubs, UFormField: { props: ['error'], template: '<div><slot /><p v-if="error">{{ error }}</p></div>' }, FormField: { props: ['error'], template: '<div><slot /><p v-if="error">{{ error }}</p></div>' } } },
    })
    await wrapper.findAll('input')[0]!.setValue('0,100')
    expect(wrapper.text()).toContain('Escribe el monto con punto para los centavos, por ejemplo 70.55.')
  })

  // ── Reason and manager approval (handoff 44 §4) ─────────────────────────

  const reasonField = (wrapper: ReturnType<typeof mount>) => wrapper.get('[data-testid="item-discount-reason"]')

  it('sends the optional reason trimmed at the top level', async () => {
    const wrapper = mount(ItemDiscountModal, { props: { open: true, item, onApplyDiscount }, global: { stubs } })
    await wrapper.findAll('input')[0]!.setValue('20')
    await reasonField(wrapper).setValue('  Producto de exhibición ')
    await wrapper.find('form').trigger('submit')
    expect(onApplyDiscount).toHaveBeenCalledWith('item-1', { type: 'amount', amountCents: 2000, reason: 'Producto de exhibición' })
  })

  it('blocks a reason shorter than 3 characters and caps it at 200', async () => {
    const wrapper = mount(ItemDiscountModal, { props: { open: true, item, onApplyDiscount }, global: { stubs } })
    expect(reasonField(wrapper).attributes('maxlength')).toBe('200')
    await wrapper.findAll('input')[0]!.setValue('20')
    await reasonField(wrapper).setValue('ab')
    await wrapper.find('form').trigger('submit')
    expect(onApplyDiscount).not.toHaveBeenCalled()
  })

  it('opens the manager step on 422 APPROVAL_REQUIRED and re-sends the same body plus reason and approval once', async () => {
    onApplyDiscount.mockRejectedValueOnce(approvalRequired())
    const sent: string[] = []
    onApplyDiscount.mockImplementationOnce(async (_id: string, body: unknown) => {
      sent.push(JSON.stringify(body))
    })
    const wrapper = mount(ItemDiscountModal, { props: { open: true, item, onApplyDiscount }, global: { stubs } })
    await wrapper.findAll('button').find((button) => button.text() === 'Porcentaje')?.trigger('click')
    await wrapper.findAll('input')[0]!.setValue('30')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(onApplyDiscount).toHaveBeenCalledTimes(1)
    expect(wrapper.find('[data-testid="manager-approval"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="approval-summary"]').text()).toContain('Descuento')
    expect(wrapper.emitted('update:open')).toBeUndefined()

    await wrapper.get('[data-testid="approver-u-ana"]').trigger('click')
    await wrapper.get('[data-testid="approval-pin"]').setValue('0042')
    await wrapper.get('[data-testid="approval-reason"]').setValue('Cliente frecuente')
    await wrapper.findAll('button').find((b) => b.text().includes('Autorizar y aplicar'))!.trigger('click')
    await flushPromises()

    expect(onApplyDiscount).toHaveBeenCalledTimes(2)
    expect(JSON.parse(sent[0]!)).toEqual({
      type: 'percentage',
      percent: 30,
      reason: 'Cliente frecuente',
      approval: { approverUserId: 'u-ana', pin: '0042' },
    })
    expect(wrapper.emitted('update:open')).toEqual([[false]])
    expect(JSON.stringify(wrapper.emitted())).not.toContain('0042')
  })

  it('shows an inline error for other failures and keeps the dialog open', async () => {
    onApplyDiscount.mockRejectedValueOnce(new Error('boom'))
    const wrapper = mount(ItemDiscountModal, { props: { open: true, item, onApplyDiscount }, global: { stubs } })
    await wrapper.findAll('input')[0]!.setValue('20')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('No se pudo aplicar el descuento.')
    expect(wrapper.find('[data-testid="manager-approval"]').exists()).toBe(false)
    expect(wrapper.emitted('update:open')).toBeUndefined()
  })
})

// VENTAS-22: the percentage hint and the field said two different ranges (0–100 vs. >0–100).
describe('ItemDiscountModal percentage range copy', () => {
  it('states one range for the percentage', async () => {
    const wrapper = mount(ItemDiscountModal, { props: { open: true, item, onApplyDiscount }, global: { stubs } })
    await wrapper.findAll('button').find((button) => button.text().includes('Porcentaje'))?.trigger('click')
    expect(wrapper.text()).not.toContain('del 0 al 100')
    expect(wrapper.text()).toContain('Aplica un porcentaje mayor a 0 y hasta 100 sobre el precio unitario.')
  })
})
