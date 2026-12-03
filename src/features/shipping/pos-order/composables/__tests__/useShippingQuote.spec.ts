// L8 / handoff 35 §3 «Re-quote guidance»: debounce 800 ms, abort the previous
// request, re-quote only when the quote inputs change, keep old options while updating.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { posOrderApi } from '../../api/posOrder.api'
import { useShippingQuote } from '../useShippingQuote'
import type { ShippingQuote } from '../../interfaces/pos-order.types'

vi.mock('../../api/posOrder.api', () => ({
  posOrderApi: { quote: vi.fn() },
}))

function quote(id: string): ShippingQuote {
  return {
    quoteId: id,
    expiresAt: '2026-12-01T19:30:00.000Z',
    zoneStatus: 'CARRIER_ONLY',
    package: { source: 'BOX', boxId: 'b', boxName: 'Caja mediana', lengthCm: 40, widthCm: 30, heightCm: 30, weightGrams: 1200 },
    ownRoute: null,
    options: [],
    unavailableProviders: [],
  }
}

function setup(initial = 'sig-1') {
  const enabled = ref(true)
  const signature = ref(initial)
  const saleId = ref<string | null>('s1')
  const request = vi.fn(() => ({ declaredValueCents: 150000 }))
  const scope = effectScope()
  const api = scope.run(() => useShippingQuote({ saleId, enabled, signature, request, debounceMs: 800 }))!
  return { enabled, signature, saleId, request, api, scope }
}

async function flush() {
  await nextTick()
  await Promise.resolve()
  await Promise.resolve()
  await nextTick()
}

describe('useShippingQuote', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.mocked(posOrderApi.quote).mockReset()
  })
  afterEach(() => vi.useRealTimers())

  it('waits 800 ms before quoting and coalesces fast changes into one request', async () => {
    vi.mocked(posOrderApi.quote).mockResolvedValue(quote('shq_1'))
    const { signature, api } = setup()
    await flush()
    expect(api.status.value).toBe('loading')
    vi.advanceTimersByTime(400)
    signature.value = 'sig-2'
    await flush()
    vi.advanceTimersByTime(799)
    expect(posOrderApi.quote).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    await flush()
    expect(posOrderApi.quote).toHaveBeenCalledTimes(1)
    expect(posOrderApi.quote).toHaveBeenCalledWith('s1', { declaredValueCents: 150000 }, expect.any(AbortSignal))
    expect(api.quote.value?.quoteId).toBe('shq_1')
    expect(api.status.value).toBe('ready')
  })

  it('aborts the request in flight when the inputs change again', async () => {
    const signals: AbortSignal[] = []
    vi.mocked(posOrderApi.quote).mockImplementation((_id, _body, signal) => {
      signals.push(signal!)
      return new Promise((resolve, reject) => {
        signal!.addEventListener('abort', () => reject(Object.assign(new Error('canceled'), { name: 'CanceledError', code: 'ERR_CANCELED' })))
        if (signals.length === 2) resolve(quote('shq_2'))
      })
    })
    const { signature, api } = setup()
    await flush()
    vi.advanceTimersByTime(800)
    await flush()
    expect(signals).toHaveLength(1)
    signature.value = 'sig-2'
    await flush()
    vi.advanceTimersByTime(800)
    await flush()
    expect(signals[0]!.aborted).toBe(true)
    expect(api.quote.value?.quoteId).toBe('shq_2')
    expect(api.error.value).toBeNull()
  })

  it('does not re-quote when the signature did not change', async () => {
    vi.mocked(posOrderApi.quote).mockResolvedValue(quote('shq_1'))
    const { signature, enabled, api } = setup()
    await flush()
    vi.advanceTimersByTime(800)
    await flush()
    signature.value = 'sig-1'
    enabled.value = false
    await flush()
    enabled.value = true
    await flush()
    vi.advanceTimersByTime(2000)
    await flush()
    expect(posOrderApi.quote).toHaveBeenCalledTimes(1)
    expect(api.status.value).toBe('ready')
  })

  it('keeps the previous options visible while updating', async () => {
    vi.mocked(posOrderApi.quote).mockResolvedValueOnce(quote('shq_1'))
    let resolveSecond: (q: ShippingQuote) => void = () => {}
    vi.mocked(posOrderApi.quote).mockReturnValueOnce(new Promise((resolve) => (resolveSecond = resolve)))
    const { signature, api } = setup()
    await flush()
    vi.advanceTimersByTime(800)
    await flush()
    signature.value = 'sig-2'
    await flush()
    expect(api.isUpdating.value).toBe(true)
    expect(api.quote.value?.quoteId).toBe('shq_1')
    vi.advanceTimersByTime(800)
    await flush()
    resolveSecond(quote('shq_2'))
    await flush()
    expect(api.isUpdating.value).toBe(false)
    expect(api.quote.value?.quoteId).toBe('shq_2')
  })

  it('requote() quotes at once with the same inputs (stale / expired quote)', async () => {
    vi.mocked(posOrderApi.quote).mockResolvedValueOnce(quote('shq_1')).mockResolvedValueOnce(quote('shq_2'))
    const { api } = setup()
    await flush()
    vi.advanceTimersByTime(800)
    await flush()
    api.requote()
    await flush()
    expect(posOrderApi.quote).toHaveBeenCalledTimes(2)
    expect(api.quote.value?.quoteId).toBe('shq_2')
  })

  it('stores a typed error and drops the stale options', async () => {
    vi.mocked(posOrderApi.quote).mockResolvedValueOnce(quote('shq_1')).mockRejectedValueOnce({
      response: { status: 422, data: { code: 'PACKAGING_DATA_MISSING', details: { items: [] } } },
    })
    const { signature, api } = setup()
    await flush()
    vi.advanceTimersByTime(800)
    await flush()
    signature.value = 'sig-2'
    await flush()
    vi.advanceTimersByTime(800)
    await flush()
    expect(api.status.value).toBe('error')
    expect(api.error.value?.code).toBe('PACKAGING_DATA_MISSING')
    expect(api.quote.value).toBeNull()
  })

  it('does nothing while disabled and forgets the quote when the sale changes', async () => {
    vi.mocked(posOrderApi.quote).mockResolvedValue(quote('shq_1'))
    const { enabled, saleId, api } = setup()
    enabled.value = false
    await flush()
    vi.advanceTimersByTime(2000)
    expect(posOrderApi.quote).not.toHaveBeenCalled()
    expect(api.status.value).toBe('idle')
    enabled.value = true
    await flush()
    vi.advanceTimersByTime(800)
    await flush()
    expect(api.quote.value?.quoteId).toBe('shq_1')
    saleId.value = 's2'
    await flush()
    expect(api.quote.value).toBeNull()
  })
})
