/**
 * linked-products fix unit (S4, finding 4): the ask can never be skipped silently. When the view
 * does not know yet whether the product is linked (`isLinked()` answers a promise: /linked still
 * loading), the save waits for it — bounded — and then runs the normal flow. When it cannot be
 * checked (failed or too slow) the source still saves, with a clear non-blocking notice.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import type { LinkedPreview } from '../../interfaces/product-links.types'
import { useLinkedApply, type LinkedApplyFlow, type LinkedApplyOptions } from '../useLinkedApply'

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

const preview: LinkedPreview = {
  groupId: 'g1',
  source: { values: { name: 'Croquetas' }, redacted: [] },
  branches: [
    {
      tenantId: 'norte',
      name: 'Norte',
      productId: 'p-n',
      access: 'EDIT',
      token: 'v1.n',
      skipReason: null,
      fields: { name: { kind: 'value', value: 'Croquetas', sameAsSource: true } },
    },
  ],
}

let queryClient: QueryClient
let wrapper: VueWrapper | undefined
let flow: LinkedApplyFlow
const save = vi.fn(async () => true)

function setup(isLinked: LinkedApplyOptions['isLinked'], extra: Partial<LinkedApplyOptions> = {}) {
  wrapper = mount(
    defineComponent({
      setup() {
        flow = useLinkedApply({
          productId: () => 'p1',
          isLinked,
          currentBranchName: () => 'Centro',
          canReadCost: () => true,
          ...extra,
        })
        return () => null
      },
    }),
    { global: { plugins: [[VueQueryPlugin, { queryClient }]] } },
  )
}

const request = () => ({ changes: ['name'], after: { name: 'Croquetas premium' }, save })
const NOTICE = 'Se guardó solo en Centro: no se pudo revisar las sucursales vinculadas.'

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  toastAdd.mockReset()
  save.mockClear()
  api.preview.mockReset().mockResolvedValue(preview)
  api.apply.mockReset().mockResolvedValue([])
  api.getPreference.mockReset().mockResolvedValue({ applyMode: 'ASK' })
})
afterEach(() => {
  vi.useRealTimers()
  wrapper?.unmount()
  wrapper = undefined
})

describe('useLinkedApply — link state not known yet', () => {
  it('waits for /linked: linked → the preview and the ask run, nothing is saved before', async () => {
    let resolve!: (linked: boolean) => void
    setup(() => new Promise<boolean | null>((r) => (resolve = r)))
    void flow.run(request())
    await flushPromises()
    expect(save).not.toHaveBeenCalled()
    expect(api.preview).not.toHaveBeenCalled()
    resolve(true)
    await flushPromises()
    expect(api.preview).toHaveBeenCalledWith('p1', ['name'])
    expect(flow.state.open).toBe(true)
    expect(save).not.toHaveBeenCalled()
  })

  it('waits for /linked: not linked → saves exactly as before, no preference read, no notice', async () => {
    setup(() => Promise.resolve(false))
    await expect(flow.run(request())).resolves.toBe('saved')
    expect(save).toHaveBeenCalledTimes(1)
    expect(api.getPreference).not.toHaveBeenCalled()
    expect(api.preview).not.toHaveBeenCalled()
    expect(toastAdd).not.toHaveBeenCalled()
  })

  it('/linked failed: saves here and says so (never blocks the source save)', async () => {
    setup(() => Promise.resolve(null))
    await expect(flow.run(request())).resolves.toBe('saved')
    expect(save).toHaveBeenCalledTimes(1)
    expect(api.preview).not.toHaveBeenCalled()
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ title: NOTICE, color: 'warning' }))
  })

  it('/linked failed and the save failed too: no «se guardó» notice', async () => {
    save.mockResolvedValueOnce(false)
    setup(() => Promise.resolve(null))
    await expect(flow.run(request())).resolves.toBe('failed')
    expect(toastAdd).not.toHaveBeenCalledWith(expect.objectContaining({ title: NOTICE }))
  })

  it('/linked too slow: the wait is bounded, then saves here with the notice', async () => {
    vi.useFakeTimers()
    setup(() => new Promise<boolean | null>(() => {}), { linkedCheckTimeoutMs: 4000 })
    const outcome = flow.run(request())
    await vi.advanceTimersByTimeAsync(3999)
    expect(save).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    await expect(outcome).resolves.toBe('saved')
    expect(save).toHaveBeenCalledTimes(1)
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ title: NOTICE }))
  })

  it('a known unlinked product still saves synchronously (no wait at all)', () => {
    setup(() => false)
    void flow.run(request())
    expect(save).toHaveBeenCalledTimes(1)
  })
})
