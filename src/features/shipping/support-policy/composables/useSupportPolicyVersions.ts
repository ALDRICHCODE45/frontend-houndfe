// useSupportPolicyVersions — the «Historial» list, read only while the panel is open.

import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { supportPolicyApi } from '../api/supportPolicy.api'
import { supportPolicyKeys } from './supportPolicyKeys'

export const VERSIONS_LIMIT = 20

export function useSupportPolicyVersions(tenantId: MaybeRefOrGetter<string>, enabled: MaybeRefOrGetter<boolean>) {
  return useQuery({
    queryKey: computed(() => supportPolicyKeys.versions(toValue(tenantId))),
    queryFn: () => supportPolicyApi.listVersions(VERSIONS_LIMIT),
    enabled: computed(() => toValue(tenantId).length > 0 && toValue(enabled)),
  })
}
