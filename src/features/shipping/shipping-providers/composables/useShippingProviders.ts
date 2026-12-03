// useShippingProviders — GET /shipping/providers (handoff 34 §1). The settings
// screen asks with the balance; «Revisar conexión» is `query.refetch()`.

import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { shippingProvidersApi } from '../api/shippingProviders.api'
import type { ShippingProvidersResponse } from '../interfaces/shipping-providers.types'
import { shippingProvidersKeys } from './shippingProvidersKeys'

export function useShippingProviders(options: { withBalance?: boolean; canRead: MaybeRefOrGetter<boolean> }) {
  const withBalance = options.withBalance ?? false
  const query = useQuery({
    queryKey: shippingProvidersKeys.providers(withBalance),
    queryFn: async (): Promise<Required<ShippingProvidersResponse>> => {
      const data = await shippingProvidersApi.getProviders(withBalance ? { withBalance: true } : {})
      return { providers: data.providers ?? [], warnings: data.warnings ?? [] }
    },
    enabled: computed(() => toValue(options.canRead)),
    // The panel has «Revisar conexión» and Reintentar; a 403 (role without
    // read:Shipment yet) or a provider timeout is not worth a silent retry.
    retry: false,
  })
  return { query }
}
