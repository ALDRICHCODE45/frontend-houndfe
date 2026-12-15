import { isSaleMovedError, SALE_MOVED_TEXT, SALE_MOVED_TITLE } from '../utils/saleMoveTrail.utils'
import { computed, shallowRef, toValue, type MaybeRefOrGetter } from 'vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { saleQueryKeys } from '@/core/shared/constants/query-keys'
import { useSafeTenantId } from '@/features/auth/composables/useSafeTenantId'
import { invalidateStockReadings } from '@/features/POS/inventory/utils/stockRefresh'
import { saleApi } from '../api/sale.api'
import type { SaleStockReReserveResponse } from '../interfaces/sale.types'
import { readStockShortage, shortageNameFromLines, stockShortageMessage, type ShortageLine } from '../utils/saleStock.utils'

// useToast is auto-imported by the @nuxt/ui/vite plugin (unplugin-auto-import).
declare const useToast: () => {
  add: (options: { title: string; description?: string; color?: 'success' | 'error' | 'warning' }) => void
}

function statusOf(error: unknown): number | null {
  const status = (error as { response?: { status?: unknown } } | null)?.response?.status
  return typeof status === 'number' ? status : null
}

/**
 * «Volver a apartar» (handoff 70 §8.5): `POST /sales/:id/stock/re-reserve` (`update:Sale`, no body),
 * all or nothing. Success reloads the sale, the sales lists and every stock reading. A `409
 * SALE_STOCK_SHORTAGE` says what is missing (nothing changed) through `errorMessage`; repeating it
 * is harmless, so there is no idempotency key.
 */
export function useSaleReReserve(saleId: MaybeRefOrGetter<string>, lines: MaybeRefOrGetter<readonly ShortageLine[]>) {
  const queryClient = useQueryClient()
  const tenantId = useSafeTenantId()
  const toast = useToast()
  const errorMessage = shallowRef<string | null>(null)

  const mutation = useMutation<SaleStockReReserveResponse, unknown, string>({
    mutationFn: (id) => saleApi.reReserveStock(id),
  })

  function refresh() {
    const tenant = tenantId.value
    void queryClient.invalidateQueries({ queryKey: saleQueryKeys.detail(tenant, toValue(saleId)) })
    void queryClient.invalidateQueries({ queryKey: saleQueryKeys.confirmedPrefix(tenant) })
    invalidateStockReadings(queryClient, tenant)
  }

  async function reReserve(): Promise<boolean> {
    if (mutation.isPending.value) return false
    errorMessage.value = null
    try {
      await mutation.mutateAsync(toValue(saleId))
      refresh()
      toast.add({ title: 'Stock apartado de nuevo', description: 'La venta ya no tiene faltante.', color: 'success' })
      return true
    } catch (error) {
      const shortage = readStockShortage(error)
      if (isSaleMovedError(error)) {
        // ODD move-sale T3 (doc 79 §11): moved meanwhile; reload it so the page shows it read-only.
        errorMessage.value = `${SALE_MOVED_TITLE}. ${SALE_MOVED_TEXT}`
        refresh()
      } else if (shortage) {
        const resolve = shortageNameFromLines(toValue(lines), shortage)
        errorMessage.value = stockShortageMessage(shortage, resolve, 'No se pudo volver a apartar')
      } else if (statusOf(error) === 404) {
        errorMessage.value = 'No encontramos esta venta en la sucursal.'
      } else {
        errorMessage.value = 'No se pudo volver a apartar. Revisa tu conexión e intenta de nuevo.'
      }
      return false
    }
  }

  return { reReserve, errorMessage: computed(() => errorMessage.value), isPending: computed(() => mutation.isPending.value) }
}
