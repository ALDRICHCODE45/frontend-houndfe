/**
 * bot-cancellations-refunds T11 (doc 30 §5.3, doc 74 «Diferencias (T4)» 5, owner §13-12: yes): «Saldo a
 * favor» in «Cobrar todo» — a fixed tender only with a customer balance > 0, suggested at
 * min(saldo, deuda), capped (never change), combinable, never with a paymentMethodId and without a
 * reference; STORE_CREDIT_INSUFFICIENT {availableCents} becomes the new cap. Tenders without it unchanged.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { computed, ref, shallowRef } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { createMemoryHistory, createRouter } from 'vue-router'
import { mountWithUApp } from '@/test/mountWithUApp'
import type { CashSession } from '@/features/POS/cash-register/interfaces/cash.types'
import type { ActivePaymentMethodProjection } from '@/features/POS/sales/interfaces/sale.types'
import type {
  CollectionPreview,
  CollectionResult,
  CollectionTender,
} from '../../collection/collection.types'
import type { CollectionFailure } from '../../collection/collectionErrors'
import CustomerCollectionSlideover from '../CustomerCollectionSlideover.vue'

// The composable has its own spec; here only the sheet's use of it is pinned.
const fake = {
  preview: shallowRef<CollectionPreview | null>(null),
  previewLoading: shallowRef(false),
  previewError: shallowRef<CollectionFailure | null>(null),
  result: shallowRef<CollectionResult | null>(null),
  isSubmitting: shallowRef(false),
  applyError: shallowRef<CollectionFailure | null>(null),
  notice: shallowRef<string | null>(null),
  canConfirm: shallowRef(true),
  uncertain: shallowRef(false),
  pendingPayments: shallowRef<CollectionTender[] | null>(null),
  pendingCashSessionId: shallowRef<string | null>(null),
  retry: vi.fn(),
  checkOutcome: vi.fn(),
  setPayments: vi.fn<(payments: CollectionTender[]) => void>(),
  confirm: vi.fn(),
  refreshPreview: vi.fn(),
  cashSessionIdSeen: undefined as undefined | (() => string | null),
}
vi.mock('../../collection/useCustomerCollection', () => ({
  useCustomerCollection: (options: { cashSessionId: () => string | null }) => {
    fake.cashSessionIdSeen = options.cashSessionId
    return fake
  },
}))
const receipt = {
  downloading: shallowRef<'ticket' | 'a4' | null>(null),
  error: shallowRef<string | null>(null),
  download: vi.fn(async () => true),
}
vi.mock('../../collection/useCollectionReceiptDownload', () => ({
  useCollectionReceiptDownload: () => receipt,
}))
const catalog = ref<ActivePaymentMethodProjection[]>([])
/** What a catalog re-read answers (null = the same catalog). */
const refetchedCatalog = ref<ActivePaymentMethodProjection[] | null>(null)
vi.mock('@/features/POS/sales/composables/useSalePaymentMethods', () => ({
  useSalePaymentMethods: () => ({
    data: computed(() => catalog.value),
    refetch: vi.fn(async () => ({ data: refetchedCatalog.value ?? catalog.value })),
  }),
}))
const session = (id: string): CashSession => ({
  id,
  tenantId: 'tenant-1',
  registerId: 'reg-1',
  status: 'OPEN',
  cashierUserId: 'user-1',
  openingCents: 0,
  frozenAt: null,
  drawerReleasedAt: null,
  blind: false,
})
const sessions = ref<CashSession[]>([session('sess-1')])
const selectedId = ref<string | null>(null)
const refetchSessions = vi.fn()
vi.mock('@/features/POS/cash-register/composables/useCashSaleSession', () => ({
  useCashSaleSession: () => ({
    availableSessions: computed(() => sessions.value),
    selectedId,
    isSelectionEligible: computed(() => sessions.value.some((row) => row.id === selectedId.value)),
    page: computed(() => 1),
    pageCount: computed(() => 1),
    total: computed(() => sessions.value.length),
    isFetching: computed(() => false),
    isError: computed(() => false),
    selectSession: (id: string | null) => {
      selectedId.value = id
    },
    clearSelection: () => {
      selectedId.value = null
    },
    revalidateSelection: () => sessions.value.some((row) => row.id === selectedId.value),
    setPage: vi.fn(),
    refetch: refetchSessions,
  }),
}))
vi.mock('@/features/POS/cash-register/composables/useCashAccess', () => ({
  useCashAccess: () => ({ canOpenSession: computed(() => true) }),
}))
vi.mock('@/features/POS/sales/composables/useCashRegisterNames', () => ({
  useCashRegisterNames: () => computed(() => ({ 'reg-1': 'Caja Principal' })),
}))

function makePreview(overrides: Partial<CollectionPreview> = {}): CollectionPreview {
  return {
    customer: { id: 'c-1', name: 'Ana López' },
    debtCents: 140000,
    tenderedCents: 90000,
    appliedCents: 90000,
    changeDueCents: 0,
    payments: [],
    sales: [
      {
        saleId: 's-a',
        folio: 'V-000120',
        confirmedAt: '2026-10-02T17:04:11.000Z',
        dueDate: '2026-11-01T00:00:00.000Z',
        overdue: true,
        appliedCents: 30000,
        paidCents: 30000,
        debtCents: 0,
        paymentStatus: 'PAID',
      },
      {
        saleId: 's-b',
        folio: 'V-000123',
        confirmedAt: '2026-10-11T18:30:00.000Z',
        dueDate: '2026-11-10T00:00:00.000Z',
        overdue: true,
        appliedCents: 50000,
        paidCents: 50000,
        debtCents: 0,
        paymentStatus: 'PAID',
      },
      {
        saleId: 's-c',
        folio: 'V-000130',
        confirmedAt: '2026-10-20T16:12:45.000Z',
        dueDate: null,
        overdue: false,
        appliedCents: 10000,
        paidCents: 10000,
        debtCents: 30000,
        paymentStatus: 'PARTIAL',
      },
      {
        saleId: 's-d',
        folio: 'V-000141',
        confirmedAt: '2026-11-15T19:40:02.000Z',
        dueDate: '2026-12-31T00:00:00.000Z',
        overdue: false,
        appliedCents: 0,
        paidCents: 0,
        debtCents: 20000,
        paymentStatus: 'CREDIT',
      },
    ],
    remainingCustomerDebtCents: 50000,
    ...overrides,
  }
}

let wrapper: VueWrapper | undefined
const onUpdateOpen = vi.fn()
function mountSheet(extra: Record<string, unknown> = {}) {
  const queryClient = new QueryClient()
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:path(.*)*', component: { render: () => null } }],
  })
  wrapper = mountWithUApp(CustomerCollectionSlideover, {
    props: {
      open: true,
      customerId: 'c-1',
      customerName: 'Ana López',
      'onUpdate:open': onUpdateOpen,
      ...extra,
    },
    attachTo: document.body,
    global: { plugins: [[VueQueryPlugin, { queryClient }], router] },
  })
  return wrapper
}
const q = (selector: string) => document.body.querySelector<HTMLElement>(selector)
const qa = (selector: string) => [...document.body.querySelectorAll<HTMLElement>(selector)]
const text = (selector: string) => q(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? ''

beforeEach(() => {
  document.body.innerHTML = ''
  fake.preview.value = makePreview()
  fake.previewLoading.value = false
  fake.previewError.value = null
  fake.result.value = null
  fake.isSubmitting.value = false
  fake.applyError.value = null
  fake.notice.value = null
  fake.canConfirm.value = true
  fake.uncertain.value = false
  fake.pendingPayments.value = null
  fake.pendingCashSessionId.value = null
  fake.retry.mockReset()
  fake.checkOutcome.mockReset()
  catalog.value = []
  refetchedCatalog.value = null
  onUpdateOpen.mockClear()
  fake.setPayments.mockReset()
  fake.confirm.mockReset()
  receipt.download.mockClear()
  receipt.error.value = null
  sessions.value = [session('sess-1')]
  selectedId.value = null
  refetchSessions.mockReset()
})
afterEach(() => {
  wrapper?.vm.$root?.$?.appContext.app.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})


async function typeAmount(index: number, value: string) {
  const amount = q(`[data-testid="collection-amount-${index}"]`) as HTMLInputElement
  amount.value = value
  amount.dispatchEvent(new Event('input'))
  amount.dispatchEvent(new Event('blur'))
  await flushPromises()
}
const confirmDisabled = () => (q('[data-testid="collection-confirm"]') as HTMLButtonElement).disabled

describe('CustomerCollectionSlideover — store credit tender', () => {
  it('offers «Saldo a favor · $X disponible» with a balance > 0', async () => {
    mountSheet({ storeCreditBalanceCents: 70000 })
    await flushPromises()
    expect(text('[data-testid="collection-method-store_credit"]')).toContain('Saldo a favor · $700.00 disponible')
  })

  it.each([[{ storeCreditBalanceCents: 0 }], [{}]])('no tile with %j', async (extra) => {
    mountSheet(extra)
    await flushPromises()
    expect(q('[data-testid="collection-method-store_credit"]')).toBeNull()
  })

  it('doc 30 §5.3 sample: store credit 70000 + cash 40000, no reference, no paymentMethodId', async () => {
    fake.preview.value = makePreview({ debtCents: 100000 })
    mountSheet({ storeCreditBalanceCents: 70000 })
    await flushPromises()
    q('[data-testid="collection-method-store_credit"]')!.click()
    await flushPromises()
    expect(fake.setPayments).toHaveBeenLastCalledWith([{ method: 'store_credit', amountCents: 70000 }])
    expect(q('[data-testid="collection-reference-0"]')).toBeNull()
    q('[data-testid="collection-method-cash"]')!.click()
    await flushPromises()
    await typeAmount(1, '400')
    expect(fake.setPayments).toHaveBeenLastCalledWith([
      { method: 'store_credit', amountCents: 70000 },
      { method: 'cash', amountCents: 40000 },
    ])
  })

  it('suggests min(saldo, deuda)', async () => {
    mountSheet({ storeCreditBalanceCents: 500000 })
    await flushPromises()
    q('[data-testid="collection-method-store_credit"]')!.click()
    await flushPromises()
    expect(fake.setPayments).toHaveBeenLastCalledWith([{ method: 'store_credit', amountCents: 140000 }])
  })

  it('blocks an amount over the balance', async () => {
    mountSheet({ storeCreditBalanceCents: 70000 })
    await flushPromises()
    q('[data-testid="collection-method-store_credit"]')!.click()
    await flushPromises()
    await typeAmount(0, '800')
    expect(text('[data-testid="collection-store-credit-error-0"]')).toBe('El saldo a favor disponible es $700.00.')
    expect(confirmDisabled()).toBe(true)
  })

  it('blocks an amount over what the other non-cash methods leave of the debt', async () => {
    mountSheet({ storeCreditBalanceCents: 500000 })
    await flushPromises()
    q('[data-testid="collection-method-card_debit"]')!.click()
    await flushPromises()
    await typeAmount(0, '1000')
    q('[data-testid="collection-method-store_credit"]')!.click()
    await flushPromises()
    await typeAmount(1, '500')
    expect(text('[data-testid="collection-store-credit-error-1"]')).toBe('El saldo a favor no da cambio: usa hasta $400.00.')
    expect(confirmDisabled()).toBe(true)
  })

  it('STORE_CREDIT_INSUFFICIENT {availableCents} becomes the new cap', async () => {
    mountSheet({ storeCreditBalanceCents: 70000 })
    await flushPromises()
    q('[data-testid="collection-method-store_credit"]')!.click()
    await flushPromises()
    fake.applyError.value = {
      code: 'STORE_CREDIT_INSUFFICIENT',
      message: 'El saldo a favor disponible es $300.00.',
      status: 422,
      network: false,
      hasBody: true,
      availableCents: 30000,
    }
    await flushPromises()
    expect(text('[data-testid="collection-apply-error"]')).toContain('El saldo a favor disponible es $300.00.')
    expect(text('[data-testid="collection-method-store_credit"]')).toContain('$300.00 disponible')
    expect(text('[data-testid="collection-store-credit-error-0"]')).toBe('El saldo a favor disponible es $300.00.')
  })

  it('a cash tender alone is sent exactly as without a balance', async () => {
    mountSheet({ storeCreditBalanceCents: 70000 })
    await flushPromises()
    q('[data-testid="collection-method-cash"]')!.click()
    await flushPromises()
    expect(JSON.stringify(fake.setPayments.mock.lastCall![0])).toBe(JSON.stringify([{ method: 'cash', amountCents: 140000 }]))
  })
})
