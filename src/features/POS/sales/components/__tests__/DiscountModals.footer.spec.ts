// Browser recheck N6 (system «Dialog footer sizing», «Segmented geometry»): the discount dialogs had a
// left-aligned footer with a soft «Cancelar» and the kind as two 32px buttons. Now the footer row is
// full width and right aligned, «Cancelar» outline then the confirmation, and the kind is HfSegmented.
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import GlobalDiscountModal from '../GlobalDiscountModal.vue'
import ItemDiscountModal from '../ItemDiscountModal.vue'
import HfSegmented from '@/core/shared/components/form/HfSegmented.vue'

vi.mock('../../api/approval.api', () => ({ loadApprovers: vi.fn(async () => ({ source: 'approvers', approvers: [] })) }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ user: { id: 'u-me', name: 'Paola' }, userCan: () => false }),
}))

const buttonStub = {
  props: ['label', 'variant', 'disabled'],
  emits: ['click'],
  template: '<button :data-variant="variant" :disabled="disabled" @click="$emit(\'click\')">{{ label }}<slot /></button>',
}
const modalStub = { template: '<div><slot name="body" /><footer data-testid="footer"><slot name="footer" /></footer></div>' }
const stubs = {
  UModal: modalStub,
  Modal: modalStub,
  UButton: buttonStub,
  Button: buttonStub,
  UFormField: { template: '<div><slot /></div>' },
  FormField: { template: '<div><slot /></div>' },
  UInput: true,
  Input: true,
  UAlert: true,
  Alert: true,
  UIcon: true,
  Icon: true,
}

const item = {
  id: 'item-1', productId: 'p1', variantId: null, productName: 'Arnés', variantName: null,
  quantity: 1, unitPriceCents: 10000, unitPriceCurrency: 'MXN' as const,
}

describe.each([
  ['GlobalDiscountModal', () => mount(GlobalDiscountModal, { props: { open: true, itemCount: 2, hasExistingDiscounts: false, onApplyGlobalDiscount: vi.fn() }, global: { stubs } })],
  ['ItemDiscountModal', () => mount(ItemDiscountModal, { props: { open: true, item, onApplyDiscount: vi.fn() }, global: { stubs } })],
] as const)('%s footer and kind', (_name, mountModal) => {
  it('right-aligns a full-width footer with an outline «Cancelar» first', () => {
    const wrapper = mountModal()
    const row = wrapper.get('[data-testid="footer"] > div')
    expect(row.classes()).toEqual(expect.arrayContaining(['w-full', 'justify-end']))
    const buttons = row.findAll('button')
    expect(buttons[0]!.text()).toBe('Cancelar')
    expect(buttons[0]!.attributes('data-variant')).toBe('outline')
  })

  it('picks the discount kind with the segmented control', () => {
    const wrapper = mountModal()
    expect(wrapper.findComponent(HfSegmented).exists()).toBe(true)
  })
})
