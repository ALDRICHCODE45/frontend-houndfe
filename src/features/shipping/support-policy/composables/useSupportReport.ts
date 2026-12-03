// useSupportReport — GET /shipping/support-policy/report (handoff 40 §8). The server answers
// `no-store`, so nothing is kept fresh: each period / grouping is asked again when chosen.
// An invalid period (`query` null) never reaches the server.

import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { supportPolicyApi } from '../api/supportPolicy.api'
import type { SupportReportQuery } from '../interfaces/support-policy.types'
import { supportPolicyKeys } from './supportPolicyKeys'

export function useSupportReport(tenantId: MaybeRefOrGetter<string>, query: MaybeRefOrGetter<SupportReportQuery | null>) {
  return useQuery({
    queryKey: computed(() => supportPolicyKeys.report(toValue(tenantId), toValue(query))),
    queryFn: ({ signal }) => supportPolicyApi.report(toValue(query)!, signal),
    enabled: computed(() => toValue(tenantId).length > 0 && toValue(query) !== null),
    staleTime: 0,
  })
}
