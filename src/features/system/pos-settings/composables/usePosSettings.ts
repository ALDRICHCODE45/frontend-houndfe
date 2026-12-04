import { computed } from 'vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { useSafeTenantId } from '@/features/auth/composables/useSafeTenantId'
import { posSettingsApi } from '../api/posSettings.api'
import { posSettingsKeys } from '../constants/queryKeys'
import type { PosSettingsPutBody } from '../interfaces/pos-settings.types'

/** Gates (permissions, never roles): `read:PosSettings` opens the screen, `update:PosSettings` edits it. */
export function usePosSettingsAccess() {
  const auth = useAuthStore()
  const tenantId = useSafeTenantId()
  const canRead = computed(() => auth.userCan('read', 'PosSettings'))
  const canUpdate = computed(() => canRead.value && auth.userCan('update', 'PosSettings'))
  const enabled = computed(() => tenantId.value.length > 0 && canRead.value)
  return { tenantId, canRead, canUpdate, enabled }
}

export function usePosSettings() {
  const access = usePosSettingsAccess()
  const queryClient = useQueryClient()

  const query = useQuery({
    queryKey: computed(() => posSettingsKeys.detail(access.tenantId.value)),
    queryFn: () => posSettingsApi.get(access.tenantId.value),
    enabled: access.enabled,
    retry: false,
    refetchOnWindowFocus: false,
  })

  const mutation = useMutation({
    mutationFn: (body: PosSettingsPutBody) => posSettingsApi.put(access.tenantId.value, body),
    onSuccess: (saved) => {
      queryClient.setQueryData(posSettingsKeys.detail(access.tenantId.value), saved)
    },
  })

  return {
    access,
    settings: computed(() => (access.enabled.value ? query.data.value : undefined)),
    isLoading: computed(() => access.enabled.value && query.isLoading.value),
    isError: computed(() => access.enabled.value && query.isError.value),
    refetch: () => query.refetch(),
    save: (body: PosSettingsPutBody) => mutation.mutateAsync(body),
    saving: mutation.isPending,
  }
}
