// useShippingLocations — Sepomex colonias for a zip code (handoff 34 §2), as the
// state ColoniaPicker draws. Only 5-digit zip codes are asked; nothing is
// retried silently (503 LOCATIONS_UNAVAILABLE = Envíos Perros not connected).

import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import type { ColoniaPickerStatus } from '@/core/shared/components/ColoniaPicker.vue'
import { shippingProvidersApi } from '../api/shippingProviders.api'
import { locationsErrorStatus } from '../utils/providerStatus'
import { shippingProvidersKeys } from './shippingProvidersKeys'

const ZIP_CODE = /^\d{5}$/
// Sepomex rarely changes: one lookup per zip code per session is enough.
const STALE_MS = 60 * 60 * 1000

export function useShippingLocations(
  zipCode: MaybeRefOrGetter<string>,
  canRead: MaybeRefOrGetter<boolean>,
) {
  const zip = computed(() => toValue(zipCode).trim())
  const enabled = computed(() => toValue(canRead) && ZIP_CODE.test(zip.value))

  const query = useQuery({
    queryKey: computed(() => shippingProvidersKeys.locations(zip.value)),
    queryFn: () => shippingProvidersApi.getLocations(zip.value),
    enabled,
    staleTime: STALE_MS,
    // 503/400 will not change by retrying; other failures get the picker's Reintentar.
    retry: false,
  })

  const status = computed<ColoniaPickerStatus>(() => {
    if (!enabled.value) return 'idle'
    if (query.isError.value) return locationsErrorStatus(query.error.value)
    if (query.data.value) return 'ready'
    return 'loading'
  })
  const neighborhoods = computed<string[]>(() => (status.value === 'ready' ? query.data.value?.neighborhoods ?? [] : []))

  return { query, status, neighborhoods, zipCode: zip }
}
