import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import PriceOverrideModal from '../PriceOverrideModal.vue'
import { saleApi } from '../../api/sale.api'
import type { AvailablePriceOption } from '../../interfaces/sale.types'

const onSubmit = vi.fn()

vi.mock('../../api/approval.api', () => ({
  loadApprovers: vi.fn(async () => ({
    source: 'approvers',
    approvers: [{ id: 'u-ana', name: 'Ana López', hasPin: true, lockedUntil: null }],
  })),
}))

vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ user: { id: 'u-me', name: 'Paola' }, userCan: () => false }),
}))

function approvalRequired() {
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
        referencePriceCents: 100000,
        kind: 'PRICE_OVERRIDE',
        itemId: 'item-1',
        itemIds: ['item-1'],
      },
    },
  })
}

vi.mock('../../api/sale.api', () => ({
  saleApi: {
    getAvailablePrices: vi.fn(),
  },
}))

function price(priceListId: string, priceListName: string, priceCents: number, isCurrent = false): AvailablePriceOption {
  return { priceListId, priceListName, priceCents, priceDecimal: priceCents / 100, currency: 'MXN', isCurrent }
}

// Board 05: PUBLICO is current, Mayoreo prices it, two lists have no price (0).
const BOARD_PRICES = [
  price('l-pub', 'PUBLICO', 124900, true),
  price('l-vet', 'Veterinarias', 0),
  price('l-may', 'Mayoreo', 113900),
  price('l-emp', 'Empleados', 0),
]

describe('PriceOverrideModal', () => {
  const stubs = {
    UModal: { template: '<div><slot name="body" /><slot /><slot name="footer" /></div>' },
    Modal: { template: '<div><slot name="body" /><slot /><slot name="footer" /></div>' },
    UAlert: { props: ['description'], template: '<p>{{ description }}</p>' },
    Alert: { props: ['description'], template: '<p>{{ description }}</p>' },
    UButton: {
      props: ['label', 'disabled'],
      emits: ['click'],
      template: '<button type="button" :disabled="disabled" @click="$emit(\'click\')">{{ label }}</button>',
    },
    Button: {
      props: ['label', 'disabled'],
      emits: ['click'],
      template: '<button type="button" :disabled="disabled" @click="$emit(\'click\')">{{ label }}</button>',
    },
    UIcon: { template: '<i />' },
    Icon: { template: '<i />' },
    UFormField: { template: '<div><slot /></div>' },
    FormField: { template: '<div><slot /></div>' },
    UInput: {
      props: ['modelValue'],
      emits: ['update:modelValue'],
      template: '<input type="text" v-bind="$attrs" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
    },
    Input: {
      props: ['modelValue'],
      emits: ['update:modelValue'],
      template: '<input type="text" v-bind="$attrs" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
    },
    UTextarea: {
      props: ['modelValue'],
      emits: ['update:modelValue'],
      template: '<textarea v-bind="$attrs" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
    },
    Textarea: {
      props: ['modelValue'],
      emits: ['update:modelValue'],
      template: '<textarea v-bind="$attrs" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
    },
  }

  const mounted: VueWrapper[] = []

  async function openModal(prices: AvailablePriceOption[] = BOARD_PRICES, extra: Record<string, unknown> = {}) {
    vi.mocked(saleApi.getAvailablePrices).mockResolvedValue({ saleId: 'sale-1', itemId: 'item-1', prices })
    const wrapper = mount(PriceOverrideModal, {
      props: { open: true, saleId: 'sale-1', itemId: 'item-1', onSubmit, ...extra },
      global: { stubs },
      attachTo: document.body,
    })
    mounted.push(wrapper)
    await flushPromises()
    return wrapper
  }

  const button = (wrapper: VueWrapper, text: string) =>
    wrapper.findAll('button').find((b) => b.text().trim() === text)
  const applyButton = (wrapper: VueWrapper) => wrapper.findAll('button').find((b) => b.text().startsWith('Aplicar'))!
  const row = (wrapper: VueWrapper, id: string) => wrapper.get(`[data-testid="price-option-${id}"]`)

  async function toManual(wrapper: VueWrapper) {
    await button(wrapper, 'Precio manual')!.trigger('click')
  }

  async function pickReason(wrapper: VueWrapper, label = 'Cliente frecuente') {
    await button(wrapper, label)!.trigger('click')
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    mounted.splice(0).forEach((wrapper) => wrapper.unmount())
    document.body.innerHTML = ''
  })

  // ── Load and the list mode ──────────────────────────────────────────────

  it('loads prices on open and preselects the current list', async () => {
    const wrapper = await openModal()

    expect(saleApi.getAvailablePrices).toHaveBeenCalledWith('sale-1', 'item-1')
    expect(row(wrapper, 'l-pub').attributes('aria-selected')).toBe('true')
    expect(row(wrapper, 'l-pub').text()).toContain('Actual')
    expect(row(wrapper, 'l-may').attributes('aria-selected')).toBe('false')
    expect(wrapper.text()).toContain('Lista de precios')
    expect(wrapper.text()).toContain('Precio manual')
  })

  it('renders the lists as full-row options, never radio inputs (DS: no radios for choices)', async () => {
    const wrapper = await openModal()

    expect(wrapper.find('input[type="radio"]').exists()).toBe(false)
    expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false)
    expect(wrapper.find('uradiogroup').exists()).toBe(false)
    const listbox = wrapper.get('[role="listbox"]')
    expect(listbox.findAll('[role="radio"]')).toHaveLength(0)
    expect(listbox.findAll('[role="option"]')).toHaveLength(4)
    // The old «Contexto del precio» card and «Desde lista / Personalizado» are gone.
    expect(wrapper.text()).not.toContain('Contexto del precio')
    expect(wrapper.text()).not.toContain('Personalizado')
  })

  it('shows each list as name … price with the difference against the current price', async () => {
    const wrapper = await openModal()

    const mayoreo = row(wrapper, 'l-may')
    expect(mayoreo.text()).toContain('Mayoreo')
    expect(mayoreo.text()).toContain('$1,139.00')
    expect(mayoreo.text()).toContain('−$110.00 · −8.8 %')
    expect(row(wrapper, 'l-pub').text()).toContain('$1,249.00')
    expect(wrapper.text()).not.toContain('40000')
  })

  it('disables lists whose price is 0 with «Sin precio en esta lista» and never offers $0.00', async () => {
    const wrapper = await openModal()

    for (const id of ['l-vet', 'l-emp']) {
      const option = row(wrapper, id)
      expect(option.attributes('aria-disabled')).toBe('true')
      expect(option.text()).toContain('Sin precio en esta lista')
      expect(option.text()).not.toContain('$0.00')
    }
    expect(wrapper.text()).not.toContain('$0.00')

    await row(wrapper, 'l-vet').trigger('click')
    expect(row(wrapper, 'l-vet').attributes('aria-selected')).toBe('false')
    expect(applyButton(wrapper).attributes('disabled')).toBeDefined()
    await wrapper.find('form').trigger('submit')
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('treats a list missing a price (negative or absent cents) as unavailable too', async () => {
    const wrapper = await openModal([
      price('l-pub', 'PUBLICO', 5000, true),
      { ...price('l-x', 'Rota', 0), priceCents: Number.NaN },
    ])
    expect(row(wrapper, 'l-x').attributes('aria-disabled')).toBe('true')
    expect(row(wrapper, 'l-x').text()).toContain('Sin precio en esta lista')
  })

  it('keeps Aplicar disabled while the current list is selected, with the reason', async () => {
    const wrapper = await openModal()

    expect(applyButton(wrapper).attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('Es el precio actual')
    await wrapper.find('form').trigger('submit')
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('selects another list with a click on the whole row and submits the same priceListId body', async () => {
    const wrapper = await openModal()

    await row(wrapper, 'l-may').trigger('click')
    expect(row(wrapper, 'l-may').attributes('aria-selected')).toBe('true')
    expect(row(wrapper, 'l-pub').attributes('aria-selected')).toBe('false')
    expect(applyButton(wrapper).attributes('disabled')).toBeUndefined()
    expect(applyButton(wrapper).text()).toBe('Aplicar Mayoreo · $1,139.00')

    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(onSubmit).toHaveBeenCalledWith('item-1', { priceListId: 'l-may' })
    expect(wrapper.emitted('update:open')).toEqual([[false]])
  })

  it('shows the selected state with a check mark, not color only', async () => {
    const wrapper = await openModal()
    await row(wrapper, 'l-may').trigger('click')
    expect(row(wrapper, 'l-may').find('[data-testid="price-option-check"]').exists()).toBe(true)
    expect(row(wrapper, 'l-pub').find('[data-testid="price-option-check"]').exists()).toBe(false)
  })

  // ── Keyboard ────────────────────────────────────────────────────────────

  it('moves the selection with the arrows, skipping lists without price, and applies with Enter', async () => {
    const wrapper = await openModal()
    const listbox = wrapper.get('[role="listbox"]')

    await listbox.trigger('keydown', { key: 'ArrowDown' })
    expect(row(wrapper, 'l-may').attributes('aria-selected')).toBe('true')
    expect(listbox.attributes('aria-activedescendant')).toBe(row(wrapper, 'l-may').attributes('id'))

    // Down again wraps over the two lists without price back to PUBLICO.
    await listbox.trigger('keydown', { key: 'ArrowDown' })
    expect(row(wrapper, 'l-pub').attributes('aria-selected')).toBe('true')

    await listbox.trigger('keydown', { key: 'ArrowUp' })
    expect(row(wrapper, 'l-may').attributes('aria-selected')).toBe('true')

    await listbox.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(onSubmit).toHaveBeenCalledWith('item-1', { priceListId: 'l-may' })
  })

  it('does nothing on Enter while the current list is selected', async () => {
    const wrapper = await openModal()
    await wrapper.get('[role="listbox"]').trigger('keydown', { key: 'Enter' })
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('switches mode with M and L from the list', async () => {
    const wrapper = await openModal()
    await wrapper.get('[role="listbox"]').trigger('keydown', { key: 'm' })
    expect(wrapper.find('[data-testid="price-override-input"]').exists()).toBe(true)
    await wrapper.get('form').trigger('keydown', { key: 'l' })
    expect(wrapper.find('[role="listbox"]').exists()).toBe(true)
  })

  it('returns focus to the opener when it closes', async () => {
    const opener = document.createElement('button')
    opener.textContent = '⋮'
    document.body.append(opener)
    opener.focus()

    const wrapper = await openModal()
    ;(wrapper.get('[role="listbox"]').element as HTMLElement).focus()
    await button(wrapper, 'Cancelar')!.trigger('click')
    await flushPromises()

    expect(wrapper.emitted('update:open')).toEqual([[false]])
    expect(document.activeElement).toBe(opener)
  })

  it('returns focus to the menu trigger when opened from a menu item that goes away', async () => {
    document.body.innerHTML =
      '<button id="row-menu-trigger">⋮</button><div role="menu" aria-labelledby="row-menu-trigger"><button id="item">Cambiar precio</button></div>'
    ;(document.getElementById('item') as HTMLElement).focus()

    const wrapper = await openModal()
    // The menu closes (its item leaves the DOM) before the dialog does.
    document.querySelector('[role="menu"]')!.remove()
    await button(wrapper, 'Cancelar')!.trigger('click')
    await flushPromises()

    expect(document.activeElement?.id).toBe('row-menu-trigger')
  })

  // ── Manual mode ─────────────────────────────────────────────────────────

  it('shows the live difference against the current price while typing', async () => {
    const wrapper = await openModal()
    await toManual(wrapper)

    await wrapper.get('[data-testid="price-override-input"]').setValue('1100')
    expect(wrapper.text()).toContain('Diferencia frente a PUBLICO ($1,249.00)')
    expect(wrapper.text()).toContain('−$149.00 · −11.9 %')
  })

  it('requires a reason in manual mode before Aplicar enables', async () => {
    const wrapper = await openModal()
    await toManual(wrapper)
    await wrapper.get('[data-testid="price-override-input"]').setValue('1100')

    expect(applyButton(wrapper).attributes('disabled')).toBeDefined()
    await wrapper.find('form').trigger('submit')
    expect(onSubmit).not.toHaveBeenCalled()

    await pickReason(wrapper)
    expect(applyButton(wrapper).attributes('disabled')).toBeUndefined()
  })

  it('«Otro» needs a written reason', async () => {
    const wrapper = await openModal()
    await toManual(wrapper)
    await wrapper.get('[data-testid="price-override-input"]').setValue('1100')
    await pickReason(wrapper, 'Otro')

    expect(applyButton(wrapper).attributes('disabled')).toBeDefined()
    await wrapper.get('[data-testid="price-override-reason-other"]').setValue('   ')
    expect(applyButton(wrapper).attributes('disabled')).toBeDefined()
    await wrapper.get('[data-testid="price-override-reason-other"]').setValue('Ajuste de caja')
    expect(applyButton(wrapper).attributes('disabled')).toBeUndefined()
  })

  it('sends the manual body with the chosen reason at the top level (handoff 44 §4, L8)', async () => {
    const wrapper = await openModal()
    await toManual(wrapper)
    await wrapper.get('[data-testid="price-override-input"]').setValue('500')
    await pickReason(wrapper)

    await wrapper.find('form').trigger('submit')
    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(onSubmit.mock.calls[0]).toEqual(['item-1', { customPriceCents: 50000, reason: 'Cliente frecuente' }])
  })

  it('sends the written «Otro» reason trimmed, and needs at least 3 characters', async () => {
    const wrapper = await openModal()
    await toManual(wrapper)
    await wrapper.get('[data-testid="price-override-input"]').setValue('500')
    await pickReason(wrapper, 'Otro')
    await wrapper.get('[data-testid="price-override-reason-other"]').setValue(' ab ')
    expect(applyButton(wrapper).attributes('disabled')).toBeDefined()

    await wrapper.get('[data-testid="price-override-reason-other"]').setValue('  Ajuste de caja ')
    await wrapper.find('form').trigger('submit')
    expect(onSubmit.mock.calls[0]).toEqual(['item-1', { customPriceCents: 50000, reason: 'Ajuste de caja' }])
  })

  it('caps the written reason at 200 characters', async () => {
    const wrapper = await openModal()
    await toManual(wrapper)
    await pickReason(wrapper, 'Otro')
    expect(wrapper.get('[data-testid="price-override-reason-other"]').attributes('maxlength')).toBe('200')
  })

  it('keeps Aplicar disabled when the manual price equals the current price', async () => {
    const wrapper = await openModal()
    await toManual(wrapper)
    await wrapper.get('[data-testid="price-override-input"]').setValue('1249')
    await pickReason(wrapper)

    expect(applyButton(wrapper).attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('Es el precio actual')
  })

  it('blocks a zero manual price', async () => {
    const wrapper = await openModal()
    await toManual(wrapper)
    await wrapper.get('[data-testid="price-override-input"]').setValue('0')
    await pickReason(wrapper)

    await wrapper.find('form').trigger('submit')
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('submits on Enter in the money field once a reason is chosen', async () => {
    const wrapper = await openModal()
    await toManual(wrapper)
    await pickReason(wrapper)
    const input = wrapper.get('[data-testid="price-override-input"]')
    await input.setValue('500')
    await input.trigger('keydown', { key: 'Enter' })

    expect(onSubmit).toHaveBeenCalledWith('item-1', { customPriceCents: 50000, reason: 'Cliente frecuente' })
  })

  // T22/S18: the custom price is read with the one money rule, never 100×.
  it.each([
    ['70.55', 7055],
    ['70,55', 7055],
    ['1,234.50', 123450],
  ])('sends %j typed as the custom price as %i cents', async (text, cents) => {
    const wrapper = await openModal()
    await toManual(wrapper)
    await pickReason(wrapper)

    await wrapper.get('[data-testid="price-override-input"]').setValue(text)
    await wrapper.find('form').trigger('submit')

    expect(onSubmit).toHaveBeenCalledWith('item-1', { customPriceCents: cents, reason: 'Cliente frecuente' })
  })

  it.each([
    ['1.005', 'Usa como máximo dos decimales, por ejemplo 70.55.'],
    ['0,100', 'Escribe el monto con punto para los centavos, por ejemplo 70.55.'],
    ['12abc', 'Escribe solo el monto en números, por ejemplo 70.55.'],
  ])('shows the money error for %j and sends nothing', async (text, error) => {
    const wrapper = await openModal()
    await toManual(wrapper)
    await pickReason(wrapper)
    const input = wrapper.get('[data-testid="price-override-input"]')

    await input.setValue('500')
    await input.setValue(text)
    await input.trigger('blur')

    expect(wrapper.text()).toContain(error)
    expect(applyButton(wrapper).attributes('disabled')).toBeDefined()
    await wrapper.find('form').trigger('submit')
    await input.trigger('keydown', { key: 'Enter' })
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('drops the manual field error when the field is hidden and shown again', async () => {
    const wrapper = await openModal()
    await toManual(wrapper)
    await pickReason(wrapper)

    await wrapper.get('[data-testid="price-override-input"]').setValue('500')
    await wrapper.get('[data-testid="price-override-input"]').setValue('12abc')
    await wrapper.get('[data-testid="price-override-input"]').trigger('blur')
    expect(applyButton(wrapper).attributes('disabled')).toBeDefined()

    await button(wrapper, 'Lista de precios')!.trigger('click')
    await toManual(wrapper)

    expect((wrapper.get('[data-testid="price-override-input"]').element as HTMLInputElement).value).toBe('500.00')
    expect(applyButton(wrapper).attributes('disabled')).toBeUndefined()
    await wrapper.find('form').trigger('submit')
    expect(onSubmit).toHaveBeenCalledWith('item-1', { customPriceCents: 50000, reason: 'Cliente frecuente' })
  })

  // ── Errors ──────────────────────────────────────────────────────────────

  it('shows load error and retries successfully', async () => {
    vi.mocked(saleApi.getAvailablePrices)
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce({ saleId: 'sale-1', itemId: 'item-1', prices: BOARD_PRICES })

    const wrapper = mount(PriceOverrideModal, {
      props: { open: true, saleId: 'sale-1', itemId: 'item-1', onSubmit },
      global: { stubs },
    })
    mounted.push(wrapper)
    await flushPromises()
    expect(wrapper.text()).toContain('No se pudieron cargar los precios disponibles.')

    await button(wrapper, 'Reintentar')!.trigger('click')
    await flushPromises()

    expect(saleApi.getAvailablePrices).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('PUBLICO')
    expect(wrapper.text()).not.toContain('No se pudieron cargar los precios disponibles.')
  })

  it('shows submit error and clears it after a successful retry', async () => {
    onSubmit.mockRejectedValueOnce(new Error('conflict')).mockResolvedValueOnce(undefined)
    const wrapper = await openModal()
    await row(wrapper, 'l-may').trigger('click')

    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('No se pudo aplicar el cambio de precio.')

    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).not.toContain('No se pudo aplicar el cambio de precio.')
    expect(onSubmit).toHaveBeenCalledTimes(2)
  })

  // ── Manager approval (handoff 44 §4) ────────────────────────────────────

  it('shows no manager step until the server asks for it', async () => {
    const wrapper = await openModal()
    expect(wrapper.find('[data-testid="manager-approval"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('gerente')
  })

  async function manualRejectedWithApproval(prices = BOARD_PRICES) {
    onSubmit.mockRejectedValueOnce(approvalRequired())
    const wrapper = await openModal(prices)
    await toManual(wrapper)
    await wrapper.get('[data-testid="price-override-input"]').setValue('700')
    await pickReason(wrapper, 'Igualar precio de otra tienda')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    return wrapper
  }

  it('opens the manager step on 422 APPROVAL_REQUIRED, with the numbers and the chosen reason', async () => {
    const wrapper = await manualRejectedWithApproval()

    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(wrapper.find('[data-testid="manager-approval"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="approval-summary"]').text()).toContain('30 %')
    expect(wrapper.get('[data-testid="approval-summary"]').text()).toContain('20 %')
    expect((wrapper.get('[data-testid="approval-reason"]').element as HTMLInputElement).value).toBe(
      'Igualar precio de otra tienda',
    )
    expect(wrapper.text()).not.toContain('No se pudo aplicar el cambio de precio.')
    expect(wrapper.emitted('update:open')).toBeUndefined()
  })

  it('re-sends the same body plus reason and approval exactly once, then closes', async () => {
    const wrapper = await manualRejectedWithApproval()
    const sent: string[] = []
    onSubmit.mockImplementationOnce(async (_id: string, body: unknown) => {
      sent.push(JSON.stringify(body))
    })

    await wrapper.get('[data-testid="approver-u-ana"]').trigger('click')
    await wrapper.get('[data-testid="approval-pin"]').setValue('4821')
    const confirm = wrapper.findAll('button').find((b) => b.text().includes('Autorizar y aplicar'))!
    await confirm.trigger('click')
    await flushPromises()
    // The re-send and the close go through several microtask hops; under a loaded full-suite run a
    // single flush was not always enough (flaky failure in the full run, green alone).
    await vi.waitFor(() => expect(wrapper.emitted('update:open')).toEqual([[false]]))

    expect(onSubmit).toHaveBeenCalledTimes(2)
    expect(onSubmit.mock.calls[1]![0]).toBe('item-1')
    expect(JSON.parse(sent[0]!)).toEqual({
      customPriceCents: 70000,
      reason: 'Igualar precio de otra tienda',
      approval: { approverUserId: 'u-ana', pin: '4821' },
    })
    expect(wrapper.emitted('update:open')).toEqual([[false]])
    expect(JSON.stringify(wrapper.emitted())).not.toContain('4821')
  })

  it('never opens the manager step for a price list choice', async () => {
    onSubmit.mockRejectedValueOnce(approvalRequired())
    const wrapper = await openModal()
    await row(wrapper, 'l-may').trigger('click')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(onSubmit.mock.calls[0]).toEqual(['item-1', { priceListId: 'l-may' }])
    expect(wrapper.find('[data-testid="manager-approval"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('No se pudo aplicar el cambio de precio.')
  })

  // bulk-selling verify L6 (handoff 73 §9.2): a weight line's price is per kg / l.
  it('a weight line reads «Precio por kg», never «Precio por unidad»', async () => {
    const wrapper = await openModal(BOARD_PRICES, { productName: 'Croqueta', currentUnitPriceCents: 8000, unitLabel: 'kg', quantityText: '0.400 kg' })
    expect(wrapper.text()).toContain('Precio por kg')
    expect(wrapper.text()).not.toContain('Precio por unidad')
  })
})
