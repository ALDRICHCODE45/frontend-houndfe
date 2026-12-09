import { effectScope } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { purchaseOrdersApi } from '../../api/purchase-orders.api'
import { usePurchaseOrderDocuments } from '../usePurchaseOrderDocuments'
import type { PurchaseOrder, PurchaseOrderStatus } from '../../interfaces/purchase-order.types'

vi.mock('../../api/purchase-orders.api', () => ({ purchaseOrdersApi: { pdf: vi.fn(), sendEmail: vi.fn() } }))
vi.mock('@/core/shared/utils/downloadFile', () => ({ saveBlobAsFile: vi.fn(), parseContentDispositionFileName: () => 'oc.pdf' }))
const order = (status: PurchaseOrderStatus) => ({ id: 'order-1', status }) as PurchaseOrder
beforeEach(() => vi.resetAllMocks())
describe('order documents after receiving (handoff 69 L2.8)', () => {
  it.each(['CONFIRMED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CLOSED'] as const)('downloads and offers the email of a %s order', async status => {
    vi.mocked(purchaseOrdersApi.pdf).mockResolvedValue({ blob: new Blob(), contentDisposition: null })
    const scope = effectScope()
    const docs = scope.run(() => usePurchaseOrderDocuments({ userId: 'u', tenantId: 't', ready: true, canRead: true, canConfirm: true }))!
    await docs.downloadPdf(order(status))
    expect(purchaseOrdersApi.pdf).toHaveBeenCalledWith('order-1', expect.any(AbortSignal))
    docs.requestEmail(order(status))
    expect(docs.emailTarget.value?.status).toBe(status)
    scope.stop()
  })
  it.each(['DRAFT', 'CANCELLED'] as const)('never for a %s order', async status => {
    const scope = effectScope()
    const docs = scope.run(() => usePurchaseOrderDocuments({ userId: 'u', tenantId: 't', ready: true, canRead: true, canConfirm: true }))!
    await docs.downloadPdf(order(status))
    docs.requestEmail(order(status))
    expect(purchaseOrdersApi.pdf).not.toHaveBeenCalled()
    expect(docs.emailTarget.value).toBeNull()
    scope.stop()
  })
})
