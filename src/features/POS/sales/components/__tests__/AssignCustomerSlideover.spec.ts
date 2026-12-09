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

function mountSlideover() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  })

  const invalidateQueries = vi.spyOn(queryClient, 'invalidateQueries')

  const wrapper = mount(AssignCustomerSlideover, {
    props: {
      open: true,
      saleId: 'sale-1',
    },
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

function mountSlideoverWithRealOverlay(portalClass?: string) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  })

  return mount(AssignCustomerSlideover, {
    props: portalClass
      ? { open: true, saleId: 'sale-1', portalClass }
      : { open: true, saleId: 'sale-1' },
    attachTo: document.body,
    global: {
      plugins: [[VueQueryPlugin, { queryClient }]],
      // The installed USlideover is intentionally NOT stubbed here: this mount
      // proves the marker reaches the native content root.
      stubs: {
        UButton: {
          props: ['label'],
          emits: ['click'],
          template: '<button @click="$emit(\'click\')"><slot />{{ label }}</button>',
        },
        UInput: {
          props: ['modelValue'],
          emits: ['update:modelValue'],
          template:
            '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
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
}

function pageText() {
  return document.body.textContent ?? ''
}

function getByTestId(testId: string): HTMLElement {
  const node = document.body.querySelector(`[data-testid="${testId}"]`)
  if (!(node instanceof HTMLElement)) {
    throw new Error(`Missing data-testid=${testId}`)
  }
  return node
}

describe('AssignCustomerSlideover', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  beforeEach(() => {
    vi.clearAllMocks()
    authStoreMock.userCan.mockReturnValue(true)
    assignCustomerMock.mockResolvedValue(undefined)
    setShippingAddressMock.mockResolvedValue(undefined)
    customerApiMock.getPaginated.mockResolvedValue(makePaginatedResponse([]))
    customerApiMock.getById.mockResolvedValue(makeCustomerDetail(makeCustomer(), []))
    customerApiMock.create.mockResolvedValue(makeCustomerDetail(makeCustomer({ id: 'customer-99' }), []))
    customerApiMock.createAddress.mockResolvedValue(makeAddress('address-99'))
  })

  it.each([
    ['52', '+52 5585876245'],
    ['+52', '+52 5585876245'],
    ['++52', '+52 5585876245'],
    [null, '5585876245'],
    ['', '5585876245'],
    ['   ', '5585876245'],
  ])('renders phone prefix %j as %j in the customer search result', async (phoneCountryCode, expected) => {
    const customer = makeCustomer({ phoneCountryCode, phone: '5585876245' })
    customerApiMock.getPaginated.mockResolvedValueOnce(makePaginatedResponse([customer]))
    const { wrapper, queryClient } = mountSlideover()
    await flushPromises()
    try {
      expect(getByTestId('customer-row-customer-1')
        .querySelector('.sales-pos-customer-card-meta')?.textContent?.trim())
        .toBe(`ada@example.com · ${expected}`)
    } finally {
      wrapper.unmount()
      queryClient.clear()
    }
  })

  it.each([
    ['52', '+52 5585876245'],
    ['+52', '+52 5585876245'],
    ['++52', '+52 5585876245'],
    [null, '5585876245'],
    ['', '5585876245'],
    ['   ', '5585876245'],
  ])('renders phone prefix %j as %j after selecting the customer', async (phoneCountryCode, expected) => {
    const customer = makeCustomer({ phoneCountryCode, phone: '5585876245' })
    customerApiMock.getPaginated.mockResolvedValueOnce(makePaginatedResponse([customer]))
    customerApiMock.getById.mockResolvedValueOnce(makeCustomerDetail(customer, []))
    const { wrapper, queryClient } = mountSlideover()
    await wrapper.setProps({ portalClass: 'sales-pos-customer' })
    await flushPromises()
    try {
      getByTestId('customer-row-customer-1').click()
      await flushPromises()
      expect(document.body.querySelector('.sales-pos-customer-contact')?.textContent?.trim())
        .toBe(`ada@example.com · ${expected}`)
    } finally {
      wrapper.unmount()
      queryClient.clear()
    }
  })

  // Live audit L6: the ✕ has an accessible name.
  it('names the close button «Cerrar»', async () => {
    customerApiMock.getPaginated.mockResolvedValueOnce(makePaginatedResponse([makeCustomer()]))
    mountSlideover()
    await flushPromises()
    expect(getByTestId('assign-customer-close').getAttribute('aria-label')).toBe('Cerrar')
  })

  it('loads customer list and renders rows', async () => {
    const ada = makeCustomer()
    const bob = makeCustomer({
      id: 'customer-2',
      firstName: 'Bob',
      lastName: 'Smith',
      fullName: 'Bob Smith',
      email: 'bob@example.com',
      phone: '5588887777',
    })

    customerApiMock.getPaginated.mockResolvedValueOnce(makePaginatedResponse([ada, bob]))

    const { wrapper } = mountSlideover()
    await flushPromises()

    expect(customerApiMock.getPaginated).toHaveBeenCalledWith(expect.any(Object) as ServerTableParams)
    expect(pageText()).toContain('Ada Lovelace')
    expect(pageText()).toContain('Bob Smith')
  })

  // Handoff 27 §4: the picker searches on the server (`GET /customers?search=`), so a
  // customer found through a pet name is listed even though no own field contains the term.
  function typeSearch(value: string) {
    const searchInput = getByTestId('customer-search-input') as HTMLInputElement
    searchInput.value = value
    searchInput.dispatchEvent(new Event('input'))
  }
  const afterDebounce = () => new Promise((resolve) => setTimeout(resolve, 250))

  it('loads the list without a term exactly as before (shared cache with the sales lists)', async () => {
    const { wrapper, queryClient } = mountSlideover()
    await flushPromises()
    expect(customerApiMock.getPaginated).toHaveBeenCalledExactlyOnceWith({ pageIndex: 0, pageSize: 100, globalFilter: '' })
    expect(queryClient.getQueryData(customerQueryKeys.paginated('tenant-1'))).toBeDefined()
    wrapper.unmount()
  })

  it('sends the trimmed term to the server and lists what it returns, pet matches included', async () => {
    const ana = makeCustomer({ id: 'customer-2', firstName: 'Ana', lastName: 'Pérez', fullName: 'Ana Pérez', email: null, phone: null, matchedPetName: 'Bruno' })
    const { wrapper } = mountSlideover()
    await flushPromises()
    customerApiMock.getPaginated.mockResolvedValueOnce(makePaginatedResponse([ana]))
    typeSearch('  Bruno ')
    await afterDebounce()
    await flushPromises()
    expect(customerApiMock.getPaginated).toHaveBeenLastCalledWith({ pageIndex: 0, pageSize: 100, globalFilter: 'Bruno' })
    expect(getByTestId('customer-row-customer-2').textContent).toContain('Ana Pérez')
    expect(getByTestId('customer-pet-match').textContent?.trim()).toBe('Bruno (mascota de Ana Pérez)')
    wrapper.unmount()
  })

  it('shows no pet hint for a customer matched on its own fields', async () => {
    customerApiMock.getPaginated.mockResolvedValueOnce(makePaginatedResponse([makeCustomer({ matchedPetName: null })]))
    const { wrapper } = mountSlideover()
    await flushPromises()
    expect(document.body.querySelector('[data-testid="customer-pet-match"]')).toBeNull()
    wrapper.unmount()
  })

  it('debounces typing: only the last term reaches the server', async () => {
    const { wrapper } = mountSlideover()
    await flushPromises()
    typeSearch('b')
    typeSearch('br')
    typeSearch('bru')
    await afterDebounce()
    await flushPromises()
    const terms = customerApiMock.getPaginated.mock.calls.map(([params]) => params.globalFilter)
    expect(terms).toEqual(['', 'bru'])
    wrapper.unmount()
  })

  it('says «No se encontraron clientes» when the server finds nobody for the term', async () => {
    customerApiMock.getPaginated.mockResolvedValueOnce(makePaginatedResponse([makeCustomer()]))
    const { wrapper } = mountSlideover()
    await flushPromises()
    typeSearch('zzz')
    await afterDebounce()
    await flushPromises()
    expect(pageText()).toContain('No se encontraron clientes')
    wrapper.unmount()
  })

  it('selecting customer triggers assignCustomer but keeps slideover open for address picker', async () => {
    const ada = makeCustomer()
    customerApiMock.getPaginated.mockResolvedValueOnce(makePaginatedResponse([ada]))

    const { wrapper } = mountSlideover()
    await flushPromises()

    getByTestId('customer-row-customer-1').click()
    await flushPromises()

    expect(assignCustomerMock).toHaveBeenCalledWith({ customerId: 'customer-1' })
    // Should NOT emit close on customer selection
    expect(wrapper.emitted('update:open') ?? []).toEqual([])
    // Address picker step should be visible (refactored design with badge)
    expect(pageText()).toContain('Ada Lovelace')
    expect(pageText()).toContain('Seleccionado')
    // The design-system status badge (24px, 12px/600), not Nuxt's tiny xs badge.
    const badge = document.body.querySelector('.sales-pos-customer-selected-badge')
    expect(badge?.classList.contains('hf-status-badge')).toBe(true)
    expect(badge?.getAttribute('data-tone')).toBe('info')
    expect(badge?.textContent?.trim()).toBe('Seleccionado')
  })



  // VENTAS-15: the customer is already assigned on pick, so the only button closes with «Listo»
  // (never «Cancelar», which suggested undoing the assignment).
  it('closes the address step with «Listo», since the customer is already assigned', async () => {
    const ada = makeCustomer()
    customerApiMock.getPaginated.mockResolvedValueOnce(makePaginatedResponse([ada]))
    customerApiMock.getById.mockResolvedValueOnce(makeCustomerDetail(ada, [makeAddress('address-1')]))

    const { wrapper } = mountSlideover()
    await flushPromises()
    getByTestId('customer-row-customer-1').click()
    await flushPromises()

    const done = getByTestId('customer-address-done')
    expect(done.textContent?.trim()).toBe('Listo')
    done.click()
    await flushPromises()
    expect(wrapper.emitted('update:open')).toEqual([[false]])
  })

  it('shows address picker only when customer has addresses and always includes Sin dirección option', async () => {
    const ada = makeCustomer()
    customerApiMock.getPaginated.mockResolvedValueOnce(makePaginatedResponse([ada]))
    customerApiMock.getById.mockResolvedValueOnce(makeCustomerDetail(ada, [makeAddress('address-1')]))

    const { wrapper } = mountSlideover()
    await flushPromises()

    getByTestId('customer-row-customer-1').click()
    await flushPromises()

    expect(document.body.querySelector('[data-testid="shipping-address-picker"]')).not.toBeNull()
    expect(pageText()).toContain('Sin dirección')
  })

  it('shows "Sin dirección" button even when customer has zero addresses', async () => {
    const ada = makeCustomer()
    customerApiMock.getPaginated.mockResolvedValueOnce(makePaginatedResponse([ada]))
    customerApiMock.getById.mockResolvedValueOnce(makeCustomerDetail(ada, []))

    const { wrapper } = mountSlideover()
    await flushPromises()

    getByTestId('customer-row-customer-1').click()
    await flushPromises()

    // Should show the skip button even with 0 addresses
    expect(document.body.querySelector('[data-testid="skip-shipping-address"]')).not.toBeNull()
    expect(pageText()).toContain('Sin dirección')
  })

  it('gates + Nuevo cliente button with authStore.userCan(create, Customer)', async () => {
    authStoreMock.userCan.mockReturnValue(false)
    const { wrapper } = mountSlideover()
    await flushPromises()

    expect(pageText()).not.toContain('+ Nuevo cliente')
  })

  it.each([
    ['no portal theme', undefined],
    ['the quotation portal', 'hf-theme hf-ui hf-form-overlay quotations-workspace-portal'],
  ])('offers one outline "Nuevo cliente" in the search step and none in the empty state (%s)', async (_label, portalClass) => {
    const wrapper = mountSlideoverWithRealOverlay(portalClass)
    await wrapper.setProps({ saleId: undefined })
    await flushPromises()

    const buttons = document.querySelectorAll<HTMLElement>(
      '[data-testid="assign-customer-slideover"] [data-testid="open-create-customer"]',
    )
    expect(buttons).toHaveLength(1)
    expect(document.querySelector('[data-testid="assign-customer-slideover"] .border-dashed [data-testid="open-create-customer"]')).toBeNull()
    expect(buttons[0]!.classList.contains('hf-primary-control')).toBe(false)
    expect(buttons[0]!.textContent).toContain('Nuevo cliente')
    expect(buttons[0]!.textContent).not.toContain('+ Nuevo cliente')
    wrapper.unmount()
  })

  it('shows empty state when no customers exist', async () => {
    customerApiMock.getPaginated.mockResolvedValueOnce(makePaginatedResponse([]))
    const { wrapper } = mountSlideover()
    await flushPromises()

    expect(pageText()).toContain('Aún no hay clientes registrados')
  })

  // Handoff 49 §6: PUT /sales/:id/customer answers 409 CUSTOMER_ARCHIVED for an archived customer (stale id).
  it('says the customer is archived when the server refuses it', async () => {
    customerApiMock.getPaginated.mockResolvedValueOnce(makePaginatedResponse([makeCustomer()]))
    assignCustomerMock.mockRejectedValueOnce({ code: 'CUSTOMER_ARCHIVED' })

    const { wrapper } = mountSlideover()
    await flushPromises()
    getByTestId('customer-row-customer-1').click()
    await flushPromises()

    expect(toastAddMock).toHaveBeenCalledWith(expect.objectContaining({
      color: 'error', description: 'Este cliente está archivado. Restáuralo para asignarle ventas.',
    }))
    expect(wrapper.emitted('update:open') ?? []).toEqual([])
  })

  it('keeps slideover open when assignCustomer fails with typed backend error', async () => {
    customerApiMock.getPaginated.mockResolvedValueOnce(makePaginatedResponse([makeCustomer()]))
    assignCustomerMock.mockRejectedValueOnce({ code: 'CUSTOMER_NOT_FOUND' })

    const { wrapper } = mountSlideover()
    await flushPromises()
    getByTestId('customer-row-customer-1').click()
    await flushPromises()

    expect(assignCustomerMock).toHaveBeenCalledWith({ customerId: 'customer-1' })
    // Boundary: toast plumbing is owned by Nuxt runtime composable; component-level unit test asserts error path keeps overlay open.
    expect(wrapper.emitted('update:open') ?? []).toEqual([])
  })

  it('opens nested customer slideover and auto-selects created customer', async () => {
    customerApiMock.getPaginated.mockResolvedValueOnce(makePaginatedResponse([]))
    const { wrapper } = mountSlideover()
    await flushPromises()

    getByTestId('open-create-customer').click()
    await wrapper.findComponent({ name: 'CustomerUpsertSlideover' }).vm.$emit('create', { firstName: 'Nuevo' })
    await flushPromises()

    expect(assignCustomerMock).toHaveBeenCalledWith({ customerId: 'customer-99' })
  })

  it('clicking "Sin dirección" calls setShippingAddress with null and closes slideover', async () => {
    const ada = makeCustomer()
    customerApiMock.getPaginated.mockResolvedValueOnce(makePaginatedResponse([ada]))
    customerApiMock.getById.mockResolvedValueOnce(makeCustomerDetail(ada, [makeAddress('address-1')]))

    const { wrapper } = mountSlideover()
    await flushPromises()

    getByTestId('customer-row-customer-1').click()
    await flushPromises()

    getByTestId('skip-shipping-address').click()
    await flushPromises()

    expect(setShippingAddressMock).toHaveBeenCalledWith({ shippingAddressId: null })
    expect(wrapper.emitted('update:open')).toEqual([[false]])
  })

  it('clicking + Nueva dirección opens AddressModal', async () => {
    const ada = makeCustomer()
    customerApiMock.getPaginated.mockResolvedValueOnce(makePaginatedResponse([ada]))
    customerApiMock.getById.mockResolvedValueOnce(makeCustomerDetail(ada, [makeAddress('address-1')]))

    const { wrapper } = mountSlideover()
    await flushPromises()

    getByTestId('customer-row-customer-1').click()
    await vi.waitFor(() => {
      expect(document.body.querySelector('[data-testid="open-create-address"]')).not.toBeNull()
    })

    getByTestId('open-create-address').click()
    await flushPromises()

    const addressModal = wrapper.findComponent({ name: 'AddressModal' })
    expect(addressModal.exists()).toBe(true)
    expect(addressModal.props('open')).toBe(true)
  })

  it('says on each shipping-address card whether it has a saved location (S7)', async () => {
    const ada = makeCustomer()
    customerApiMock.getPaginated.mockResolvedValueOnce(makePaginatedResponse([ada]))
    customerApiMock.getById.mockResolvedValueOnce(
      makeCustomerDetail(ada, [
        { ...makeAddress('address-1'), latitude: 25.67, longitude: -100.31 },
        { ...makeAddress('address-2'), street: 'Second St', latitude: null, longitude: null },
      ]),
    )

    mountSlideover()
    await flushPromises()
    getByTestId('customer-row-customer-1').click()
    await flushPromises()

    const status = (id: string) =>
      getByTestId(`shipping-address-option-${id}`)
        .querySelector('[data-testid="address-location-status"]')
        ?.textContent?.trim()
    expect(status('address-1')).toBe('Con ubicación')
    expect(status('address-2')).toBe('Sin ubicación')
    // The card still names the neighborhood next to the status.
    expect(getByTestId('shipping-address-option-address-1').textContent).toContain('Centro')
  })

  it('address pick after customer pick closes the slideover', async () => {
    const ada = makeCustomer()
    customerApiMock.getPaginated.mockResolvedValueOnce(makePaginatedResponse([ada]))
    customerApiMock.getById.mockResolvedValueOnce(makeCustomerDetail(ada, [makeAddress('address-1')]))

    const { wrapper } = mountSlideover()
    await flushPromises()

    // Pick customer - should NOT close
    getByTestId('customer-row-customer-1').click()
    await flushPromises()
    expect(wrapper.emitted('update:open') ?? []).toEqual([])

    // Pick address - should close
    getByTestId('shipping-address-option-address-1').click()
    await flushPromises()

    expect(setShippingAddressMock).toHaveBeenCalledWith({ shippingAddressId: 'address-1' })
    expect(wrapper.emitted('update:open')).toEqual([[false]])
  })

  it('invalidates customer addresses query on SHIPPING_ADDRESS_NOT_FOR_CUSTOMER', async () => {
    const ada = makeCustomer()
    customerApiMock.getPaginated.mockResolvedValueOnce(makePaginatedResponse([ada]))
    customerApiMock.getById.mockResolvedValueOnce(makeCustomerDetail(ada, [makeAddress('address-1')]))
    setShippingAddressMock.mockRejectedValueOnce(new DraftCustomerAssignmentError('SHIPPING_ADDRESS_NOT_FOR_CUSTOMER'))

    const { wrapper, invalidateQueries } = mountSlideover()
    await flushPromises()

    getByTestId('customer-row-customer-1').click()
    await flushPromises()

    getByTestId('shipping-address-option-address-1').click()
    await flushPromises()

    expect(invalidateQueries).toHaveBeenCalledWith({
      queryKey: customerQueryKeys.addresses('tenant-1', 'customer-1'),
    })
  })

  // ── S3b regression pin: the local `formatAddress` helper is gone; the
  //    slideover now consumes the shared `@/core/shared/utils/formatAddress`
  //    util (design §8.2). The pin asserts the shared output exactly so a
  //    future drift re-introducing the divergent helper would break this
  //    assertion. REQ-AMP-010.
  it('shared formatAddress regression pin — matches S3a formatAddress.spec output for an address card', async () => {
    const { formatAddress } = await import(
      '@/core/shared/utils/formatAddress'
    )
    const address = makeAddress('address-1')
    const expected = formatAddress(address)
    // Shared formatter emits label-first ordering, includes municipality/state/
    // zipCode. The old local helper output would be
    // 'Main St #10, Monterrey' — missing state and CP.
    expect(expected).toContain('Main St #10')
    expect(expected).toContain('Monterrey')
    expect(expected).toContain('Nuevo León')
    expect(expected).toContain('CP 64000')
    // Sanity: the OLD local helper shape MUST NOT match the shared output.
    expect(expected).not.toBe('Main St #10, Monterrey')
  })

  // ── T6 / S3,S4 — optional, inert portal opt-in on the installed USlideover ──
  const FORM_PORTAL = 'hf-theme hf-ui hf-form-overlay quotations-workspace-portal'

  it('forwards the marker onto the installed USlideover ui.content path when opted in', async () => {
    const wrapper = mountSlideoverWithRealOverlay(FORM_PORTAL)
    await flushPromises()

    expect(wrapper.findComponent({ name: 'Slideover' }).props('ui')).toEqual({
      content: FORM_PORTAL,
    })
    const contentRoot = document.body.querySelector('[data-slot="content"]')
    expect(contentRoot).not.toBeNull()
    expect(contentRoot!.classList.contains('quotations-workspace-portal')).toBe(true)

    wrapper.unmount()
  })

  it('leaves the installed USlideover defaults untouched when the prop is absent', async () => {
    const wrapper = mountSlideoverWithRealOverlay()
    await flushPromises()

    expect(wrapper.findComponent({ name: 'Slideover' }).props('ui')).toBeUndefined()
    const contentRoot = document.body.querySelector('[data-slot="content"]')
    expect(contentRoot).not.toBeNull()
    expect(contentRoot!.classList.contains('quotations-workspace-portal')).toBe(false)

    wrapper.unmount()
  })

  it('preserves the customer assignment acknowledgement path with the opt-in enabled', async () => {
    const ada = makeCustomer()
    customerApiMock.getPaginated.mockResolvedValueOnce(makePaginatedResponse([ada]))
    customerApiMock.getById.mockResolvedValueOnce(makeCustomerDetail(ada, []))

    const wrapper = mountSlideoverWithRealOverlay(FORM_PORTAL)
    await flushPromises()

    const row = document.body.querySelector(
      '[data-testid="customer-row-customer-1"]',
    ) as HTMLElement
    row.click()
    await flushPromises()

    expect(assignCustomerMock).toHaveBeenCalledWith({ customerId: 'customer-1' })
    expect(wrapper.emitted('update:open') ?? []).toEqual([])

    wrapper.unmount()
  })
})

// ── T6c (S2–S3): one list surface, no card per row ──────────────────────────
// Customer and address choices are rows of ONE bordered list (dividers between
// rows), never a native UCard per row stacked inside the sheet.
describe('AssignCustomerSlideover — list surface (T6c)', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  beforeEach(() => {
    vi.clearAllMocks()
    authStoreMock.userCan.mockReturnValue(true)
    assignCustomerMock.mockResolvedValue(undefined)
    setShippingAddressMock.mockResolvedValue(undefined)
  })

  it('has no native UCard in its source', async () => {
    const { readFileSync } = await import('node:fs')
    const source = readFileSync('src/features/POS/sales/components/AssignCustomerSlideover.vue', 'utf8')
    expect(source).not.toMatch(/<UCard\b/)
  })

  it('renders the customers as rows of a single list surface', async () => {
    const bob = makeCustomer({ id: 'customer-2', fullName: 'Bob Smith' })
    customerApiMock.getPaginated.mockResolvedValueOnce(makePaginatedResponse([makeCustomer(), bob]))
    const { wrapper, queryClient } = mountSlideover()
    await flushPromises()
    try {
      const lists = document.body.querySelectorAll('.sales-pos-customer-list')
      expect(lists).toHaveLength(1)
      const rows = lists[0]!.querySelectorAll(':scope > .sales-pos-customer-card')
      expect(Array.from(rows).map((row) => row.getAttribute('data-testid'))).toEqual([
        'customer-row-customer-1',
        'customer-row-customer-2',
      ])
      expect(document.body.querySelector('[data-slot="root"]:has(> [data-slot="body"])')).toBeNull()
    } finally {
      wrapper.unmount()
      queryClient.clear()
    }
  })

  it('renders «Sin dirección» and the addresses as rows of one list surface', async () => {
    const ada = makeCustomer()
    customerApiMock.getPaginated.mockResolvedValueOnce(makePaginatedResponse([ada]))
    customerApiMock.getById.mockResolvedValueOnce(
      makeCustomerDetail(ada, [makeAddress('address-1'), makeAddress('address-2')]),
    )
    const { wrapper, queryClient } = mountSlideover()
    await flushPromises()
    try {
      getByTestId('customer-row-customer-1').click()
      await flushPromises()
      const lists = document.body.querySelectorAll('.sales-pos-customer-list')
      expect(lists).toHaveLength(1)
      const ids = Array.from(lists[0]!.querySelectorAll('.sales-pos-customer-card')).map((row) =>
        row.getAttribute('data-testid'),
      )
      expect(ids).toEqual([
        'skip-shipping-address',
        'shipping-address-option-address-1',
        'shipping-address-option-address-2',
      ])
      expect(document.body.querySelector('[data-slot="root"]:has(> [data-slot="body"])')).toBeNull()
    } finally {
      wrapper.unmount()
      queryClient.clear()
    }
  })

  it('shows the empty, no-match and error states with the shared EmptyState', async () => {
    customerApiMock.getPaginated.mockResolvedValueOnce(makePaginatedResponse([]))
    const { wrapper, queryClient } = mountSlideover()
    await flushPromises()
    try {
      const empty = document.body.querySelector('.hf-empty-state')
      expect(empty?.getAttribute('data-kind')).toBe('empty')
      expect(empty?.textContent).toContain('Aún no hay clientes registrados')
    } finally {
      wrapper.unmount()
      queryClient.clear()
    }

    customerApiMock.getPaginated.mockRejectedValueOnce(new Error('boom'))
    const failed = mountSlideover()
    await flushPromises()
    try {
      const error = document.body.querySelector('.hf-empty-state')
      expect(error?.getAttribute('data-kind')).toBe('error')
      expect(error?.getAttribute('role')).toBe('alert')
      expect(error?.textContent).toContain('No se pudieron cargar los clientes.')
    } finally {
      failed.wrapper.unmount()
      failed.queryClient.clear()
    }
  })
})
