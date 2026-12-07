// CollectStopPaymentSheet.spec.ts — handoff 48 §3.2 (D24 / ENVIOS-05): the driver collects the
// stop balance at the door. Methods come from the existing catalog API: the active rows ARE the tiles
// (D11 / D31, like the POS charge — no fixed tile beside them, so no duplicates); only an empty catalog
// falls back to the 4 fixed tenders. «Vales» / «Otro» are non-cash (no till, no change).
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
const CASH_ID = '10000000-0000-4000-8000-000000000001'
const CREDIT_ID = '10000000-0000-4000-8000-000000000002'
const DEBIT_ID = '10000000-0000-4000-8000-000000000003'
const TRANSFER_ID = '10000000-0000-4000-8000-000000000004'
const VOUCHER_ID = '10000000-0000-4000-8000-000000000005'
const OTHER_ID = '10000000-0000-4000-8000-000000000006'
const CUSTOM_ID = '11111111-1111-4111-8111-111111111111'
const CATALOG = [
  { id: CASH_ID, name: 'Efectivo', category: 'cash', subtitle: null },
  { id: CREDIT_ID, name: 'Tarjeta de crédito', category: 'card_credit', subtitle: null },
  { id: DEBIT_ID, name: 'Tarjeta de débito', category: 'card_debit', subtitle: null },
  { id: TRANSFER_ID, name: 'Transferencia', category: 'transfer', subtitle: null },
  { id: VOUCHER_ID, name: 'Vales', category: 'voucher', subtitle: null },
  { id: OTHER_ID, name: 'Otro', category: 'other', subtitle: null },
  { id: CUSTOM_ID, name: 'Mercado Pago', category: 'transfer', subtitle: 'Link' },
]
const catalog = ref<Array<{ id: string; name: string; category: string; subtitle: string | null }>>([])
vi.mock('@/features/POS/sales/composables/useSalePaymentMethods', () => ({
  useSalePaymentMethods: () => ({ data: catalog }),
}))
// The sheet asks the auth store whether the catalog may be requested (read:Sale, T7 B2); the
// permission cases live in CollectStopPaymentSheet.permission.spec.ts.
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ currentTenantId: 'tenant-1', userCan: () => true }),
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

beforeEach(() => { collectMock.mockReset() ; keyCounter = 0 ; sessions.value = [] ; catalog.value = [...CATALOG] })

describe('CollectStopPaymentSheet', () => {
  it('shows the balance and one tile per active catalog row, with no fixed duplicates (D11 / D31)', () => {
    const w = mountSheet()
    expect(w.get('[data-testid="collect-debt"]').text()).toContain('$164.00')
    const labels = w.findAll('[role="radio"]').map((tile) => tile.find('.hf-pay-tile-label').text())
    expect(labels).toEqual(['Efectivo', 'Tarjeta de crédito', 'Tarjeta de débito', 'Transferencia', 'Vales', 'Otro', 'Mercado Pago'])
    expect(w.find('[data-testid="collect-method-cash"]').exists()).toBe(false)
  })

  it('falls back to the four fixed tenders when the catalog is empty', () => {
    catalog.value = []
    const w = mountSheet()
    const keys = w.findAll('[role="radio"]').map((tile) => tile.attributes('data-testid'))
    expect(keys).toEqual(['collect-method-cash', 'collect-method-card_credit', 'collect-method-card_debit', 'collect-method-transfer'])
  })

  it.each([
    ['Vales', VOUCHER_ID, 'voucher'],
    ['Otro', OTHER_ID, 'other'],
  ])('«%s» is non-cash: sends its category and id, never a till, and asks for a reference', async (_label, id, method) => {
    sessions.value = [{ id: '22222222-2222-4222-8222-222222222222' }]
    collectMock.mockResolvedValue({ debtCents: 0 })
    const w = mountSheet()
    await w.get(`[data-testid="collect-method-${id}"]`).trigger('click')
    expect(w.find('[data-testid="collect-cash-note"]').exists()).toBe(false)
    await w.get('[data-testid="collect-reference"]').setValue(' F-1 ')
    await submit(w).trigger('click')
    await flushPromises()
    expect(collectMock.mock.calls[0]![0].payload).toEqual({ payments: [{ method, amountCents: 16400, paymentMethodId: id, reference: 'F-1' }] })
  })

  it('needs a method; the amount starts at the balance; cash without a till goes without cashSessionId', async () => {
    collectMock.mockResolvedValue({ debtCents: 0 })
    const w = mountSheet()
    expect(submit(w).attributes('disabled')).toBeDefined()
    await w.get(`[data-testid="collect-method-${CASH_ID}"]`).trigger('click')
    expect((w.get('[data-testid="collect-amount"]').element as HTMLInputElement).value).toBe('16400')
    await submit(w).trigger('click')
    await flushPromises()
    expect(collectMock).toHaveBeenCalledWith({
      id: 'route-1', stopId: 'stop-1', idempotencyKey: 'key-1',
      payload: { payments: [{ method: 'cash', amountCents: 16400, paymentMethodId: CASH_ID }] },
    })
    expect(w.emitted('collected')).toHaveLength(1)
    expect(w.emitted('update:open')?.slice(-1)[0]).toEqual([false])
  })

  it('cash goes into the driver\'s single open till when there is one', async () => {
    sessions.value = [{ id: '22222222-2222-4222-8222-222222222222' }]
    collectMock.mockResolvedValue({ debtCents: 0 })
    const w = mountSheet()
    await w.get(`[data-testid="collect-method-${CASH_ID}"]`).trigger('click')
    await submit(w).trigger('click')
    await flushPromises()
    expect(collectMock.mock.calls[0]![0].payload).toEqual({ payments: [{ method: 'cash', amountCents: 16400, paymentMethodId: CASH_ID }], cashSessionId: '22222222-2222-4222-8222-222222222222' })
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
    await w.get(`[data-testid="collect-method-${DEBIT_ID}"]`).trigger('click')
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
    await w.get(`[data-testid="collect-method-${CASH_ID}"]`).trigger('click')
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
    await w.get(`[data-testid="collect-method-${CASH_ID}"]`).trigger('click')
    await submit(w).trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="collect-error"]').exists()).toBe(true)
    await submit(w).trigger('click')
    await flushPromises()
    expect(collectMock.mock.calls.map((c) => c[0].idempotencyKey)).toEqual(['key-1', 'key-1'])
  })
})
