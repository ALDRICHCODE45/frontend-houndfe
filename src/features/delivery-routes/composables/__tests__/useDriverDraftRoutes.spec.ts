// ODD owner-decisions-permissions T4 (handoff 59 §1 row 3): the driver's DRAFT routes are fetched
// only for someone who may start them (start:DeliveryRoute); the server scopes them to the caller.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { deliveryRouteQueryKeys } from '@/core/shared/constants/query-keys'

vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => ({ currentTenantId: 't-1' }) }))
const list = vi.hoisted(() => vi.fn())
vi.mock('../../api/delivery-routes.api', () => ({ deliveryRoutesApi: { list } }))

import { useDriverDraftRoutes } from '../useDriverDraftRoutes'

function run(enabled: boolean) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  let result!: ReturnType<typeof useDriverDraftRoutes>
  mount(defineComponent({ setup() { result = useDriverDraftRoutes(ref(enabled)); return () => h('div') } }), {
    global: { plugins: [[VueQueryPlugin, { queryClient }]] },
  })
  return { result, queryClient }
}

beforeEach(() => {
  list.mockReset()
  list.mockResolvedValue([{ id: 'draft-1' }])
})

describe('useDriverDraftRoutes', () => {
  it('without the permission it never asks for DRAFT routes', async () => {
    const { result } = run(false)
    await flushPromises()
    expect(list).not.toHaveBeenCalled()
    expect(result.data.value).toEqual([])
  })

  it('with it, GET /delivery-routes?status=DRAFT in the shared list slot (refreshed by every route mutation)', async () => {
    const { result, queryClient } = run(true)
    await flushPromises()
    expect(list).toHaveBeenCalledWith('DRAFT')
    expect(result.data.value).toEqual([{ id: 'draft-1' }])
    expect(queryClient.getQueryData(deliveryRouteQueryKeys.list('t-1', { status: 'DRAFT' }))).toEqual([{ id: 'draft-1' }])
  })
})
