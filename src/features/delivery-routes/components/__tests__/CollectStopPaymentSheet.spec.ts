// CollectStopPaymentSheet.spec.ts — handoff 48 §3.2 (D24 / ENVIOS-05): the driver collects the
// stop balance at the door. Methods come from the existing catalog API (4 fixed + active customs),
// the payment goes to POST /delivery-routes/:id/stops/:stopId/payments with an Idempotency-Key:
// a new key per attempt, the SAME key only to resend the same body after an unanswered request.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { computed, defineComponent, h, ref } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import CollectStopPaymentSheet from '../CollectStopPaymentSheet.vue'
import { DELIVERY_ROUTE_STOP_ACTION_REASON_MAP } from '../../interfaces/errors'
import type { DeliveryRouteStop } from '../../interfaces/delivery-route.types'

const collectMock = vi.fn()
vi.mock('../../composables/useCollectStopPayment', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../composables/useCollectStopPayment')>()),
  useCollectStopPayment: () => ({ mutateAsync: collectMock, isPending: ref(false), error: ref(null) }),
}))
const CUSTOM_ID = '11111111-1111-4111-8111-111111111111'
vi.mock('@/features/POS/sales/composables/useSalePaymentMethods', () => ({
  useSalePaymentMethods: () => ({ data: ref([{ id: CUSTOM_ID, name: 'Vales Sí Vale', category: 'transfer', subtitle: null }]) }),
}))
const sessions = ref<Array<{ id: string }>>([])
vi.mock('@/features/POS/cash-register/composables/useCashSaleSession', () => ({
  useCashSaleSession: () => ({ availableSessions: computed(() => sessions.value), isFetching: computed(() => false), refetch: vi.fn() }),
}))
let keyCounter = 0
vi.mock('@/features/POS/sales/utils/idempotency.utils', () => ({ newIdempotencyKey: () => `key-${++keyCounter}` }))

const USlideover = defineComponent({
  name: 'USlideover', props: { open: Boolean, title: String, description: String, ui: Object, dismissible: Boolean, inset: Boolean }, emits: ['update:open'],
  setup(props, { slots }) { return () => (props.open ? h('div', { 'data-testid': 'collect-sheet' }, [slots.content?.() ?? slots.body?.(), slots.footer?.()]) : null) },
})
const UButton = defineComponent({
  name: 'UButton', inheritAttrs: false, props: { label: String, disabled: Boolean, loading: Boolean, color: String, variant: String, icon: String }, emits: ['click'],
  setup(props, { attrs, emit, slots }) { return () => h('button', { ...attrs, type: 'button', disabled: props.disabled, onClick: () => emit('click') }, props.label ?? slots.default?.()) },
})
const UInput = defineComponent({
  name: 'UInput', inheritAttrs: false, props: { modelValue: String, disabled: Boolean }, emits: ['update:modelValue'],
  setup(props, { attrs, emit }) { return () => h('input', { ...attrs, value: props.modelValue, onInput: (e: Event) => emit('update:modelValue', (e.target as HTMLInputElement).value) }) },
})
const HfMoneyInput = defineComponent({
  name: 'HfMoneyInput', inheritAttrs: false, props: { modelValue: Number, disabled: Boolean, error: String }, emits: ['update:modelValue', 'validation'],
  setup(props, { attrs, emit }) { return () => h('input', { ...attrs, value: props.modelValue == null ? '' : String(props.modelValue), onInput: (e: Event) => { const v = (e.target as HTMLInputElement).value ; emit('update:modelValue', v === '' ? null : Number(v)) } }) },
})
const UFormField = defineComponent({ name: 'UFormField', props: { label: String, error: [String, Boolean], hint: String }, setup(props, { slots }) { return () => h('label', [props.label, slots.default?.(), props.error ? h('p', { 'data-testid': 'field-error' }, String(props.error)) : null]) } })

const STOP = {
  id: 'stop-1', saleId: 'sale-1', saleFolio: 'A-202612-000024', sortOrder: 0, status: 'PENDING', checkedInAt: null, completedAt: null,
  customer: { id: 'c', name: 'Ana', email: null, phone: null }, shippingAddress: null,
  balance: { totalCents: 26400, paidCents: 10000, debtCents: 16400 },
} as DeliveryRouteStop

function mountSheet() {
  return mount(CollectStopPaymentSheet, {
    props: { open: true, routeId: 'route-1', stop: STOP },
    global: { stubs: { USlideover, Slideover: USlideover, UButton, Button: UButton, UInput, Input: UInput, HfMoneyInput, UFormField, FormField: UFormField, UIcon: { template: '<i />' }, Icon: { template: '<i />' } } },
  })
}
const submit = (w: ReturnType<typeof mountSheet>) => w.get('[data-testid="collect-submit"]')

beforeEach(() => { collectMock.mockReset() ; keyCounter = 0 ; sessions.value = [] })

describe('CollectStopPaymentSheet', () => {
  it('shows the balance and the catalog methods (fixed + active customs from the existing API)', () => {
    const w = mountSheet()
    expect(w.get('[data-testid="collect-debt"]').text()).toContain('$164.00')
    expect(w.find('[data-testid="collect-method-cash"]').exists()).toBe(true)
    expect(w.find('[data-testid="collect-method-card_credit"]').exists()).toBe(true)
    expect(w.find(`[data-testid="collect-method-${CUSTOM_ID}"]`).text()).toContain('Vales Sí Vale')
  })

  it('needs a method; the amount starts at the balance; cash without a till goes without cashSessionId', async () => {
    collectMock.mockResolvedValue({ debtCents: 0 })
    const w = mountSheet()
    expect(submit(w).attributes('disabled')).toBeDefined()
    await w.get('[data-testid="collect-method-cash"]').trigger('click')
    expect((w.get('[data-testid="collect-amount"]').element as HTMLInputElement).value).toBe('16400')
    await submit(w).trigger('click')
    await flushPromises()
    expect(collectMock).toHaveBeenCalledWith({
      id: 'route-1', stopId: 'stop-1', idempotencyKey: 'key-1',
      payload: { payments: [{ method: 'cash', amountCents: 16400 }] },
    })
    expect(w.emitted('collected')).toHaveLength(1)
    expect(w.emitted('update:open')?.slice(-1)[0]).toEqual([false])
  })

  it('cash goes into the driver\'s single open till when there is one', async () => {
    sessions.value = [{ id: '22222222-2222-4222-8222-222222222222' }]
    collectMock.mockResolvedValue({ debtCents: 0 })
    const w = mountSheet()
    await w.get('[data-testid="collect-method-cash"]').trigger('click')
    await submit(w).trigger('click')
    await flushPromises()
    expect(collectMock.mock.calls[0]![0].payload).toEqual({ payments: [{ method: 'cash', amountCents: 16400 }], cashSessionId: '22222222-2222-4222-8222-222222222222' })
  })

  it('a custom method sends its category and paymentMethodId; a card reference is trimmed', async () => {
    collectMock.mockResolvedValue({ debtCents: 0 })
    const w = mountSheet()
    await w.get(`[data-testid="collect-method-${CUSTOM_ID}"]`).trigger('click')
    await w.get('[data-testid="collect-reference"]').setValue('  VALE-9 ')
    await submit(w).trigger('click')
    await flushPromises()
    expect(collectMock.mock.calls[0]![0].payload).toEqual({ payments: [{ method: 'transfer', amountCents: 16400, paymentMethodId: CUSTOM_ID, reference: 'VALE-9' }] })
  })

  it('a partial amount is allowed; more than the balance or zero is refused', async () => {
    const w = mountSheet()
    await w.get('[data-testid="collect-method-card_debit"]').trigger('click')
    await w.get('[data-testid="collect-amount"]').setValue('20000')
    expect(submit(w).attributes('disabled')).toBeDefined()
    expect(w.text()).toContain('saldo')
    await w.get('[data-testid="collect-amount"]').setValue('0')
    expect(submit(w).attributes('disabled')).toBeDefined()
    await w.get('[data-testid="collect-amount"]').setValue('5000')
    expect(submit(w).attributes('disabled')).toBeUndefined()
  })

  it('a definite error keeps the sheet open with its reason and the next attempt uses a new key', async () => {
    collectMock.mockRejectedValueOnce({ response: { status: 422, data: { error: 'DELIVERY_ROUTE_INVALID_TRANSITION', details: { reason: 'PAYMENT_ROUTE_NOT_ACTIVE' } } } })
    collectMock.mockResolvedValueOnce({ debtCents: 0 })
    const w = mountSheet()
    await w.get('[data-testid="collect-method-cash"]').trigger('click')
    await submit(w).trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="collect-error"]').text()).toBe(DELIVERY_ROUTE_STOP_ACTION_REASON_MAP.PAYMENT_ROUTE_NOT_ACTIVE)
    expect(w.emitted('update:open')).toBeUndefined()
    await submit(w).trigger('click')
    await flushPromises()
    expect(collectMock.mock.calls.map((c) => c[0].idempotencyKey)).toEqual(['key-1', 'key-2'])
  })

  it('an unanswered request (network) resends the same body with the SAME key', async () => {
    collectMock.mockRejectedValueOnce(new Error('Network Error'))
    collectMock.mockResolvedValueOnce({ debtCents: 0 })
    const w = mountSheet()
    await w.get('[data-testid="collect-method-cash"]').trigger('click')
    await submit(w).trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="collect-error"]').exists()).toBe(true)
    await submit(w).trigger('click')
    await flushPromises()
    expect(collectMock.mock.calls.map((c) => c[0].idempotencyKey)).toEqual(['key-1', 'key-1'])
  })
})
