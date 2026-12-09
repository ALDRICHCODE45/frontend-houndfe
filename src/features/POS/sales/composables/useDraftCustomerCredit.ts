/**
 * customer-credit T1 (handoff 72 §4, §6): the credit of the customer picked in the POS. `GET
 * /customers` (the picker) carries no credit, so the block comes from `GET /customers/:id`, under the
 * customer page key (one cache for both). Read only with read:Customer and (read:Sale or
 * read:CustomerCredit), the same rule the server uses for the block.
 *
 * `daysSource` says where the default due date comes from: the customer's own `creditDays`, else the
 * branch's (`null` while unknown, e.g. a response without the own columns).
 */
import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { customerQueryKeys } from '@/core/shared/constants/query-keys'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { customerApi } from '@/features/POS/customers/api/customer.api'
import type { CustomerCreditBlock } from '@/features/POS/customers/interfaces/customer.types'

export type CreditDaysSource = 'CUSTOMER' | 'BRANCH'

export function useDraftCustomerCredit(customerId: MaybeRefOrGetter<string | null | undefined>) {
  const auth = useAuthStore()
  const id = computed(() => toValue(customerId) ?? '')
  const tenantId = computed(() => auth.currentTenantId ?? '')
  const canRead = computed(
    () => auth.userCan('read', 'Customer') && (auth.userCan('read', 'Sale') || auth.userCan('read', 'CustomerCredit')),
  )

  const query = useQuery({
    queryKey: computed(() => customerQueryKeys.detail(tenantId.value, id.value)),
    queryFn: () => customerApi.getById(id.value),
    enabled: computed(() => canRead.value && !!tenantId.value && !!id.value),
    staleTime: 30_000,
    retry: false,
    refetchOnWindowFocus: false,
  })

  const customer = computed(() => {
    const data = query.data.value
    return data && data.id === id.value ? data : undefined
  })
  const credit = computed<CustomerCreditBlock | null>(() => (canRead.value ? customer.value?.credit ?? null : null))
  const daysSource = computed<CreditDaysSource | null>(() => {
    const own = customer.value?.creditSettings
    if (!credit.value || !own) return null
    return own.creditDays !== null ? 'CUSTOMER' : 'BRANCH'
  })

  return { credit, daysSource }
}
