import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import CustomersView from '../CustomersView.vue'
import type { Customer } from '../../interfaces/customer.types'

// ODD restock-backorder S10 / backend L11: deleting a customer with a WAITING or RESERVED backorder.
const api = vi.hoisted(() => ({ remove: vi.fn(), archive: vi.fn(), restore: vi.fn() }))
const invalidate = vi.hoisted(() => vi.fn(async () => undefined))
vi.mock('../../api/customer.api', () => ({ customerApi: api }))
const grants = vi.hoisted(() => ({ denied: new Set<string>() }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    currentTenantId: 'tenant-test',
    userCan: (action: string, subject: string) => !grants.denied.has(`${action}:${subject}`),
  }),
}))
// customers-module T6: the filters are URL-synced (useFiltersUrlAdapter reads the route).
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useRoute: () => ({ path: '/pos/customers', query: {} }),
}))

vi.mock('@/core/shared/composables/useServerTable', () => ({
  useServerTable: () => ({
    pagination: ref({ pageIndex: 0 }),
    sorting: ref([]),
    response: ref(undefined),
    columnOrder: ref([]),
    columnSizing: ref({}),
    density: ref('comfortable'),
    resetLayout: vi.fn(),
    globalFilter: ref(''),
    rowSelection: ref({}),
    columnPinning: ref({}),
    columnVisibility: ref({}),
    data: ref([]),
    totalCount: ref(0),
    pageCount: ref(0),
    isLoading: ref(false),
    isFetching: ref(false),
    isError: ref(false),
    error: ref(null),
    refresh: vi.fn(),
    pageSizeOptions: [],
    showingFrom: ref(0),
    showingTo: ref(0),
  }),
}))
vi.mock('@tanstack/vue-query', () => ({
  useQueryClient: () => ({ invalidateQueries: invalidate, refetchQueries: async () => undefined, setQueryData: vi.fn() }),
  useQuery: () => ({ data: ref([]) }),
  useMutation: (options: {
    mutationFn: (variables: unknown) => Promise<unknown>
    onSuccess?: (data: unknown, variables: unknown) => Promise<void>
    onError?: (error: unknown, variables: unknown) => void
  }) => {
    const isPending = ref(false)
    const mutateAsync = async (variables: unknown) => {
      isPending.value = true
      try {
        const data = await options.mutationFn(variables)
        await options.onSuccess?.(data, variables)
        return data
      } catch (error) {
        options.onError?.(error, variables)
        throw error
      } finally {
        isPending.value = false
      }
    }
    return { isPending, mutateAsync, mutate: (variables: unknown) => void mutateAsync(variables).catch(() => undefined) }
  },
}))

// The view's `useToast` is auto-imported from Nuxt UI, so the runtime composable is what to mock.
const toast = vi.hoisted(() => ({ add: vi.fn() }))
vi.mock('@nuxt/ui/runtime/composables/useToast', () => ({ useToast: () => toast }))

const customer: Customer = {
  id: 'cust-1',
  fullName: 'Rosa Pérez',
  firstName: 'Rosa',
  lastName: 'Pérez',
  phoneCountryCode: null,
  phone: null,
  email: null,
  globalPriceListId: null,
  globalPriceListName: null,
  comments: null,
  createdAt: '',
  updatedAt: '',
}

const httpError = (status: number, data: Record<string, unknown>) =>
  Object.assign(new Error(`HTTP ${status}`), { response: { status, data } })

type ViewActions = { handleDelete: (customer: Customer) => Promise<void>; handleConfirm: () => void }

async function confirmDelete() {
  const wrapper = mount(CustomersView, { shallow: true })
  const view = wrapper.vm as unknown as ViewActions
  await view.handleDelete(customer)
  view.handleConfirm()
  await vi.waitFor(() => expect(api.remove).toHaveBeenCalledWith('cust-1'))
  await new Promise((done) => setTimeout(done, 0))
  return wrapper
}

describe('CustomersView — delete a customer with active backorders (S10)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    grants.denied.clear()
  })

  it('409 CUSTOMER_HAS_ACTIVE_BACKORDERS shows the clear message, not the generic error, and keeps the list', async () => {
    api.remove.mockRejectedValue(
      httpError(409, {
        statusCode: 409,
        error: 'CUSTOMER_HAS_ACTIVE_BACKORDERS',
        message: 'Customer has active backorders',
        timestamp: '2026-11-20T18:00:00.000Z',
      }),
    )
    const wrapper = await confirmDelete()

    expect(toast.add).toHaveBeenCalledTimes(1)
    const notice = toast.add.mock.calls[0]![0]
    expect(notice.description).toBe(
      'No se puede eliminar: este cliente tiene un pedido por reposición en espera o apartado. Cancélalo primero en Pedidos por reposición.',
    )
    expect(notice.title).not.toBe('Error al eliminar cliente')
    expect(notice.color).toBe('warning')
    // The customer stays: no success toast, no list refresh.
    expect(JSON.stringify(toast.add.mock.calls)).not.toContain('Cliente eliminado')
    expect(invalidate).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('any other error keeps the generic «Error al eliminar cliente» toast with the server message', async () => {
    api.remove.mockRejectedValue(httpError(500, { statusCode: 500, message: 'Boom' }))
    const wrapper = await confirmDelete()

    expect(toast.add).toHaveBeenCalledWith({ title: 'Error al eliminar cliente', description: 'Boom', color: 'error' })
    wrapper.unmount()
  })

  it('a 409 with another code is not mistaken for the backorder guard', async () => {
    api.remove.mockRejectedValue(httpError(409, { statusCode: 409, error: 'Conflict', message: 'Otro conflicto' }))
    const wrapper = await confirmDelete()

    expect(toast.add).toHaveBeenCalledWith({
      title: 'Error al eliminar cliente',
      description: 'Otro conflicto',
      color: 'error',
    })
    wrapper.unmount()
  })

  it('a successful delete is unchanged', async () => {
    api.remove.mockResolvedValue(undefined)
    const wrapper = await confirmDelete()

    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ title: 'Cliente eliminado', color: 'success' }))
    expect(invalidate).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })
})

// Audit CLIENTES-01 / D14: a customer who owes money cannot be deleted; without debt it still works.
describe('CustomersView — delete is blocked while the customer owes money (CLIENTES-01, D14)', () => {
  type DebtActions = {
    handleDelete: (customer: Customer & { metrics?: { openDebtCents: number } }) => void
    handleConfirm: () => void
    confirmState: { open: boolean; title: string; description: string; confirmLabel: string }
  }

  beforeEach(() => {
    vi.clearAllMocks()
    grants.denied.clear()
    api.remove.mockResolvedValue(undefined)
    api.archive.mockResolvedValue({ ...customer, archivedAt: '2026-12-05T18:00:00.000Z', archivedBy: 'u-1' })
  })

  it('with open debt it explains why, offers no «Eliminar» and never calls DELETE', async () => {
    const wrapper = mount(CustomersView, { shallow: true })
    const view = wrapper.vm as unknown as DebtActions
    view.handleDelete({ ...customer, metrics: { openDebtCents: 3_900 } })

    expect(view.confirmState.open).toBe(true)
    expect(view.confirmState.title).toBe('No se puede eliminar al cliente')
    expect(view.confirmState.description).toContain('Rosa Pérez')
    expect(view.confirmState.description).toContain('$39.00')
    expect(view.confirmState.confirmLabel).not.toBe('Eliminar')

    view.handleConfirm()
    await new Promise((done) => setTimeout(done, 0))
    expect(api.remove).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('without debt it asks with the consequences and deletes', async () => {
    const wrapper = mount(CustomersView, { shallow: true })
    const view = wrapper.vm as unknown as DebtActions
    view.handleDelete({ ...customer, metrics: { openDebtCents: 0 } })

    expect(view.confirmState.title).toBe('Eliminar cliente')
    expect(view.confirmState.confirmLabel).toBe('Eliminar')
    expect(view.confirmState.description).toContain('Público en general')
    view.handleConfirm()
    await vi.waitFor(() => expect(api.remove).toHaveBeenCalledWith('cust-1'))
    wrapper.unmount()
  })
})

// Audit handoff 49 §1 (D14): «Archivar» instead of deleting while the customer owes money, the server
// 409 CUSTOMER_HAS_OPEN_DEBT, and «Archivar» / «Restaurar» in the row menu.
describe('CustomersView — «Archivar» (D14, handoff 49)', () => {
  type Row = Customer & { metrics?: { openDebtCents: number }; archivedAt?: string | null }
  type ArchiveActions = {
    handleDelete: (customer: Row) => void
    handleConfirm: () => void
    actionsFor: (customer: Row) => Array<{ key: string; label: string }>
    handleRowAction: (key: string, customer: Row) => void
    confirmState: { open: boolean; title: string; description: string; confirmLabel: string; cancelLabel: string }
  }
  const archived = { ...customer, archivedAt: '2026-12-05T18:00:00.000Z', archivedBy: 'u-1' }

  beforeEach(() => {
    vi.clearAllMocks()
    grants.denied.clear()
    api.remove.mockResolvedValue(undefined)
    api.archive.mockResolvedValue(archived)
    api.restore.mockResolvedValue({ ...customer, archivedAt: null, archivedBy: null })
  })

  it('the debt refusal offers «Archivar», explains it, and archives instead of deleting', async () => {
    const wrapper = mount(CustomersView, { shallow: true })
    const view = wrapper.vm as unknown as ArchiveActions
    view.handleDelete({ ...customer, metrics: { openDebtCents: 3_900 } })

    expect(view.confirmState.confirmLabel).toBe('Archivar')
    expect(view.confirmState.description).toContain('archivarlo')
    view.handleConfirm()
    await vi.waitFor(() => expect(api.archive).toHaveBeenCalledWith('cust-1'))
    await new Promise((done) => setTimeout(done, 0))
    expect(api.remove).not.toHaveBeenCalled()
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ title: 'Cliente archivado', color: 'success' }))
    expect(invalidate).toHaveBeenCalled()
    wrapper.unmount()
  })

  it('without update:Customer the refusal keeps «Ver cliente» (no «Archivar»)', () => {
    grants.denied.add('update:Customer')
    const wrapper = mount(CustomersView, { shallow: true })
    const view = wrapper.vm as unknown as ArchiveActions
    view.handleDelete({ ...customer, metrics: { openDebtCents: 3_900 } })
    expect(view.confirmState.confirmLabel).toBe('Ver cliente')
    expect(view.confirmState.description).not.toContain('archivarlo')
    wrapper.unmount()
  })

  it('a server 409 CUSTOMER_HAS_OPEN_DEBT (debt unknown here) shows the same refusal, not an error toast', async () => {
    api.remove.mockRejectedValue(
      httpError(409, {
        statusCode: 409,
        error: 'CUSTOMER_HAS_OPEN_DEBT',
        message: 'El cliente tiene deuda pendiente; no se puede eliminar. Archívalo en su lugar.',
        timestamp: '2026-12-05T18:00:00.000Z',
      }),
    )
    const wrapper = mount(CustomersView, { shallow: true })
    const view = wrapper.vm as unknown as ArchiveActions
    view.handleDelete(customer)
    view.handleConfirm()
    await vi.waitFor(() => expect(api.remove).toHaveBeenCalledWith('cust-1'))
    await vi.waitFor(() => expect(view.confirmState.open).toBe(true))

    expect(view.confirmState.title).toBe('No se puede eliminar al cliente')
    expect(view.confirmState.description).toContain('Rosa Pérez tiene deuda pendiente')
    expect(view.confirmState.confirmLabel).toBe('Archivar')
    expect(toast.add).not.toHaveBeenCalled()
    expect(invalidate).not.toHaveBeenCalled()

    view.handleConfirm()
    await vi.waitFor(() => expect(api.archive).toHaveBeenCalledWith('cust-1'))
    wrapper.unmount()
  })

  it('the row menu offers «Archivar» on an active customer and «Restaurar» on an archived one', async () => {
    const wrapper = mount(CustomersView, { shallow: true })
    const view = wrapper.vm as unknown as ArchiveActions
    expect(view.actionsFor({ ...customer, archivedAt: null }).map((a) => a.key)).toContain('archive')
    expect(view.actionsFor({ ...customer, archivedAt: null }).map((a) => a.key)).not.toContain('restore')
    expect(view.actionsFor(archived).map((a) => a.key)).toContain('restore')
    expect(view.actionsFor(archived).map((a) => a.key)).not.toContain('archive')

    view.handleRowAction('archive', { ...customer, archivedAt: null })
    await vi.waitFor(() => expect(api.archive).toHaveBeenCalledWith('cust-1'))
    view.handleRowAction('restore', archived)
    await vi.waitFor(() => expect(api.restore).toHaveBeenCalledWith('cust-1'))
    await new Promise((done) => setTimeout(done, 0))
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ title: 'Cliente restaurado', color: 'success' }))
    wrapper.unmount()
  })

  it('without update:Customer the menu has neither', () => {
    grants.denied.add('update:Customer')
    const wrapper = mount(CustomersView, { shallow: true })
    const view = wrapper.vm as unknown as ArchiveActions
    const keys = view.actionsFor(customer).map((a) => a.key)
    expect(keys).not.toContain('archive')
    expect(keys).not.toContain('restore')
    wrapper.unmount()
  })

  it('a failed archive says so in Spanish', async () => {
    api.archive.mockRejectedValue(httpError(403, { statusCode: 403, message: 'Forbidden resource' }))
    const wrapper = mount(CustomersView, { shallow: true })
    const view = wrapper.vm as unknown as ArchiveActions
    view.handleRowAction('archive', customer)
    await vi.waitFor(() =>
      expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ title: 'No se pudo archivar al cliente', color: 'error' })),
    )
    wrapper.unmount()
  })
})
