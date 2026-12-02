// useShippingQuote — the quote of an order draft with the re-quote rules agreed
// with the backend (ODD L8, handoff 35 §3 «Re-quote guidance»):
//   - debounce ~800 ms and abort the previous request (AbortController);
//   - re-quote ONLY when `signature` changes (lines/quantities/net prices,
//     address, declared value, package override). The caller builds it from
//     those inputs alone, so choosing an option or toggling insurance never quotes;
//   - while a newer quote is on its way the previous options stay (`isUpdating`);
//   - `requote()` asks again at once (409 SHIPPING_QUOTE_STALE / EXPIRED, Reintentar).

import { computed, onScopeDispose, ref, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { posOrderApi } from '../api/posOrder.api'
import type { QuoteRequest, ShippingQuote } from '../interfaces/pos-order.types'
import { readOrderError, type OrderApiError } from '../utils/posOrderErrors'

export type QuoteStatus = 'idle' | 'loading' | 'ready' | 'error'

export interface UseShippingQuoteOptions {
  saleId: MaybeRefOrGetter<string | null>
  enabled: MaybeRefOrGetter<boolean>
  signature: MaybeRefOrGetter<string>
  request: () => QuoteRequest
  debounceMs?: number
}

export const QUOTE_DEBOUNCE_MS = 800

export function useShippingQuote(options: UseShippingQuoteOptions) {
  const debounceMs = options.debounceMs ?? QUOTE_DEBOUNCE_MS
  const quote = shallowRef<ShippingQuote | null>(null)
  const status = ref<QuoteStatus>('idle')
  const error = shallowRef<OrderApiError | null>(null)
  /** Signature of the last answered request (quote or error), so the same inputs are not asked twice. */
  const answeredSignature = ref<string | null>(null)
  const quotedAt = ref<string | null>(null)

  let timer: ReturnType<typeof setTimeout> | null = null
  let controller: AbortController | null = null
  /** Signature of the request in flight, so a watcher run for the same inputs does not restart it. */
  let inflightSignature: string | null = null

  function clearTimer() {
    if (timer) clearTimeout(timer)
    timer = null
  }

  function abort() {
    controller?.abort()
    controller = null
  }

  async function run() {
    clearTimer()
    const saleId = toValue(options.saleId)
    if (!saleId || !toValue(options.enabled)) return
    abort()
    const own = new AbortController()
    controller = own
    const signature = toValue(options.signature)
    inflightSignature = signature
    status.value = 'loading'
    try {
      const result = await posOrderApi.quote(saleId, options.request(), own.signal)
      if (own.signal.aborted || controller !== own) return
      quote.value = result
      error.value = null
      status.value = 'ready'
      quotedAt.value = new Date().toISOString()
    } catch (err) {
      const parsed = readOrderError(err)
      if (own.signal.aborted || parsed.aborted || controller !== own) return
      quote.value = null
      error.value = parsed
      status.value = 'error'
    }
    answeredSignature.value = signature
    controller = null
  }

  function schedule() {
    clearTimer()
    // The answer in flight would be stale: cancel it now (the backend stops its provider calls).
    abort()
    status.value = 'loading'
    timer = setTimeout(() => void run(), debounceMs)
  }

  function requote() {
    void run()
  }

  function reset() {
    clearTimer()
    abort()
    quote.value = null
    error.value = null
    status.value = 'idle'
    answeredSignature.value = null
    quotedAt.value = null
  }

  watch(
    () => toValue(options.saleId),
    (next, previous) => {
      if (previous !== undefined && next !== previous) reset()
    },
  )

  watch(
    () => [toValue(options.saleId), toValue(options.enabled), toValue(options.signature)] as const,
    ([saleId, enabled, signature]) => {
      if (!saleId || !enabled) {
        clearTimer()
        abort()
        status.value = quote.value ? 'ready' : 'idle'
        return
      }
      // `requote()` already asked for these exact inputs (e.g. right as the quote got enabled).
      if (controller && !timer && signature === inflightSignature) return
      if (signature === answeredSignature.value) {
        clearTimer()
        abort()
        status.value = quote.value ? 'ready' : error.value ? 'error' : 'idle'
        return
      }
      schedule()
    },
    { immediate: true },
  )

  onScopeDispose(() => {
    clearTimer()
    abort()
  })

  const isUpdating = computed(() => status.value === 'loading' && quote.value !== null)

  return { quote, status, error, isUpdating, quotedAt, requote, reset }
}
