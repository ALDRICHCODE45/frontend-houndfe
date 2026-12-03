import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, nextTick, shallowRef } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { supportPolicyApi } from '../../api/supportPolicy.api'
import { supportPolicyKeys } from '../supportPolicyKeys'
import { useSupportPolicy } from '../useSupportPolicy'
import { useSupportPolicyVersions } from '../useSupportPolicyVersions'
import { PREVIEW_DEBOUNCE_MS, useSupportPreview } from '../useSupportPreview'
import type { SupportPolicyView, SupportPreviewBody } from '../../interfaces/support-policy.types'

vi.mock('../../api/supportPolicy.api', () => ({
  supportPolicyApi: { getPolicy: vi.fn(), publish: vi.fn(), listVersions: vi.fn(), preview: vi.fn() },
}))

const policy: SupportPolicyView = {
  id: 'p-3',
  version: 3,
  active: true,
  publishedAt: '2026-12-02T16:14:00.000Z',
  actor: null,
  note: null,
  rules: [{ type: 'PER_PIECE', amountCents: 12000, minUnitPriceCents: 50000 }],
  combine: 'MAX',
  appliesTo: { carrier: true, ownRouteSurcharge: true },
  maxPerOrderCents: null,
  botEscalation: { orderTotalAboveCents: null, supportAboveCents: null },
}

const unmounts: Array<() => void> = []
function harness<T>(setup: () => T) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  let result!: T
  const wrapper = mount(defineComponent({ setup() { result = setup(); return () => null } }), {
    global: { plugins: [[VueQueryPlugin, { queryClient }]] },
  })
  unmounts.push(() => { wrapper.unmount(); queryClient.clear() })
  return { queryClient, result }
}

const sample = (cost: number): SupportPreviewBody => ({
  lines: [{ netUnitPriceCents: 128900, quantity: 1 }],
  shippingCostCents: cost,
  zoneType: 'CARRIER_ONLY',
})

beforeEach(() => vi.resetAllMocks())
afterEach(() => {
  unmounts.splice(0).forEach((fn) => fn())
  vi.useRealTimers()
})

describe('useSupportPolicy', () => {
  it('does not read without a tenant or without read:ShippingSupport', async () => {
    harness(() => useSupportPolicy(() => '', () => true))
    harness(() => useSupportPolicy(() => 't-1', () => false))
    await flushPromises()
    expect(supportPolicyApi.getPolicy).not.toHaveBeenCalled()
  })

  it('a publish installs the new version and marks the history stale', async () => {
    vi.mocked(supportPolicyApi.getPolicy).mockResolvedValue(policy)
    const next = { ...policy, id: 'p-4', version: 4 }
    vi.mocked(supportPolicyApi.publish).mockResolvedValue({ policy: next, warnings: [] })
    const { queryClient, result } = harness(() => useSupportPolicy(() => 't-1', () => true))
    await flushPromises()
    expect(result.query.data.value).toEqual(policy)
    queryClient.setQueryData(supportPolicyKeys.versions('t-1'), [])

    await result.publish.mutateAsync({ expectedVersion: 3, rules: policy.rules, appliesTo: policy.appliesTo, maxPerOrderCents: null, botEscalation: policy.botEscalation })

    expect(queryClient.getQueryData(supportPolicyKeys.policy('t-1'))).toEqual(next)
    expect(queryClient.getQueryState(supportPolicyKeys.versions('t-1'))?.isInvalidated).toBe(true)
  })
})

describe('useSupportPolicyVersions', () => {
  it('reads 20 versions only while enabled (the history panel is open)', async () => {
    vi.mocked(supportPolicyApi.listVersions).mockResolvedValue([])
    const open = shallowRef(false)
    harness(() => useSupportPolicyVersions(() => 't-1', open))
    await flushPromises()
    expect(supportPolicyApi.listVersions).not.toHaveBeenCalled()
    open.value = true
    await flushPromises()
    expect(supportPolicyApi.listVersions).toHaveBeenCalledWith(20)
  })
})

describe('useSupportPreview', () => {
  it('waits ~400 ms after the last change and sends only the latest body', async () => {
    vi.useFakeTimers()
    vi.mocked(supportPolicyApi.preview).mockResolvedValue({ supportCents: 12000 } as never)
    const body = shallowRef<SupportPreviewBody | null>(sample(17680))
    const { result } = harness(() => useSupportPreview(() => 't-1', body))
    await nextTick()
    body.value = sample(18000)
    await nextTick()
    vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS - 1)
    await flushPromises()
    expect(supportPolicyApi.preview).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    await flushPromises()
    expect(supportPolicyApi.preview).toHaveBeenCalledTimes(1)
    expect(vi.mocked(supportPolicyApi.preview).mock.calls[0]![0]).toEqual(sample(18000))
    expect(result.data.value).toEqual({ supportCents: 12000 })
  })

  it('aborts the request in flight when the draft changes', async () => {
    vi.useFakeTimers()
    const signals: AbortSignal[] = []
    vi.mocked(supportPolicyApi.preview).mockImplementation((_body, signal) => {
      if (signal) signals.push(signal)
      return new Promise(() => {})
    })
    const body = shallowRef<SupportPreviewBody | null>(sample(17680))
    harness(() => useSupportPreview(() => 't-1', body))
    vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS)
    await flushPromises()
    expect(signals).toHaveLength(1)
    body.value = sample(20000)
    await nextTick()
    vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS)
    await flushPromises()
    expect(signals).toHaveLength(2)
    expect(signals[0]!.aborted).toBe(true)
    expect(signals[1]!.aborted).toBe(false)
  })

  it('does not call the preview while the body is not ready (invalid draft or sample)', async () => {
    vi.useFakeTimers()
    harness(() => useSupportPreview(() => 't-1', () => null))
    vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS * 2)
    await flushPromises()
    expect(supportPolicyApi.preview).not.toHaveBeenCalled()
  })
})
