import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/core/shared/api/http'
import { supportPolicyApi } from '../supportPolicy.api'
import type { PublishSupportPolicyBody, SupportPolicyView, SupportPreviewBody } from '../../interfaces/support-policy.types'

vi.mock('@/core/shared/api/http', () => ({
  http: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() },
}))

const policy: SupportPolicyView = {
  id: 'p-3',
  version: 3,
  active: true,
  publishedAt: '2026-12-02T16:14:00.000Z',
  actor: { id: 'u-1', name: 'Patricia Gómez' },
  note: null,
  rules: [{ type: 'PER_PIECE', amountCents: 12000, minUnitPriceCents: 50000 }],
  combine: 'MAX',
  appliesTo: { carrier: true, ownRouteSurcharge: true },
  maxPerOrderCents: null,
  botEscalation: { orderTotalAboveCents: null, supportAboveCents: null },
}

describe('supportPolicyApi (handoff 40)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('reads the active policy', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: policy })
    await expect(supportPolicyApi.getPolicy()).resolves.toEqual(policy)
    expect(http.get).toHaveBeenCalledWith('/shipping/support-policy')
  })

  it('publishes with PUT and the expected version, answering { policy, warnings }', async () => {
    const body: PublishSupportPolicyBody = {
      expectedVersion: 3,
      note: 'Temporada',
      rules: [{ type: 'NONE' }],
      appliesTo: { carrier: true, ownRouteSurcharge: false },
      maxPerOrderCents: null,
      botEscalation: { orderTotalAboveCents: null, supportAboveCents: null },
    }
    const answer = { policy: { ...policy, version: 4 }, warnings: [] }
    vi.mocked(http.put).mockResolvedValue({ data: answer })
    await expect(supportPolicyApi.publish(body)).resolves.toEqual(answer)
    expect(http.put).toHaveBeenCalledWith('/shipping/support-policy', body)
  })

  it('lists the versions with a limit and unwraps { items }', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: { items: [{ ...policy, changes: ['Versión inicial'] }] } })
    await expect(supportPolicyApi.listVersions(20)).resolves.toEqual([{ ...policy, changes: ['Versión inicial'] }])
    expect(http.get).toHaveBeenCalledWith('/shipping/support-policy/versions', { params: { limit: 20 } })
  })

  it('previews with POST and forwards the abort signal', async () => {
    const body: SupportPreviewBody = { lines: [{ netUnitPriceCents: 128900, quantity: 1 }], shippingCostCents: 17680, zoneType: 'CARRIER_ONLY' }
    const result = { supportCents: 12000 }
    vi.mocked(http.post).mockResolvedValue({ data: result })
    const signal = new AbortController().signal
    await expect(supportPolicyApi.preview(body, signal)).resolves.toEqual(result)
    expect(http.post).toHaveBeenCalledWith('/shipping/support-policy/preview', body, { signal })
  })

  it('reads the report with from (inclusive), to (exclusive) and groupBy (§8)', async () => {
    const report = { from: '2026-12-01', to: '2026-12-02', groupBy: 'channel', groups: [], totals: {} }
    vi.mocked(http.get).mockResolvedValue({ data: report })
    const signal = new AbortController().signal
    await expect(supportPolicyApi.report({ from: '2026-12-01', to: '2026-12-02', groupBy: 'channel' }, signal)).resolves.toEqual(report)
    expect(http.get).toHaveBeenCalledWith('/shipping/support-policy/report', {
      params: { from: '2026-12-01', to: '2026-12-02', groupBy: 'channel' },
      signal,
    })
  })
})
