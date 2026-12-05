// useCollectStopPayment.spec.ts — handoff 48 §3.2 (D24 / ENVIOS-05): the driver collects at the door.
import { describe, it, expect, vi } from 'vitest'
import { handleCollectSuccess } from '../useCollectStopPayment'
import type { StopActionDeps } from '../useSkipStop'
import { deliveryRouteQueryKeys, saleQueryKeys } from '@/core/shared/constants/query-keys'

function makeDeps(): StopActionDeps & { keys: unknown[] } {
  const keys: unknown[] = []
  return { keys, invalidate: vi.fn((key: readonly unknown[]) => { keys.push(key) }), addToast: vi.fn() }
}

const answer = (debtCents: number) => ({
  routeId: 'route-1', stopId: 'stop-1', saleId: 'sale-1', paidCents: 26400 - debtCents, debtCents, totalCents: 26400,
  paymentStatus: debtCents === 0 ? 'PAID' : 'PARTIAL', paymentIds: ['p1'],
})

describe('handleCollectSuccess', () => {
  it('refreshes the route (the stop balance), the lists and the sale detail', () => {
    const deps = makeDeps()
    handleCollectSuccess('tenant-1', answer(0), deps)
    expect(deps.keys).toEqual([
      deliveryRouteQueryKeys.detail('tenant-1', 'route-1'),
      deliveryRouteQueryKeys.listPrefix('tenant-1'),
      saleQueryKeys.detail('tenant-1', 'sale-1'),
    ])
  })

  it('a paid sale says so; a partial payment names what is left', () => {
    const paid = makeDeps()
    handleCollectSuccess('tenant-1', answer(0), paid)
    expect(vi.mocked(paid.addToast).mock.calls[0]![0].title).toMatch(/pagada/i)
    const partial = makeDeps()
    handleCollectSuccess('tenant-1', answer(16400), partial)
    expect(vi.mocked(partial.addToast).mock.calls[0]![0].title).toContain('$164.00')
  })
})
