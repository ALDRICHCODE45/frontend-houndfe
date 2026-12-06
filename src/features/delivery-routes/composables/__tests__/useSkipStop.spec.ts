// useSkipStop.spec.ts — handoff 48 §4 (D25 / ENVIOS-17): «No entregada» with a reason.
import { describe, it, expect, vi } from 'vitest'
import { handleSkipStopSuccess, type StopActionDeps } from '../useSkipStop'
import { deliveryRouteQueryKeys } from '@/core/shared/constants/query-keys'
import { eligibleSalesQueryKeys } from '../useEligibleSales'
import { DELIVERY_ROUTE_COPY } from '../../copy'

function makeDeps(): StopActionDeps & { keys: unknown[] } {
  const keys: unknown[] = []
  return { keys, invalidate: vi.fn((key: readonly unknown[]) => { keys.push(key) }), addToast: vi.fn() }
}

describe('handleSkipStopSuccess', () => {
  it('refreshes the route, the route lists and the eligible sales (the sale left the route)', () => {
    const deps = makeDeps()
    handleSkipStopSuccess('tenant-1', 'route-1', deps)
    expect(deps.keys).toEqual([
      deliveryRouteQueryKeys.detail('tenant-1', 'route-1'),
      deliveryRouteQueryKeys.listPrefix('tenant-1'),
      eligibleSalesQueryKeys.listPrefix('tenant-1'),
    ])
  })

  it('confirms with the Spanish toast', () => {
    const deps = makeDeps()
    handleSkipStopSuccess('tenant-1', 'route-1', deps)
    expect(deps.addToast).toHaveBeenCalledWith({ title: DELIVERY_ROUTE_COPY.toasts.skipSuccess, color: 'success' })
  })
})
