// ODD owner-decisions-permissions T4 (handoff 59 §1 row 3): the driver's DRAFT routes are fetched
// only for someone who may start them (start:DeliveryRoute); the server scopes them to the caller.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { deliveryRouteQueryKeys } from '@/core/shared/constants/query-keys'

const authUser = vi.hoisted(() => ({ id: 'u-1' }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => ({ currentTenantId: 't-1', user: authUser }) }))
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
  authUser.id = 'u-1'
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
    expect(queryClient.getQueryData(deliveryRouteQueryKeys.list('t-1', { status: 'DRAFT', userId: 'u-1' }))).toEqual([{ id: 'draft-1' }])
    // Still under the list prefix every route mutation invalidates.
    const cached = queryClient.getQueryCache().findAll({ queryKey: deliveryRouteQueryKeys.listPrefix('t-1') })
    expect(cached).toHaveLength(1)
  })

  it('scopes the slot by user: two users of the same tenant never share it', async () => {
    const first = run(true)
    await flushPromises()
    authUser.id = 'u-2'
    list.mockResolvedValue([{ id: 'draft-2' }])
    const second = run(true)
    await flushPromises()
    const keyOf = (client: QueryClient) => client.getQueryCache().getAll()[0]!.queryKey
    expect(keyOf(first.queryClient)).not.toEqual(keyOf(second.queryClient))
    expect(keyOf(first.queryClient)).toEqual(deliveryRouteQueryKeys.list('t-1', { status: 'DRAFT', userId: 'u-1' }))
    expect(keyOf(second.queryClient)).toEqual(deliveryRouteQueryKeys.list('t-1', { status: 'DRAFT', userId: 'u-2' }))
  })
})
