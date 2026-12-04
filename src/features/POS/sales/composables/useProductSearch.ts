import { ref, computed } from 'vue'
import { refDebounced } from '@vueuse/core'
import { useQuery, keepPreviousData } from '@tanstack/vue-query'
import {
  categoryCountsOf,
  fetchPosCatalog,
  posCatalogQueryKey,
  type CategoryChip,
  type PosCatalogFilterParams,
} from '../api/posCatalog'
import { useSafeTenantId } from '@/features/auth/composables/useSafeTenantId'
import type { PosCatalogItem } from '../interfaces/sale.types'

export type { CategoryChip }

export function useProductSearch() {
  const tenantId = useSafeTenantId()
  const query = ref('')
  const debouncedQuery = refDebounced(query, 250)
  const categoryId = ref<string | undefined>(undefined)
  // T4j: «Con existencias» is filtered by the server (`inStock=true`).
  const inStockOnly = ref(false)

  // 14a.3 (sales-screen-redesign): page sizes bumped from 24/30 → 36/42 so
  // the fixed 3-col grid has enough rows to fill the panel without the
  // seller hitting an empty-feeling state on initial mount.
  const UNQUERIED_LIMIT = 36
  const QUERIED_LIMIT = 42

  const mainParams = computed<PosCatalogFilterParams>(() => ({
    q: debouncedQuery.value || undefined,
    limit: debouncedQuery.value ? QUERIED_LIMIT : UNQUERIED_LIMIT,
    offset: 0,
    categoryId: categoryId.value,
    inStock: inStockOnly.value,
  }))

  // Main search query (q + category + inStock). Its `categoryCounts` ignore
  // the selected category, so the chips stay usable while one is selected.
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: computed(() => posCatalogQueryKey(tenantId.value, mainParams.value)),
    queryFn: () => fetchPosCatalog(mainParams.value),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  })

  // «Todas las categorías»: the server total for the same search without the
  // category (uncategorized products are not in `categoryCounts`, so it is not
  // their sum). Without a category this is the main query's key: no request.
  const allCategoriesParams = computed<PosCatalogFilterParams>(() => ({
    ...mainParams.value,
    categoryId: undefined,
  }))
  const { data: allCategoriesData } = useQuery({
    queryKey: computed(() => posCatalogQueryKey(tenantId.value, allCategoriesParams.value)),
    queryFn: () => fetchPosCatalog(allCategoriesParams.value),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  })

  // Catalog size («M» in «N de M productos»): no search, no filters. Same key
  // as the idle main query, so the first load is one request.
  const catalogParams: PosCatalogFilterParams = { q: undefined, limit: UNQUERIED_LIMIT, offset: 0, categoryId: undefined }
  const { data: catalogData } = useQuery({
    queryKey: computed(() => posCatalogQueryKey(tenantId.value, catalogParams)),
    queryFn: () => fetchPosCatalog(catalogParams),
    staleTime: 60_000,
  })

  const categories = computed<CategoryChip[]>(() => categoryCountsOf(data.value))

  const totalUnfiltered = computed(() => catalogData.value?.total ?? 0)

  const allCategoriesTotal = computed(() =>
    categoryId.value === undefined ? (data.value?.total ?? 0) : (allCategoriesData.value?.total ?? 0),
  )

  const items = computed<PosCatalogItem[]>(() => {
    return data.value?.items ?? []
  })

  const total = computed(() => {
    return data.value?.total ?? 0
  })

  const hasQuery = computed(() => debouncedQuery.value.length > 0)

  const isEmpty = computed(() => {
    return !isLoading.value && items.value.length === 0
  })

  return {
    query,
    items,
    total,
    hasQuery,
    isLoading,
    isError,
    isEmpty,
    refetch,
    categoryId,
    inStockOnly,
    categories,
    allCategoriesTotal,
    totalUnfiltered,
  }
}
