// T4b (S3, S6): «Entregar pedido» dialog — optional payment of the open debt in the same call.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { computed, ref } from 'vue'
import { mountWithUApp } from '@/test/mountWithUApp'
import OrderHandoverDialog from '../OrderHandoverDialog.vue'

const handover = vi.hoisted(() => ({
  handover: vi.fn(),
  resetAttempt: vi.fn(),
}))
vi.mock('../../composables/useOrderHandover', () => ({
  useOrderHandover: () => ({ handover: handover.handover, resetAttempt: handover.resetAttempt, isPending: computed(() => false) }),
}))

const sessions = ref<Array<{ id: string; registerId: string; openedAt: string }>>([{ id: 'cs-1', registerId: 'r-1', openedAt: '2026-12-01T15:00:00Z' }])
vi.mock('@/features/POS/cash-register/composables/useCashSaleSession', () => ({
  useCashSaleSession: () => ({
    availableSessions: computed(() => sessions.value),
    selectedId: ref(null),
    isSelectionEligible: computed(() => false),
    page: computed(() => 1),
    pageCount: computed(() => 1),
    total: computed(() => sessions.value.length),
    isFetching: computed(() => false),
    isError: computed(() => false),
    selectSession: vi.fn(),
    clearSelection: vi.fn(),
    revalidateSelection: vi.fn(() => true),
    refetch: vi.fn(),
  }),
}))
vi.mock('@/features/POS/sales/composables/useCashRegisterNames', () => ({
  useCashRegisterNames: () => computed(() => ({ 'r-1': 'Caja Principal' })),
}))

function mountDialog(props: Record<string, unknown> = {}) {
  return mountWithUApp(OrderHandoverDialog, {
    props: { open: true, saleId: 'sale-1', openDebtCents: 0, title: 'Venta A-202612-000012 · Ana', ...props },
    attachTo: document.body,
  })
}

const body = () => document.body

beforeEach(() => {
  vi.clearAllMocks()
  document.body.innerHTML = ''
  sessions.value = [{ id: 'cs-1', registerId: 'r-1', openedAt: '2026-12-01T15:00:00Z' }]
  handover.handover.mockResolvedValue({ ok: true, response: { paymentIds: [] } })
})

function button(testId: string) {
  return body().querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`)
}

describe('OrderHandoverDialog — paid order', () => {
  it('starts a new attempt when opened and hands over without payments', async () => {
    const wrapper = mountDialog()
    await flushPromises()
    expect(handover.resetAttempt).toHaveBeenCalled()
    expect(body().textContent).toContain('Entregar pedido')

    button('handover-confirm')!.click()
    await flushPromises()

    expect(handover.handover).toHaveBeenCalledWith({})
    expect(wrapper.emitted('update:open')?.slice(-1)[0]).toEqual([false])
    expect(wrapper.emitted('success')).toHaveLength(1)
  })
})

describe('OrderHandoverDialog — open balance', () => {
  it('collects the whole open debt in the same call (cash goes to the open till)', async () => {
    mountDialog({ openDebtCents: 152600 })
    await flushPromises()
    expect(body().textContent).toContain('$1,526.00')
    expect(button('handover-confirm')!.textContent).toContain('Cobrar $1,526.00 y entregar')

    button('handover-confirm')!.click()
    await flushPromises()

    expect(handover.handover).toHaveBeenCalledWith({
      payments: [{ method: 'cash', amountCents: 152600 }],
      cashSessionId: 'cs-1',
    })
  })

  it('blocks cash without an open till but lets the cashier pick a card', async () => {
    sessions.value = []
    mountDialog({ openDebtCents: 5000 })
    await flushPromises()

    expect(body().textContent).toContain('Abre una caja')
    expect(button('handover-confirm')!.disabled).toBe(true)

    button('handover-method-transfer')!.click()
    await flushPromises()
    expect(button('handover-confirm')!.disabled).toBe(false)

    button('handover-confirm')!.click()
    await flushPromises()
    expect(handover.handover).toHaveBeenCalledWith({ payments: [{ method: 'transfer', amountCents: 5000 }] })
  })

  it('shows ORDER_BALANCE_DUE inline with the new balance and keeps the dialog open', async () => {
    handover.handover.mockResolvedValueOnce({ ok: false, code: 'ORDER_BALANCE_DUE', openDebtCents: 400, message: 'Aún falta cobrar $4.00 para entregar el pedido.' })
    const wrapper = mountDialog({ openDebtCents: 0 })
    await flushPromises()

    button('handover-confirm')!.click()
    await flushPromises()

    expect(body().querySelector('[data-testid="handover-error"]')?.textContent).toContain('Aún falta cobrar $4.00')
    expect(button('handover-confirm')!.textContent).toContain('Cobrar $4.00 y entregar')
    expect(wrapper.emitted('update:open')).toBeUndefined()
  })

  it('closes on a result that no longer applies (HANDOVER_NOT_ALLOWED)', async () => {
    handover.handover.mockResolvedValueOnce({ ok: false, code: 'HANDOVER_NOT_ALLOWED', closes: true, message: 'x' })
    const wrapper = mountDialog()
    await flushPromises()

    button('handover-confirm')!.click()
    await flushPromises()

    expect(wrapper.emitted('update:open')?.slice(-1)[0]).toEqual([false])
    expect(wrapper.emitted('success')).toBeUndefined()
  })
})
