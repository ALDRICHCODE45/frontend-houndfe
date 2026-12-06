/**
 * useCashReceivedHandovers (CAJA-14) — `GET /cash-handovers/received`.
 *
 * Needs `read:CashHandover` (`read:CashSessionAudit` is not a substitute → 403),
 * so without it the query never runs (CAJA-23). The cache slot is scoped to the
 * principal and the filters.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { defineComponent, h, reactive, ref } from 'vue'
import type { Mock } from 'vitest'

vi.mock('../../api/cash.api', () => ({ cashApi: { listReceivedHandovers: vi.fn() } }))

const auth = reactive({
  accessToken: 'token-1' as string | null,
  currentTenantId: 'tenant-1',
  user: { id: 'recipient-1' } as { id: string } | null,
  permissionCodes: ['read:CashHandover'] as string[],
  permissionsLoaded: true,
  userCan: vi.fn(),
})
vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => auth }))

import { cashApi } from '../../api/cash.api'
import type { CashReceivedHandoverListParams } from '../../interfaces/cash.types'
import { useCashReceivedHandovers } from '../useCashReceivedHandovers'

const api = cashApi as unknown as { listReceivedHandovers: Mock }

const ITEM = {
  id: 'h-1',
  sessionId: 's-1',
  kind: 'WITHDRAWAL',
  declaredCents: 66350,
  receivedCents: 66350,
  differenceCents: 0,
  senderUserId: 'u-1',
  senderDisplayName: 'Audit Cajero',
  sourceRegisterId: 'r-1',
  sourceRegisterName: 'Audit Caja A',
  declaredAt: '2026-12-05T20:00:00.000Z',
  receivedAt: '2026-12-05T20:05:00.000Z',
  notes: null,
  receiptNotes: null,
}

function mountReceived(params = ref<CashReceivedHandoverListParams>({ page: 1, limit: 10 })) {
  let result!: ReturnType<typeof useCashReceivedHandovers>
  const TestComponent = defineComponent({
    setup() {
      result = useCashReceivedHandovers(params)
      return () => h('div')
    },
  })
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  mount(TestComponent, { global: { plugins: [[VueQueryPlugin, { queryClient }]] } })
  return { result, params }
}

async function flush() {
  await new Promise((resolve) => setTimeout(resolve, 0))
}

beforeEach(() => {
  vi.clearAllMocks()
  auth.permissionsLoaded = true
  auth.userCan.mockImplementation(
    (action: string, subject: string) => action === 'read' && subject === 'CashHandover',
  )
  api.listReceivedHandovers.mockResolvedValue({ items: [ITEM], page: 1, limit: 10, total: 1 })
})
enableAutoUnmount(afterEach)

describe('useCashReceivedHandovers', () => {
  it('reads the received page with the given filters and exposes items and total', async () => {
    const { result } = mountReceived()
    await flush()

    expect(api.listReceivedHandovers).toHaveBeenCalledWith({ page: 1, limit: 10 })
    expect(result.allowed.value).toBe(true)
    expect(result.items.value).toEqual([ITEM])
    expect(result.total.value).toBe(1)
  })

  it('reads again when the filters change', async () => {
    const { params } = mountReceived()
    await flush()
    params.value = { page: 2, limit: 10, kind: 'FLOAT' }
    await flush()

    expect(api.listReceivedHandovers).toHaveBeenLastCalledWith({ page: 2, limit: 10, kind: 'FLOAT' })
  })

  it('never queries without read:CashHandover, even with read:CashSessionAudit', async () => {
    auth.userCan.mockImplementation(
      (action: string, subject: string) => action === 'read' && subject === 'CashSessionAudit',
    )
    const { result } = mountReceived()
    await flush()
    await result.refetch()

    expect(api.listReceivedHandovers).not.toHaveBeenCalled()
    expect(result.allowed.value).toBe(false)
    expect(result.isLoading.value).toBe(false)
  })
})
