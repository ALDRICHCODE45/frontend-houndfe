import { computed, ref, watch, type Ref } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { productQueryKeys } from '@/core/shared/constants/query-keys'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { productBarcodeApi, type BarcodeQueueItem } from '../api/product-barcode.api'
import { barcodeAssignErrorMessage, barcodeLineName } from '../utils/barcodeAssignErrors'

/**
 * ODD barcode-assignment T3 (S3) — state of «Cargar códigos de barras».
 *
 * GET /products/barcode-queue (handoff 65 §7) gives the lines without a code. A scan assigns the code
 * to the highlighted line; on 200 the line leaves the local list and the highlight moves to the next
 * line (scans are queued, each bound to the line highlighted at its Enter). When every loaded line is
 * gone and the server still counts more, the queue is asked again (rows shift, so always page 1).
 * «Deshacer» sends `null` for the last assignment and puts the line back where it was.
 * Progress: the server only says how many lines still lack a code, so the screen shows that
 * remaining count plus the lines assigned in this session (no «with code» total exists).
 */

export const BARCODE_QUEUE_LIMIT = 50

export function barcodeLineKey(line: Pick<BarcodeQueueItem, 'productId' | 'variantId'>): string {
  return `${line.productId}:${line.variantId ?? ''}`
}

interface Assignment {
  line: BarcodeQueueItem
  index: number
  code: string
}

export function useBarcodeQueue(filters: { search: Ref<string>; categoryId: Ref<string | null> }) {
  const authStore = useAuthStore()
  const tenantId = computed(() => authStore.currentTenantId)

  const queryFilters = computed(() => ({ search: filters.search.value.trim(), categoryId: filters.categoryId.value }))

  const query = useQuery({
    queryKey: computed(() => productQueryKeys.barcodeQueue(tenantId.value, queryFilters.value)),
    queryFn: () =>
      productBarcodeApi.queue({
        page: 1,
        limit: BARCODE_QUEUE_LIMIT,
        search: queryFilters.value.search,
        categoryId: queryFilters.value.categoryId,
      }),
    refetchOnWindowFocus: false,
    staleTime: 0,
  })

  const rows = ref<BarcodeQueueItem[]>([])
  const remaining = ref(0)
  const highlightKey = ref<string | null>(null)
  const pending = ref(new Set<string>())
  const history = ref<Assignment[]>([])
  const assignedCount = ref(0)
  const errorMessage = ref<string | null>(null)
  const lastMessage = ref<string | null>(null)
  const undoing = ref(false)
  let chain: Promise<void> = Promise.resolve()

  watch(
    () => query.data.value,
    (page) => {
      if (!page) return
      rows.value = [...page.items]
      remaining.value = page.total
      pending.value = new Set()
      const keep = highlightKey.value && rows.value.some((r) => barcodeLineKey(r) === highlightKey.value)
      if (!keep) highlightKey.value = rows.value[0] ? barcodeLineKey(rows.value[0]) : null
    },
    { immediate: true },
  )

  // A new filter set starts its own session: nothing to undo across lists.
  watch(queryFilters, () => {
    history.value = []
    errorMessage.value = null
    lastMessage.value = null
  })

  const highlighted = computed(() => rows.value.find((r) => barcodeLineKey(r) === highlightKey.value) ?? null)
  const isLoading = computed(() => query.isLoading.value)
  const isError = computed(() => query.isError.value && rows.value.length === 0)
  const isEmpty = computed(() => !query.isLoading.value && !query.isFetching.value && rows.value.length === 0 && remaining.value === 0)
  const canUndo = computed(() => history.value.length > 0 && !undoing.value)

  /** The next line after `fromKey` that is not waiting for its answer (wraps around). */
  function nextKey(fromKey: string | null): string | null {
    const list = rows.value
    if (list.length === 0) return null
    const start = list.findIndex((r) => barcodeLineKey(r) === fromKey)
    for (let step = 1; step <= list.length; step++) {
      const candidate = list[(start + step + list.length) % list.length]!
      const key = barcodeLineKey(candidate)
      if (!pending.value.has(key)) return key
    }
    return null
  }

  function highlight(line: BarcodeQueueItem) {
    highlightKey.value = barcodeLineKey(line)
  }

  function skip() {
    errorMessage.value = null
    highlightKey.value = nextKey(highlightKey.value)
  }

  function refillIfDrained() {
    if (rows.value.length === 0 && remaining.value > 0) void query.refetch()
  }

  async function runAssign(line: BarcodeQueueItem, code: string) {
    const key = barcodeLineKey(line)
    const name = barcodeLineName(line.name, line.variantName)
    try {
      await productBarcodeApi.assign({ productId: line.productId, variantId: line.variantId }, code)
      const index = rows.value.findIndex((r) => barcodeLineKey(r) === key)
      if (index >= 0) rows.value.splice(index, 1)
      remaining.value = Math.max(0, remaining.value - 1)
      assignedCount.value += 1
      history.value.push({ line, index: Math.max(index, 0), code })
      lastMessage.value = `Código «${code}» guardado en «${name}».`
      if (highlightKey.value === key) highlightKey.value = nextKey(key)
      refillIfDrained()
    } catch (error) {
      errorMessage.value = `${name}: ${barcodeAssignErrorMessage(error)}`
      highlightKey.value = key
    } finally {
      const next = new Set(pending.value)
      next.delete(key)
      pending.value = next
    }
  }

  /** A scan (capture field + Enter). Returns false when there is no code or no highlighted line. */
  function submitScan(raw: string): boolean {
    const code = raw.trim()
    const line = highlighted.value
    if (!code || !line) return false
    const key = barcodeLineKey(line)
    errorMessage.value = null
    pending.value = new Set(pending.value).add(key)
    highlightKey.value = nextKey(key) ?? key
    chain = chain.then(() => runAssign(line, code))
    return true
  }

  async function undo() {
    const last = history.value[history.value.length - 1]
    if (!last || undoing.value) return
    undoing.value = true
    errorMessage.value = null
    const name = barcodeLineName(last.line.name, last.line.variantName)
    try {
      await chain
      await productBarcodeApi.assign({ productId: last.line.productId, variantId: last.line.variantId }, null)
      history.value.pop()
      const index = Math.min(last.index, rows.value.length)
      rows.value.splice(index, 0, last.line)
      remaining.value += 1
      assignedCount.value = Math.max(0, assignedCount.value - 1)
      highlightKey.value = barcodeLineKey(last.line)
      lastMessage.value = `Se quitó el código «${last.code}» de «${name}».`
    } catch (error) {
      errorMessage.value = `${name}: ${barcodeAssignErrorMessage(error)}`
    } finally {
      undoing.value = false
    }
  }

  return {
    rows,
    remaining,
    assignedCount,
    highlightKey,
    highlighted,
    pending,
    errorMessage,
    lastMessage,
    isLoading,
    isError,
    isEmpty,
    canUndo,
    undoing,
    refetch: () => query.refetch(),
    highlight,
    skip,
    submitScan,
    undo,
  }
}
