import { effectScope, shallowRef } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { purchaseOrdersApi } from '../../api/purchase-orders.api'
import { usePurchaseOrderCommands, type PurchaseOrderCommandContext } from '../usePurchaseOrderCommands'
import type { PurchaseOrder } from '../../interfaces/purchase-order.types'

vi.mock('../../api/purchase-orders.api', () => ({ purchaseOrdersApi: { close: vi.fn(), cancel: vi.fn() } }))
const order = { id: 'order-1', version: 5, status: 'CLOSED' } as PurchaseOrder
function setup(overrides: Partial<PurchaseOrderCommandContext> = {}) {
  const context = shallowRef<PurchaseOrderCommandContext>({ userId: 'u', tenantId: 't', ready: true, canCreate: false, canUpdate: false, canDelete: false, canConfirm: false, canCancel: false, canClose: true, ...overrides })
  const scope = effectScope()
  return { scope, owner: scope.run(() => usePurchaseOrderCommands(context))! }
}
beforeEach(() => vi.resetAllMocks())
describe('close with shortfall command', () => {
  it('sends a frozen { expectedVersion, reason } with its own key and replays an uncertain close with the same key', async () => {
    vi.mocked(purchaseOrdersApi.close).mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce(order)
    const { owner, scope } = setup()
    expect(await owner.close('order-1', { expectedVersion: 5, reason: 'El proveedor ya no surtirá' })).toEqual({ status: 'uncertain' })
    expect(await owner.retry()).toEqual({ status: 'applied', order })
    const [first, second] = vi.mocked(purchaseOrdersApi.close).mock.calls
    expect(first![1]).toEqual({ expectedVersion: 5, reason: 'El proveedor ya no surtirá' })
    expect(Object.isFrozen(first![1])).toBe(true)
    expect(second![2]).toBe(first![2])
    scope.stop()
  })
  it('needs create:ProcurementOrderClosure, never the cancel grant', async () => {
    const { owner, scope } = setup({ canClose: false, canCancel: true })
    expect(await owner.close('order-1', { expectedVersion: 5, reason: 'x' })).toEqual({ status: 'blocked' })
    expect(purchaseOrdersApi.close).not.toHaveBeenCalled()
    scope.stop()
  })
})

describe('closing some lines (§9.1)', () => {
  it('freezes and sends the chosen lineIds', async () => {
    vi.mocked(purchaseOrdersApi.close).mockResolvedValue(order)
    const { owner, scope } = setup()
    await owner.close('order-1', { expectedVersion: 5, reason: 'Sin surtido', lineIds: ['l-1'] })
    const body = vi.mocked(purchaseOrdersApi.close).mock.calls[0]![1]
    expect(body).toEqual({ expectedVersion: 5, reason: 'Sin surtido', lineIds: ['l-1'] })
    expect(Object.isFrozen(body.lineIds)).toBe(true)
    scope.stop()
  })
})
