// ODD owner-decisions-permissions T4 — handoff 63 §3.1/§3.2: «Efectivo en tus manos» and
// «Entregar efectivo» for the driver (create:DriverCashHandover).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'

const mine = {
  allowed: ref(true),
  data: ref<Record<string, unknown> | null>(null),
  isLoading: ref(false),
  isError: ref(false),
  refetch: vi.fn(),
}
const createMock = vi.fn()
vi.mock('../../composables/useDriverCash', () => ({
  useMyDriverCash: () => mine,
  useCreateDriverCashHandover: () => ({ mutateAsync: createMock, isPending: computed(() => false) }),
}))
let keyCounter = 0
vi.mock('@/features/POS/sales/utils/idempotency.utils', () => ({ newIdempotencyKey: () => `attempt-${++keyCounter}` }))

import DriverCashCard from '../DriverCashCard.vue'

const UButton = defineComponent({
  name: 'UButton', inheritAttrs: false, props: { label: String, disabled: Boolean, loading: Boolean, color: String, variant: String, icon: String }, emits: ['click'],
  setup(props, { attrs, emit, slots }) { return () => h('button', { ...attrs, type: 'button', disabled: props.disabled, onClick: () => emit('click') }, props.label ?? slots.default?.()) },
})
const UTextarea = defineComponent({
  name: 'UTextarea', inheritAttrs: false, props: { modelValue: String, disabled: Boolean }, emits: ['update:modelValue'],
  setup(props, { attrs, emit }) { return () => h('textarea', { ...attrs, value: props.modelValue, onInput: (e: Event) => emit('update:modelValue', (e.target as HTMLTextAreaElement).value) }) },
})
const HfMoneyInput = defineComponent({
  name: 'HfMoneyInput', inheritAttrs: false, props: { modelValue: Number, disabled: Boolean }, emits: ['update:modelValue', 'validation'],
  setup(props, { attrs, emit }) { return () => h('input', { ...attrs, value: props.modelValue == null ? '' : String(props.modelValue), onInput: (e: Event) => { const v = (e.target as HTMLInputElement).value ; emit('update:modelValue', v === '' ? null : Number(v)) } }) },
})
const UFormField = defineComponent({ name: 'UFormField', props: { label: String, error: [String, Boolean], hint: String }, setup(props, { slots }) { return () => h('label', [props.label, slots.default?.(), props.error ? h('p', { 'data-testid': 'field-error' }, String(props.error)) : null]) } })

function mountCard(props: Record<string, unknown> = {}) {
  return mount(DriverCashCard, {
    props,
    global: { stubs: { UButton, UTextarea, HfMoneyInput, UFormField, UIcon: { template: '<i />' } } },
  })
}

const MINE = { driverUserId: 'd1', pendingCents: 35000, availableCents: 35000, inPendingHandoverCents: 0, since: '2026-12-06T15:02:11.000Z', entries: [], pendingHandovers: [] }

beforeEach(() => {
  createMock.mockReset()
  keyCounter = 0
  mine.allowed.value = true
  mine.data.value = { ...MINE }
  mine.isError.value = false
  mine.isLoading.value = false
})

describe('DriverCashCard', () => {
  it('without create:DriverCashHandover renders nothing', () => {
    mine.allowed.value = false
    const w = mountCard()
    expect(w.find('[data-testid="driver-cash-card"]').exists()).toBe(false)
  })

  it('shows «Efectivo en tus manos» with the amount from GET /driver-cash/me', () => {
    const w = mountCard()
    expect(w.get('[data-testid="driver-cash-card"]').text()).toContain('Efectivo en tus manos')
    expect(w.get('[data-testid="driver-cash-amount"]').text()).toBe('$350.00')
    expect(w.get('[data-testid="driver-cash-hand-over"]').text()).toBe('Entregar efectivo')
  })

  it('says what already waits for a cashier and hides «Entregar» when nothing is left to hand over', () => {
    mine.data.value = { ...MINE, availableCents: 0, inPendingHandoverCents: 35000 }
    const w = mountCard()
    expect(w.get('[data-testid="driver-cash-waiting"]').text()).toContain('$350.00 esperando a que un cajero lo reciba')
    expect(w.find('[data-testid="driver-cash-hand-over"]').exists()).toBe(false)
  })

  it('with nothing pending says so; hideWhenEmpty hides the card', () => {
    mine.data.value = { ...MINE, pendingCents: 0, availableCents: 0 }
    expect(mountCard().get('[data-testid="driver-cash-card"]').text()).toContain('No tienes efectivo de rutas por entregar.')
    expect(mountCard({ hideWhenEmpty: true }).find('[data-testid="driver-cash-card"]').exists()).toBe(false)
  })

  it('hands over the declared amount with an Idempotency-Key; the note is optional', async () => {
    createMock.mockResolvedValue({ id: 'h1', status: 'PENDING' })
    const w = mountCard()
    await w.get('[data-testid="driver-cash-hand-over"]').trigger('click')
    expect((w.get('[data-testid="driver-cash-declared"]').element as HTMLInputElement).value).toBe('35000')
    await w.get('[data-testid="driver-cash-submit"]').trigger('click')
    await flushPromises()
    expect(createMock).toHaveBeenCalledWith({ payload: { declaredCents: 35000 }, idempotencyKey: 'attempt-1' })
    expect(w.find('[data-testid="driver-cash-form"]').exists()).toBe(false)
    expect(w.get('[data-testid="driver-cash-success"]').text()).toContain('Entrega registrada')
  })

  it('suggests a note when the counted amount differs and sends it', async () => {
    createMock.mockResolvedValue({ id: 'h1' })
    const w = mountCard()
    await w.get('[data-testid="driver-cash-hand-over"]').trigger('click')
    await w.get('[data-testid="driver-cash-declared"]').setValue('34500')
    expect(w.get('[data-testid="driver-cash-difference-hint"]').text()).toContain('explícalo en la nota')
    await w.get('[data-testid="driver-cash-notes"]').setValue(' Faltó cambio ')
    await w.get('[data-testid="driver-cash-submit"]').trigger('click')
    await flushPromises()
    expect(createMock).toHaveBeenCalledWith({ payload: { declaredCents: 34500, notes: 'Faltó cambio' }, idempotencyKey: 'attempt-1' })
  })

  it('a new attempt after an answered failure uses a new key; an unanswered one reuses it', async () => {
    createMock.mockRejectedValueOnce(new Error('Network Error'))
    createMock.mockRejectedValueOnce({ response: { status: 422, data: { error: 'DRIVER_CASH_NOTHING_TO_HAND_OVER' } } })
    createMock.mockResolvedValueOnce({ id: 'h1' })
    const w = mountCard()
    await w.get('[data-testid="driver-cash-hand-over"]').trigger('click')
    await w.get('[data-testid="driver-cash-submit"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="driver-cash-retry-hint"]').exists()).toBe(true)
    await w.get('[data-testid="driver-cash-submit"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="driver-cash-error"]').text()).toMatch(/No tienes efectivo/)
    await w.get('[data-testid="driver-cash-submit"]').trigger('click')
    await flushPromises()
    expect(createMock.mock.calls.map((call) => call[0].idempotencyKey)).toEqual(['attempt-1', 'attempt-1', 'attempt-2'])
  })

  it('cannot submit without an amount', async () => {
    const w = mountCard()
    await w.get('[data-testid="driver-cash-hand-over"]').trigger('click')
    await w.get('[data-testid="driver-cash-declared"]').setValue('')
    expect(w.get('[data-testid="driver-cash-submit"]').attributes('disabled')).toBeDefined()
  })
})
