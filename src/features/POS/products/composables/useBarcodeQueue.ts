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

export type ScanResult = 'queued' | 'busy' | 'none'

export const BUSY_NOTICE = 'Espera a que se guarde el código anterior.'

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
  /**
   * Lines without a code across every filter (UX audit 1.2): the unfiltered page's total, kept while a
   * filter is active so the count never reads «0» just because nothing matches. Null until seen.
   */
  const overallRemaining = ref<number | null>(null)
  const highlightKey = ref<string | null>(null)
  /** Lines whose PATCH is queued or in flight. Kept across page changes (review R3-002). */
  const pending = ref(new Set<string>())
  /**
   * Lines that got a code in this screen session, across every filter (review R3-002): a cached or
   * stale page may still list them, so they are filtered out of any page and never scanned twice.
   */
  const assignedKeys = new Set<string>()
  const history = ref<Assignment[]>([])
  const assignedCount = ref(0)
  const errorMessage = ref<string | null>(null)
  const lastMessage = ref<string | null>(null)
  const undoing = ref(false)
  /** Filter session: bumped on every filter change; a result from an older one leaves the list alone (R3-003). */
  let session = 0
  let chain: Promise<void> = Promise.resolve()

  function enqueue(task: () => Promise<void>): Promise<void> {
    chain = chain.then(task, task)
    return chain
  }

  function removeRow(key: string): number {
    const index = rows.value.findIndex((r) => barcodeLineKey(r) === key)
    if (index >= 0) rows.value.splice(index, 1)
    return index
  }

  watch(
    () => query.data.value,
    (page) => {
      // A filter change to a page not cached yet has no data (no placeholderData): drop the old
      // filter's rows, highlight and count so a scan can never land on a hidden old row (R5-001).
      if (!page) {
        rows.value = []
        remaining.value = 0
        highlightKey.value = null
        return
      }
      const fresh = page.items.filter((item) => !assignedKeys.has(barcodeLineKey(item)))
      rows.value = fresh
      // A stale page still counts the lines it lists that already have a code.
      remaining.value = Math.max(0, page.total - (page.items.length - fresh.length))
      if (!queryFilters.value.search && !queryFilters.value.categoryId) overallRemaining.value = remaining.value
      const keep =
        highlightKey.value &&
        !pending.value.has(highlightKey.value) &&
        rows.value.some((r) => barcodeLineKey(r) === highlightKey.value)
      if (!keep) highlightKey.value = nextKey(null)
    },
    { immediate: true },
  )

  // A new filter set starts its own session: nothing to undo across lists.
  watch(queryFilters, () => {
    session += 1
    history.value = []
    errorMessage.value = null
    lastMessage.value = null
  })

  const highlighted = computed(() => rows.value.find((r) => barcodeLineKey(r) === highlightKey.value) ?? null)
  const isLoading = computed(() => query.isLoading.value)
  const isError = computed(() => query.isError.value && rows.value.length === 0)
  const isEmpty = computed(() => !query.isLoading.value && !query.isFetching.value && rows.value.length === 0 && remaining.value === 0)
  const canUndo = computed(() => history.value.length > 0 && !undoing.value)

  /** The next line after `fromKey` (or the first, with null) that is not waiting for its answer (wraps). */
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

  /** The feedback belongs to the last scan: choosing another line or skipping clears it (UX audit 1.5). */
  function clearFeedback() {
    errorMessage.value = null
    lastMessage.value = null
  }

  function highlight(line: BarcodeQueueItem) {
    if (highlightKey.value !== barcodeLineKey(line)) clearFeedback()
    highlightKey.value = barcodeLineKey(line)
  }

  function skip() {
    clearFeedback()
    highlightKey.value = nextKey(highlightKey.value)
  }

  function refillIfDrained() {
    if (rows.value.length === 0 && remaining.value > 0) void query.refetch()
  }

  function clearPending(key: string) {
    const next = new Set(pending.value)
    next.delete(key)
    pending.value = next
  }

  async function runAssign(line: BarcodeQueueItem, code: string, runSession: number) {
    const key = barcodeLineKey(line)
    const name = barcodeLineName(line.name, line.variantName)
    try {
      await productBarcodeApi.assign({ productId: line.productId, variantId: line.variantId }, code)
      // The code is on the server whatever the filter now is: never offer this line again.
      assignedKeys.add(key)
      clearPending(key)
      if (overallRemaining.value !== null) overallRemaining.value = Math.max(0, overallRemaining.value - 1)
      // After a filter change, count it only if the current list also shows this line (R4-001).
      const index = removeRow(key)
      if (runSession !== session && index < 0) return
      remaining.value = Math.max(0, remaining.value - 1)
      assignedCount.value += 1
      history.value.push({ line, index: Math.max(index, 0), code })
      // An error from an earlier scan of the same burst stays visible over this success.
      lastMessage.value = `Código «${code}» guardado en «${name}».`
      if (highlightKey.value === key) highlightKey.value = nextKey(key)
      refillIfDrained()
    } catch (error) {
      clearPending(key)
      // The error always shows; the line is re-highlighted only if the current list has it.
      lastMessage.value = null
      errorMessage.value = `${name}: ${barcodeAssignErrorMessage(error)}`
      if (rows.value.some((r) => barcodeLineKey(r) === key)) highlightKey.value = key
    }
  }

  /**
   * A scan (capture field + Enter). `queued`: sent to the highlighted line. `busy`: the highlighted
   * line is still saving (no free line left) or an undo runs, so the scan is ignored with a notice and
   * never writes over the code being saved (verifier bug B). `none`: no code or no line.
   */
  function submitScan(raw: string): ScanResult {
    const code = raw.trim()
    const line = highlighted.value
    if (!code || !line || query.isLoading.value) return 'none'
    const key = barcodeLineKey(line)
    if (undoing.value || pending.value.has(key) || assignedKeys.has(key)) {
      errorMessage.value = BUSY_NOTICE
      return 'busy'
    }
    errorMessage.value = null
    pending.value = new Set(pending.value).add(key)
    highlightKey.value = nextKey(key) ?? key
    const runSession = session
    void enqueue(() => runAssign(line, code, runSession))
    return 'queued'
  }

  /**
   * «Deshacer» (review R3-001): runs on the same chain as the scans, so it reverts the newest
   * assignment once every earlier scan has answered; the entry is removed by identity, and the
   * capture refuses scans until it finishes.
   */
  function undo(): Promise<void> {
    if (history.value.length === 0 || undoing.value) return Promise.resolve()
    undoing.value = true
    errorMessage.value = null
    const runSession = session
    return enqueue(async () => {
      const entry = runSession === session ? history.value[history.value.length - 1] : undefined
      if (!entry) return
      const key = barcodeLineKey(entry.line)
      const name = barcodeLineName(entry.line.name, entry.line.variantName)
      try {
        await productBarcodeApi.assign({ productId: entry.line.productId, variantId: entry.line.variantId }, null)
        assignedKeys.delete(key)
        if (overallRemaining.value !== null) overallRemaining.value += 1
        if (runSession !== session) return
        const at = history.value.indexOf(entry)
        if (at >= 0) history.value.splice(at, 1)
        if (!rows.value.some((r) => barcodeLineKey(r) === key)) {
          rows.value.splice(Math.min(entry.index, rows.value.length), 0, entry.line)
          remaining.value += 1
        }
        assignedCount.value = Math.max(0, assignedCount.value - 1)
        highlightKey.value = key
        lastMessage.value = `Se quitó el código «${entry.code}» de «${name}».`
      } catch (error) {
        if (runSession === session) errorMessage.value = `${name}: ${barcodeAssignErrorMessage(error)}`
      }
    }).finally(() => {
      undoing.value = false
    })
  }

  return {
    rows,
    remaining,
    overallRemaining,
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
