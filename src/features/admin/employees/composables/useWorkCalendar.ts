/**
 * useWorkCalendar — the branch work calendar (handoff 62, S3).
 *
 *   - useWorkCalendar(year, options)  GET, needs read:EmployeeTimeOff
 *   - useSaveWorkCalendar(year)       PUT, needs update:EmployeeTimeOff
 *
 * The time-off day counts are computed by the server on every read, so a saved
 * calendar changes the days and balances of existing requests: saving
 * invalidates every time-off list, balance and pending queue of the branch.
 * NEVER send tenantId (the branch comes from the JWT).
 */
import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { normalizeApiError } from '@/core/shared/utils/error.utils'
import { employeesApi } from '../api/employees.api'
import type { SaveWorkCalendarPayload, WorkCalendar } from '../interfaces/workCalendar.types'

declare const useToast: () => {
  add: (options: { title: string; description?: string; color?: 'success' | 'error' }) => void
}

/**
 * Cache keys of the calendar. They live here because this worker may not edit
 * `core/shared/constants/query-keys.ts`; same `['employees', tenantId, …]`
 * prefix as the other HR keys so a tenant switch clears them alike.
 */
export const workCalendarQueryKeys = {
  all: (tenantId: string) => ['employees', tenantId, 'work-calendar'] as const,
  detail: (tenantId: string, year: number) => ['employees', tenantId, 'work-calendar', year] as const,
}

/** HR cache entries whose day counts depend on the calendar. */
const TIME_OFF_KEY_PARTS = new Set(['time-off', 'time-off-balance', 'time-off-pending'])

export function useWorkCalendar(
  year: MaybeRefOrGetter<number>,
  options: { enabled?: MaybeRefOrGetter<boolean> } = {},
) {
  const authStore = useAuthStore()
  const tenantId = computed(() => authStore.currentTenantId)

  return useQuery({
    queryKey: computed(() => workCalendarQueryKeys.detail(tenantId.value, toValue(year))),
    queryFn: () => employeesApi.getWorkCalendar(toValue(year)),
    enabled: computed(() => !!tenantId.value && (options.enabled === undefined || toValue(options.enabled))),
    // Changing the year keeps the form on screen while the holidays load.
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  })
}

/** The Spanish message of a refused PUT (the server `message` is shown as sent). */
export function resolveWorkCalendarSaveError(err: unknown): string {
  return normalizeApiError(err, 'No se pudo guardar el calendario. Intenta de nuevo.').message
}

export function useSaveWorkCalendar(year: MaybeRefOrGetter<number>) {
  const queryClient = useQueryClient()
  const authStore = useAuthStore()
  const toast = useToast()

  return useMutation<WorkCalendar, unknown, SaveWorkCalendarPayload>({
    mutationFn: (payload) => employeesApi.saveWorkCalendar(payload, toValue(year)),
    onSuccess: (saved) => {
      const tenantId = authStore.currentTenantId
      queryClient.setQueryData(workCalendarQueryKeys.detail(tenantId, saved.year), saved)
      // Other years share the rules but carry their own holiday lists: refresh them.
      void queryClient.invalidateQueries({
        queryKey: workCalendarQueryKeys.all(tenantId),
        predicate: (query) => query.queryKey[3] !== saved.year,
      })
      void queryClient.invalidateQueries({
        predicate: (query) =>
          query.queryKey[0] === 'employees' &&
          query.queryKey[1] === tenantId &&
          TIME_OFF_KEY_PARTS.has(String(query.queryKey[2])),
      })
      toast.add({ title: 'Calendario guardado', color: 'success' })
    },
  })
}
