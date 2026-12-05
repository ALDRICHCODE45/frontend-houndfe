import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import QuotationPriceOverrideModal from '../QuotationPriceOverrideModal.vue'
import type { QuotationItemResponseDto } from '../../interfaces/quotation.types'

// Stub Nuxt UI primitives so the test stays focused on the modal's logic.
// Matches the pattern used by QuotationSendDialog / QuotationCancelDialog and
// the sales module's PriceOverrideModal tests.
const modalStub = {
  props: ['open', 'title', 'dismissible', 'close', 'ui'],
  emits: ['update:open'],
  template:
    '<div data-testid="price-override-modal"><slot name="body" /><slot name="footer" /></div>',
}
const buttonStub = {
  props: ['label', 'color', 'variant', 'loading', 'disabled'],
  emits: ['click'],
  template:
    '<button :disabled="disabled" :data-loading="loading" @click="$emit(\'click\')">{{ label }}<slot /></button>',
}
const stubs = {
  UModal: modalStub,
  Modal: modalStub,
  UButton: buttonStub,
  Button: buttonStub,
  UFormField: { template: '<div><slot /></div>' },
  FormField: { template: '<div><slot /></div>' },
  UInput: {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template:
      '<input type="text" v-bind="$attrs" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
  Input: {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template:
      '<input type="text" v-bind="$attrs" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
  UAlert: { props: ['description'], template: '<p>{{ description }}</p>' },
  Alert: { props: ['description'], template: '<p>{{ description }}</p>' },
}

function makeItem(overrides: Partial<QuotationItemResponseDto> = {}): QuotationItemResponseDto {
  return {
    id: 'item-1',
    productId: 'product-1',
    variantId: null,
    productName: 'Playera M',
    variantName: null,
    quantity: 1,
    product: { id: 'product-1', name: 'Playera M', sku: 'SKU-1', imageUrl: null },
    variant: null,
    unitPriceCents: 15000,
    priceSource: 'PRICE_LIST',
    discountType: null,
    discountValue: null,
    discountAmountCents: 0,
    discountTitle: null,
    promotionId: null,
    manuallyAdjusted: false,
    overrideNote: null,
    createdAt: '2026-08-01T00:00:00.000Z',
    updatedAt: '2026-08-01T00:00:00.000Z',
    ...overrides,
  }
}

function mountModal(
  props: Partial<{
    open: boolean
    item: QuotationItemResponseDto
    onSubmit: (itemId: string, unitPriceCents: number) => Promise<unknown>
  }> = {},
) {
  return mount(QuotationPriceOverrideModal, {
    props: {
      open: true,
      item: makeItem(),
      onSubmit: vi.fn().mockResolvedValue(undefined),
      ...props,
    },
    global: { stubs },
  })
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('QuotationPriceOverrideModal — render', () => {
  it('renders the modal with the product name and current unit price when open', () => {
    const wrapper = mountModal()

    expect(wrapper.find('[data-testid="price-override-modal"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Playera M')
    const currentPrice = wrapper.get('[data-testid="price-override-current-price"]')
    expect(currentPrice.text()).toContain('$150.00')
  })

  it('disables the submit button while the input is empty', () => {
    const wrapper = mountModal()

    const submit = wrapper.find('[data-testid="price-override-submit"]')
    expect((submit.element as HTMLButtonElement).disabled).toBe(true)
  })

  it('opts the teleported modal content into the feature form-portal boundary', () => {
    const wrapper = mountModal()

    expect(wrapper.findComponent(modalStub).props('ui')).toEqual({
      content: 'hf-theme hf-ui hf-form-overlay quotations-workspace-portal',
    })
    // Validation state is untouched by the presentation opt-in.
    expect(wrapper.find('[data-testid="price-override-error"]').exists()).toBe(false)
  })
})

describe('QuotationPriceOverrideModal — validation', () => {
  it('shows a validation error and does NOT submit when the value is invalid', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    const wrapper = mountModal({ onSubmit })

    await wrapper.get('[data-testid="price-override-input"]').setValue('0')
    await wrapper.get('form#quotation-price-override-form').trigger('submit')
    await flushPromises()

    expect(wrapper.find('[data-testid="price-override-error"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Ingresa un precio válido mayor a 0.')
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('does not render the validation error before a submit attempt', () => {
    const wrapper = mountModal()

    expect(wrapper.find('[data-testid="price-override-error"]').exists()).toBe(false)
  })
})

describe('QuotationPriceOverrideModal — submit', () => {
  it('calls onSubmit with the item id and cents on a valid submit', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    const wrapper = mountModal({ onSubmit })

    await wrapper.get('[data-testid="price-override-input"]').setValue('199.50')
    await flushPromises()
    await wrapper.get('form#quotation-price-override-form').trigger('submit')
    await flushPromises()

    expect(onSubmit).toHaveBeenCalledWith('item-1', 19950)
  })

  it('emits update:open false after a successful submit', async () => {
    const wrapper = mountModal()

    await wrapper.get('[data-testid="price-override-input"]').setValue('300')
    await flushPromises()
    await wrapper.get('form#quotation-price-override-form').trigger('submit')
    await flushPromises()

    expect(wrapper.emitted('update:open')).toEqual([[false]])
  })

  it('does NOT emit update:open when the submit promise rejects', async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error('boom'))
    const wrapper = mountModal({ onSubmit })

    await wrapper.get('[data-testid="price-override-input"]').setValue('300')
    await flushPromises()
    await wrapper.get('form#quotation-price-override-form').trigger('submit')
    await flushPromises()

    expect(wrapper.emitted('update:open')).toBeUndefined()
    expect(wrapper.text()).toContain('No se pudo aplicar el cambio de precio.')
  })
})

// T22/S18: the price is read with the one money rule, never 100×.
describe('QuotationPriceOverrideModal — money rule', () => {
  it.each([
    ['70.55', 7055],
    ['70,55', 7055],
    ['1,234.50', 123450],
  ])('sends %j as %i cents', async (text, cents) => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    const wrapper = mountModal({ onSubmit })

    await wrapper.get('[data-testid="price-override-input"]').setValue(text)
    await wrapper.get('form#quotation-price-override-form').trigger('submit')
    await flushPromises()

    expect(onSubmit).toHaveBeenCalledWith('item-1', cents)
  })

  it.each([
    ['1.005', 'Usa como máximo dos decimales, por ejemplo 70.55.'],
    ['0,100', 'Escribe el monto con punto para los centavos, por ejemplo 70.55.'],
    ['12abc', 'Escribe solo el monto en números, por ejemplo 70.55.'],
  ])('shows the money error for %j and sends nothing', async (text, error) => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    const wrapper = mountModal({ onSubmit })
    const input = wrapper.get('[data-testid="price-override-input"]')

    await input.setValue('500')
    await input.setValue(text)
    await input.trigger('blur')

    expect(wrapper.text()).toContain(error)
    expect((wrapper.get('[data-testid="price-override-submit"]').element as HTMLButtonElement).disabled).toBe(true)
    await wrapper.get('form#quotation-price-override-form').trigger('submit')
    await input.trigger('keydown.enter')
    await flushPromises()
    expect(onSubmit).not.toHaveBeenCalled()
  })
})

describe('QuotationPriceOverrideModal — reset on reopen', () => {
  it('resets the price input and validation error when reopened', async () => {
    const wrapper = mountModal()

    await wrapper.get('[data-testid="price-override-input"]').setValue('0')
    await wrapper.get('form#quotation-price-override-form').trigger('submit')
    await flushPromises()
    expect(wrapper.find('[data-testid="price-override-error"]').exists()).toBe(true)

    await wrapper.setProps({ open: false })
    await wrapper.setProps({ open: true })
    await flushPromises()

    const input = wrapper.get('[data-testid="price-override-input"]')
    const element = input.element as HTMLInputElement
    const value = input.attributes('value') ?? element.value
    expect(String(value)).toBe('')
    expect(wrapper.find('[data-testid="price-override-error"]').exists()).toBe(false)
  })
})

// D17 / COT-07 (partial): the API cannot authorize a manual price at quote time
// yet (blocked on backend), so the seller is warned before promising it.
describe('QuotationPriceOverrideModal — lower price warning (D17)', () => {
  it('warns that a lower price may need a manager PIN when converting to a sale', async () => {
    const wrapper = mountModal({ item: makeItem({ unitPriceCents: 16900 }) })
    await wrapper.get('[data-testid="price-override-input"]').setValue('150')
    await flushPromises()
    expect(wrapper.get('[data-testid="price-override-approval-note"]').text()).toContain(
      'autorización de un gerente con PIN',
    )
  })

  it('says nothing when the price goes up', async () => {
    const wrapper = mountModal({ item: makeItem({ unitPriceCents: 16900 }) })
    await wrapper.get('[data-testid="price-override-input"]').setValue('200')
    await flushPromises()
    expect(wrapper.find('[data-testid="price-override-approval-note"]').exists()).toBe(false)
  })
})
