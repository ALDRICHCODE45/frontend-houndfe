// useSupportPolicy — GET the active policy and PUT a new version. A publish
// answers the new version, which becomes the cached read; the history is
// marked stale so the next look at it includes the new entry.

import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { supportPolicyApi } from '../api/supportPolicy.api'
import type { PublishSupportPolicyBody } from '../interfaces/support-policy.types'
import { supportPolicyKeys } from './supportPolicyKeys'

export function useSupportPolicy(tenantId: MaybeRefOrGetter<string>, canRead: MaybeRefOrGetter<boolean>) {
  const queryClient = useQueryClient()
  const key = computed(() => supportPolicyKeys.policy(toValue(tenantId)))

  const query = useQuery({
    queryKey: key,
    queryFn: () => supportPolicyApi.getPolicy(),
    enabled: computed(() => toValue(tenantId).length > 0 && toValue(canRead)),
  })

  const publish = useMutation({
    mutationFn: (body: PublishSupportPolicyBody) => supportPolicyApi.publish(body),
    onSuccess: (answer) => {
      queryClient.setQueryData(key.value, answer.policy)
      void queryClient.invalidateQueries({ queryKey: supportPolicyKeys.versions(toValue(tenantId)) })
    },
  })

  return { query, publish }
}
