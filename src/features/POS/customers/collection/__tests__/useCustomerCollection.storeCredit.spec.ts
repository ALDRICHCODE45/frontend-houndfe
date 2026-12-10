/**
 * bot-cancellations-refunds T11 verify finding 1 (doc 30 §5.3, doc 74 «Diferencias (T4)» 5): a «Cobrar
 * todo» spends the customer's store credit, so after success the cached customer (which feeds the
 * next sheet's «Saldo a favor») and its store-credit movements refresh.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, shallowRef } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import type { CollectionPreview, CollectionResult, CollectionTender } from '../collection.types'

const preview = vi.fn()
const apply = vi.fn()
vi.mock('../collection.api', () => ({
  customerCollectionApi: {
    preview: (...args: unknown[]) => preview(...args),
    apply: (...args: unknown[]) => apply(...args),
    read: vi.fn(),
    getReceiptPdf: vi.fn(),
  },
}))
const auth = await vi.hoisted(async () => {
  const { reactive } = await import('vue')
  return reactive({ currentTenantId: 'tenant-1', user: { id: 'u-1' } as { id: string } | null })
})
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => auth,
}))
let keyCounter = 0
vi.mock('@/features/POS/sales/utils/idempotency.utils', () => ({
  newIdempotencyKey: () => `key-${++keyCounter}`,
}))

const { useCustomerCollection, clearUnresolvedCollections } =
  await import('../useCustomerCollection')

function makePreview(overrides: Partial<CollectionPreview> = {}): CollectionPreview {
  return {
    customer: { id: 'c-1', name: 'Ana López' },
    debtCents: 140000,
    tenderedCents: 0,
    appliedCents: 0,
    changeDueCents: 0,
    payments: [],
    sales: [
      {
        saleId: 's-a',
        folio: 'V-000120',
        confirmedAt: '2026-10-02T17:04:11.000Z',
        dueDate: '2026-11-01T00:00:00.000Z',
        overdue: true,
        appliedCents: 0,
        paidCents: 0,
        debtCents: 30000,
        paymentStatus: 'CREDIT',
      },
    ],
    remainingCustomerDebtCents: 140000,
    ...overrides,
  }
}

function makeResult(): CollectionResult {
  return {
    collectionId: 'col-1',
    customer: { id: 'c-1', name: 'Ana López' },
    createdAt: '2026-11-25T18:02:33.120Z',
    tenderedCents: 30000,
    appliedCents: 30000,
    changeDueCents: 0,
    payments: [{ method: 'cash', amountCents: 30000, catalog: null }],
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
        paymentIds: ['p1'],
      },
      {
        saleId: 's-b',
        folio: 'V-000123',
        confirmedAt: '2026-10-11T18:30:00.000Z',
        dueDate: null,
        overdue: false,
        appliedCents: 0,
        paidCents: 0,
        debtCents: 0,
        paymentStatus: 'PAID',
        paymentIds: ['p2'],
      },
    ],
    remainingCustomerDebtCents: 110000,
  }
}


const CASH: CollectionTender[] = [{ method: 'cash', amountCents: 30000 }]

type Api = ReturnType<typeof useCustomerCollection>
let wrapper: VueWrapper | undefined
let queryClient: QueryClient
const open = shallowRef(true)
const cashSessionId = shallowRef<string | null>('sess-1')

function setup(): Api {
  let api!: Api
  queryClient = new QueryClient()
  vi.spyOn(queryClient, 'invalidateQueries')
  wrapper = mount(
    defineComponent({
      setup() {
        api = useCustomerCollection({
          customerId: () => 'c-1',
          open: () => open.value,
          cashSessionId: () => cashSessionId.value,
        })
        return () => h('div')
      },
    }),
    { global: { plugins: [[VueQueryPlugin, { queryClient }]] } },
  )
  return api
}

/** Open, type CASH and let the debounced preview settle. */
async function ready(): Promise<Api> {
  preview.mockResolvedValueOnce(makePreview())
  const api = setup()
  await flushPromises()
  preview.mockResolvedValueOnce(makePreview({ tenderedCents: 30000, appliedCents: 30000 }))
  api.setPayments(CASH)
  await vi.advanceTimersByTimeAsync(300)
  await flushPromises()
  return api
}

beforeEach(() => {
  vi.useFakeTimers()
  preview.mockReset()
  apply.mockReset()
  keyCounter = 0
  clearUnresolvedCollections()
  auth.user = { id: 'u-1' }
  auth.currentTenantId = 'tenant-1'
  open.value = true
  cashSessionId.value = 'sess-1'
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  vi.useRealTimers()
})

describe('useCustomerCollection — store credit readings after success', () => {
  it('refreshes the customer detail and its store-credit movements', async () => {
    const api = await ready()
    apply.mockResolvedValue({ ...makeResult(), payments: [{ method: 'store_credit', amountCents: 30000, catalog: null }] })
    await api.confirm()
    const keys = vi.mocked(queryClient.invalidateQueries).mock.calls.map(([filters]) => filters?.queryKey)
    expect(keys).toEqual(
      expect.arrayContaining([
        ['customers', 'tenant-1', 'detail', 'c-1'],
        ['customer-store-credit', 'tenant-1', 'c-1'],
      ]),
    )
  })
})
