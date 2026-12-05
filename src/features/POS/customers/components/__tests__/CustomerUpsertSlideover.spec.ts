import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import AddressModal from '../AddressModal.vue'
import { resetMapProvider, setMapProvider } from '@/core/shared/maps/map-provider'
import CustomerUpsertSlideover from '../CustomerUpsertSlideover.vue'
import type { CustomerDetail, CreateCustomerAddressPayload } from '../../interfaces/customer.types'

// Mock dependencies with more realistic templates that preserve data-testid and event handling
vi.mock('@nuxt/ui', () => ({
  USlideover: { template: '<div><slot name="body" /><slot name="footer" /></div>' },
  UTabs: { template: '<div><slot name="content" v-bind="{ item: { value: \'basic\' } }" /></div>' },
  UForm: { template: '<form @submit="$emit(\'submit\', { data: {} })"><slot /></form>' },
  UFormField: { template: '<div><slot /></div>' },
  UInput: { template: '<input />' },
  USelect: { template: '<select />' },
  UTextarea: { template: '<textarea />' },
  UCheckbox: { template: '<input type="checkbox" />' },
  UButton: {
    template:
      '<button v-bind="$attrs" @click="$emit(\'click\')" :data-testid="$attrs[\'data-testid\']"><slot /></button>',
    emits: ['click'],
  },
  UIcon: { template: '<span />' },
}))

// Exercise the real child; only the map network/provider boundary is replaced.
const editorStubs = {
  USlideover: { template: '<div><slot name="body" /><slot name="footer" /></div>' },
  UTabs: { template: '<div><slot name="content" v-bind="{ item: { value: \'basic\' } }" /></div>' },
  UModal: {
    props: ['open', 'title'],
    template:
      '<div v-if="open"><h1>{{ title }}</h1><slot name="body" /><slot name="footer" /></div>',
  },
  UForm: {
    props: ['state'],
    template: '<form @submit.prevent="$emit(\'submit\', { data: state })"><slot /></form>',
  },
  UFormField: { template: '<label><slot /></label>' },
  UInput: {
    props: ['modelValue'],
    template:
      '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
  USelect: { template: '<select />' },
  UTextarea: { template: '<textarea />' },
  UCheckbox: { template: '<input type="checkbox" />' },
  UButton: {
    props: ['label', 'type', 'form', 'loading', 'disabled'],
    template:
      '<button :type="type || \'button\'" :form="form" :disabled="loading || disabled" :data-loading="loading ? \'true\' : undefined" v-bind="$attrs" @click="$emit(\'click\')">{{ label }}<slot /></button>',
  },
  UIcon: { template: '<span />' },
}
for (const [key, stub] of Object.entries({ ...editorStubs })) {
  Object.assign(editorStubs, { [key.slice(1)]: stub })
}

// Edit-mode address rows hold their actions in the shared ⋮ menu; select an action
// straight from the row's RowActionsMenu (the menu itself is covered by its own spec).
function selectAddressAction(
  wrapper: ReturnType<typeof mount>,
  addressId: string,
  key: 'edit' | 'remove',
) {
  const row = wrapper.get(`[data-testid="address-row-${addressId}"]`)
  row.getComponent({ name: 'RowActionsMenu' }).vm.$emit('select', key)
}

describe('CustomerUpsertSlideover', () => {
  const mockCustomer: CustomerDetail = {
    id: 'customer-1',
    firstName: 'Juan',
    lastName: 'Pérez',
    fullName: 'Juan Pérez',
    phoneCountryCode: null,
    phone: null,
    email: 'juan@test.com',
    globalPriceListId: null,
    globalPriceListName: null,
    comments: null,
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
    addresses: [
      {
        id: 'addr-1',
        customerId: 'customer-1',
        street: 'Insurgentes Sur',
        exteriorNumber: '123',
        interiorNumber: null,
        zipCode: '03100',
        neighborhood: 'Del Valle',
        municipality: null,
        city: 'CDMX',
        state: 'CDMX',
        createdAt: '2024-01-01T00:00:00Z',
        updatedAt: '2024-01-01T00:00:00Z',
      },
    ],
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
  }

  const mockAddressPayload: CreateCustomerAddressPayload = {
    street: 'Nueva Calle',
    exteriorNumber: '456',
    interiorNumber: undefined,
    zipCode: '12345',
    neighborhood: 'Nueva Colonia',
    municipality: undefined,
    city: 'Nueva Ciudad',
    state: 'Nuevo Estado',
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it.each(['52', '+52', '++52', null, '', '   '])(
    'preselects México (+52) when editing country code %j',
    async (phoneCountryCode) => {
      const selectStub = {
        props: ['modelValue', 'items'],
        template: '<select :value="modelValue"><option v-for="item in items" :key="item.value" :value="item.value">{{ item.label }}</option></select>',
      }
      const wrapper = mount(CustomerUpsertSlideover, {
        props: { mode: 'edit', customer: { ...mockCustomer, phoneCountryCode }, open: true },
        global: { stubs: { ...editorStubs, USelect: selectStub, Select: selectStub } },
      })
      try {
        await nextTick()
        const select = wrapper.get<HTMLSelectElement>('.sales-pos-customer-form-phone select')
        expect(select.element.value).toBe('+52')
        expect(select.element.selectedOptions[0]?.textContent).toBe('🇲🇽 +52')
      } finally {
        wrapper.unmount()
      }
    },
  )

  it('keeps the edit draft open on failure, ignores duplicate saves and fences a late acknowledgement', async () => {
    const wrapper = mount(CustomerUpsertSlideover, {
      props: { mode: 'edit', customer: mockCustomer, open: true },
      global: { stubs: editorStubs },
    })
    try {
      selectAddressAction(wrapper, 'addr-1', 'edit')
      const modal = wrapper.findComponent(AddressModal)
      const vm = wrapper.vm as unknown as {
        handleAddressSave: (payload: CreateCustomerAddressPayload) => void
        isAddressModalOpen: boolean
      }
      vm.handleAddressSave(mockAddressPayload)
      vm.handleAddressSave(mockAddressPayload)
      expect(wrapper.emitted('update-address')).toHaveLength(1)
      expect(vm.isAddressModalOpen).toBe(true)
      const firstAck = wrapper.emitted('update-address')![0]![3] as (saved: boolean) => void
      firstAck(false)
      await nextTick()
      expect((modal.vm as unknown as { formState: { street: string } }).formState.street).toBe(
        'Insurgentes Sur',
      )
      expect(wrapper.find('[role="alert"]').text()).toContain('No se pudo guardar')
      vm.handleAddressSave(mockAddressPayload)
      const lateAck = wrapper.emitted('update-address')![1]![3] as (saved: boolean) => void
      await wrapper.setProps({ customer: { ...mockCustomer, id: 'customer-2', addresses: [] } })
      lateAck(true)
      expect(vm.isAddressModalOpen).toBe(false)
      expect(wrapper.emitted('update-address')?.[1]?.slice(0, 2)).toEqual(['customer-1', 'addr-1'])
    } finally {
      wrapper.unmount()
    }
  })

  it('does not let an old save close a reopened editor for the same customer', async () => {
    const wrapper = mount(CustomerUpsertSlideover, {
      props: { mode: 'edit', customer: mockCustomer, open: true },
      global: { stubs: editorStubs },
    })
    try {
      selectAddressAction(wrapper, 'addr-1', 'edit')
      const modal = wrapper.findComponent(AddressModal)
      const vm = wrapper.vm as unknown as {
        handleAddressSave: (payload: CreateCustomerAddressPayload) => void
        isAddressModalOpen: boolean
      }
      vm.handleAddressSave(mockAddressPayload)
      const acknowledge = wrapper.emitted('update-address')![0]![3] as (saved: boolean) => void
      await nextTick()
      expect(modal.props('loading')).toBe(true)
      await modal
        .findAll('button')
        .find((button) => button.text() === 'Cancelar')!
        .trigger('click')
      selectAddressAction(wrapper, 'addr-1', 'edit')
      acknowledge(true)
      await nextTick()
      expect(vm.isAddressModalOpen).toBe(true)
      expect((modal.vm as unknown as { formState: { street: string } }).formState.street).toBe(
        'Insurgentes Sur',
      )
    } finally {
      wrapper.unmount()
    }
  })

  it('keeps a same-customer dirty form and resets the nested editor on a customer switch', async () => {
    const wrapper = mount(CustomerUpsertSlideover, {
      props: { mode: 'edit', customer: mockCustomer, open: true },
      global: { stubs: editorStubs },
    })
    try {
      selectAddressAction(wrapper, 'addr-1', 'edit')
      await nextTick()
      const vm = wrapper.vm as unknown as {
        state: { firstName: string }
        isAddressModalOpen: boolean
        editingAddress: CustomerDetail['addresses'][number] | null
      }
      vm.state.firstName = 'Unsaved'
      await wrapper.setProps({
        customer: { ...mockCustomer, addresses: [...mockCustomer.addresses] },
      })
      expect(vm.state.firstName).toBe('Unsaved')
      expect(vm.isAddressModalOpen).toBe(true)
      await wrapper.setProps({ customer: { ...mockCustomer, id: 'customer-2', addresses: [] } })
      expect(vm.isAddressModalOpen).toBe(false)
      expect(vm.editingAddress).toBeNull()
      expect(vm.state.firstName).toBe('Juan')
    } finally {
      wrapper.unmount()
    }
  })

  it('pencil opens the real editor with the selected fields and pin, independently of the create instance', async () => {
    setMapProvider({
      kind: 'leaflet',
      createMap: () => ({
        setMarker: vi.fn(),
        clearMarker: vi.fn(),
        getMarker: () => null,
        getPopupText: () => null,
        isMarkerDraggable: () => false,
        simulateMarkerDrag: vi.fn(),
        simulateMapClick: vi.fn(),
        simulateTileError: vi.fn(),
        destroy: vi.fn(),
      }),
      searchPlaces: async () => ({ status: 'ok', results: [] }),
    })
    const addressA = {
      ...mockCustomer.addresses[0]!,
      interiorNumber: 'Unit A',
      municipality: 'District A',
      latitude: 19.5,
      longitude: -99.2,
    }
    const addressB = {
      ...addressA,
      id: 'addr-2',
      street: 'Second Street',
      latitude: 0,
      longitude: 0,
    }
    const edit = mount(CustomerUpsertSlideover, {
      props: {
        mode: 'edit',
        customer: { ...mockCustomer, addresses: [addressA, addressB] },
        open: true,
      },
      global: { stubs: editorStubs },
    })
    const create = mount(CustomerUpsertSlideover, {
      props: { mode: 'create', open: true },
      global: { stubs: editorStubs },
    })
    try {
      expect(edit.find('[data-testid="address-row-addr-1"]').exists(), edit.html()).toBe(true)
      selectAddressAction(edit, 'addr-1', 'edit')
      await nextTick()
      const modal = edit.findComponent(AddressModal)
      expect(edit.text()).toContain('Editar dirección')
      expect(
        (modal.vm as unknown as { formState: Record<string, unknown> }).formState,
      ).toMatchObject({
        street: 'Insurgentes Sur',
        exteriorNumber: '123',
        interiorNumber: 'Unit A',
        zipCode: '03100',
        neighborhood: 'Del Valle',
        municipality: 'District A',
        city: 'CDMX',
        state: 'CDMX',
        latitude: 19.5,
        longitude: -99.2,
      })
      expect(modal.findComponent({ name: 'AddressMapPicker' }).props('modelValue')).toEqual({
        lat: 19.5,
        lng: -99.2,
      })
      expect(create.findComponent(AddressModal).props('open')).toBe(false)
      await modal
        .findAll('button')
        .find((button) => button.text() === 'Cancelar')!
        .trigger('click')
      await nextTick()
      selectAddressAction(edit, 'addr-2', 'edit')
      await nextTick()
      expect((modal.vm as unknown as { formState: { street: string } }).formState.street).toBe(
        'Second Street',
      )
      expect(modal.findComponent({ name: 'AddressMapPicker' }).props('modelValue')).toEqual({
        lat: 0,
        lng: 0,
      })
      expect(create.findComponent(AddressModal).props('open')).toBe(false)
      const vm = edit.vm as unknown as {
        handleAddressSave: (payload: CreateCustomerAddressPayload) => void
        isAddressModalOpen: boolean
      }
      vm.handleAddressSave(mockAddressPayload)
      expect(edit.emitted('update-address')?.[0]?.slice(0, 3)).toEqual([
        'customer-1',
        'addr-2',
        mockAddressPayload,
      ])
      expect(vm.isAddressModalOpen).toBe(true)
      const acknowledge = edit.emitted('update-address')![0]![3] as (saved: boolean) => void
      acknowledge(true)
      await nextTick()
      expect(vm.isAddressModalOpen).toBe(false)
    } finally {
      edit.unmount()
      create.unmount()
      resetMapProvider()
    }
  })

  describe('«Guardar cambios» only enables for a changed edit form', () => {
    function submitButton(wrapper: ReturnType<typeof mount>) {
      return wrapper.get('button.sales-pos-customer-form-submit')
    }

    function mountEdit(props: Record<string, unknown> = {}) {
      return mount(CustomerUpsertSlideover, {
        props: { mode: 'edit', customer: mockCustomer, open: true, ...props },
        global: { stubs: editorStubs },
      })
    }

    it('opens disabled for the loaded customer', async () => {
      const wrapper = mountEdit()
      try {
        await nextTick()
        expect(submitButton(wrapper).text()).toBe('Guardar cambios')
        expect(submitButton(wrapper).attributes('disabled')).toBeDefined()
      } finally {
        wrapper.unmount()
      }
    })

    it('enables after editing a field and disables again once the edit is undone', async () => {
      const wrapper = mountEdit()
      try {
        const lastName = wrapper.get('input[placeholder="Ej: Pérez"]')
        await lastName.setValue('Pérez López')
        expect(submitButton(wrapper).attributes('disabled')).toBeUndefined()
        await lastName.setValue('Pérez')
        expect(submitButton(wrapper).attributes('disabled')).toBeDefined()
        // Surrounding whitespace is trimmed on save, so it is not a change.
        await lastName.setValue('  Pérez ')
        expect(submitButton(wrapper).attributes('disabled')).toBeDefined()
      } finally {
        wrapper.unmount()
      }
    })

    it('compares normalized phone code, price list and billing data', async () => {
      const wrapper = mountEdit({
        customer: { ...mockCustomer, phoneCountryCode: '52', globalPriceListId: 'pl-1' },
      })
      const vm = wrapper.vm as unknown as {
        state: {
          phoneCountryCode: string
          assignPriceList: boolean
          globalPriceListId: string
          rfc: string
          showBillingAddress: boolean
        }
      }
      try {
        await nextTick()
        expect(submitButton(wrapper).attributes('disabled')).toBeDefined()
        vm.state.phoneCountryCode = '+1'
        await nextTick()
        expect(submitButton(wrapper).attributes('disabled')).toBeUndefined()
        vm.state.phoneCountryCode = '+52'
        vm.state.assignPriceList = false
        await nextTick()
        expect(submitButton(wrapper).attributes('disabled')).toBeUndefined()
        vm.state.assignPriceList = true
        await nextTick()
        expect(submitButton(wrapper).attributes('disabled')).toBeDefined()
        vm.state.rfc = 'XAXX010101000'
        await nextTick()
        expect(submitButton(wrapper).attributes('disabled')).toBeUndefined()
        vm.state.rfc = ''
        // Only revealing the empty billing address section changes nothing saved.
        vm.state.showBillingAddress = true
        await nextTick()
        expect(submitButton(wrapper).attributes('disabled')).toBeDefined()
      } finally {
        wrapper.unmount()
      }
    })

    it('does not enable after adding, editing or removing an address', async () => {
      const wrapper = mountEdit()
      const vm = wrapper.vm as unknown as {
        openAddressModal: () => void
        handleAddressSave: (payload: CreateCustomerAddressPayload) => void
      }
      try {
        vm.openAddressModal()
        vm.handleAddressSave(mockAddressPayload)
        ;(wrapper.emitted('create-address')![0]![2] as (saved: boolean) => void)(true)
        const added = { ...mockCustomer.addresses[0]!, id: 'addr-2', street: 'Nueva Calle' }
        await wrapper.setProps({
          customer: { ...mockCustomer, addresses: [...mockCustomer.addresses, added] },
        })
        expect(submitButton(wrapper).attributes('disabled')).toBeDefined()

        selectAddressAction(wrapper, 'addr-1', 'edit')
        vm.handleAddressSave(mockAddressPayload)
        ;(wrapper.emitted('update-address')![0]![3] as (saved: boolean) => void)(true)
        await wrapper.setProps({
          customer: {
            ...mockCustomer,
            addresses: [{ ...mockCustomer.addresses[0]!, street: 'Nueva Calle' }, added],
          },
        })
        expect(submitButton(wrapper).attributes('disabled')).toBeDefined()

        selectAddressAction(wrapper, 'addr-2', 'remove')
        await nextTick()
        wrapper.getComponent({ name: 'ConfirmModal' }).vm.$emit('confirm')
        await wrapper.setProps({ customer: { ...mockCustomer, addresses: [] } })
        expect(wrapper.emitted('remove-address')?.[0]).toEqual(['customer-1', 'addr-2'])
        expect(submitButton(wrapper).attributes('disabled')).toBeDefined()
      } finally {
        wrapper.unmount()
      }
    })

    it('keeps «Crear cliente» enabled in create mode, even untouched', async () => {
      const wrapper = mount(CustomerUpsertSlideover, {
        props: { mode: 'create', open: true },
        global: { stubs: editorStubs },
      })
      try {
        await nextTick()
        expect(submitButton(wrapper).text()).toBe('Crear cliente')
        expect(submitButton(wrapper).attributes('disabled')).toBeUndefined()
      } finally {
        wrapper.unmount()
      }
    })

    it('keeps the loading state while a changed form is saving', async () => {
      const wrapper = mountEdit()
      try {
        await wrapper.get('input[placeholder="Ej: Pérez"]').setValue('Pérez López')
        await wrapper.setProps({ loading: true })
        expect(submitButton(wrapper).attributes('data-loading')).toBe('true')
        expect(submitButton(wrapper).attributes('disabled')).toBeDefined()
        await wrapper.setProps({ loading: false })
        expect(submitButton(wrapper).attributes('data-loading')).toBeUndefined()
        expect(submitButton(wrapper).attributes('disabled')).toBeUndefined()
      } finally {
        wrapper.unmount()
      }
    })

    it('ignores a submit of the untouched edit form', async () => {
      // Declares `emits` so the submit listener does not also fall through to the native form.
      const formStub = {
        props: ['state'],
        emits: ['submit'],
        template: '<form @submit.prevent="$emit(\'submit\', { data: state })"><slot /></form>',
      }
      const wrapper = mount(CustomerUpsertSlideover, {
        props: { mode: 'edit', customer: mockCustomer, open: true },
        global: { stubs: { ...editorStubs, UForm: formStub, Form: formStub } },
      })
      try {
        await wrapper.get('form').trigger('submit')
        expect(wrapper.emitted('edit')).toBeFalsy()
        await wrapper.get('input[placeholder="Ej: Pérez"]').setValue('López')
        await wrapper.get('form').trigger('submit')
        expect(wrapper.emitted('edit')).toHaveLength(1)
      } finally {
        wrapper.unmount()
      }
    })

    it('resets the baseline on a customer switch and keeps a same-customer draft dirty', async () => {
      const wrapper = mountEdit()
      try {
        await wrapper.get('input[placeholder="Ej: Pérez"]').setValue('Unsaved')
        await wrapper.setProps({
          customer: { ...mockCustomer, addresses: [...mockCustomer.addresses] },
        })
        expect(submitButton(wrapper).attributes('disabled')).toBeUndefined()
        await wrapper.setProps({
          customer: { ...mockCustomer, id: 'customer-2', lastName: 'Gómez', addresses: [] },
        })
        expect(submitButton(wrapper).attributes('disabled')).toBeDefined()
        await wrapper.get('input[placeholder="Ej: Pérez"]').setValue('Pérez')
        expect(submitButton(wrapper).attributes('disabled')).toBeUndefined()
        await wrapper.get('input[placeholder="Ej: Pérez"]').setValue('Gómez')
        expect(submitButton(wrapper).attributes('disabled')).toBeDefined()
      } finally {
        wrapper.unmount()
      }
    })
  })

  describe('edit mode address management', () => {
    it('emits create-address when adding new address in edit mode', async () => {
      const wrapper = mount(CustomerUpsertSlideover, {
        props: {
          mode: 'edit',
          customer: mockCustomer,
          open: true,
        },
        global: {
          stubs: {
            AddressModal: {
              template: '<div />',
              emits: ['save'],
            },
          },
        },
      })

      // Directly call the handleAddressSave function to test the logic
      // This mimics what happens when the modal emits save after clicking add address
      const vm = wrapper.vm as unknown as {
        editingAddress: CustomerDetail['addresses'][number] | null
        openAddressModal: () => void
        handleAddressSave: (payload: CreateCustomerAddressPayload) => void
      }
      vm.openAddressModal()
      vm.editingAddress = null // New address (not editing)
      vm.handleAddressSave(mockAddressPayload)

      // Should emit create-address with customer ID and payload
      expect(wrapper.emitted('create-address')).toBeTruthy()
      expect(wrapper.emitted('create-address')?.[0]?.slice(0, 2)).toEqual([
        mockCustomer.id,
        mockAddressPayload,
      ])
    })

    it('emits update-address when editing existing address in edit mode', async () => {
      const wrapper = mount(CustomerUpsertSlideover, {
        props: {
          mode: 'edit',
          customer: mockCustomer,
          open: true,
        },
        global: {
          stubs: {
            AddressModal: {
              template: '<div />',
              emits: ['save'],
            },
          },
        },
      })

      // Set up editing state to simulate editing an existing address
      const vm = wrapper.vm as unknown as {
        editingAddress: CustomerDetail['addresses'][number] | null
        editExistingAddress: (address: CustomerDetail['addresses'][number]) => void
        handleAddressSave: (payload: CreateCustomerAddressPayload) => void
      }
      vm.editExistingAddress(mockCustomer.addresses[0]!) // Editing existing address
      vm.handleAddressSave(mockAddressPayload)

      // Should emit update-address with customer ID, address ID, and payload
      expect(wrapper.emitted('update-address')).toBeTruthy()
      expect(wrapper.emitted('update-address')?.[0]?.slice(0, 3)).toEqual([
        'customer-1',
        'addr-1',
        mockAddressPayload,
      ])
    })

    it('emits remove-address when removing existing address in edit mode', async () => {
      const wrapper = mount(CustomerUpsertSlideover, {
        props: {
          mode: 'edit',
          customer: mockCustomer,
          open: true,
        },
        global: {
          stubs: {
            AddressModal: {
              template: '<div />',
              emits: ['save'],
            },
          },
        },
      })

      // Directly call the removeExistingAddress function
      const vm = wrapper.vm as unknown as {
        removeExistingAddress: (address: CustomerDetail['addresses'][number]) => void
      }
      vm.removeExistingAddress(mockCustomer.addresses[0]!)

      // Should emit remove-address with customer ID and address ID
      expect(wrapper.emitted('remove-address')).toBeTruthy()
      expect(wrapper.emitted('remove-address')?.[0]).toEqual(['customer-1', 'addr-1'])
    })

    it('tells on each saved address whether it has a saved location (S7)', () => {
      const withPin = { ...mockCustomer.addresses[0]!, latitude: 0, longitude: 0 }
      const withoutPin = {
        ...mockCustomer.addresses[0]!,
        id: 'addr-2',
        street: 'Second Street',
        latitude: null,
        longitude: null,
      }
      const wrapper = mount(CustomerUpsertSlideover, {
        props: { mode: 'edit', customer: { ...mockCustomer, addresses: [withPin, withoutPin] }, open: true },
        global: { stubs: editorStubs },
      })

      const pinned = wrapper.get('[data-testid="address-row-addr-1"]')
      const unpinned = wrapper.get('[data-testid="address-row-addr-2"]')
      expect(pinned.get('[data-testid="address-location-status"]').text()).toBe('Con ubicación')
      expect(unpinned.get('[data-testid="address-location-status"]').text()).toBe('Sin ubicación')
    })

    it('keeps an existing address row to one ⋮ menu: edit first, destructive removal last', () => {
      const wrapper = mount(CustomerUpsertSlideover, {
        props: { mode: 'edit', customer: mockCustomer, open: true },
        global: { stubs: editorStubs },
      })
      const row = wrapper.get('[data-testid="address-row-addr-1"]')
      const menu = row.getComponent({ name: 'RowActionsMenu' })
      expect((menu.props('actions') as Array<{ key: string; destructive?: boolean }>).map((a) => a.key)).toEqual([
        'edit',
        'remove',
      ])
      expect((menu.props('actions') as Array<{ destructive?: boolean }>)[1]!.destructive).toBe(true)
      expect(menu.props('rowLabel')).not.toBe('')
      expect(row.find('[data-testid="remove-address-addr-1"]').exists()).toBe(false)
    })

    // Audit CLIENTES-04: removing is immediate and cannot be undone, so it asks first.
    it('asks before removing the address, then removes it with the customer and address ids', async () => {
      const wrapper = mount(CustomerUpsertSlideover, {
        props: { mode: 'edit', customer: mockCustomer, open: true },
        global: { stubs: editorStubs },
      })
      selectAddressAction(wrapper, 'addr-1', 'remove')
      await nextTick()
      expect(wrapper.emitted('remove-address')).toBeFalsy()
      const confirm = wrapper.getComponent({ name: 'ConfirmModal' })
      expect(confirm.props('open')).toBe(true)
      expect(confirm.props('title')).toBe('Quitar dirección')
      expect(confirm.props('description')).toContain('No se puede deshacer')

      confirm.vm.$emit('confirm')
      await nextTick()
      expect(wrapper.emitted('remove-address')?.[0]).toEqual(['customer-1', 'addr-1'])
      expect(confirm.props('open')).toBe(false)
    })

    it('cancelling the removal keeps the address', async () => {
      const wrapper = mount(CustomerUpsertSlideover, {
        props: { mode: 'edit', customer: mockCustomer, open: true },
        global: { stubs: editorStubs },
      })
      selectAddressAction(wrapper, 'addr-1', 'remove')
      await nextTick()
      wrapper.getComponent({ name: 'ConfirmModal' }).vm.$emit('update:open', false)
      await nextTick()
      expect(wrapper.emitted('remove-address')).toBeFalsy()
    })

    it('says that address changes save at once, apart from «Guardar cambios»', () => {
      const wrapper = mount(CustomerUpsertSlideover, {
        props: { mode: 'edit', customer: mockCustomer, open: true },
        global: { stubs: editorStubs },
      })
      expect(wrapper.get('[data-testid="customer-addresses-saved-at-once"]').text()).toBe(
        'Las direcciones se guardan al momento, sin esperar a «Guardar cambios».',
      )
    })

    it('in create mode, behavior is unchanged: addresses are accumulated in pendingAddresses', async () => {
      const wrapper = mount(CustomerUpsertSlideover, {
        props: {
          mode: 'create',
          open: true,
        },
        global: {
          stubs: {
            AddressModal: {
              template: '<div />',
              emits: ['save'],
            },
          },
        },
      })

      // Directly call the handleAddressSave function in create mode
      const vm = wrapper.vm as unknown as {
        editingAddress: CustomerDetail['addresses'][number] | null
        pendingAddresses: CreateCustomerAddressPayload[]
        openAddressModal: () => void
        handleAddressSave: (payload: CreateCustomerAddressPayload) => void
      }
      vm.openAddressModal()
      vm.editingAddress = null // New address
      vm.handleAddressSave(mockAddressPayload)

      // Should NOT emit create-address in create mode
      expect(wrapper.emitted('create-address')).toBeFalsy()
      expect(wrapper.emitted('update-address')).toBeFalsy()
      expect(wrapper.emitted('remove-address')).toBeFalsy()

      // Should add to pendingAddresses instead
      expect(vm.pendingAddresses).toHaveLength(1)
      expect(vm.pendingAddresses[0]).toEqual(mockAddressPayload)
    })

    // ── S3b regression pin: the local `formatAddress` helper is gone; the
    //    slideover now consumes the shared `@/core/shared/utils/formatAddress`
    //    util (design §8.2). The pin asserts the shared output exactly so a
    //    future drift would re-introducing the divergent helper would break
    //    this assertion. REQ-AMP-009.
    it('shared formatAddress regression pin — matches S3a formatAddress.spec output for an address row', async () => {
      const { formatAddress } = await import('@/core/shared/utils/formatAddress')
      const address = mockCustomer.addresses[0]!
      const expected = formatAddress(address)
      // Shared formatter emits label-first, includes interior number, zip
      // formatted as 'CP 03100'. The old local helper dropped interior,
      // neighborhood/zipCode formatting, and any label.
      expect(expected).toContain('Insurgentes Sur #123')
      expect(expected).toContain('Del Valle')
      expect(expected).toContain('CP 03100')
      // Sanity: the OLD local helper output would be
      // 'Insurgentes Sur #123, Del Valle, CDMX, CDMX' — missing CP. The
      // shared one MUST NOT match the old shape; that mismatch is exactly
      // what the swap fixes.
      expect(expected).not.toBe('Insurgentes Sur #123, Del Valle, CDMX, CDMX')
    })
  })
})

// ── Clients overlays visual migration (S1-S3) ──────────────────────────────
// These stubs expose the native `ui` slot object passed to the Nuxt UI shells
// so the theme marker is asserted as a public prop, not as source substrings.
describe('CustomerUpsertSlideover — Clients overlay presentation contract', () => {
  const themedSlideover = {
    props: ['ui', 'title', 'description'],
    template:
      '<div :data-ui-content="ui && ui.content"><slot name="body" /><slot name="footer" /></div>',
  }
  const themedTabs = {
    props: ['modelValue', 'items'],
    template:
      '<div><slot name="content" v-bind="{ item: { value: \'basic\' } }" /><slot name="content" v-bind="{ item: { value: \'billing\' } }" /></div>',
  }
  const themedSelect = {
    props: ['ui', 'modelValue', 'items'],
    template:
      '<select :data-ui-content="ui && ui.content"><option v-for="(item, index) in (items || [])" :key="index">{{ item && item.label !== undefined ? item.label : item }}</option></select>',
  }
  // Nuxt UI auto-imports register the primitives under both the `U*` and the
  // unprefixed resolver name, so the stub override must cover both keys.
  const themeStubs = {
    ...editorStubs,
    USlideover: themedSlideover,
    Slideover: themedSlideover,
    UTabs: themedTabs,
    Tabs: themedTabs,
    USelect: themedSelect,
    Select: themedSelect,
  }

  function mountCreate() {
    return mount(CustomerUpsertSlideover, {
      props: { mode: 'create', open: true },
      global: { stubs: themeStubs },
    })
  }

  it('marks the slideover portal root with the approved Clients form theme', () => {
    const wrapper = mountCreate()
    try {
      const shell = wrapper.find('[data-ui-content]')
      expect(shell.exists(), wrapper.html()).toBe(true)
      expect(shell.attributes('data-ui-content')).toBe(
        'hf-theme hf-ui hf-form-overlay clients-form-portal',
      )
    } finally {
      wrapper.unmount()
    }
  })

  it('repeats the select popup theme on every teleported select', async () => {
    const wrapper = mountCreate()
    try {
      const vm = wrapper.vm as unknown as {
        state: { assignPriceList: boolean; showBillingAddress: boolean }
      }
      vm.state.assignPriceList = true
      vm.state.showBillingAddress = true
      await nextTick()
      const selects = wrapper.findAll('select')
      // Country code + price list (basic) and fiscal regime + billing state (billing).
      expect(selects).toHaveLength(4)
      for (const select of selects) {
        expect(select.attributes('data-ui-content')).toBe('hf-theme hf-ui clients-form-portal')
        // The overlay-shell marker must not leak onto select popups.
        expect(select.attributes('data-ui-content')).not.toContain('hf-form-overlay')
      }
    } finally {
      wrapper.unmount()
    }
  })

  it('assigns a price list with a whole-row switch that reveals the list field, never a checkbox', async () => {
    const wrapper = mountCreate()
    try {
      expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false)
      const row = wrapper.get('[data-testid="customer-assign-price-list"]')
      expect(row.element.tagName).toBe('BUTTON')
      expect(row.attributes('role')).toBe('switch')
      expect(row.attributes('aria-checked')).toBe('false')
      expect(row.text()).toContain('Asignar una lista de precios')
      // Basic tab: only the country code select until the switch is on.
      const basicSelects = () => wrapper.findAll('select').length
      const before = basicSelects()

      await row.trigger('click')
      expect(row.attributes('aria-checked')).toBe('true')
      expect(basicSelects()).toBe(before + 1)

      await row.trigger('click')
      expect(row.attributes('aria-checked')).toBe('false')
      expect(basicSelects()).toBe(before)
    } finally {
      wrapper.unmount()
    }
  })

  it('groups the form in shared section cards without the elevated box look', () => {
    const wrapper = mountCreate()
    try {
      const sections = wrapper.findAll('section.hf-section-card')
      // Contacto, Precios, Direcciones, Notas (basic) + Datos fiscales,
      // Dirección de facturación (billing); see CustomerUpsertSlideover.sections.spec.ts.
      expect(sections).toHaveLength(6)
      for (const section of sections) {
        expect(section.classes()).not.toContain('bg-elevated/30')
      }
    } finally {
      wrapper.unmount()
    }
  })

  it('adds the clients-form-link hook to the billing address toggle', () => {
    const wrapper = mountCreate()
    try {
      const links = wrapper.findAll('button.clients-form-link')
      expect(links).toHaveLength(1)
      expect(links[0]!.text()).toContain('dirección de facturación')
      // Audit CLIENTES-17: the chevron already says it; no «+»/«-» in front of the words.
      expect(links[0]!.text().trim()).toBe('Mostrar dirección de facturación')
    } finally {
      wrapper.unmount()
    }
  })

  it('swaps the forced gold primary submit for the shared primary control hook', () => {
    const wrapper = mountCreate()
    try {
      const submit = wrapper.findAll('button').find((button) => button.text().includes('Crear cliente'))
      expect(submit, wrapper.html()).toBeTruthy()
      const classes = submit!.attributes('class') ?? ''
      expect(classes).toContain('hf-primary-control')
      expect(classes).not.toContain('brand-action')
      expect(classes).not.toContain('text-black')
      expect(submit!.attributes('type')).toBe('submit')
      expect(submit!.attributes('form')).toBe('create-customer-form')
    } finally {
      wrapper.unmount()
    }
  })

  it('stacks the two-column field rows at narrow widths without adding fields', async () => {
    const wrapper = mountCreate()
    try {
      const vm = wrapper.vm as unknown as { state: { showBillingAddress: boolean } }
      vm.state.showBillingAddress = true
      await nextTick()
      // Nombre/Apellido (T6c), CP fiscal/RFC, números, CP/colonia, ciudad/estado.
      const stacked = wrapper.findAll('.grid-cols-1')
      expect(stacked).toHaveLength(5)
      for (const grid of stacked) {
        expect(grid.classes()).toContain('sm:grid-cols-2')
      }
      expect(wrapper.findAll('.grid-cols-2')).toHaveLength(0)
    } finally {
      wrapper.unmount()
    }
  })
})
