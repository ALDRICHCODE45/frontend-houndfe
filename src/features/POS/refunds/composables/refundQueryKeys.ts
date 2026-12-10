import { saleQueryKeys } from '@/core/shared/constants/query-keys'

/**
 * Cache slots of the refunds screen (handoff 74), all under the shared pending-refunds prefix:
 * a settlement or a cancellation invalidates the prefix (useSettleRefund, PCA-3), so the list,
 * the counts and the open detail refresh with it. The full CLABE never gets a slot (§5.3).
 */
export const refundQueryKeys = {
  list: (tenantId: string, params: Record<string, unknown>) =>
    [...saleQueryKeys.pendingRefundsPrefix(tenantId), 'list', params] as const,
  count: (tenantId: string) => [...saleQueryKeys.pendingRefundsPrefix(tenantId), 'count'] as const,
  detail: (tenantId: string, refundId: string) =>
    [...saleQueryKeys.pendingRefundsPrefix(tenantId), 'detail', refundId] as const,
}
