/**
 * storeCreditReadings.ts — after money moved in or out of a customer's «Saldo a favor» (a charge, a
 * «Registrar pago», a «Cobrar todo» that used `store_credit`), every reading of that balance is
 * refreshed: the customer page cache (which feeds the next payment sheet's «Saldo a favor» tile) and
 * the store-credit movements (bot-cancellations-refunds T11 verify finding 1).
 *
 * When the answer carries the balance left (doc 74 «Diferencias (T4)» 5: `storeCreditBalanceCents`
 * on `POST /sales/:id/payments` with store credit), the cached customer takes it at once, so the next
 * sheet does not wait for the refetch. Without a customer id the whole tenant prefix is refreshed.
 */
import type { QueryClient } from '@tanstack/vue-query'
import { customerQueryKeys } from '@/core/shared/constants/query-keys'
import { parseStoreCreditBalance } from '@/core/shared/payments/storeCredit'
import { customerStoreCreditQueryKeys } from '../api/customer-store-credit.api'

export function refreshStoreCreditReadings(
  queryClient: QueryClient,
  tenantId: string,
  customerId: string | null | undefined,
  balanceCents?: unknown,
): void {
  if (customerId && typeof balanceCents === 'number') {
    const balance = parseStoreCreditBalance(balanceCents)
    queryClient.setQueryData<Record<string, unknown>>(customerQueryKeys.detail(tenantId, customerId), (current) =>
      current ? { ...current, storeCreditBalanceCents: balance } : current,
    )
  }
  const detailKey = customerId ? customerQueryKeys.detail(tenantId, customerId) : ['customers', tenantId, 'detail']
  const movementsKey = customerId ? customerStoreCreditQueryKeys.all(tenantId, customerId) : ['customer-store-credit', tenantId]
  void queryClient.invalidateQueries({ queryKey: detailKey })
  void queryClient.invalidateQueries({ queryKey: movementsKey })
}

/** Whether a set of tenders spent store credit. */
export function usesStoreCredit(tenders: ReadonlyArray<{ method: string }> | null | undefined): boolean {
  return !!tenders?.some((tender) => tender.method === 'store_credit')
}
