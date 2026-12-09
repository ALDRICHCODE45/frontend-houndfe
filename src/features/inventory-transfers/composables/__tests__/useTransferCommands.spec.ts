import { defineComponent, h, shallowRef } from 'vue'
import { mount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { transferSettingsApi, transfersApi } from '../../api/transfers.api'
import { useTransferCommands, type TransferCommandContext } from '../useTransferCommands'
import { httpError, settings, transfer } from '../../__tests__/fixtures'

vi.mock('../../api/transfers.api', () => ({
  transfersApi: { create: vi.fn(), updateDraft: vi.fn(), remove: vi.fn(), send: vi.fn(), cancel: vi.fn(), receive: vi.fn(), resolveShortage: vi.fn() },
  transferSettingsApi: { update: vi.fn() },
}))
const draft = { destTenantId: 'ikaan', lines: [{ productId: 'p', variantId: null, quantity: 2 }] }
const sent = transfer({ direction: 'OUTGOING' })

function setup(overrides: Partial<TransferCommandContext> = {}) {
  const context = shallowRef<TransferCommandContext>({ userId: 'u', tenantId: 'cedis', ready: true, canCreate: true, canSend: true, canCancel: true, canReceive: true, canResolve: true, canUpdateSettings: true, ...overrides })
  const client = new QueryClient()
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  let owner!: ReturnType<typeof useTransferCommands>
  const wrapper = mount(defineComponent({ setup() { owner = useTransferCommands(context); return () => h('div') } }), { global: { plugins: [[VueQueryPlugin, { queryClient: client }]] } })
  const invalidated = () => invalidate.mock.calls.map(([filters]) => (filters as { queryKey: unknown[] }).queryKey[0])
  const removeSpy = vi.spyOn(client, 'removeQueries')
  const removed = () => removeSpy.mock.calls.map(([filters]) => (filters as { queryKey: unknown[] }).queryKey)
  return { context, owner, wrapper, invalidated, removed }
}
beforeEach(() => vi.resetAllMocks())

// Cloned from the receipt command pattern: one immutable attempt per intent, its own Idempotency-Key.
describe('branch transfer commands', () => {
  it('creates a draft with a frozen body and a fresh key per intent, then refreshes transfers and the folio settings', async () => {
    vi.mocked(transfersApi.create).mockResolvedValue(sent)
    const { owner, wrapper, invalidated } = setup()
    expect(await owner.create(draft)).toEqual({ status: 'applied', kind: 'create', transfer: sent })
    const [body, key, signal] = vi.mocked(transfersApi.create).mock.calls[0]!
    expect(body).toEqual(draft)
    expect(Object.isFrozen(body) && Object.isFrozen(body.lines) && Object.isFrozen(body.lines[0])).toBe(true)
    expect(key).toEqual(expect.any(String))
    expect(signal).toEqual(expect.any(AbortSignal))
    expect(invalidated()).toEqual(['inventory-transfers', 'inventory-transfer', 'inventory-transfer-settings'])
    await owner.create(draft)
    expect(vi.mocked(transfersApi.create).mock.calls[1]![1]).not.toBe(key)
    wrapper.unmount()
  })
  it.each([
    ['send', () => transfersApi.send, (o: ReturnType<typeof useTransferCommands>) => o.send('t-1', { expectedVersion: 1 })],
    ['cancel', () => transfersApi.cancel, (o: ReturnType<typeof useTransferCommands>) => o.cancel('t-1', { expectedVersion: 2, reason: 'No llegó' })],
    ['resolve', () => transfersApi.resolveShortage, (o: ReturnType<typeof useTransferCommands>) => o.resolve('t-1', { expectedVersion: 3, lineId: 'a', action: 'RETURN_TO_SOURCE', reason: 'Camión' })],
  ] as const)('%s moves stock: refreshes transfers, inventory stock and kardex (never the receive preview, audit B6)', async (_kind, api, call) => {
    vi.mocked(api()).mockResolvedValue(sent as never)
    const { owner, wrapper, invalidated } = setup()
    expect(await call(owner)).toMatchObject({ status: 'applied', transfer: sent })
    expect(vi.mocked(api()).mock.calls[0]![0]).toBe('t-1')
    expect(vi.mocked(api()).mock.calls[0]![2]).toEqual(expect.any(String))
    expect(invalidated()).toEqual(['inventory-transfers', 'inventory-transfer', 'inventory-stock', 'inventory-movements'])
    wrapper.unmount()
  })
  it('receive also refreshes the product searches, since it can create a copy in this branch', async () => {
    vi.mocked(transfersApi.receive).mockResolvedValue(sent)
    const { owner, wrapper, invalidated } = setup()
    expect(await owner.receive('t-1', { expectedVersion: 2, lines: [{ lineId: 'a', receivedQuantity: 1 }] })).toMatchObject({ status: 'applied', kind: 'receive' })
    // Audit B6: the preview of a received transfer answers 409, so it is never read again after receiving.
    expect(invalidated()).toEqual(['inventory-transfers', 'inventory-transfer', 'inventory-stock', 'inventory-movements', 'transfer-products', 'procurement-purchase-order-products', 'procurement-purchase-order-variants', 'products'])
    wrapper.unmount()
  })
  it('updates and deletes a draft without touching stock', async () => {
    vi.mocked(transfersApi.updateDraft).mockResolvedValue(sent)
    vi.mocked(transfersApi.remove).mockResolvedValue(undefined)
    const { owner, wrapper, invalidated, removed } = setup()
    expect(await owner.update('t-1', { ...draft, expectedVersion: 1 })).toMatchObject({ status: 'applied', kind: 'update' })
    expect(await owner.remove('t-1', { expectedVersion: 2 })).toEqual({ status: 'applied', kind: 'remove', transfer: null })
    expect(invalidated()).not.toContain('inventory-stock')
    // Audit B6: the deleted draft's detail is dropped, not read again (it would answer 404).
    expect(invalidated().slice(-1)).toEqual(['inventory-transfers'])
    expect(removed()).toEqual([['inventory-transfer', 'u', 'cedis']])
    wrapper.unmount()
  })
  it('saves the settings and refreshes them and the list (stale depends on staleDays)', async () => {
    vi.mocked(transferSettingsApi.update).mockResolvedValue({ ...settings, version: 5 })
    const { owner, wrapper, invalidated } = setup()
    expect(await owner.updateSettings(settings)).toEqual({ status: 'applied', kind: 'settings', settings: { ...settings, version: 5 } })
    expect(invalidated()).toEqual(['inventory-transfer-settings', 'inventory-transfers'])
    wrapper.unmount()
  })
  it('keeps an uncertain send and replays it only explicitly with the same key and body', async () => {
    vi.mocked(transfersApi.send).mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce(sent)
    const { owner, wrapper, invalidated } = setup()
    expect(await owner.send('t-1', { expectedVersion: 1 })).toEqual({ status: 'uncertain' })
    expect(owner.hasUncertainResult.value).toBe(true)
    expect(invalidated()).toEqual([])
    expect(await owner.send('t-1', { expectedVersion: 1 })).toEqual({ status: 'blocked' })
    expect(await owner.retry()).toMatchObject({ status: 'applied', kind: 'send' })
    const [first, second] = vi.mocked(transfersApi.send).mock.calls
    expect(second![1]).toBe(first![1])
    expect(second![2]).toBe(first![2])
    wrapper.unmount()
  })
  it('treats IDEMPOTENCY_KEY_IN_FLIGHT as uncertain and a 409 as rejected with a new key next time', async () => {
    vi.mocked(transfersApi.receive).mockRejectedValueOnce(httpError(409, 'IDEMPOTENCY_KEY_IN_FLIGHT'))
    vi.mocked(transfersApi.cancel).mockRejectedValueOnce(httpError(409, 'TRANSFER_ALREADY_RECEIVED')).mockResolvedValueOnce(sent)
    const { owner, wrapper } = setup()
    expect(await owner.receive('t-1', { expectedVersion: 2, lines: [] })).toEqual({ status: 'uncertain' })
    owner.discardUncertain()
    expect(await owner.cancel('t-1', { expectedVersion: 2, reason: 'x' })).toEqual({ status: 'rejected' })
    expect(await owner.retry()).toEqual({ status: 'blocked' })
    await owner.cancel('t-1', { expectedVersion: 2, reason: 'x' })
    const calls = vi.mocked(transfersApi.cancel).mock.calls
    expect(calls[0]![2]).not.toBe(calls[1]![2])
    wrapper.unmount()
  })
  it('refuses every command without its permission', async () => {
    const { owner, wrapper } = setup({ canCreate: false, canSend: false, canCancel: false, canReceive: false, canResolve: false, canUpdateSettings: false })
    expect(await owner.create(draft)).toEqual({ status: 'blocked' })
    expect(await owner.update('t', { ...draft, expectedVersion: 1 })).toEqual({ status: 'blocked' })
    expect(await owner.remove('t', { expectedVersion: 1 })).toEqual({ status: 'blocked' })
    expect(await owner.send('t', { expectedVersion: 1 })).toEqual({ status: 'blocked' })
    expect(await owner.cancel('t', { expectedVersion: 1 })).toEqual({ status: 'blocked' })
    expect(await owner.receive('t', { expectedVersion: 1, lines: [] })).toEqual({ status: 'blocked' })
    expect(await owner.resolve('t', { expectedVersion: 1, lineId: 'l', action: 'WRITE_OFF', reason: 'x' })).toEqual({ status: 'blocked' })
    expect(await owner.updateSettings(settings)).toEqual({ status: 'blocked' })
    expect(transfersApi.create).not.toHaveBeenCalled()
    wrapper.unmount()
  })
  it('retires a pending attempt when the session or branch changes', async () => {
    vi.mocked(transfersApi.send).mockRejectedValueOnce(new Error('network'))
    const { owner, context, wrapper } = setup()
    await owner.send('t-1', { expectedVersion: 1 })
    context.value = { ...context.value, tenantId: 'ikaan' }
    expect(owner.hasUncertainResult.value).toBe(false)
    expect(await owner.retry()).toEqual({ status: 'blocked' })
    wrapper.unmount()
  })
})
