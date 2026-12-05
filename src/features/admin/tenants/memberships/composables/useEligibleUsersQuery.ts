import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { keepPreviousData, useQuery } from '@tanstack/vue-query'
import { adminTenantMembershipQueryKeys } from '@/core/shared/constants/query-keys'
import { membershipsApi } from '../api/memberships.api'
import { looksLikeFullEmail } from '../utils/member-search.utils'

export interface EligibleUsersQueryOptions {
  /**
   * Handoff 51 §4e (L9): for a non-super-admin the server matches only a full email
   * (exact, ignoring case) and answers an empty page otherwise, so nothing is asked
   * until the search looks like one.
   */
  fullEmailOnly?: MaybeRefOrGetter<boolean>
}

export function useEligibleUsersQuery(
  tenantId: MaybeRefOrGetter<string>,
  search: MaybeRefOrGetter<string>,
  options: EligibleUsersQueryOptions = {},
) {
  const trimmedSearch = computed(() => toValue(search).trim())

  const enabled = computed(() => {
    if (toValue(options.fullEmailOnly) === true) return looksLikeFullEmail(trimmedSearch.value)
    const length = trimmedSearch.value.length
    return length === 0 || length >= 2
  })

  const query = useQuery({
    queryKey: computed(() =>
      adminTenantMembershipQueryKeys.eligible(toValue(tenantId), {
        search: trimmedSearch.value,
        page: 1,
      }),
    ),
    queryFn: () =>
      membershipsApi.getEligibleUsers(toValue(tenantId), {
        search: trimmedSearch.value,
        page: 1,
        limit: 20,
      }),
    enabled,
    placeholderData: keepPreviousData,
  })

  // A disabled full-email search never shows a previous answer as a suggestion.
  const users = computed(() =>
    toValue(options.fullEmailOnly) === true && !enabled.value ? [] : (query.data.value?.data ?? []),
  )

  return {
    users,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
  }
}
