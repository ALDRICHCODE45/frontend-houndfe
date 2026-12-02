import { computed, ref, type Ref } from 'vue'
import type { PaginatedResponse } from '@/core/shared/types/table.types'
import { useServerTable } from '@/core/shared/composables/useServerTable'
import { saleQueryKeys } from '@/core/shared/constants/query-keys'
import { mapListingErrorToFilterField } from '@/core/shared/data-table-filters'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { ordersApi } from '../api/orders.api'
import type { OrderListRow } from '../interfaces/orders.types'
import { buildOrdersListParams, ORDERS_DEFAULT_SORTING, ORDERS_DEFAULT_VISIBILITY, type OrdersViewId } from './useOrdersViews'

interface OrdersKeyScope {
  scope: 'orders'
  view: OrdersViewId
  filters: Record<string, unknown>
}

function listingErrorPayload(error: unknown): unknown {
  const response = (error as { response?: { data?: { error?: unknown } } })?.response
  return response?.data?.error ?? response?.data
}

/**
 * The «Pedidos» page: GET /sales restricted to orders (handoff 36 §4) with the view's filter.
 * The key lives under the confirmed-sales prefix, so a payment, a handover or a cancellation that
 * refreshes the sales lists refreshes this one too.
 */
export function useOrdersList(filters: Ref<Record<string, unknown>>, view: Ref<OrdersViewId>) {
  const authStore = useAuthStore()
  const filterErrors = ref<Record<string, string>>({})

  const table = useServerTable<OrderListRow>({
    queryKey: () => [
      ...saleQueryKeys.confirmedPrefix(authStore.currentTenantId ?? 'default'),
      { scope: 'orders', view: view.value, filters: filters.value } satisfies OrdersKeyScope,
    ],
    queryFn: async (params, context) => {
      const scope = context.queryKey[3] as OrdersKeyScope
      try {
        const response = await ordersApi.list(
          buildOrdersListParams(
            { pageIndex: params.pageIndex, pageSize: params.pageSize, sorting: params.sorting, globalFilter: params.globalFilter ?? '' },
            scope.filters,
            scope.view,
          ),
          { signal: (context as { signal?: AbortSignal }).signal },
        )
        filterErrors.value = {}
        const page: PaginatedResponse<OrderListRow> = {
          data: response.data,
          pagination: {
            pageIndex: response.pagination.page - 1,
            pageSize: response.pagination.limit,
            totalCount: response.pagination.total,
            pageCount: response.pagination.totalPages,
          },
        }
        return page
      } catch (error) {
        const mapped = mapListingErrorToFilterField(listingErrorPayload(error))
        filterErrors.value = mapped ? { [mapped.filterId]: mapped.message } : {}
        throw error
      }
    },
    defaultPageSize: 20,
    persistKey: 'pos-orders-list',
    defaultSorting: ORDERS_DEFAULT_SORTING,
    defaultColumnVisibility: ORDERS_DEFAULT_VISIBILITY,
    defaultPinning: { left: [], right: [] },
    urlSync: true,
  })

  return { ...table, filterErrors: computed(() => filterErrors.value) }
}
