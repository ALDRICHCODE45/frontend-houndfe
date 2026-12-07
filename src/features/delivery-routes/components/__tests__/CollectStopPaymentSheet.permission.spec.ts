// CollectStopPaymentSheet.permission.spec.ts — T7 B2 (odd/evidence/owner-decisions/report.md §8):
// `GET /sales/payment-methods` needs `read:Sale` (backend sales-catalog.controller). The default
// Repartidor role has no `read:Sale`, so the sheet must never request the catalog without it and the
// driver still collects cash with the fixed tenders. Uses the real useSalePaymentMethods + TanStack
// Query; only the HTTP API and the auth store are mocked.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { computed, defineComponent, h, ref } from 'vue'
import { mount, flushPromises, enableAutoUnmount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import CollectStopPaymentSheet from '../CollectStopPaymentSheet.vue'
import type { DeliveryRouteStop } from '../../interfaces/delivery-route.types'

const grants = ref<string[]>([])
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    currentTenantId: 'tenant-1',
    userCan: (action: string, subject: string) => grants.value.includes(`${action}:${subject}`),
  }),
}))
const PM_CASH = '10000000-0000-4000-8000-000000000001'
const getPaymentMethods = vi.fn()
vi.mock('@/features/POS/sales/api/sale.api', () => ({
  saleApi: { getPaymentMethods: (...args: unknown[]) => getPaymentMethods(...args) },
}))
const collectMock = vi.fn()
vi.mock('../../composables/useCollectStopPayment', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../composables/useCollectStopPayment')>()),
  useCollectStopPayment: () => ({ mutateAsync: collectMock, isPending: ref(false), error: ref(null) }),
}))
vi.mock('@/features/POS/cash-register/composables/useCashSaleSession', () => ({
  useCashSaleSession: () => ({ availableSessions: computed(() => []), isFetching: computed(() => false), refetch: vi.fn() }),
}))
vi.mock('@/features/POS/sales/utils/idempotency.utils', () => ({ newIdempotencyKey: () => 'key-1' }))

const USlideover = defineComponent({
  name: 'USlideover', props: { open: Boolean }, emits: ['update:open'],
  setup(props, { slots }) { return () => (props.open ? h('div', [slots.body?.(), slots.footer?.()]) : null) },
})
const UButton = defineComponent({
  name: 'UButton', inheritAttrs: false, props: { label: String, disabled: Boolean, loading: Boolean }, emits: ['click'],
  setup(props, { attrs, emit }) { return () => h('button', { ...attrs, type: 'button', disabled: props.disabled, onClick: () => emit('click') }, props.label) },
})
const HfMoneyInput = defineComponent({
  name: 'HfMoneyInput', inheritAttrs: false, props: { modelValue: Number }, emits: ['update:modelValue', 'validation'],
  setup(props, { attrs }) { return () => h('input', { ...attrs, value: props.modelValue == null ? '' : String(props.modelValue) }) },
})
const UFormField = defineComponent({ name: 'UFormField', setup(_p, { slots }) { return () => h('label', slots.default?.()) } })

const STOP = {
  id: 'stop-1', saleId: 'sale-1', saleFolio: 'A-1', sortOrder: 0, status: 'PENDING', checkedInAt: null, completedAt: null,
  customer: { id: 'c', name: 'Ana', email: null, phone: null }, shippingAddress: null,
  balance: { totalCents: 7800, paidCents: 0, debtCents: 7800 },
} as DeliveryRouteStop

function mountSheet() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return mount(CollectStopPaymentSheet, {
    props: { open: true, routeId: 'route-1', stop: STOP },
    global: {
      plugins: [[VueQueryPlugin, { queryClient }]],
      stubs: { USlideover, Slideover: USlideover, UButton, Button: UButton, HfMoneyInput, UFormField, FormField: UFormField, UInput: true, Input: true, UIcon: true, Icon: true },
    },
  })
}

enableAutoUnmount(afterEach)

beforeEach(() => {
  grants.value = []
  getPaymentMethods.mockReset()
  getPaymentMethods.mockResolvedValue([])
  collectMock.mockReset()
  collectMock.mockResolvedValue({ debtCents: 0 })
})

describe('CollectStopPaymentSheet — payment-method catalog needs read:Sale (T7 B2)', () => {
  it('a driver without read:Sale never requests GET /sales/payment-methods and still collects cash', async () => {
    grants.value = ['read:DeliveryRoute', 'update:DeliveryRoute', 'start:DeliveryRoute']
    const w = mountSheet()
    await flushPromises()
    expect(getPaymentMethods).not.toHaveBeenCalled()

    await w.get('[data-testid="collect-method-cash"]').trigger('click')
    await w.get('[data-testid="collect-submit"]').trigger('click')
    await flushPromises()
    expect(collectMock).toHaveBeenCalledWith({
      id: 'route-1', stopId: 'stop-1', idempotencyKey: 'key-1',
      payload: { payments: [{ method: 'cash', amountCents: 7800 }] },
    })
    expect(getPaymentMethods).not.toHaveBeenCalled()
  })

  it('with read:Sale the catalog is loaded and its rows are the tiles', async () => {
    grants.value = ['read:DeliveryRoute', 'update:DeliveryRoute', 'read:Sale']
    getPaymentMethods.mockResolvedValue([{ id: PM_CASH, name: 'Efectivo', category: 'cash', subtitle: null }])
    const w = mountSheet()
    await flushPromises()
    expect(getPaymentMethods).toHaveBeenCalledTimes(1)
    expect(w.find(`[data-testid="collect-method-${PM_CASH}"]`).exists()).toBe(true)
  })
})
