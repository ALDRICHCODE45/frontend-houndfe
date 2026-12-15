/**
 * linked-customers T4 (S2, S4; handoff 76 §6, board 05): preview → save here → apply, cancel saves
 * nothing, a failed save applies nothing, each preference mode, an unlinked customer exactly as on
 * main (no preference, no preview), the phone the user may not read here, «Reintentar» / «Revisar
 * de nuevo», an already-saved address that asks after saving, and UNCHANGED never counted.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import type { CustomerLinkedPreview, LinkedCustomerApplyMode } from '../../interfaces/customer-links.types'
import { useCustomerLinkedApply, type CustomerLinkedApplyFlow } from '../useCustomerLinkedApply'

const toastAdd = vi.hoisted(() => vi.fn())
vi.mock('@nuxt/ui/runtime/composables/useToast', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useToast: () => ({ add: toastAdd }),
}))

const api = vi.hoisted(() => ({ preview: vi.fn(), apply: vi.fn(), getPreference: vi.fn(), setPreference: vi.fn() }))
vi.mock('../../api/customer-links.api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  customerLinksApi: api,
}))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ user: { id: 'u1' }, currentTenantId: 'centro' }),
}))

const preview = (): CustomerLinkedPreview => ({
  groupId: 'g1',
  source: { values: { comments: 'Pide factura', phone: { phoneCountryCode: '52', phone: '5512345678' } }, redacted: [] },
  branches: [
    {
      tenantId: 'norte', name: 'Norte', access: 'EDIT', customerId: 'c-n', customerName: 'Roberto', token: 'v1.n', skipReason: null,
      fields: {
        comments: { kind: 'value', value: 'Notas de Norte', sameAsSource: false },
        phone: { kind: 'value', value: { phoneCountryCode: '52', phone: '5512345678' }, sameAsSource: true },
      },
    },
    {
      tenantId: 'sur', name: 'Sur', access: 'EDIT', customerId: 'c-s', customerName: 'Roberto', token: 'v1.s', skipReason: null,
      fields: {
        comments: { kind: 'value', value: 'Pide factura', sameAsSource: true },
        phone: { kind: 'value', value: { phoneCountryCode: '52', phone: '5512345678' }, sameAsSource: true },
      },
    },
    { tenantId: 'pon', name: 'Poniente', access: 'NONE', customerId: null, customerName: 'Roberto', token: null, skipReason: 'NOT_A_MEMBER', fields: {} },
  ],
})

let wrapper: VueWrapper | undefined
let flow: CustomerLinkedApplyFlow
const calls: string[] = []
let linked: boolean | Promise<boolean | null> = true

function setup() {
  wrapper = mount(
    defineComponent({
      setup() {
        flow = useCustomerLinkedApply({ isLinked: () => linked, currentBranchName: () => 'Centro' })
        return () => null
      },
    }),
    { global: { plugins: [[VueQueryPlugin, { queryClient: new QueryClient({ defaultOptions: { queries: { retry: false } } }) }]] } },
  )
}

const save = (ok = true) =>
  vi.fn(async () => {
    calls.push('save')
    return ok
  })

const request = (over: Record<string, unknown> = {}) => ({
  customerId: 'c1',
  changes: ['comments'],
  after: { comments: 'Pide factura; sábado' },
  save: save(),
  ...over,
})

function mode(value: LinkedCustomerApplyMode) {
  api.getPreference.mockImplementation(async () => {
    calls.push('preference')
    return { applyMode: value }
  })
}

beforeEach(() => {
  calls.length = 0
  linked = true
  toastAdd.mockReset()
  for (const fn of Object.values(api)) fn.mockReset()
  mode('ASK')
  api.preview.mockImplementation(async () => {
    calls.push('preview')
    return preview()
  })
  api.apply.mockImplementation(async (_id: string, body: { targets: Array<{ tenantId: string }> }) => {
    calls.push('apply')
    return body.targets.map((target) => ({ tenantId: target.tenantId, status: target.tenantId === 'sur' ? 'UNCHANGED' : 'APPLIED', applied: ['comments'], excluded: [], warnings: [] }))
  })
  api.setPreference.mockImplementation(async (applyMode: LinkedCustomerApplyMode) => ({ applyMode }))
  setup()
})
afterEach(() => wrapper?.unmount())

describe('useCustomerLinkedApply — ASK', () => {
  it('previews before saving, saves here only after the choice, then applies', async () => {
    const run = flow.run(request())
    await flushPromises()
    expect(calls).toEqual(['preference', 'preview'])
    expect(flow.state.open).toBe(true)
    expect(flow.state.phase).toBe('ask')
    expect(flow.state.rows.map((row) => [row.tenantId, row.selectable])).toEqual([['norte', true], ['sur', true], ['pon', false]])
    expect(flow.state.changeRows).toEqual([{ key: 'comments', label: 'Notas', before: 'Pide factura', after: 'Pide factura; sábado' }])
    expect(flow.state.selected).toEqual(['norte', 'sur'])
    await flow.confirm()
    expect(await run).toBe('saved')
    expect(calls).toEqual(['preference', 'preview', 'save', 'apply'])
    expect(api.apply).toHaveBeenCalledWith('c1', { changes: ['comments'], targets: [{ tenantId: 'norte', token: 'v1.n' }, { tenantId: 'sur', token: 'v1.s' }] })
    expect(flow.state.phase).toBe('result')
    expect(flow.state.results.map((row) => [row.tenantId, row.view.badge])).toEqual([['norte', 'Aplicado'], ['sur', 'Sin cambios'], ['pon', 'Omitido']])
  })

  it('✕ saves nothing', async () => {
    const run = flow.run(request())
    await flushPromises()
    flow.cancel()
    expect(await run).toBe('cancelled')
    expect(calls).toEqual(['preference', 'preview'])
  })

  it('«Guardar solo en Centro» saves here and applies nothing', async () => {
    const run = flow.run(request())
    await flushPromises()
    await flow.saveHereOnly()
    expect(await run).toBe('saved')
    expect(api.apply).not.toHaveBeenCalled()
  })

  it('a failed save applies nothing', async () => {
    const run = flow.run(request({ save: save(false) }))
    await flushPromises()
    await flow.confirm()
    expect(await run).toBe('failed')
    expect(api.apply).not.toHaveBeenCalled()
  })

  it('«Ver detalle» excludes a key for that branch only', async () => {
    const run = flow.run(request({ changes: ['comments', 'phone'], after: { comments: 'x', phone: { phoneCountryCode: '52', phone: '5581234400' } } }))
    await flushPromises()
    flow.toggleKey('norte', 'comments')
    await flow.confirm()
    await run
    expect(api.apply.mock.calls[0]![1].targets).toEqual([
      { tenantId: 'norte', token: 'v1.n', excludeChanges: ['comments'] },
      { tenantId: 'sur', token: 'v1.s' },
    ])
  })

  it('saves the preference chosen in the dialog on confirm', async () => {
    const run = flow.run(request())
    await flushPromises()
    flow.state.mode = 'ALL_EXCEPT_OWN'
    await flow.confirm()
    await run
    expect(api.setPreference).toHaveBeenCalledWith('ALL_EXCEPT_OWN')
  })
})

describe('useCustomerLinkedApply — preference and unlinked', () => {
  it('an unlinked customer saves exactly as on main: no preference, no preview', async () => {
    linked = false
    expect(await flow.run(request())).toBe('saved')
    expect(calls).toEqual(['save'])
  })

  it('NEVER saves here only, without a preview', async () => {
    mode('NEVER')
    expect(await flow.run(request())).toBe('saved')
    expect(calls).toEqual(['preference', 'save'])
  })

  it('ALL_EXCEPT_OWN applies without asking and keeps each own value; the toast never counts UNCHANGED', async () => {
    mode('ALL_EXCEPT_OWN')
    api.preview.mockImplementation(async () => {
      calls.push('preview')
      const p = preview()
      p.branches = p.branches.filter((branch) => branch.tenantId !== 'pon')
      return p
    })
    expect(await flow.run(request())).toBe('saved')
    expect(flow.state.open).toBe(false)
    expect(api.apply.mock.calls[0]![1].targets).toEqual([{ tenantId: 'sur', token: 'v1.s' }])
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ title: 'Centro quedó guardado', color: 'neutral' }))
    const description = toastAdd.mock.calls[toastAdd.mock.calls.length - 1]![0].description as string
    expect(description).toContain('Sur ya tenía esos mismos valores.')
    expect(description).toContain('Norte conserva su valor propio.')
    expect(description).not.toContain('Se aplicó en')
  })

  it('ALL_EXCEPT_OWN: a branch that kept its own value in one field says which in the toast', async () => {
    mode('ALL_EXCEPT_OWN')
    api.preview.mockImplementation(async () => {
      const p = preview()
      p.branches = p.branches.filter((branch) => branch.tenantId === 'norte')
      return p
    })
    api.apply.mockResolvedValue([{ tenantId: 'norte', status: 'APPLIED', applied: ['phone'], excluded: ['comments'], warnings: [] }])
    await flow.run(request({ changes: ['phone', 'comments'], after: { phone: { phoneCountryCode: '52', phone: '5581234400' }, comments: 'x' } }))
    expect(api.apply.mock.calls[0]![1].targets).toEqual([{ tenantId: 'norte', token: 'v1.n', excludeChanges: ['comments'] }])
    expect(toastAdd).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'También se aplicó en otras sucursales', description: 'Norte. Norte conserva su valor propio en Notas.' }),
    )
  })

  it('ALL applies everything without asking', async () => {
    mode('ALL')
    await flow.run(request())
    expect(api.apply.mock.calls[0]![1].targets).toEqual([{ tenantId: 'norte', token: 'v1.n' }, { tenantId: 'sur', token: 'v1.s' }])
    // A branch left out is a problem said by name; «Sin cambios» is never counted as applied.
    expect(toastAdd).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Centro quedó guardado', color: 'warning', description: 'Se aplicó en 1 de 3 sucursales. Poniente: Omitido. Sur ya tenía esos mismos valores.' }),
    )
  })

  it('a link state still loading waits for it; when it cannot be checked it saves here and says so', async () => {
    linked = Promise.resolve(null)
    expect(await flow.run(request())).toBe('saved')
    expect(calls).toEqual(['save'])
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ title: 'Se guardó solo en Centro: no se pudo revisar las sucursales vinculadas.' }))
  })

  it('a failed preview saves here only and says so', async () => {
    api.preview.mockRejectedValue(new Error('500'))
    expect(await flow.run(request())).toBe('saved')
    expect(calls).toEqual(['preference', 'save'])
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ title: 'No se pudo revisar las otras sucursales', description: 'Se guarda solo en Centro.' }))
  })

  it('only money keys: nothing to ask', async () => {
    expect(await flow.run(request({ changes: ['isTrusted', 'creditEnabled'] }))).toBe('saved')
    expect(calls).toEqual(['save'])
  })
})

describe('useCustomerLinkedApply — phone (§6.1)', () => {
  it('a phone hidden here is left out with a notice', async () => {
    api.preview.mockImplementation(async (_id: string, changes: string[]) => {
      calls.push(`preview:${changes.join(',')}`)
      const p = preview()
      p.source.redacted = ['phone']
      return p
    })
    const run = flow.run(request({ changes: ['phone', 'comments'] }))
    await flushPromises()
    expect(flow.state.notice).toBe('El teléfono no se aplica en otras sucursales: no tienes permiso para ver teléfonos aquí.')
    expect(flow.state.changes).toEqual(['comments'])
    await flow.confirm()
    await run
    expect(api.apply.mock.calls[0]![1].changes).toEqual(['comments'])
  })

  it('403 LINKED_PHONE_NOT_READABLE applies again without the phone', async () => {
    api.apply
      .mockRejectedValueOnce({ response: { status: 403, data: { code: 'LINKED_PHONE_NOT_READABLE' } } })
      .mockResolvedValueOnce([{ tenantId: 'norte', status: 'APPLIED', applied: ['comments'], excluded: [], warnings: [] }])
    const run = flow.run(request({ changes: ['phone', 'comments'] }))
    await flushPromises()
    flow.state.selected = ['norte']
    await flow.confirm()
    await run
    expect(api.apply.mock.calls[1]![1]).toEqual({ changes: ['comments'], targets: [{ tenantId: 'norte' }] })
    expect(flow.state.notice).toBe('El teléfono no se aplica en otras sucursales: no tienes permiso para ver teléfonos aquí.')
  })
})

describe('useCustomerLinkedApply — results', () => {
  it('«Reintentar» applies again to that branch only, without token', async () => {
    api.apply.mockResolvedValueOnce([{ tenantId: 'norte', status: 'FAILED' }, { tenantId: 'sur', status: 'UNCHANGED' }])
    const run = flow.run(request())
    await flushPromises()
    await flow.confirm()
    await run
    expect(flow.state.results[0]!.view.action).toBe('retry')
    api.apply.mockResolvedValueOnce([{ tenantId: 'norte', status: 'APPLIED', applied: ['comments'], excluded: [], warnings: [] }])
    await flow.retry('norte')
    expect(api.apply.mock.calls[1]![1]).toEqual({ changes: ['comments'], targets: [{ tenantId: 'norte' }] })
    expect(flow.state.results[0]!.view.badge).toBe('Aplicado')
  })

  it('«Revisar de nuevo» (CONFLICT) previews again and asks for that branch only', async () => {
    api.apply.mockResolvedValueOnce([{ tenantId: 'norte', status: 'SKIPPED', reason: 'CONFLICT', code: null, fields: null }, { tenantId: 'sur', status: 'UNCHANGED' }])
    const run = flow.run(request())
    await flushPromises()
    await flow.confirm()
    await run
    expect(flow.state.results[0]!.view.action).toBe('review')
    await flow.review('norte')
    await flushPromises()
    expect(flow.state.phase).toBe('ask')
    expect(flow.state.title).toBe('Revisar Norte')
    expect(flow.state.rows.map((row) => row.tenantId)).toEqual(['norte'])
    api.apply.mockResolvedValueOnce([{ tenantId: 'norte', status: 'APPLIED', applied: ['comments'], excluded: [], warnings: [] }])
    await flow.confirm()
    expect(api.apply.mock.calls[1]![1]).toEqual({ changes: ['comments'], targets: [{ tenantId: 'norte', token: 'v1.n' }] })
    expect(flow.state.phase).toBe('result')
    expect(flow.state.results.find((row) => row.tenantId === 'norte')!.view.badge).toBe('Aplicado')
  })

  it('an address added on a linked customer asks after saving («Ahora no» / «Agregar en…»)', async () => {
    const address = { street: 'Cerro 88', neighborhood: 'Campestre' }
    api.preview.mockResolvedValue({
      groupId: 'g1',
      source: { values: { 'addAddress:a1': address }, redacted: [] },
      branches: [{ tenantId: 'norte', name: 'Norte', access: 'EDIT', customerId: 'c-n', customerName: 'R', token: 'v1.n', skipReason: null, fields: { 'addAddress:a1': { kind: 'value', value: null, sameAsSource: false } } }],
    })
    api.apply.mockResolvedValue([{ tenantId: 'norte', status: 'APPLIED', applied: ['addAddress:a1'], excluded: [], warnings: [] }])
    const run = flow.run({ customerId: 'c1', changes: ['addAddress:a1'], title: '¿Agregar esta dirección también en…?', applyVerb: 'Agregar en' })
    await flushPromises()
    expect(flow.state.afterSave).toBe(true)
    expect(flow.state.title).toBe('¿Agregar esta dirección también en…?')
    expect(flow.state.changeRows[0]).toMatchObject({ label: 'Dirección de envío', before: '—' })
    expect(flow.state.rows[0]!.warnings).toEqual([])
    await flow.confirm()
    expect(await run).toBe('saved')
    expect(api.apply).toHaveBeenCalledWith('c1', { changes: ['addAddress:a1'], targets: [{ tenantId: 'norte', token: 'v1.n' }] })
  })
})

// ODD move-user-customer T4 (backend 2cd79164..d3087167): when THIS customer was moved, linked preview and
// apply answer 409 CUSTOMER_MOVED. The detail is read only, but if it is reached it is said in words.
describe('useCustomerLinkedApply — the source customer moved (409 CUSTOMER_MOVED)', () => {
  const moved = { isAxiosError: true, response: { status: 409, data: { statusCode: 409, error: 'CUSTOMER_MOVED', movedTo: { tenantId: 'n', name: 'Sucursal Norte', customerId: 'c-n' } } } }

  it('preview: says it moved and saves nothing here (no «No se pudo revisar…»)', async () => {
    api.preview.mockRejectedValue(moved)
    const req = request()
    const outcome = await flow.run(req)
    expect(outcome).toBe('failed')
    expect(req.save).not.toHaveBeenCalled()
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Este cliente se movió a Sucursal Norte',
      description: 'Ya no se edita aquí ni se aplica en otras sucursales. Trabaja con su ficha de allá.',
    }))
  })

  it('apply: the rows never say «Falló … Reintentar es seguro»', async () => {
    mode('ALL')
    api.apply.mockRejectedValue(moved)
    await flow.run(request({ save: undefined }))
    await flushPromises()
    expect(flow.state.results.every((row) => row.view.action !== 'retry')).toBe(true)
    expect(flow.state.notice).toBe('Este cliente se movió a Sucursal Norte: ya no se aplica en otras sucursales desde aquí.')
  })
})
