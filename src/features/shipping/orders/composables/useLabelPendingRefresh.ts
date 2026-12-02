import { onScopeDispose, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { useQueryClient } from '@tanstack/vue-query'
import { saleQueryKeys } from '@/core/shared/constants/query-keys'
import { useSafeTenantId } from '@/features/auth/composables/useSafeTenantId'

/** Handoff 37 §2.1.1: refresh the order every 30–60 s while the label is being generated. */
export const LABEL_PENDING_REFRESH_MS = 60_000

/**
 * T9: while a Skydropx label is LABEL_PENDING (bought and paid, generated after the answer; the
 * backend asks Skydropx every ~3 minutes) the sale detail is refreshed every 60 s, so the label
 * (PURCHASED with its PDF) or the failure shows up without reloading. Only reads: never buys,
 * never reconciles. Stops as soon as `active` turns false or the scope ends.
 */
export function useLabelPendingRefresh(saleId: MaybeRefOrGetter<string>, active: MaybeRefOrGetter<boolean>) {
  const queryClient = useQueryClient()
  const tenantId = useSafeTenantId()
  let timer: ReturnType<typeof setInterval> | null = null

  function stop() {
    if (timer !== null) clearInterval(timer)
    timer = null
  }

  watch(
    () => toValue(active) && !!toValue(saleId),
    (on) => {
      stop()
      if (!on) return
      timer = setInterval(() => {
        void queryClient.invalidateQueries({ queryKey: saleQueryKeys.detail(tenantId.value, toValue(saleId)) })
      }, LABEL_PENDING_REFRESH_MS)
    },
    { immediate: true },
  )

  onScopeDispose(stop)
}
