/**
 * linked-products T4 (S4, handoff 75 §5, §7): the order preview → save → apply, cancel saves
 * nothing, a failed save applies nothing, each preference mode, «Reintentar» / «Revisar de nuevo»
 * on one branch, and the cost the user may not read.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import type { LinkedApplyMode, LinkedPreview } from '../../interfaces/product-links.types'
import { keptOwnText, useLinkedApply, type LinkedApplyFlow } from '../useLinkedApply'

const toastAdd = vi.hoisted(() => vi.fn())
vi.mock('@nuxt/ui/runtime/composables/useToast', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useToast: () => ({ add: toastAdd }),
}))

const api = vi.hoisted(() => ({
  preview: vi.fn(),
  apply: vi.fn(),
  getPreference: vi.fn(),
  setPreference: vi.fn(),
}))
vi.mock('../../api/product-links.api', () => ({ productLinksApi: api }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ user: { id: 'u1' }, currentTenantId: 'centro' }),
}))

const preview: LinkedPreview = {
  groupId: 'g1',
  source: { values: { priceCents: 68900, minQuantity: 5 }, redacted: [] },
  branches: [
    {
      tenantId: 'norte',
      name: 'Norte',
      productId: 'p-n',
      access: 'EDIT',
      token: 'v1.n',
      skipReason: null,
      fields: {
        priceCents: { kind: 'value', value: 72000, sameAsSource: false },
        minQuantity: { kind: 'value', value: 5, sameAsSource: true },
      },
    },
    {
      tenantId: 'sur',
      name: 'Sur',
      productId: 'p-s',
      access: 'EDIT',
      token: 'v1.s',
      skipReason: null,
      fields: {
        priceCents: { kind: 'value', value: 68900, sameAsSource: true },
        minQuantity: { kind: 'value', value: 5, sameAsSource: true },
      },
    },
    { tenantId: 'pon', name: 'Poniente', productId: null, access: 'NONE', token: null, skipReason: 'NOT_A_MEMBER', fields: {} },
  ],
}

let queryClient: QueryClient
let wrapper: VueWrapper | undefined
let flow: LinkedApplyFlow
const calls: string[] = []
let linked = true
let canReadCost = true

function setup() {
  wrapper = mount(
    defineComponent({
      setup() {
        flow = useLinkedApply({
          productId: () => 'p1',
          isLinked: () => linked,
          currentBranchName: () => 'Centro',
          canReadCost: () => canReadCost,
        })
        return () => null
      },
    }),
    { global: { plugins: [[VueQueryPlugin, { queryClient }]] } },
  )
}

const save = vi.fn(async () => {
  calls.push('save')
  return true
})

function request(changes = ['priceCents', 'minQuantity']) {
  return { changes, after: { priceCents: 74900, minQuantity: 8 }, save }
}

function mode(applyMode: LinkedApplyMode) {
  api.getPreference.mockResolvedValue({ applyMode })
}

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  calls.length = 0
  linked = true
  canReadCost = true
  toastAdd.mockReset()
  save.mockClear()
  api.preview.mockReset().mockImplementation(async () => {
    calls.push('preview')
    return preview
  })
  api.apply.mockReset().mockImplementation(async (_id: string, body: { targets: { tenantId: string }[] }) => {
    calls.push('apply')
    return body.targets.map((target) => ({ tenantId: target.tenantId, status: 'APPLIED', applied: ['priceCents'], excluded: [], warnings: [] }))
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

describe('ASK: «¿Aplicar también en otras sucursales?»', () => {
  it('previews before saving, opens the dialog, then saves and applies only after confirming', async () => {
    const run = flow.run(request())
    await flushPromises()
    expect(calls).toEqual(['preview'])
    expect(api.preview).toHaveBeenCalledWith('p1', ['priceCents', 'minQuantity'])
    expect(flow.state.open).toBe(true)
    expect(flow.state.phase).toBe('ask')
    expect(flow.state.selected).toEqual(['norte', 'sur'])

    flow.toggleKey('norte', 'minQuantity')
    await flow.confirm()
    await expect(run).resolves.toBe('saved')
    expect(calls).toEqual(['preview', 'save', 'apply'])
    expect(api.apply).toHaveBeenCalledWith('p1', {
      changes: ['priceCents', 'minQuantity'],
      targets: [
        { tenantId: 'norte', token: 'v1.n', excludeChanges: ['minQuantity'] },
        { tenantId: 'sur', token: 'v1.s' },
      ],
    })
    expect(flow.state.phase).toBe('result')
    expect(flow.state.results.map((row) => [row.name, row.view.badge])).toEqual([
      ['Norte', 'Aplicado'],
      ['Sur', 'Aplicado'],
      ['Poniente', 'Omitido'],
    ])
  })

  it('cancelling (✕ / Esc) saves nothing', async () => {
    const run = flow.run(request())
    await flushPromises()
    flow.cancel()
    await expect(run).resolves.toBe('cancelled')
    expect(save).not.toHaveBeenCalled()
    expect(api.apply).not.toHaveBeenCalled()
    expect(flow.state.open).toBe(false)
  })

  it('«Guardar solo en Centro» saves without applying', async () => {
    const run = flow.run(request())
    await flushPromises()
    await flow.saveHereOnly()
    await expect(run).resolves.toBe('saved')
    expect(calls).toEqual(['preview', 'save'])
    expect(flow.state.open).toBe(false)
  })

  it('a failed save applies nothing', async () => {
    save.mockImplementationOnce(async () => {
      calls.push('save')
      return false
    })
    const run = flow.run(request())
    await flushPromises()
    await flow.confirm()
    await expect(run).resolves.toBe('failed')
    expect(api.apply).not.toHaveBeenCalled()
    expect(flow.state.open).toBe(false)
  })

  it('saves the preference chosen in the dialog on confirm', async () => {
    const run = flow.run(request())
    await flushPromises()
    flow.state.mode = 'ALL_EXCEPT_OWN'
    await flow.confirm()
    await run
    expect(api.setPreference).toHaveBeenCalledWith('ALL_EXCEPT_OWN')
  })

  it('«Reintentar» applies again to that branch only, without token', async () => {
    api.apply.mockImplementationOnce(async () => [
      { tenantId: 'norte', status: 'FAILED' },
      { tenantId: 'sur', status: 'UNCHANGED' },
    ])
    const run = flow.run(request())
    await flushPromises()
    await flow.confirm()
    await run
    expect(flow.state.results.find((row) => row.tenantId === 'norte')!.view.action).toBe('retry')
    await flow.retry('norte')
    expect(api.apply).toHaveBeenLastCalledWith('p1', { changes: ['priceCents', 'minQuantity'], targets: [{ tenantId: 'norte' }] })
    expect(flow.state.results.find((row) => row.tenantId === 'norte')!.view.badge).toBe('Aplicado')
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('«Revisar de nuevo» on a CONFLICT previews again and applies only to that branch, without saving again', async () => {
    api.apply.mockImplementationOnce(async () => [
      { tenantId: 'norte', status: 'SKIPPED', reason: 'CONFLICT', code: null, message: null, fields: { priceCents: { kind: 'value', value: 73500, sameAsSource: null } } },
      { tenantId: 'sur', status: 'APPLIED', applied: ['priceCents'], excluded: [], warnings: [] },
    ])
    const run = flow.run(request())
    await flushPromises()
    await flow.confirm()
    await run
    await flow.review('norte')
    expect(api.preview).toHaveBeenCalledTimes(2)
    expect(flow.state.phase).toBe('ask')
    expect(flow.state.afterSave).toBe(true)
    expect(flow.state.rows.map((row) => row.tenantId)).toEqual(['norte'])
    await flow.confirm()
    expect(save).toHaveBeenCalledTimes(1)
    expect(api.apply).toHaveBeenLastCalledWith('p1', {
      changes: ['priceCents', 'minQuantity'],
      targets: [{ tenantId: 'norte', token: 'v1.n' }],
    })
  })

  it('drops the cost keys when apply answers 403 LINKED_COST_NOT_READABLE and says so', async () => {
    api.apply.mockImplementationOnce(async () => {
      throw { response: { status: 403, data: { error: 'LINKED_COST_NOT_READABLE' } } }
    })
    const run = flow.run({ changes: ['priceCents', 'purchaseCost'], after: {}, save })
    await flushPromises()
    await flow.confirm()
    await run
    expect(api.apply).toHaveBeenLastCalledWith('p1', {
      changes: ['priceCents'],
      targets: [{ tenantId: 'norte' }, { tenantId: 'sur' }],
    })
    expect(flow.state.notice).toBe('El costo no se aplicó en otras sucursales: no tienes permiso para ver el costo aquí.')
  })

  it('never sends a cost key without permission to read the cost here', async () => {
    canReadCost = false
    const run = flow.run({ changes: ['priceCents', 'purchaseCost'], after: {}, save })
    await flushPromises()
    expect(api.preview).toHaveBeenCalledWith('p1', ['priceCents'])
    flow.cancel()
    await run
  })
})

describe('preference modes without the dialog', () => {
  it('ALL_EXCEPT_OWN previews, saves and applies to every EDIT branch keeping their own values', async () => {
    mode('ALL_EXCEPT_OWN')
    await expect(flow.run(request())).resolves.toBe('saved')
    expect(flow.state.open).toBe(false)
    expect(calls).toEqual(['preview', 'save', 'apply'])
    expect(api.apply).toHaveBeenCalledWith('p1', {
      changes: ['priceCents', 'minQuantity'],
      targets: [
        { tenantId: 'norte', token: 'v1.n', excludeChanges: ['priceCents'] },
        { tenantId: 'sur', token: 'v1.s' },
      ],
    })
  })

  it('ALL applies every key everywhere it can', async () => {
    mode('ALL')
    await flow.run(request())
    expect(api.apply).toHaveBeenCalledWith('p1', {
      changes: ['priceCents', 'minQuantity'],
      targets: [
        { tenantId: 'norte', token: 'v1.n' },
        { tenantId: 'sur', token: 'v1.s' },
      ],
    })
  })

  it('a branch that already had the values is not counted as applied in the toast (verify acff63a9 #1)', async () => {
    mode('ALL')
    api.apply.mockImplementationOnce(async () => [
      { tenantId: 'norte', status: 'APPLIED', applied: ['priceCents'], excluded: [], warnings: [] },
      { tenantId: 'sur', status: 'UNCHANGED', applied: [], excluded: [], warnings: [] },
    ])
    await flow.run(request())
    const call = toastAdd.mock.calls.map(([arg]) => arg).find((arg) => String(arg.description ?? '').includes('ya tenía'))
    expect(call.description).not.toMatch(/Norte, Sur|Sur, Norte/)
    expect(call.description).toMatch(/Se aplicó en 1 de|^Sucursal Norte\.|^Norte\./)
    expect(call.description).toContain('Sur ya tenía esos mismos valores')
  })

  it('only unchanged branches: says so instead of «También se aplicó»', async () => {
    mode('ALL')
    api.apply.mockImplementationOnce(async () => [
      { tenantId: 'norte', status: 'UNCHANGED', applied: [], excluded: [], warnings: [] },
      { tenantId: 'sur', status: 'UNCHANGED', applied: [], excluded: [], warnings: [] },
    ])
    await flow.run(request())
    const titles = toastAdd.mock.calls.map(([arg]) => arg.title)
    expect(titles).not.toContain('También se aplicó en otras sucursales')
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ description: expect.stringContaining('ya tenían esos mismos valores') }))
  })

  it('two branches that keep their own value read in plural («conservan»)', () => {
    expect(keptOwnText(['Sucursal Norte', 'Sucursal Sur'])).toBe(' Sucursal Norte, Sucursal Sur conservan su valor propio.')
    expect(keptOwnText(['Sucursal Norte'])).toBe(' Sucursal Norte conserva su valor propio.')
    expect(keptOwnText([])).toBe('')
  })

  it('reports skipped branches in a compact toast with «Ver detalle»', async () => {
    mode('ALL')
    await flow.run(request())
    expect(toastAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Centro quedó guardado',
        description: 'Se aplicó en 2 de 3 sucursales. Poniente: Omitido.',
        color: 'warning',
      }),
    )
  })

  it('ALL_EXCEPT_OWN with only own values there: nothing is sent and the branch «Conserva su valor»', async () => {
    mode('ALL_EXCEPT_OWN')
    await flow.run(request(['priceCents']))
    expect(api.apply).toHaveBeenCalledWith('p1', { changes: ['priceCents'], targets: [{ tenantId: 'sur', token: 'v1.s' }] })
    const norte = flow.state.results.find((row) => row.tenantId === 'norte')!
    expect(norte.view).toMatchObject({ badge: 'Conserva su valor', text: 'Norte tiene su propio valor en Precio de venta; se quedó como estaba.' })
  })

  it('NEVER saves only here without calling preview', async () => {
    mode('NEVER')
    await expect(flow.run(request())).resolves.toBe('saved')
    expect(calls).toEqual(['save'])
    expect(api.preview).not.toHaveBeenCalled()
  })

  it('a product that is not linked saves exactly as before (no preference, no preview)', async () => {
    linked = false
    await expect(flow.run(request())).resolves.toBe('saved')
    expect(calls).toEqual(['save'])
    expect(api.getPreference).not.toHaveBeenCalled()
  })

  it('a failed preview still saves here and says so', async () => {
    api.preview.mockRejectedValueOnce(new Error('boom'))
    await expect(flow.run(request())).resolves.toBe('saved')
    expect(save).toHaveBeenCalledTimes(1)
    expect(api.apply).not.toHaveBeenCalled()
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ title: 'No se pudo revisar las otras sucursales' }))
  })
})
