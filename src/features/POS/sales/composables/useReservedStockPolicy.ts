/**
 * Live audit H1 (handoff 70 §2): the branch `reservedStockPolicy` for the sale screen's catalog. Read
 * only with read:PosSettings (permissions, never roles), under the POS settings key (one cache with
 * «Sistema › Punto de venta»). `null` while unknown or without access: the charge then decides.
 * Also the `stockDeductionMode` (live audit M2: the pickup note says when the stock leaves).
 */
import { computed } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { posSettingsApi } from '@/features/system/pos-settings/api/posSettings.api'
import { posSettingsKeys } from '@/features/system/pos-settings/constants/queryKeys'
import type {
  ReservedStockPolicy,
  StockDeductionMode,
} from '@/features/system/pos-settings/interfaces/pos-settings.types'

export function useReservedStockPolicy() {
  return usePosStockRules().policy
}

export function usePosStockRules() {
  const auth = useAuthStore()
  const tenantId = computed(() => auth.currentTenantId ?? '')
  const canRead = computed(() => auth.userCan('read', 'PosSettings'))
  const query = useQuery({
    queryKey: computed(() => posSettingsKeys.detail(tenantId.value)),
    queryFn: () => posSettingsApi.get(tenantId.value),
    enabled: computed(() => canRead.value && !!tenantId.value),
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  })
  return {
    policy: computed<ReservedStockPolicy | null>(() => (canRead.value ? query.data.value?.reservedStockPolicy ?? null : null)),
    mode: computed<StockDeductionMode | null>(() => (canRead.value ? query.data.value?.stockDeductionMode ?? null : null)),
  }
}
