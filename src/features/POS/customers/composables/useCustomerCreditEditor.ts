/**
 * Saves the customer's credit fields (handoff 72 §3, customer-credit T1): `PATCH /customers/:id`
 * with only the changed credit keys. The answer carries the fresh credit block, so it replaces the
 * customer page cache at once; the customer list (prefix) and the POS reading refresh too.
 * Gate (permissions, never roles): update:CustomerCredit, plus update:Customer for the PATCH route.
 */
import { computed } from 'vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { customerQueryKeys } from '@/core/shared/constants/query-keys'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { customerApi } from '../api/customer.api'
import type { UpdateCustomerCreditPayload } from '../interfaces/customer.types'

export function useCustomerCreditAccess() {
  const auth = useAuthStore()
  const canEdit = computed(() => auth.userCan('update', 'CustomerCredit') && auth.userCan('update', 'Customer'))
  return { canEdit }
}

export function useCustomerCreditEditor() {
  const auth = useAuthStore()
  const queryClient = useQueryClient()
  const tenantId = computed(() => auth.currentTenantId ?? '')

  const mutation = useMutation({
    mutationFn: ({ customerId, patch }: { customerId: string; patch: UpdateCustomerCreditPayload }) =>
      customerApi.updateCredit(customerId, patch),
    onSuccess: (saved, { customerId }) => {
      queryClient.setQueryData(customerQueryKeys.detail(tenantId.value, customerId), saved)
      void queryClient.invalidateQueries({ queryKey: customerQueryKeys.paginated(tenantId.value) })
    },
  })

  return {
    save: (customerId: string, patch: UpdateCustomerCreditPayload) => mutation.mutateAsync({ customerId, patch }),
    saving: mutation.isPending,
  }
}
