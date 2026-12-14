/**
 * linked-customers T4 (L8 M2; handoff 76 §5.2, §6): the editor sends the duplicate-check answers
 * only after a successful save (never after a failed one), and a linked customer's edit goes
 * through «¿Aplicar también en…?» (`linkedApply`) with its §6.1 keys; an address added to a linked
 * customer asks after it is saved. Without `linkedApply` (single-branch user) it saves as before.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { useCustomerEditor } from '../useCustomerEditor'
import { customerApi } from '../../api/customer.api'
import type { CustomerDetail } from '../../interfaces/customer.types'
import type { CustomerLinkedSaveRunner } from '../useCustomerLinkedApply'
import type { LinkedDecisionDraft } from '../../interfaces/customer-links.types'

vi.mock('@nuxt/ui/runtime/composables/useToast', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useToast: () => ({ add: vi.fn() }),
}))
vi.mock('../../api/customer.api', () => ({
  customerApi: { getById: vi.fn(), update: vi.fn(), createAddress: vi.fn(), updateAddress: vi.fn(), removeAddress: vi.fn() },
}))
// L10 L4: every customer-links route is a spy, so «no cross-branch request» is asserted, not assumed.
const linksApi = vi.hoisted(() => ({ getLinked: vi.fn(), preview: vi.fn(), apply: vi.fn(), getPreference: vi.fn(), setPreference: vi.fn(), duplicateCheck: vi.fn(), decide: vi.fn() }))
vi.mock('../../api/customer-links.api', async (importOriginal) => ({ ...(await importOriginal<object>()), customerLinksApi: linksApi }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ currentTenantId: 'centro', userCan: () => true }),
}))

const customer = {
  id: 'c1', firstName: 'Roberto', lastName: 'Pérez', fullName: 'Roberto Pérez', phoneCountryCode: '52', phone: '5512345678',
  email: 'r@mail.mx', comments: null, globalPriceListId: null, globalPriceListName: null, addresses: [],
  createdAt: '', updatedAt: '',
} as unknown as CustomerDetail

const draft = { match: { tenantId: 'n' }, answer: 'LATER' } as unknown as LinkedDecisionDraft

let wrapper: VueWrapper | undefined
let editor: ReturnType<typeof useCustomerEditor>
const onLinkedSaved = vi.fn()

function setup(linkedApply?: CustomerLinkedSaveRunner) {
  wrapper = mount(
    defineComponent({
      setup() {
        editor = useCustomerEditor({ onLinkedSaved, ...(linkedApply ? { linkedApply } : {}) })
        return () => null
      },
    }),
    { global: { plugins: [[VueQueryPlugin, { queryClient: new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }) }]] } },
  )
}

beforeEach(() => {
  onLinkedSaved.mockReset()
  vi.mocked(customerApi.getById).mockReset().mockResolvedValue(customer)
  vi.mocked(customerApi.update).mockReset().mockResolvedValue(customer)
  vi.mocked(customerApi.createAddress).mockReset()
})
afterEach(() => wrapper?.unmount())

describe('useCustomerEditor — answers after save (L8 M2)', () => {
  it('sends the answers once the edit saved', async () => {
    setup()
    await editor.openEdit('c1')
    editor.submitEdit({ firstName: 'Roberto', phone: '5581234400' }, [draft])
    await flushPromises()
    expect(customerApi.update).toHaveBeenCalledWith('c1', { firstName: 'Roberto', phone: '5581234400' })
    expect(onLinkedSaved).toHaveBeenCalledWith('c1', [draft], { firstName: 'Roberto', phone: '5581234400' })
  })

  it('never sends them after a failed save', async () => {
    vi.mocked(customerApi.update).mockRejectedValue({ response: { status: 500 } })
    setup()
    await editor.openEdit('c1')
    editor.submitEdit({ firstName: 'Roberto' }, [draft])
    await flushPromises()
    expect(onLinkedSaved).not.toHaveBeenCalled()
    expect(editor.isEditOpen.value).toBe(true)
  })
})

describe('useCustomerEditor — «¿Aplicar también en…?» (§6)', () => {
  it('runs the save through the linked flow with the §6.1 keys and the new values', async () => {
    const run = vi.fn(async (request: Parameters<CustomerLinkedSaveRunner['run']>[0]) => ((await request.save!()) ? 'saved' : 'failed'))
    setup({ run } as CustomerLinkedSaveRunner)
    await editor.openEdit('c1')
    editor.submitEdit({ firstName: 'Roberto', lastName: 'Pérez', phoneCountryCode: '+52', phone: '5581234400', email: 'r@mail.mx', isTrusted: true })
    await flushPromises()
    expect(run).toHaveBeenCalledTimes(1)
    const request = run.mock.calls[0]![0]
    expect(request.customerId).toBe('c1')
    expect(request.changes).toEqual(['phone'])
    expect(request.after).toEqual({ phone: { phoneCountryCode: '52', phone: '5581234400' } })
    expect(customerApi.update).toHaveBeenCalledTimes(1)
    expect(editor.isEditOpen.value).toBe(false)
  })

  it('a cancelled ask saves nothing and keeps the editor open', async () => {
    setup({ run: vi.fn(async () => 'cancelled' as const) })
    await editor.openEdit('c1')
    editor.submitEdit({ firstName: 'Roberto', comments: 'Nueva nota' })
    await flushPromises()
    expect(customerApi.update).not.toHaveBeenCalled()
    expect(editor.isEditOpen.value).toBe(true)
  })

  it('an address added to a linked customer asks after it is saved, never before or after a failure', async () => {
    const run = vi.fn(async () => 'saved' as const)
    setup({ run })
    await editor.openEdit('c1')
    vi.mocked(customerApi.createAddress).mockRejectedValueOnce({ response: { status: 500 } })
    await editor.createAddress('c1', { street: 'Cerro 88' } as never)
    expect(run).not.toHaveBeenCalled()
    vi.mocked(customerApi.createAddress).mockResolvedValueOnce({ id: 'a1', customerId: 'c1', street: 'Cerro 88' } as never)
    await editor.createAddress('c1', { street: 'Cerro 88' } as never)
    await flushPromises()
    expect(run).toHaveBeenCalledWith({
      customerId: 'c1',
      changes: ['addAddress:a1'],
      title: '¿Agregar esta dirección también en otras sucursales?',
      applyVerb: 'Agregar en',
    })
  })
})

// L10 L4 (T3b part A): without `linkedApply` (single-branch user, or a screen that does not provide
// it) adding an address saves as on main and makes no customer-links call.
describe('useCustomerEditor — address add without linkedApply (L10 L4)', () => {
  it('creates the address and calls no customer-links route', async () => {
    setup()
    await editor.openEdit('c1')
    vi.mocked(customerApi.createAddress).mockResolvedValueOnce({ id: 'a1', customerId: 'c1', street: 'Cerro 88' } as never)
    await editor.createAddress('c1', { street: 'Cerro 88' } as never)
    await flushPromises()
    expect(customerApi.createAddress).toHaveBeenCalledTimes(1)
    for (const fn of Object.values(linksApi)) expect(fn).not.toHaveBeenCalled()
  })
})
