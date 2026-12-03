// useCartaPorteCatalogs — the Carta Porte catalogs (handoff 37 §10, `read:Shipment`) for the label
// dialog and the shipping-origin defaults. The server caches them for 24 h; nothing is retried
// silently (503 CARTA_PORTE_CATALOG_UNAVAILABLE will not change by retrying; the picker offers
// «Reintentar»).

import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { shippingProvidersApi } from '../api/shippingProviders.api'
import { isProductCodeQuery } from '../utils/cartaPorteCatalog'
import { shippingProvidersKeys } from './shippingProvidersKeys'

const STALE_MS = 60 * 60_000

/** Product / service keys for `q` (the caller debounces); a description search or an 8-digit lookup. */
export function useCartaPorteProductCodes(q: MaybeRefOrGetter<string>, enabled: MaybeRefOrGetter<boolean> = true) {
  const term = computed(() => toValue(q).trim())
  return useQuery({
    queryKey: computed(() => shippingProvidersKeys.cartaPorteProducts(term.value.toLowerCase())),
    queryFn: async ({ signal }) => (await shippingProvidersApi.getCartaPorteProductCodes(term.value, { signal })).items ?? [],
    enabled: computed(() => toValue(enabled) && isProductCodeQuery(term.value)),
    staleTime: STALE_MS,
    retry: false,
  })
}

/** The whole packaging catalog, loaded once and filtered locally. */
export function useCartaPortePackagings(enabled: MaybeRefOrGetter<boolean> = true) {
  return useQuery({
    queryKey: shippingProvidersKeys.cartaPortePackagings(),
    queryFn: async () => (await shippingProvidersApi.getCartaPortePackagings()).items ?? [],
    enabled: computed(() => toValue(enabled)),
    staleTime: STALE_MS,
    retry: false,
  })
}

/** The SAT unit codes (static on the server too). */
export function useCartaPorteUnitCodes(enabled: MaybeRefOrGetter<boolean> = true) {
  return useQuery({
    queryKey: shippingProvidersKeys.cartaPorteUnits(),
    queryFn: async () => (await shippingProvidersApi.getCartaPorteUnitCodes()).items ?? [],
    enabled: computed(() => toValue(enabled)),
    staleTime: STALE_MS,
    retry: false,
  })
}
