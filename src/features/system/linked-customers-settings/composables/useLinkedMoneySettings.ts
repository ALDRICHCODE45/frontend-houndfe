/**
 * useLinkedMoneySettings — the business switch «Clientes vinculados: crédito y saldo a favor» (handoff 76
 * §9.4, linked-customers T3a). Permissions, never roles: read:Customer opens it (the GET's own rule);
 * update:LinkedCustomerMoneySettings edits it here, and the server requires it in EVERY active branch
 * (403 NO_PERMISSION_IN_ALL_BRANCHES otherwise). A saved change refreshes every customer reading
 * (`credit.shared` and `linkedStoreCredit` come or go with it) and the inter-branch report.
 */
import { computed } from 'vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { interBranchQueryKeys, linkedMoneySettingsQueryKeys } from '@/core/shared/constants/query-keys'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { linkedMoneySettingsApi } from '../api/linkedMoneySettings.api'
import type { LinkedMoneySettingsPatch } from '../interfaces/linkedMoneySettings.types'
import { exampleBranches } from '../utils/linkedMoneySettingsCopy'

export function useLinkedMoneySettings() {
  const auth = useAuthStore()
  const queryClient = useQueryClient()
  const tenantId = computed(() => auth.currentTenantId ?? '')
  const canRead = computed(() => auth.userCan('read', 'Customer'))
  const canUpdate = computed(() => canRead.value && auth.userCan('update', 'LinkedCustomerMoneySettings'))
  const canReadBalances = computed(() => auth.userCan('read', 'InterBranchBalance'))
  const enabled = computed(() => canRead.value && tenantId.value.length > 0)

  const query = useQuery({
    queryKey: computed(() => linkedMoneySettingsQueryKeys.detail(tenantId.value)),
    queryFn: () => linkedMoneySettingsApi.get(),
    enabled,
    retry: false,
    refetchOnWindowFocus: false,
  })

  const mutation = useMutation({
    mutationFn: (patch: LinkedMoneySettingsPatch) => linkedMoneySettingsApi.put(patch),
    onSuccess: (saved) => {
      queryClient.setQueryData(linkedMoneySettingsQueryKeys.detail(tenantId.value), saved)
      // Every customer reading of every branch may gain or lose `credit.shared` / `linkedStoreCredit`.
      void queryClient.invalidateQueries({ queryKey: ['customers'] })
      void queryClient.invalidateQueries({ queryKey: interBranchQueryKeys.all(tenantId.value) })
    },
  })

  return {
    canRead,
    canUpdate,
    canReadBalances,
    names: computed(() => exampleBranches(auth.memberships ?? [], tenantId.value)),
    settings: computed(() => (enabled.value ? query.data.value : undefined)),
    isLoading: computed(() => enabled.value && query.isLoading.value),
    isError: computed(() => enabled.value && query.isError.value),
    refetch: () => query.refetch(),
    save: (patch: LinkedMoneySettingsPatch) => mutation.mutateAsync(patch),
    saving: mutation.isPending,
  }
}
