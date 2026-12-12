/**
 * linked-products T6 (S4): an explicit action («Aplicar imágenes en…») works with every preference
 * (NEVER still opens the dialog); «Aplicar sin el SKU / el código» re-applies one branch without
 * that field; a session (the variant modal) saves each change at once and asks ONE time at the end.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import type { LinkedApplyMode, LinkedPreview } from '../../interfaces/product-links.types'
import { useLinkedApply, useLinkedApplySession, type LinkedApplyFlow } from '../useLinkedApply'

const toastAdd = vi.hoisted(() => vi.fn())
vi.mock('@nuxt/ui/runtime/composables/useToast', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useToast: () => ({ add: toastAdd }),
}))

const api = vi.hoisted(() => ({ preview: vi.fn(), apply: vi.fn(), getPreference: vi.fn(), setPreference: vi.fn() }))
vi.mock('../../api/product-links.api', () => ({ productLinksApi: api }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ user: { id: 'u1' }, currentTenantId: 'centro' }),
}))

function previewFor(changes: string[]): LinkedPreview {
  const fields = Object.fromEntries(changes.map((key) => [key, { kind: 'value' as const, value: 'old', sameAsSource: false }]))
  return {
    groupId: 'g1',
    source: { values: Object.fromEntries(changes.map((key) => [key, 'new'])), redacted: [] },
    branches: [{ tenantId: 'norte', name: 'Norte', productId: 'p-n', access: 'EDIT', token: 'v1.n', skipReason: null, fields }],
  }
}

let queryClient: QueryClient
let wrapper: VueWrapper | undefined
let flow: LinkedApplyFlow
let linked = true
const calls: string[] = []

function setup() {
  wrapper = mount(
    defineComponent({
      setup() {
        flow = useLinkedApply({
          productId: () => 'p1',
          isLinked: () => linked,
          currentBranchName: () => 'Centro',
          canReadCost: () => true,
        })
        return () => null
      },
    }),
    { global: { plugins: [[VueQueryPlugin, { queryClient }]] } },
  )
}

const mode = (applyMode: LinkedApplyMode) => api.getPreference.mockResolvedValue({ applyMode })

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  calls.length = 0
  linked = true
  toastAdd.mockReset()
  api.preview.mockReset().mockImplementation(async (_id: string, changes: string[]) => {
    calls.push(`preview:${changes.join(',')}`)
    return previewFor(changes)
  })
  api.apply.mockReset().mockImplementation(async (_id: string, body: { changes: string[]; targets: { tenantId: string }[] }) => {
    calls.push('apply')
    return body.targets.map((target) => ({ tenantId: target.tenantId, status: 'APPLIED', applied: body.changes, excluded: [], warnings: [] }))
  })
  api.getPreference.mockReset()
  api.setPreference.mockReset().mockImplementation(async (applyMode: LinkedApplyMode) => ({ applyMode }))
  mode('ASK')
  setup()
})

afterEach(() => {
  wrapper?.unmount()
  queryClient.clear()
})

describe('explicit action (the images button)', () => {
  it('NEVER still opens the dialog for an explicit action', async () => {
    mode('NEVER')
    const run = flow.run({ changes: ['images'], explicit: true })
    await flushPromises()
    expect(api.preview).toHaveBeenCalledWith('p1', ['images'])
    expect(flow.state.open).toBe(true)
    expect(flow.state.afterSave).toBe(true)
    await flow.confirm()
    await expect(run).resolves.toBe('saved')
    expect(api.apply).toHaveBeenCalledWith('p1', { changes: ['images'], targets: [{ tenantId: 'norte', token: 'v1.n' }] })
  })

  it('NEVER without `explicit` does nothing (as T4)', async () => {
    mode('NEVER')
    await flow.run({ changes: ['images'] })
    expect(api.preview).not.toHaveBeenCalled()
  })

  it('ALL applies directly with the compact result', async () => {
    mode('ALL')
    await flow.run({ changes: ['images'], explicit: true })
    expect(flow.state.open).toBe(false)
    expect(api.apply).toHaveBeenCalledTimes(1)
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ color: 'success' }))
  })
})

describe('«Aplicar sin el SKU / el código»', () => {
  it('re-applies to that branch only, without that field and without token', async () => {
    api.apply.mockImplementationOnce(async () => [
      { tenantId: 'norte', status: 'SKIPPED', reason: 'SKU_TAKEN', code: null, message: null, fields: null },
    ])
    const run = flow.run({ changes: ['variant:k1:sku', 'variant:k1:minQuantity'] })
    await flushPromises()
    await flow.confirm()
    await run
    expect(flow.state.results[0]!.view.action).toBe('exclude')
    await flow.applyWithout('norte')
    expect(api.apply).toHaveBeenLastCalledWith('p1', {
      changes: ['variant:k1:sku', 'variant:k1:minQuantity'],
      targets: [{ tenantId: 'norte', excludeChanges: ['variant:k1:sku'] }],
    })
    expect(flow.state.results[0]!.view.badge).toBe('Aplicado')
  })

  it('is not offered when the field is not one of the changes (e.g. addVariant)', async () => {
    api.apply.mockImplementationOnce(async () => [
      { tenantId: 'norte', status: 'SKIPPED', reason: 'SKU_TAKEN', code: null, message: null, fields: null },
    ])
    const run = flow.run({ changes: ['addVariant:v9'] })
    await flushPromises()
    await flow.confirm()
    await run
    expect(flow.state.results[0]!.view.action).toBe('none')
  })
})

describe('session: one ask per variant modal', () => {
  it('saves each change at once, then asks once with every key on finish', async () => {
    const session = useLinkedApplySession(flow, { title: () => '¿Aplicar los cambios de Chico también en otras sucursales?' })
    const save = vi.fn(async () => {
      calls.push('save')
      return true
    })
    await session.runner.run({ changes: ['variant:k1:sku'], before: { 'variant:k1:sku': 'OLD' }, after: { 'variant:k1:sku': 'NEW' }, save })
    await session.runner.run({ changes: ['variant:k1:minQuantity'], save })
    await session.runner.run({ changes: ['variant:k1:sku'], before: { 'variant:k1:sku': 'NEWER-BEFORE' }, save })
    expect(calls).toEqual(['save', 'save', 'save'])
    expect(flow.state.open).toBe(false)

    const finished = session.finish()
    await flushPromises()
    expect(calls).toEqual(['save', 'save', 'save', 'preview:variant:k1:sku,variant:k1:minQuantity'])
    expect(flow.state.open).toBe(true)
    expect(flow.state.afterSave).toBe(true)
    expect(flow.state.title).toBe('¿Aplicar los cambios de Chico también en otras sucursales?')
    // «Antes» is the value when the modal opened, not the one of the second save.
    expect(flow.state.changeRows.find((row) => row.key === 'variant:k1:sku')!.before).toBe('OLD')
    await flow.confirm()
    await finished
    expect(api.apply).toHaveBeenCalledTimes(1)

    // A new session starts empty.
    await session.finish()
    expect(api.preview).toHaveBeenCalledTimes(1)
  })

  it('a failed save is not collected', async () => {
    const session = useLinkedApplySession(flow, { title: () => 't' })
    const outcome = await session.runner.run({ changes: ['variant:k1:sku'], save: async () => false })
    expect(outcome).toBe('failed')
    await session.finish()
    expect(api.preview).not.toHaveBeenCalled()
  })

  it('a product that is not linked never asks', async () => {
    linked = false
    const session = useLinkedApplySession(flow, { title: () => 't' })
    const save = vi.fn(async () => true)
    await session.runner.run({ changes: ['variant:k1:sku'], save })
    await session.finish()
    expect(save).toHaveBeenCalledTimes(1)
    expect(api.preview).not.toHaveBeenCalled()
    expect(api.getPreference).not.toHaveBeenCalled()
  })

  it('without a flow it just saves', async () => {
    const session = useLinkedApplySession(null, { title: () => 't' })
    const save = vi.fn(async () => true)
    await expect(session.runner.run({ changes: ['variant:k1:sku'], save })).resolves.toBe('saved')
    await expect(session.finish()).resolves.toBeNull()
  })
})
