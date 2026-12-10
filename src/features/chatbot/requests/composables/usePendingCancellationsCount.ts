import { computed } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { useRealtimeOpen } from '@/core/realtime/polling'
import { chatbotRequestApi } from '../api/chatbot-request.api'
import { chatbotRequestKeys } from '../constants/queryKeys'
import { pollingInterval } from './polling'
import { useRequestAccess } from './useRequestAccess'

/**
 * Pending CANCELLATION approvals for the «Solicitudes» nav badge (handoff 74 §4.3, Log L3:
 * `counts.bySubtype.CANCELLATION`). Shares the inbox counts query (same key and fetch), but only
 * for users who can decide them: `read:ChatbotRequest` + `approve:SaleCancellation`. Without that
 * nothing is asked and the count is 0 (no badge, as before). A backend without `bySubtype` reads 0;
 * a failure is `null` (the menu shows the error chip).
 */
export function usePendingCancellationsCount() {
  const auth = useAuthStore()
  const streamOpen = useRealtimeOpen()
  const access = useRequestAccess()
  const enabled = computed(() => access.enabled.value && auth.userCan('approve', 'SaleCancellation'))

  const query = useQuery({
    queryKey: computed(() => chatbotRequestKeys.counts(access.tenantId.value)),
    queryFn: ({ signal }) => chatbotRequestApi.getCounts({ signal }),
    enabled,
    staleTime: 15_000,
    retry: false,
    refetchInterval: computed(() => {
      const open = streamOpen.value
      return (state: Parameters<typeof pollingInterval>[0]) => pollingInterval(state, open)
    }),
  })

  return {
    count: computed<number | null>(() => {
      if (!enabled.value) return 0
      if (query.isError.value) return null
      const value = query.data.value?.bySubtype?.CANCELLATION
      return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : 0
    }),
  }
}
