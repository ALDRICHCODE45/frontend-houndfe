// useInsuranceCommodities — GET /shipping/insurance/commodities?q= (handoff 35 §6, `read:Shipment`):
// the Envíos Perros insurance catalog a label purchase needs (handoff 37 §2). The caller debounces
// the text; a search starts at 2 characters and the server caches the catalog for an hour.

import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { shippingProvidersApi } from '../api/shippingProviders.api'
import { shippingProvidersKeys } from './shippingProvidersKeys'

export const COMMODITY_MIN_QUERY = 2

export function useInsuranceCommodities(q: MaybeRefOrGetter<string>, enabled: MaybeRefOrGetter<boolean> = true) {
  const term = computed(() => toValue(q).trim())
  const query = useQuery({
    queryKey: computed(() => shippingProvidersKeys.commodities(term.value.toLowerCase())),
    queryFn: async ({ signal }) => (await shippingProvidersApi.getInsuranceCommodities(term.value, { signal })).commodities ?? [],
    enabled: computed(() => toValue(enabled) && term.value.length >= COMMODITY_MIN_QUERY),
    staleTime: 5 * 60_000,
    retry: false,
  })
  return { query }
}
