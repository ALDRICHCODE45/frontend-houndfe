import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { reactive } from 'vue'
import AssignCustomerSlideover from '../AssignCustomerSlideover.vue'
import { DraftCustomerAssignmentError } from '../../composables/useDraftCustomerAssignment'
import type { Customer, CustomerAddress, CustomerDetail } from '@/features/POS/customers/interfaces/customer.types'
import { customerApi } from '@/features/POS/customers/api/customer.api'
import type { PaginatedResponse, ServerTableParams } from '@/core/shared/types/table.types'
import { customerQueryKeys } from '@/core/shared/constants/query-keys'

const assignCustomerMock = vi.fn()
const setShippingAddressMock = vi.fn()
const authStoreMock = reactive({
  userCan: vi.fn((_action: string, _subject: string) => true),
})

const customerApiMock = vi.mocked(customerApi)

vi.mock('@/features/POS/customers/api/customer.api', () => ({
  customerApi: {
    getPaginated: vi.fn(),
    getById: vi.fn(),
    create: vi.fn(),
    createAddress: vi.fn(),
  },
}))

vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => authStoreMock,
}))

vi.mock('@/features/auth/composables/useSafeTenantId', () => ({
  useSafeTenantId: () => ({ value: 'tenant-1' }),
}))

vi.mock('@/features/POS/sales/composables/useDraftCustomerAssignment', () => ({
  DraftCustomerAssignmentError: class DraftCustomerAssignmentError extends Error {
    constructor(public readonly code: string) {
      super(code)
    }
  },
  useDraftCustomerAssignment: () => ({
    assignCustomer: assignCustomerMock,
    setShippingAddress: setShippingAddressMock,
    isPending: { value: false },
    lastError: { value: null },
  }),
}))

const toastAddMock = vi.hoisted(() => vi.fn())
vi.stubGlobal('useToast', () => ({
  add: toastAddMock,
}))
// `useToast` is auto-imported from Nuxt UI at build time, so the global stub alone does not reach it.
vi.mock('@nuxt/ui/runtime/composables/useToast', () => ({ useToast: () => ({ add: toastAddMock }) }))

function makeAddress(id: string): CustomerAddress {
  return {
    id,
    customerId: 'customer-1',
    street: 'Main St',
    exteriorNumber: '10',
    interiorNumber: null,
    zipCode: '64000',
    neighborhood: 'Centro',
    municipality: 'Monterrey',
    city: 'Monterrey',
    state: 'Nuevo León',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }
}

function makeCustomer(overrides: Partial<Customer> = {}): Customer {
  return {
    id: 'customer-1',
    firstName: 'Ada',
    lastName: 'Lovelace',
    fullName: 'Ada Lovelace',
    phoneCountryCode: '+52',
    phone: '5512345678',
    email: 'ada@example.com',
    globalPriceListId: null,
    globalPriceListName: null,
    comments: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function makeCustomerDetail(customer: Customer, addresses: CustomerAddress[]): CustomerDetail {
  return {
    ...customer,
    businessName: null,
    fiscalZipCode: null,
    rfc: null,
    fiscalRegime: null,
    billingStreet: null,
    billingExteriorNumber: null,
    billingInteriorNumber: null,
    billingZipCode: null,
    billingNeighborhood: null,
    billingMunicipality: null,
    billingCity: null,
    billingState: null,
    addresses,
  }
}

function makePaginatedResponse(customers: Customer[]): PaginatedResponse<Customer> {
  return {
    data: customers,
    pagination: {
      pageIndex: 0,
      pageSize: 10,
      totalCount: customers.length,
      pageCount: 1,
    },
  }
}

function mountSlideover(saleId: string | null = 'sale-1') {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  })

  const invalidateQueries = vi.spyOn(queryClient, 'invalidateQueries')

  const wrapper = mount(AssignCustomerSlideover, {
    props: saleId ? { open: true, saleId } : { open: true },
    global: {
      plugins: [[VueQueryPlugin, { queryClient }]],
      stubs: {
        USlideover: {
          props: ['open'],
          template: '<div v-if="open"><slot name="content" /></div>',
        },
        UButton: {
          props: ['label'],
          emits: ['click'],
          template: '<button @click="$emit(\'click\')"><slot />{{ label }}</button>',
        },
        UInput: {
          props: ['modelValue'],
          emits: ['update:modelValue'],
          template: '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
        },
        USkeleton: { template: '<div data-testid="skeleton" />' },
        CustomerUpsertSlideover: {
          name: 'CustomerUpsertSlideover',
          emits: ['create', 'update:open'],
          template: `<button data-testid="nested-customer-slideover" @click="$emit('create', { firstName: 'Nuevo' })" />`,
        },
        AddressModal: {
          name: 'AddressModal',
          props: ['open'],
          template: '<div v-if="open" data-testid="address-modal" />',
        },
      },
    },
  })

  return { wrapper, queryClient, invalidateQueries }
}


/**
 * ODD move-user-customer T4 (doc 80 §4.4; S11 «El cliente movido aparece en la búsqueda del POS»): a
 * customer archived by a move shows «Se movió a Norte» and cannot be assigned (sale or quotation);
 * every other row is picked exactly as before.
 */
const moved = makeCustomer({ id: 'moved-1', fullName: 'Mariana Prueba', movedToBranch: { tenantId: 'n', name: 'Sucursal Norte', customerId: 'c-n' } })
const active = makeCustomer({ id: 'customer-1' })

beforeEach(() => {
  authStoreMock.userCan.mockReturnValue(true)
  assignCustomerMock.mockReset()
  toastAddMock.mockReset()
  customerApiMock.getPaginated.mockReset().mockResolvedValue(makePaginatedResponse([moved, active]))
  customerApiMock.getById.mockReset().mockResolvedValue(makeCustomerDetail(active, []))
})
afterEach(() => {
  vi.clearAllMocks()
  document.body.innerHTML = ''
})
const row = (id: string) => document.querySelector<HTMLElement>(`[data-testid="customer-row-${id}"]`)!

describe('AssignCustomerSlideover — moved customers', () => {
  it('shows where it went and that it cannot be sold here', async () => {
    const { wrapper } = mountSlideover()
    await flushPromises()
    void wrapper
    expect(row('moved-1').textContent).toContain('Se movió a Sucursal Norte: ya no se le puede vender aquí.')
    expect(row('moved-1').getAttribute('aria-disabled')).toBe('true')
  })

  it('a click or a key on it assigns nothing (sale draft)', async () => {
    mountSlideover()
    await flushPromises()
    row('moved-1').click()
    row('moved-1').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    await flushPromises()
    expect(assignCustomerMock).not.toHaveBeenCalled()
  })

  it('a click on it emits nothing (quotation picker)', async () => {
    const { wrapper } = mountSlideover(null)
    await flushPromises()
    row('moved-1').click()
    await flushPromises()
    expect(wrapper.emitted('customer-selected')).toBeUndefined()
  })

  it('the other rows are assigned as before', async () => {
    assignCustomerMock.mockResolvedValue({})
    mountSlideover()
    await flushPromises()
    expect(row('customer-1').getAttribute('aria-disabled')).toBeNull()
    row('customer-1').click()
    await flushPromises()
    expect(assignCustomerMock).toHaveBeenCalledWith({ customerId: 'customer-1' })
  })
})
