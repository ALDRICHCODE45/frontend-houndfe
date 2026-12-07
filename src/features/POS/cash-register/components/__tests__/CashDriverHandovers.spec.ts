// ODD owner-decisions-permissions T4 — handoff 63 §3.4/§3.5: the cashier receives a driver's cash
// into their OWN open till (update:DriverCashHandover); notes on any difference.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'

const handovers = {
  allowed: ref(true),
  items: ref<Record<string, unknown>[]>([]),
  isLoading: ref(false),
  isError: ref(false),
  refetch: vi.fn(),
}
const receiveMock = vi.fn()
vi.mock('@/features/delivery-routes/composables/useDriverCash', () => ({
  useDriverCashHandovers: () => handovers,
  useReceiveDriverCashHandover: () => ({ mutateAsync: receiveMock, isPending: computed(() => false) }),
}))
let keyCounter = 0
vi.mock('@/features/POS/sales/utils/idempotency.utils', () => ({ newIdempotencyKey: () => `attempt-${++keyCounter}` }))

import CashDriverHandovers from '../CashDriverHandovers.vue'

const UButton = defineComponent({
  name: 'UButton', inheritAttrs: false, props: { label: String, disabled: Boolean, loading: Boolean }, emits: ['click'],
  setup(props, { attrs, emit, slots }) { return () => h('button', { ...attrs, type: 'button', disabled: props.disabled, onClick: () => emit('click') }, props.label ?? slots.default?.()) },
})
const UTextarea = defineComponent({
  name: 'UTextarea', inheritAttrs: false, props: { modelValue: String }, emits: ['update:modelValue'],
  setup(props, { attrs, emit }) { return () => h('textarea', { ...attrs, value: props.modelValue, onInput: (e: Event) => emit('update:modelValue', (e.target as HTMLTextAreaElement).value) }) },
})
const HfMoneyInput = defineComponent({
  name: 'HfMoneyInput', inheritAttrs: false, props: { modelValue: Number }, emits: ['update:modelValue', 'validation'],
  setup(props, { attrs, emit }) { return () => h('input', { ...attrs, value: props.modelValue == null ? '' : String(props.modelValue), onInput: (e: Event) => { const v = (e.target as HTMLInputElement).value ; emit('update:modelValue', v === '' ? null : Number(v)) } }) },
})

const TILL = '9b0e0000-0000-4000-8000-000000000001'
function mountList(props: Record<string, unknown> = {}) {
  return mount(CashDriverHandovers, {
    props: { openSessionId: TILL, currentUserId: 'cashier-1', ...props },
    global: { stubs: { UButton, UTextarea, HfMoneyInput, UIcon: { template: '<i />' } } },
  })
}

const HANDOVER = {
  id: 'h1', status: 'PENDING', driver: { id: 'd1', name: 'Rafa Repartidor' }, expectedCents: 35000, declaredCents: 34500,
  receivedCents: null, differenceCents: null, expectedDifferenceCents: null, shortfallCents: null, entryCount: 2,
  cashSessionId: null, receivedBy: null, notes: 'Faltaron 5 pesos de cambio', receiptNotes: null,
  createdAt: '2026-12-06T18:00:00.000Z', receivedAt: null,
}
const EXACT = { ...HANDOVER, id: 'h2', driver: { id: 'd2', name: 'Lupe' }, expectedCents: 10000, declaredCents: 10000, notes: null }

beforeEach(() => {
  receiveMock.mockReset()
  keyCounter = 0
  handovers.allowed.value = true
  handovers.items.value = [HANDOVER, EXACT]
  handovers.isError.value = false
})

describe('CashDriverHandovers', () => {
  it('without update:DriverCashHandover renders nothing', () => {
    handovers.allowed.value = false
    expect(mountList().find('[data-testid="cash-driver-handovers"]').exists()).toBe(false)
  })

  it('lists the pending handovers: driver, declared amount and the expected amount when it differs', () => {
    const w = mountList()
    const row = w.get('[data-testid="cash-driver-handover-h1"]')
    expect(row.text()).toContain('Rafa Repartidor')
    expect(row.text()).toContain('$345.00')
    expect(row.text()).toContain('$350.00')
    expect(row.text()).toContain('Faltaron 5 pesos de cambio')
  })

  it('without an own open till «Recibir» is disabled and says why', () => {
    const w = mountList({ openSessionId: null })
    expect(w.get('[data-testid="cash-driver-receive-h1"]').attributes('disabled')).toBeDefined()
    expect(w.get('[data-testid="cash-driver-no-till"]').text()).toContain('Abre tu caja')
  })

  it('never offers to receive one\'s own handover', () => {
    handovers.items.value = [{ ...HANDOVER, driver: { id: 'cashier-1', name: 'Yo' } }]
    expect(mountList().find('[data-testid="cash-driver-receive-h1"]').exists()).toBe(false)
  })

  it('receives an exact handover into the own open till with an Idempotency-Key, no note needed', async () => {
    receiveMock.mockResolvedValue({ ...EXACT, status: 'RECEIVED' })
    const w = mountList()
    await w.get('[data-testid="cash-driver-receive-h2"]').trigger('click')
    expect((w.get('[data-testid="cash-driver-received"]').element as HTMLInputElement).value).toBe('10000')
    expect(w.find('[data-testid="cash-driver-notes-required"]').exists()).toBe(false)
    await w.get('[data-testid="cash-driver-submit"]').trigger('click')
    await flushPromises()
    expect(receiveMock).toHaveBeenCalledWith({
      id: 'h2',
      payload: { cashSessionId: TILL, receivedCents: 10000 },
      idempotencyKey: 'attempt-1',
    })
    expect(w.find('[data-testid="cash-driver-form"]').exists()).toBe(false)
    expect(w.get('[data-testid="cash-driver-success"]').text()).toContain('Recibiste $100.00')
  })

  it('requires a note when received ≠ expected even if it matches the declaration', async () => {
    receiveMock.mockResolvedValue({ ...HANDOVER, status: 'RECEIVED' })
    const w = mountList()
    await w.get('[data-testid="cash-driver-receive-h1"]').trigger('click')
    expect(w.get('[data-testid="cash-driver-notes-required"]').text()).toMatch(/nota/)
    expect(w.get('[data-testid="cash-driver-submit"]').attributes('disabled')).toBeDefined()
    await w.get('[data-testid="cash-driver-notes"]').setValue('  Conté 345  ')
    expect(w.get('[data-testid="cash-driver-submit"]').attributes('disabled')).toBeUndefined()
    await w.get('[data-testid="cash-driver-submit"]').trigger('click')
    await flushPromises()
    expect(receiveMock).toHaveBeenCalledWith({
      id: 'h1',
      payload: { cashSessionId: TILL, receivedCents: 34500, notes: 'Conté 345' },
      idempotencyKey: 'attempt-1',
    })
  })

  it('requires a note when the counted amount differs from an exact declaration', async () => {
    const w = mountList()
    await w.get('[data-testid="cash-driver-receive-h2"]').trigger('click')
    await w.get('[data-testid="cash-driver-received"]').setValue('9000')
    expect(w.find('[data-testid="cash-driver-notes-required"]').exists()).toBe(true)
    expect(w.get('[data-testid="cash-driver-submit"]').attributes('disabled')).toBeDefined()
  })

  it('shows the server reason inline and uses a new key on the next attempt', async () => {
    receiveMock.mockRejectedValueOnce({ response: { status: 409, data: { error: 'DRIVER_CASH_HANDOVER_ALREADY_RECEIVED' } } })
    receiveMock.mockResolvedValueOnce({ ...EXACT, status: 'RECEIVED' })
    const w = mountList()
    await w.get('[data-testid="cash-driver-receive-h2"]').trigger('click')
    await w.get('[data-testid="cash-driver-submit"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="cash-driver-error"]').text()).toContain('ya recibió')
    await w.get('[data-testid="cash-driver-submit"]').trigger('click')
    await flushPromises()
    expect(receiveMock.mock.calls.map((call) => call[0].idempotencyKey)).toEqual(['attempt-1', 'attempt-2'])
  })

  it('says when there is nothing to receive', () => {
    handovers.items.value = []
    expect(mountList().get('[data-testid="cash-driver-empty"]').text()).toContain('Sin efectivo de repartidores por recibir')
  })
})
