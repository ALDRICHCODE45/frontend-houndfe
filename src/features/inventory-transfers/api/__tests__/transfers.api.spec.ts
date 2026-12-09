import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/core/shared/api/http'
import { branchesApi, transferSettingsApi, transfersApi } from '../transfers.api'
import type { DraftInput, ReceiveInput } from '../../interfaces/transfer.types'
import { settings } from '../../__tests__/fixtures'

vi.mock('@/core/shared/api/http', () => ({
  http: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))
beforeEach(() => vi.resetAllMocks())
const signal = new AbortController().signal
const headers = { 'Idempotency-Key': 'key-1' }
const draft: DraftInput = {
  destTenantId: 'ikaan', notes: 'Para el fin de semana',
  lines: [{ productId: 'p-1', variantId: null, quantity: 6 }, { productId: 'p-2', variantId: 'v-2', quantity: 2 }],
}

// Handoff 71 §3: every command carries Idempotency-Key; commands on an existing transfer carry expectedVersion.
describe('branch transfers adapter (handoff 71 §3)', () => {
  it('lists with role, status, stale, page and limit, and reads the detail', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: { items: [], total: 0, page: 1, limit: 25 } })
    await transfersApi.list({ role: 'incoming', status: 'SENT', stale: true, page: 2, limit: 25 }, signal)
    expect(http.get).toHaveBeenCalledWith('/inventory/transfers', { params: { role: 'incoming', status: 'SENT', stale: true, page: 2, limit: 25 }, signal })
    vi.mocked(http.get).mockResolvedValue({ data: { id: 't/1' } })
    await transfersApi.get('t/1', signal)
    expect(http.get).toHaveBeenLastCalledWith('/inventory/transfers/t%2F1', { signal })
  })
  it('omits absent list filters', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: { items: [], total: 0, page: 1, limit: 25 } })
    await transfersApi.list({ page: 1, limit: 25 }, signal)
    expect(http.get).toHaveBeenCalledWith('/inventory/transfers', { params: { page: 1, limit: 25 }, signal })
  })
  it('creates a draft with the closed contract body (view state never reaches the wire)', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: { id: 't-1' } })
    const injected = { ...draft, folio: 'never', lines: draft.lines.map(line => ({ ...line, name: 'view state', key: 'k' })) }
    expect(await transfersApi.create(injected as DraftInput, 'key-1', signal)).toEqual({ id: 't-1' })
    expect(http.post).toHaveBeenCalledExactlyOnceWith('/inventory/transfers', draft, { headers, signal })
  })
  it('omits empty notes and sends hand-picked lots only when present', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: {} })
    await transfersApi.create({ destTenantId: 'ikaan', notes: '  ', lines: [{ productId: 'p', variantId: null, quantity: 4, lots: [{ lotId: 'l', quantity: 4 }] }] }, 'key-1', signal)
    expect(vi.mocked(http.post).mock.calls[0]![1]).toEqual({ destTenantId: 'ikaan', lines: [{ productId: 'p', variantId: null, quantity: 4, lots: [{ lotId: 'l', quantity: 4 }] }] })
  })
  it('replaces a draft with PUT …/draft and expectedVersion', async () => {
    vi.mocked(http.put).mockResolvedValue({ data: {} })
    await transfersApi.updateDraft('t-1', { ...draft, expectedVersion: 3 }, 'key-1', signal)
    expect(http.put).toHaveBeenCalledExactlyOnceWith('/inventory/transfers/t-1/draft', { ...draft, expectedVersion: 3 }, { headers, signal })
  })
  it('deletes a draft with expectedVersion in the body', async () => {
    vi.mocked(http.delete).mockResolvedValue({ data: '' })
    await transfersApi.remove('t-1', { expectedVersion: 1 }, 'key-1', signal)
    expect(http.delete).toHaveBeenCalledExactlyOnceWith('/inventory/transfers/t-1', { data: { expectedVersion: 1 }, headers, signal })
  })
  it('sends with only expectedVersion', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: {} })
    await transfersApi.send('t-1', { expectedVersion: 1, extra: 'x' } as never, 'key-1', signal)
    expect(http.post).toHaveBeenCalledExactlyOnceWith('/inventory/transfers/t-1/send', { expectedVersion: 1 }, { headers, signal })
  })
  it('cancels with the reason when there is one, and without it otherwise', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: {} })
    await transfersApi.cancel('t-1', { expectedVersion: 2, reason: ' Se equivocó de sucursal ' }, 'key-1', signal)
    expect(http.post).toHaveBeenLastCalledWith('/inventory/transfers/t-1/cancel', { expectedVersion: 2, reason: 'Se equivocó de sucursal' }, { headers, signal })
    await transfersApi.cancel('t-1', { expectedVersion: 1, reason: '' }, 'key-1', signal)
    expect(http.post).toHaveBeenLastCalledWith('/inventory/transfers/t-1/cancel', { expectedVersion: 1 }, { headers, signal })
  })
  it('reads the receive preview and receives with one closed entry per line', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: { transferId: 't-1' } })
    await transfersApi.receivePreview('t-1', signal)
    expect(http.get).toHaveBeenCalledWith('/inventory/transfers/t-1/receive-preview', { signal })
    vi.mocked(http.post).mockResolvedValue({ data: {} })
    const input: ReceiveInput = { expectedVersion: 2, lines: [
      { lineId: 'a', receivedQuantity: 24, destination: { mode: 'MATCH', productId: 'd-a', variantId: null } },
      { lineId: 'b', receivedQuantity: 11, surplusNote: 'Venía un bulto extra', destination: { mode: 'COPY' } },
      { lineId: 'c', receivedQuantity: 6, destination: { mode: 'PICK', productId: 'd-c', variantId: 'd-v' } },
      { lineId: 'd', receivedQuantity: 0 },
    ] }
    const injected = { ...input, lines: input.lines.map(line => ({ ...line, name: 'view' })) }
    await transfersApi.receive('t-1', injected as ReceiveInput, 'key-1', signal)
    expect(http.post).toHaveBeenCalledExactlyOnceWith('/inventory/transfers/t-1/receive', input, { headers, signal })
  })
  it('never sends productId or variantId with COPY', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: {} })
    await transfersApi.receive('t-1', { expectedVersion: 2, lines: [{ lineId: 'a', receivedQuantity: 1, destination: { mode: 'COPY', productId: 'x', variantId: 'y' } }] }, 'key-1', signal)
    expect(vi.mocked(http.post).mock.calls[0]![1]).toEqual({ expectedVersion: 2, lines: [{ lineId: 'a', receivedQuantity: 1, destination: { mode: 'COPY' } }] })
  })
  it('resolves one shortage with action and reason', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: {} })
    await transfersApi.resolveShortage('t-1', { expectedVersion: 3, lineId: 'l', action: 'WRITE_OFF', reason: ' Se rompió ' }, 'key-1', signal)
    expect(http.post).toHaveBeenCalledExactlyOnceWith('/inventory/transfers/t-1/resolve-shortage', { expectedVersion: 3, lineId: 'l', action: 'WRITE_OFF', reason: 'Se rompió' }, { headers, signal })
  })
  it('reads the branches directory', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: { items: [{ id: 'ikaan', name: 'IKAAN PETS', slug: 'ikaan-pets' }] } })
    expect(await branchesApi.list(signal)).toEqual([{ id: 'ikaan', name: 'IKAAN PETS', slug: 'ikaan-pets' }])
    expect(http.get).toHaveBeenCalledWith('/inventory/branches', { signal })
  })
  it('reads the settings and replaces them with expectedVersion instead of version', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: settings })
    expect(await transferSettingsApi.get(signal)).toEqual(settings)
    expect(http.get).toHaveBeenCalledWith('/inventory/transfer-settings', { signal })
    vi.mocked(http.put).mockResolvedValue({ data: settings })
    await transferSettingsApi.update(settings, 'key-1', signal)
    const { version: _, ...rest } = settings
    expect(http.put).toHaveBeenCalledExactlyOnceWith('/inventory/transfer-settings', { ...rest, expectedVersion: 4 }, { headers, signal })
  })
})
