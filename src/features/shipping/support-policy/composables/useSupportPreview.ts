// useSupportPreview — «Prueba con un pedido»: POST …/preview with the current
// draft, ~400 ms after the last change. Each body is its own query; when the
// body changes the previous request loses its observer and TanStack aborts it
// through the AbortSignal handed to axios. The last result stays on screen
// while the next one is computed. A `null` body (invalid draft or sample)
// sends nothing.

import { computed, onScopeDispose, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { keepPreviousData, useQuery } from '@tanstack/vue-query'
import { supportPolicyApi } from '../api/supportPolicy.api'
import type { SupportPreviewBody } from '../interfaces/support-policy.types'
import { supportPolicyKeys } from './supportPolicyKeys'

export const PREVIEW_DEBOUNCE_MS = 400

export function useSupportPreview(
  tenantId: MaybeRefOrGetter<string>,
  body: MaybeRefOrGetter<SupportPreviewBody | null>,
) {
  const settled = shallowRef<SupportPreviewBody | null>(null)
  const waiting = shallowRef(false)
  let timer: ReturnType<typeof setTimeout> | undefined

  watch(
    () => JSON.stringify(toValue(body)),
    () => {
      clearTimeout(timer)
      const next = toValue(body)
      if (next === null) {
        waiting.value = false
        settled.value = null
        return
      }
      waiting.value = true
      timer = setTimeout(() => {
        waiting.value = false
        settled.value = structuredClone(next)
      }, PREVIEW_DEBOUNCE_MS)
    },
    { immediate: true },
  )
  onScopeDispose(() => clearTimeout(timer))

  const query = useQuery({
    queryKey: computed(() => supportPolicyKeys.preview(toValue(tenantId), settled.value)),
    queryFn: ({ signal }) => supportPolicyApi.preview(settled.value as SupportPreviewBody, signal),
    enabled: computed(() => toValue(tenantId).length > 0 && settled.value !== null),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })

  return {
    data: query.data,
    isError: query.isError,
    error: query.error,
    /** The body of the result or error on screen (after the debounce). */
    sentBody: settled,
    /** A change is waiting for the debounce or a request is in flight. */
    calculating: computed(() => waiting.value || query.isFetching.value),
    retry: () => query.refetch(),
  }
}
