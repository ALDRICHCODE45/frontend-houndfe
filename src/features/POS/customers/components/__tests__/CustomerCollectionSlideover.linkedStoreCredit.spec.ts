/**
 * linked-customers T3b (handoff 76 §9.7; Risk item 1, money): «Cobrar todo» with store credit of
 * linked branches. With `linkedStoreCredit` (the preview's customer, else the page's) the store
 * credit entry shows each branch (this one first), fills this branch first, never more than a
 * branch's available nor the debt, and the tenders carry one part per branch (`sourceTenantId` only
 * for the others). A linked refusal is said with the branch name and lowers that branch's available;
 * the result names each part. Without it the tenders are byte-identical to main.
 * Harness of CustomerCollectionSlideover.storeCredit.spec.ts.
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

const LINKED = {
  totalAvailableCents: 52000,
  branches: [
    { tenantId: 'norte', name: 'Sucursal Norte', balanceCents: 17000, current: true },
    { tenantId: 'centro', name: 'Sucursal Centro', balanceCents: 35000, current: false },
  ],
}
async function typeSource(tenantId: string, value: string) {
  const input = q(`input[data-testid="store-credit-source-${tenantId}"]`) as HTMLInputElement
  input.value = value
  input.dispatchEvent(new Event('input'))
  input.dispatchEvent(new Event('blur'))
  await flushPromises()
}
const failure = (code: string, extra: Partial<CollectionFailure> = {}): CollectionFailure => ({
  code, message: 'No se pudo completar el cobro. Intenta de nuevo.', status: 422, network: false, hasBody: true, ...extra,
})

describe('CustomerCollectionSlideover — without linkedStoreCredit (byte-identical to main)', () => {
  it.each([undefined, null])('linkedStoreCredit %s: store credit + cash tenders as on main', async (linked) => {
    fake.preview.value = makePreview({ debtCents: 100000 })
    mountSheet({ storeCreditBalanceCents: 70000, linkedStoreCredit: linked })
    await flushPromises()
    q('[data-testid="collection-method-store_credit"]')!.click()
    await flushPromises()
    expect(q('[data-testid="store-credit-sources"]')).toBeNull()
    q('[data-testid="collection-method-cash"]')!.click()
    await flushPromises()
    expect(JSON.stringify(fake.setPayments.mock.lastCall![0])).toBe(
      JSON.stringify([{ method: 'store_credit', amountCents: 70000 }, { method: 'cash', amountCents: 30000 }]),
    )
  })
})

// L15-L5: transfer, card «crédito», a partial collection (the rest stays on account) and a split, with
// and without `linkedStoreCredit`; each tender list pinned as main builds it (captured by running these
// scenarios against main's CustomerCollectionSlideover.vue). The block changes nothing without store credit.
describe('CustomerCollectionSlideover — transfer, credit card, partial and split stay as on main (L15-L5)', () => {
  const MAIN_TENDERS: Record<string, unknown> = {
    transfer: [{ method: 'transfer', amountCents: 100000, reference: 'SPEI-778' }],
    cardCredit: [{ method: 'card_credit', amountCents: 100000 }],
    partial: [{ method: 'cash', amountCents: 10000 }],
    split: [
      { method: 'cash', amountCents: 40000 },
      { method: 'transfer', amountCents: 60000, reference: 'SPEI-778' },
    ],
  }

  async function typeReference(index: number, value: string) {
    const input = (q(`input[data-testid="collection-reference-${index}"]`) ?? q(`[data-testid="collection-reference-${index}"] input`)) as HTMLInputElement
    input.value = value
    input.dispatchEvent(new Event('input'))
    input.dispatchEvent(new Event('blur'))
    await flushPromises()
  }

  async function scenario(name: string, linked: unknown) {
    fake.setPayments.mockReset()
    fake.preview.value = makePreview({ debtCents: 100000 })
    mountSheet({ storeCreditBalanceCents: 17000, linkedStoreCredit: linked })
    await flushPromises()
    if (name === 'transfer') {
      q('[data-testid="collection-method-transfer"]')!.click()
      await flushPromises()
      await typeReference(0, 'SPEI-778')
    } else if (name === 'cardCredit') {
      q('[data-testid="collection-method-card_credit"]')!.click()
      await flushPromises()
    } else if (name === 'partial') {
      q('[data-testid="collection-method-cash"]')!.click()
      await flushPromises()
      await typeAmount(0, '100')
    } else {
      q('[data-testid="collection-method-cash"]')!.click()
      await flushPromises()
      await typeAmount(0, '400')
      q('[data-testid="collection-method-transfer"]')!.click()
      await flushPromises()
      await typeReference(1, 'SPEI-778')
    }
    const tenders = fake.setPayments.mock.lastCall?.[0]
    wrapper?.vm.$root?.$?.appContext.app.unmount()
    wrapper = undefined
    document.body.innerHTML = ''
    return JSON.parse(JSON.stringify(tenders ?? null))
  }

  it.each(['transfer', 'cardCredit', 'partial', 'split'])('%s: the same tenders without the block, with null and with it', async (name) => {
    for (const linked of [undefined, null, LINKED]) {
      expect(await scenario(name, linked)).toEqual(MAIN_TENDERS[name])
    }
  })
})

describe('CustomerCollectionSlideover — store credit from linked branches', () => {
  it('fills this branch first, then the next; one tender part per branch', async () => {
    fake.preview.value = makePreview({ debtCents: 30000 })
    mountSheet({ storeCreditBalanceCents: 17000, linkedStoreCredit: LINKED })
    await flushPromises()
    expect(text('[data-testid="collection-method-store_credit"]')).toContain('$520.00')
    q('[data-testid="collection-method-store_credit"]')!.click()
    await flushPromises()
    expect(qa('[data-testid="store-credit-source-row"]').map((row) => row.dataset.tenant)).toEqual(['norte', 'centro'])
    expect(fake.setPayments).toHaveBeenLastCalledWith([
      { method: 'store_credit', amountCents: 17000 },
      { method: 'store_credit', amountCents: 13000, sourceTenantId: 'centro' },
    ])
    expect(text('[data-testid="store-credit-parts"]')).toContain('Saldo a favor · Sucursal Centro $130.00')
  })

  it('the preview\'s customer block wins over the page\'s (fresh balances)', async () => {
    fake.preview.value = makePreview({
      debtCents: 30000,
      customer: { id: 'c-1', name: 'Ana López', linkedStoreCredit: { ...LINKED, branches: [LINKED.branches[0]!, { ...LINKED.branches[1]!, balanceCents: 5000 }] } },
    })
    mountSheet({ storeCreditBalanceCents: 17000, linkedStoreCredit: LINKED })
    await flushPromises()
    q('[data-testid="collection-method-store_credit"]')!.click()
    await flushPromises()
    expect(text('[data-testid="store-credit-sources"]')).toContain('Disponible $50.00')
    expect(fake.setPayments).toHaveBeenLastCalledWith([
      { method: 'store_credit', amountCents: 17000 },
      { method: 'store_credit', amountCents: 5000, sourceTenantId: 'centro' },
    ])
  })

  it('never more than a branch available', async () => {
    fake.preview.value = makePreview({ debtCents: 60000 })
    mountSheet({ storeCreditBalanceCents: 17000, linkedStoreCredit: LINKED })
    await flushPromises()
    q('[data-testid="collection-method-store_credit"]')!.click()
    await flushPromises()
    await typeSource('centro', '360')
    expect(text('[data-testid="store-credit-source-error-centro"]')).toContain('Sucursal Centro tiene $350.00 disponibles.')
    expect(confirmDisabled()).toBe(true)
  })

  it('never more than the debt (no change)', async () => {
    fake.preview.value = makePreview({ debtCents: 30000 })
    mountSheet({ storeCreditBalanceCents: 17000, linkedStoreCredit: LINKED })
    await flushPromises()
    q('[data-testid="collection-method-store_credit"]')!.click()
    await flushPromises()
    await typeSource('centro', '300')
    expect(text('[data-testid="collection-store-credit-error-0"]')).toContain('no da cambio')
    expect(confirmDisabled()).toBe(true)
  })

  it('422 STORE_CREDIT_INSUFFICIENT {tenantId}: the branch by name, its available lowered, never re-sent', async () => {
    fake.preview.value = makePreview({ debtCents: 30000 })
    mountSheet({ storeCreditBalanceCents: 17000, linkedStoreCredit: LINKED })
    await flushPromises()
    q('[data-testid="collection-method-store_credit"]')!.click()
    await flushPromises()
    fake.applyError.value = failure('STORE_CREDIT_INSUFFICIENT', { availableCents: 9000, storeCreditTenantId: 'centro' })
    await flushPromises()
    expect(text('[data-testid="collection-apply-error"]')).toBe(
      'Sucursal Centro ya no tiene ese saldo a favor: tiene $90.00 disponibles. Ajusta el monto y vuelve a confirmar.',
    )
    expect(text('[data-testid="store-credit-source-error-centro"]')).toContain('Sucursal Centro tiene $90.00 disponibles.')
    expect(confirmDisabled()).toBe(true)
    expect(fake.confirm).not.toHaveBeenCalled()
  })

  it('409 CONCURRENT_UPDATE_CONFLICT is said in words, never re-sent', async () => {
    fake.preview.value = makePreview({ debtCents: 30000 })
    mountSheet({ storeCreditBalanceCents: 17000, linkedStoreCredit: LINKED })
    await flushPromises()
    q('[data-testid="collection-method-store_credit"]')!.click()
    await flushPromises()
    fake.applyError.value = failure('CONCURRENT_UPDATE_CONFLICT', { status: 409 })
    await flushPromises()
    expect(text('[data-testid="collection-apply-error"]')).toBe(
      'Otra operación usó el saldo a favor de este cliente al mismo tiempo. No se cobró nada: revisa los saldos y vuelve a confirmar.',
    )
    expect(fake.confirm).not.toHaveBeenCalled()
  })

  it('the result names each store-credit part by branch', async () => {
    fake.preview.value = makePreview({ debtCents: 30000 })
    mountSheet({ storeCreditBalanceCents: 17000, linkedStoreCredit: LINKED })
    await flushPromises()
    fake.result.value = {
      collectionId: 'col-1', customer: { id: 'c-1', name: 'Ana López' }, createdAt: '2026-12-13T18:00:00.000Z',
      tenderedCents: 30000, appliedCents: 30000, changeDueCents: 0,
      payments: [
        { method: 'store_credit', amountCents: 17000, catalog: null },
        { method: 'store_credit', amountCents: 13000, catalog: null, sourceTenantId: 'centro' },
      ],
      sales: [], remainingCustomerDebtCents: 0,
    }
    await flushPromises()
    expect(qa('[data-testid="collection-result-store-credit-part"]').map((el) => el.textContent?.trim())).toEqual([
      'Saldo a favor · Sucursal Norte $170.00',
      'Saldo a favor · Sucursal Centro $130.00',
    ])
  })
})
