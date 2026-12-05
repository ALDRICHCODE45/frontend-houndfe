/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { computed, defineComponent, h, nextTick, ref } from 'vue'
import AddressModal from '../AddressModal.vue'
import { mountWithUApp } from '@/test/mountWithUApp'
import {
  resetMapProvider,
  setMapProvider,
  type CreateMapOptions,
  type GeoPoint,
  type MapHandle,
  type MapProvider,
} from '@/core/shared/maps/map-provider'
import type { CustomerAddress } from '../../interfaces/customer.types'

// AddressModal consumes UModal/UForm/UInput/USelect/UFormField/UButton through
// Nuxt UI's auto-import resolver (@nuxt/ui/vite), so `vi.mock('@nuxt/ui')` cannot
// intercept them. Stub the resolved components via `global.stubs` instead — the
// same pattern used by QuotationPriceOverrideModal / PaymentMethodUpsertSlideover /
// PaymentDetailUpsertSlideover specs (both U* and unprefixed aliases). The stubs
// render inline so the form is reachable from `wrapper.find()` without crossing
// the teleport boundary that the real UModal creates.
const modalStub = {
  name: 'UModal',
  props: ['open', 'title', 'dismissible', 'close', 'content'],
  emits: ['update:open'],
  template:
    '<div v-if="open" data-testid="u-modal" :data-content-class="content && content.class"><h1>{{ title }}</h1><slot name="body" /><slot name="footer" /></div>',
}
const formStub = {
  name: 'UForm',
  props: ['schema', 'state'],
  emits: ['submit'],
  template:
    '<form data-testid="address-form" @submit.prevent="$emit(\'submit\', { data: state })"><slot /></form>',
}
const formFieldStub = { name: 'UFormField', template: '<label><slot /></label>' }
const inputStub = {
  name: 'UInput',
  props: ['modelValue', 'disabled', 'size'],
  emits: ['update:modelValue'],
  template:
    '<input :value="modelValue" :disabled="disabled" @input="$emit(\'update:modelValue\', $event.target.value)" />',
}
const textareaStub = {
  name: 'UTextarea',
  props: ['modelValue', 'disabled', 'rows'],
  emits: ['update:modelValue'],
  template:
    '<textarea :value="modelValue" :disabled="disabled" @input="$emit(\'update:modelValue\', $event.target.value)" />',
}
const selectStub = {
  name: 'USelect',
  props: ['modelValue', 'items', 'disabled', 'ui', 'size'],
  emits: ['update:modelValue'],
  template:
    '<select :value="modelValue" :disabled="disabled" :data-ui-content="ui && ui.content" @change="$emit(\'update:modelValue\', $event.target.value)"><option v-for="i in items" :key="i" :value="i">{{ i }}</option></select>',
}
const buttonStub = {
  name: 'UButton',
  props: ['label', 'type', 'loading', 'form', 'disabled'],
  emits: ['click'],
  template:
    '<button :type="type" :form="form" :disabled="disabled || loading" @click="$emit(\'click\')">{{ label }}<slot /></button>',
}

const stubs = {
  UModal: modalStub,
  Modal: modalStub,
  UForm: formStub,
  Form: formStub,
  UFormField: formFieldStub,
  FormField: formFieldStub,
  UInput: inputStub,
  Input: inputStub,
  USelect: selectStub,
  Select: selectStub,
  UTextarea: textareaStub,
  Textarea: textareaStub,
  UButton: buttonStub,
  Button: buttonStub,
}

// Mock the picker with a controllable v-model so the modal wiring can be
// driven from outside.
vi.mock('@/core/shared/components/AddressMapPicker.vue', () => ({
  default: defineComponent({
    name: 'AddressMapPicker',
    props: ['mode', 'modelValue'],
    emits: ['update:modelValue'],
    setup(props, { emit }) {
      const localModel = computed({
        get: () => props.modelValue,
        set: (value: GeoPoint | null) => emit('update:modelValue', value),
      })
      return { localModel }
    },
    render() {
      // Plain render fn avoids the SFC template-string compile path that's
      // unreliable in vitest when the SFC plugin isn't fully loaded.
      return h('div', { 'data-testid': 'address-map-picker' }, [
        h(
          'button',
          {
            'data-testid': 'address-map-emit-coords',
            type: 'button',
            onClick: () => {
              this.localModel = { lat: 19.4326, lng: -99.1332 }
            },
          },
          'Emit coords',
        ),
        h(
          'button',
          {
            'data-testid': 'address-map-clear-pin',
            type: 'button',
            onClick: () => {
              this.localModel = null
            },
          },
          'Clear pin',
        ),
      ])
    },
  }),
  pinToGeoPoint: (source: { latitude?: number | null; longitude?: number | null }) => {
    const lat = source.latitude
    const lng = source.longitude
    if (typeof lat !== 'number' || typeof lng !== 'number') return null
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
    return { lat, lng }
  },
}))

const MOCK_PROVIDER: MapProvider = {
  kind: 'leaflet',
  createMap(_container: HTMLElement, _opts: CreateMapOptions): MapHandle {
    return {
      setMarker: () => undefined,
      clearMarker: () => undefined,
      getMarker: () => null,
      getPopupText: () => null,
      isMarkerDraggable: () => false,
      simulateMarkerDrag: () => undefined,
      simulateMapClick: () => undefined,
      simulateTileError: () => undefined,
      destroy: () => undefined,
    }
  },
  searchPlaces: async () => ({ status: 'ok', results: [] }),
}

setMapProvider(MOCK_PROVIDER)

interface AddressModalFactoryArgs {
  address?: CustomerAddress | null
  loading?: boolean
  error?: string
}

function mountAddressModal(args: AddressModalFactoryArgs = {}) {
  const Host = defineComponent({
    components: { AddressModal },
    props: {
      address: { type: Object as () => CustomerAddress | null, default: null },
      loading: { type: Boolean, default: false },
      error: { type: String, default: '' },
    },
    setup(props) {
      const open = ref(true)
      const onSave = vi.fn()
      return { open, onSave, props }
    },
    template: `
      <AddressModal
        :open="open"
        :address="address"
        :loading="loading"
        :error="error"
        @save="onSave"
      />
    `,
  })

  const wrapper = mount(Host, {
    props: {
      address: args.address ?? null,
      loading: args.loading ?? false,
      error: args.error ?? '',
    },
    global: { stubs },
  })

  const modal = wrapper.findComponent(AddressModal)

  return { wrapper, modal }
}

function makeAddress(overrides: Partial<CustomerAddress> = {}): CustomerAddress {
  return {
    id: 'addr-1',
    customerId: 'customer-1',
    street: 'Av. Reforma',
    exteriorNumber: '123',
    interiorNumber: null,
    zipCode: '06000',
    neighborhood: 'Centro',
    municipality: 'Cuauhtémoc',
    city: 'CDMX',
    state: 'CDMX',
    latitude: null,
    longitude: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

describe('AddressModal — AddressMapPicker integration', () => {
  beforeEach(() => {
    setMapProvider(MOCK_PROVIDER)
  })

  it('blocks busy cancellation by default through the footer and modal dismissal', async () => {
    const { modal, wrapper } = mountAddressModal({ loading: true })
    const cancel = modal.findAll('button').find((button) => button.text() === 'Cancelar')!
    expect(cancel.attributes('disabled')).toBeDefined()
    await cancel.trigger('click')
    const shell = modal.findComponent({ name: 'UModal' })
    expect(shell.props('dismissible')).toBe(false)
    expect(shell.props('close')).toBe(false)
    shell.vm.$emit('update:open', false)
    await nextTick()
    expect(modal.emitted('close')).toBeUndefined()
    expect(modal.emitted('update:open')).toBeUndefined()
    wrapper.unmount()
  })

  it('allows ordinary dismissal again after the write finishes', async () => {
    const { modal, wrapper } = mountAddressModal({ loading: true })
    await wrapper.setProps({ loading: false })
    const shell = modal.findComponent({ name: 'UModal' })
    expect(shell.props('dismissible')).toBe(true)
    expect(shell.props('close')).toBe(true)
    await modal
      .findAll('button')
      .find((button) => button.text() === 'Cancelar')!
      .trigger('click')
    expect(modal.emitted('update:open')).toEqual([[false]])
    wrapper.unmount()
  })

  it('mounts <AddressMapPicker mode="write" v-model="pin" /> when the modal opens', async () => {
    const { modal } = mountAddressModal()
    await nextTick()

    const picker = modal.findComponent({ name: 'AddressMapPicker' })
    expect(picker.exists()).toBe(true)
    expect(picker.props('mode')).toBe('write')
  })

  it('hydrates the picker pin from the address.latitude/longitude when editing an existing address with coords', async () => {
    const { modal } = mountAddressModal({
      address: makeAddress({ latitude: 19.4326, longitude: -99.1332 }),
    })
    await nextTick()

    const picker = modal.findComponent({ name: 'AddressMapPicker' })
    expect(picker.props('modelValue')).toEqual({ lat: 19.4326, lng: -99.1332 })
  })

  it('hydrates the picker pin as null when the address has no coords', async () => {
    const { modal } = mountAddressModal({ address: makeAddress() })
    await nextTick()

    const picker = modal.findComponent({ name: 'AddressMapPicker' })
    expect(picker.props('modelValue')).toBeNull()
  })

  it('writes the picker pin back into formState.latitude/longitude on update:modelValue', async () => {
    const { modal } = mountAddressModal()
    await nextTick()

    const picker = modal.findComponent({ name: 'AddressMapPicker' })
    picker.vm.$emit('update:modelValue', { lat: 19.5, lng: -99.2 })
    await nextTick()

    const vm = modal.vm as unknown as {
      formState: { latitude: number | null; longitude: number | null }
    }
    expect(vm.formState.latitude).toBe(19.5)
    expect(vm.formState.longitude).toBe(-99.2)
  })

  it('clears the pin and zeroes the form coords when the picker emits null (clear-pin)', async () => {
    const { modal } = mountAddressModal({
      address: makeAddress({ latitude: 19.4326, longitude: -99.1332 }),
    })
    await nextTick()

    const picker = modal.findComponent({ name: 'AddressMapPicker' })
    picker.vm.$emit('update:modelValue', null)
    await nextTick()

    const vm = modal.vm as unknown as {
      formState: { latitude: number | null; longitude: number | null }
    }
    expect(vm.formState.latitude).toBeNull()
    expect(vm.formState.longitude).toBeNull()
  })

  it('emits latitude/longitude on save ONLY when both coordinates are present', async () => {
    const { wrapper } = mountAddressModal()
    await wrapper.find('input').setValue('Test street')
    await nextTick()

    const form = wrapper.find('[data-testid="address-form"]')
    expect(form.exists()).toBe(true)
    await form.trigger('submit')
    await flushPromises()

    const onSave = wrapper.vm.onSave as unknown as ReturnType<typeof vi.fn>
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave.mock.calls[0]?.[0]).toEqual({
      street: 'Test street',
    })
    expect(onSave.mock.calls[0]?.[0]).not.toHaveProperty('latitude')
    expect(onSave.mock.calls[0]?.[0]).not.toHaveProperty('longitude')
  })

  it('emits latitude/longitude on save when the picker placed a pin', async () => {
    const { modal, wrapper } = mountAddressModal()
    await nextTick()

    const picker = modal.findComponent({ name: 'AddressMapPicker' })
    picker.vm.$emit('update:modelValue', { lat: 19.4326, lng: -99.1332 })
    await nextTick()

    // Fill required field, then submit
    const vm = modal.vm as unknown as { formState: { street: string } }
    vm.formState.street = 'Av. Reforma'
    await nextTick()

    const form = wrapper.find('[data-testid="address-form"]')
    expect(form.exists()).toBe(true)
    await form.trigger('submit')
    await flushPromises()

    const onSave = wrapper.vm.onSave as unknown as ReturnType<typeof vi.fn>
    expect(onSave.mock.calls[0]?.[0]).toMatchObject({
      street: 'Av. Reforma',
      latitude: 19.4326,
      longitude: -99.1332,
    })
  })

  it('never gates address eligibility on the pin — submit succeeds with no pin', async () => {
    const { modal, wrapper } = mountAddressModal()
    await nextTick()

    // Set only the required field; leave the pin untouched.
    const vm = modal.vm as unknown as { formState: { street: string } }
    vm.formState.street = 'Av. Reforma'
    await nextTick()

    const form = wrapper.find('[data-testid="address-form"]')
    expect(form.exists()).toBe(true)
    await form.trigger('submit')
    await flushPromises()

    const onSave = wrapper.vm.onSave as unknown as ReturnType<typeof vi.fn>
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave.mock.calls[0]?.[0]).not.toHaveProperty('latitude')
    expect(onSave.mock.calls[0]?.[0]).not.toHaveProperty('longitude')
  })

  it('rejects submission when only one coordinate is set (no half-pins)', async () => {
    const { modal, wrapper } = mountAddressModal()
    await nextTick()

    // Simulate a half-pin by writing only latitude through the form path.
    const vm = modal.vm as unknown as {
      formState: { street: string; latitude: number | null; longitude: number | null }
    }
    vm.formState.street = 'Av. Reforma'
    vm.formState.latitude = 19.4326
    vm.formState.longitude = null
    await nextTick()

    const form = wrapper.find('[data-testid="address-form"]')
    expect(form.exists()).toBe(true)
    await form.trigger('submit')
    await flushPromises()

    const onSave = wrapper.vm.onSave as unknown as ReturnType<typeof vi.fn>
    expect(onSave).not.toHaveBeenCalled()

    // Silence unused-var warning by referencing the picker.
    expect(modal.findComponent({ name: 'AddressMapPicker' }).exists()).toBe(true)
  })

  it.each([
    [undefined, undefined],
    [null, null],
    [0, 0],
    [19.4326123456789, -99.1332123456789],
  ])(
    'preserves an untouched saved pair %s / %s by omitting both fields',
    async (latitude, longitude) => {
      const { modal, wrapper } = mountAddressModal({
        address: makeAddress({ latitude, longitude }),
      })
      await wrapper.find('input').setValue('Edited street')
      await wrapper.find('form').trigger('submit')
      const payload = modal.emitted('save')?.[0]?.[0]
      expect(payload).toMatchObject({ street: 'Edited street' })
      expect(payload).not.toHaveProperty('latitude')
      expect(payload).not.toHaveProperty('longitude')
      wrapper.unmount()
    },
  )

  it.each([null, makeAddress()])(
    'omits both fields after clearing an unsaved pin',
    async (address) => {
      const { modal, wrapper } = mountAddressModal({ address })
      await wrapper.find('input').setValue('Test street')
      const picker = modal.findComponent({ name: 'AddressMapPicker' })
      picker.vm.$emit('update:modelValue', { lat: 1, lng: 2 })
      picker.vm.$emit('update:modelValue', null)
      await wrapper.find('form').trigger('submit')
      expect(modal.emitted('save')?.[0]?.[0]).not.toHaveProperty('latitude')
      expect(modal.emitted('save')?.[0]?.[0]).not.toHaveProperty('longitude')
      wrapper.unmount()
    },
  )

  it('clears a saved pin explicitly without mutating props, and resets intent on reopen/switch', async () => {
    const address = makeAddress({ latitude: 0, longitude: -99.1332123456789 })
    const { modal, wrapper } = mountAddressModal({ address })
    await wrapper.find('[data-testid="address-map-clear-pin"]').trigger('click')
    await wrapper.find('form').trigger('submit')
    expect(modal.emitted('save')?.[0]?.[0]).toMatchObject({ latitude: null, longitude: null })
    await modal
      .findAll('button')
      .find((button) => button.text() === 'Cancelar')!
      .trigger('click')
    wrapper.vm.open = false
    await nextTick()
    wrapper.vm.open = true
    await nextTick()
    expect(modal.findComponent({ name: 'AddressMapPicker' }).props('modelValue')).toEqual({
      lat: 0,
      lng: address.longitude,
    })
    await wrapper.find('form').trigger('submit')
    expect(modal.emitted('save')?.[1]?.[0]).not.toHaveProperty('latitude')
    await wrapper.find('[data-testid="address-map-clear-pin"]').trigger('click')
    await wrapper.setProps({ address: makeAddress({ id: 'addr-2', latitude: 5, longitude: 6 }) })
    await wrapper.find('form').trigger('submit')
    expect(modal.emitted('save')?.[2]?.[0]).not.toHaveProperty('latitude')
    expect(address).toMatchObject({ latitude: 0, longitude: -99.1332123456789 })
    wrapper.unmount()
  })

  it.each([
    [0, 0],
    [90, 180],
    [-90, -180],
    [19.4326123456789, -99.1332123456789],
  ])('sends deliberate replacement %s / %s without rounding', async (latitude, longitude) => {
    for (const address of [null, makeAddress({ latitude: 1, longitude: 2 })]) {
      const { modal, wrapper } = mountAddressModal({ address })
      await wrapper.find('input').setValue('Test street')
      modal
        .findComponent({ name: 'AddressMapPicker' })
        .vm.$emit('update:modelValue', { lat: latitude, lng: longitude })
      await wrapper.find('form').trigger('submit')
      expect(modal.emitted('save')?.[0]?.[0]).toMatchObject({ latitude, longitude })
      wrapper.unmount()
    }
  })

  it.each([
    [1, null],
    [null, 1],
    [1, undefined],
    [undefined, 1],
    [NaN, 1],
    [1, Infinity],
    [-Infinity, 1],
    [90.001, 1],
    [-90.001, 1],
    [1, 180.001],
    [1, -180.001],
  ])(
    'rejects invalid pair %s / %s in the form schema and submit guard',
    async (latitude, longitude) => {
      const { modal, wrapper } = mountAddressModal({ address: makeAddress() })
      const form = modal.findComponent({ name: 'UForm' })
      Object.assign(form.props('state'), { latitude, longitude })
      expect(form.props('schema').safeParse(form.props('state')).success).toBe(false)
      await wrapper.find('form').trigger('submit')
      expect(modal.emitted('save')).toBeUndefined()
      wrapper.unmount()
    },
  )

  // Audit CLIENTES-03: a postal code has 5 digits; zones are looked up by it.
  it('refuses a postal code that is not 5 digits and saves a valid one', async () => {
    const { modal, wrapper } = mountAddressModal()
    await nextTick()
    const vm = modal.vm as unknown as { formState: { street: string; zipCode: string } }
    vm.formState.street = 'Av. Reforma'
    vm.formState.zipCode = '03A'
    await nextTick()
    const form = wrapper.find('[data-testid="address-form"]')
    await form.trigger('submit')
    await flushPromises()
    const onSave = wrapper.vm.onSave as unknown as ReturnType<typeof vi.fn>
    expect(onSave).not.toHaveBeenCalled()

    vm.formState.zipCode = '03100'
    await form.trigger('submit')
    await flushPromises()
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave.mock.calls[0]?.[0]).toMatchObject({ zipCode: '03100' })
  })

  it('omits a blank `label` on save', async () => {
    const { modal, wrapper } = mountAddressModal()
    await nextTick()

    const vm = modal.vm as unknown as { formState: { street: string } }
    vm.formState.street = 'Av. Reforma'
    await nextTick()

    const form = wrapper.find('[data-testid="address-form"]')
    expect(form.exists()).toBe(true)
    await form.trigger('submit')
    await flushPromises()

    const onSave = wrapper.vm.onSave as unknown as ReturnType<typeof vi.fn>
    expect(onSave.mock.calls[0]?.[0]).not.toHaveProperty('label')
  })

  // ── Clients overlays visual migration (S1-S3) ────────────────────────────
  describe('Clients overlay presentation contract', () => {
    it('carries the Clients form portal marker while keeping the lg content sizing', () => {
      const { modal, wrapper } = mountAddressModal()
      const shell = modal.findComponent({ name: 'UModal' })
      const content = shell.props('content') as { class: string }
      expect(content.class).toContain('sm:max-w-lg')
      expect(content.class).toContain('hf-theme hf-ui hf-form-overlay clients-form-portal')
      expect(wrapper.find('[data-testid="u-modal"]').attributes('data-content-class')).toBe(
        content.class,
      )
      wrapper.unmount()
    })

    it('marks the teleported state select popup with the clients form portal theme', () => {
      const { modal, wrapper } = mountAddressModal()
      const selects = modal.findAll('select')
      expect(selects).toHaveLength(1)
      expect(selects[0]!.attributes('data-ui-content')).toBe('hf-theme hf-ui clients-form-portal')
      wrapper.unmount()
    })

    it('uses the shared primary control hook instead of forced gold paint', () => {
      const { modal, wrapper } = mountAddressModal()
      const submit = modal.findAll('button').find((button) => button.text() === 'Añadir dirección')!
      const classes = submit.attributes('class') ?? ''
      expect(classes).toContain('hf-primary-control')
      expect(classes).not.toContain('brand-action')
      expect(classes).not.toContain('text-black')
      expect(submit.attributes('type')).toBe('submit')
      expect(submit.attributes('form')).toBe('address-modal-form')
      wrapper.unmount()
    })

    it('stacks the two-column field rows at narrow widths', () => {
      const { wrapper } = mountAddressModal()
      const stacked = wrapper.findAll('.grid-cols-1')
      expect(stacked).toHaveLength(3)
      for (const grid of stacked) {
        expect(grid.classes()).toContain('sm:grid-cols-2')
      }
      expect(wrapper.findAll('.grid-cols-2')).toHaveLength(0)
      wrapper.unmount()
    })

    it('retains the picker, error alert and busy cancellation semantics after the theme pass', () => {
      const { modal, wrapper } = mountAddressModal({ error: 'No se pudo guardar', loading: true })
      expect(modal.findComponent({ name: 'AddressMapPicker' }).exists()).toBe(true)
      const alert = modal.find('[role="alert"]')
      expect(alert.exists()).toBe(true)
      expect(alert.text()).toContain('No se pudo guardar')
      const cancel = modal.findAll('button').find((button) => button.text() === 'Cancelar')!
      expect(cancel.attributes('disabled')).toBeDefined()
      expect(modal.findComponent({ name: 'UModal' }).props('dismissible')).toBe(false)
      wrapper.unmount()
    })
  })
})

describe('AddressModal — installed dialog accessibility', () => {
  it.each([null, makeAddress()])('associates a meaningful description for create/edit (%s)', async (address) => {
    const { UModal: _modal, Modal: _alias, ...formStubs } = stubs
    const wrapper = mountWithUApp(AddressModal, {
      props: { open: true, address },
      attachTo: document.body,
      global: { stubs: formStubs },
    })
    try {
      await flushPromises()
      const dialog = document.body.querySelector('[role="dialog"]')!
      expect(dialog).not.toBeNull()
      const title = document.getElementById(dialog.getAttribute('aria-labelledby')!)
      expect(title?.textContent).toContain(address ? 'Editar dirección' : 'Añadir dirección')
      const description = document.getElementById(dialog.getAttribute('aria-describedby')!)
      expect(description).not.toBeNull()
      expect(description?.textContent).toContain('Completa los datos de la dirección. La ubicación en el mapa es opcional.')
    } finally {
      wrapper.vm.$root?.$?.appContext.app.unmount()
    }
  })

  it('preserves the sale-path portal opt-in and explicit busy cancellation contract', async () => {
    const wrapper = mount(AddressModal, {
      props: { open: true, loading: true, allowBusyCancellation: true, portalClass: 'sales-entry-portal' },
      global: { stubs },
    })
    try {
      const shell = wrapper.findComponent({ name: 'UModal' })
      expect(shell.props('content').class).toContain('clients-form-portal sales-entry-portal')
      expect(wrapper.find('select').attributes('data-ui-content')).toBe('hf-theme hf-ui clients-form-portal sales-entry-portal')
      expect(shell.props('dismissible')).toBe(true)
      expect(shell.props('close')).toBe(true)
      await wrapper.findAll('button').find((button) => button.text() === 'Cancelar')!.trigger('click')
      expect(wrapper.emitted('update:open')).toEqual([[false]])
      expect(wrapper.emitted('close')).toEqual([[]])
      expect(wrapper.emitted('save')).toBeUndefined()
    } finally {
      wrapper.unmount()
    }
  })
})

afterEach(() => {
  resetMapProvider()
})

// Audit handoff 49 §2 / D26 (CLIENTES-19): «Etiqueta», «Referencias» and «Teléfono de quien recibe».
describe('AddressModal — label, references and receiver phone (D26)', () => {
  type ExtraState = { street: string; label: string; visualReferences: string; carrierPhone: string }
  async function submit(wrapper: ReturnType<typeof mountAddressModal>['wrapper']) {
    await wrapper.find('[data-testid="address-form"]').trigger('submit')
    await flushPromises()
    return wrapper.vm.onSave as unknown as ReturnType<typeof vi.fn>
  }

  it('shows the three fields with their Spanish labels', async () => {
    const { wrapper } = mountAddressModal()
    await nextTick()
    const labels = wrapper.findAllComponents({ name: 'UFormField' }).map((field) => field.attributes('label'))
    expect(labels).toEqual(expect.arrayContaining(['Etiqueta', 'Referencias', 'Teléfono de quien recibe']))
    wrapper.unmount()
  })

  it('sends them trimmed on a new address', async () => {
    const { modal, wrapper } = mountAddressModal()
    await nextTick()
    const vm = modal.vm as unknown as { formState: ExtraState }
    Object.assign(vm.formState, {
      street: 'Av. Reforma',
      label: ' Casa ',
      visualReferences: ' Portón verde, entre Juárez y Madero ',
      carrierPhone: ' 55 1234 9901 ',
    })
    const onSave = await submit(wrapper)
    expect(onSave.mock.calls[0]?.[0]).toMatchObject({
      label: 'Casa',
      visualReferences: 'Portón verde, entre Juárez y Madero',
      carrierPhone: '55 1234 9901',
    })
    wrapper.unmount()
  })

  it('omits them when blank on a new address', async () => {
    const { modal, wrapper } = mountAddressModal()
    await nextTick()
    ;(modal.vm as unknown as { formState: ExtraState }).formState.street = 'Av. Reforma'
    const payload = (await submit(wrapper)).mock.calls[0]?.[0]
    expect(payload).not.toHaveProperty('visualReferences')
    expect(payload).not.toHaveProperty('carrierPhone')
    expect(payload).not.toHaveProperty('label')
    wrapper.unmount()
  })

  it('loads the saved values when editing', async () => {
    const { modal, wrapper } = mountAddressModal({
      address: makeAddress({ label: 'Trabajo', visualReferences: 'Casa azul', carrierPhone: '5512349901' }),
    })
    await nextTick()
    expect((modal.vm as unknown as { formState: ExtraState }).formState).toMatchObject({
      label: 'Trabajo',
      visualReferences: 'Casa azul',
      carrierPhone: '5512349901',
    })
    wrapper.unmount()
  })

  it('a value emptied while editing is sent as null (cleared); never-set ones stay omitted', async () => {
    const { modal, wrapper } = mountAddressModal({
      address: makeAddress({ label: 'Trabajo', visualReferences: null, carrierPhone: '5512349901' }),
    })
    await nextTick()
    const vm = modal.vm as unknown as { formState: ExtraState }
    vm.formState.label = '  '
    const payload = (await submit(wrapper)).mock.calls[0]?.[0]
    expect(payload).toMatchObject({ label: null, carrierPhone: '5512349901' })
    expect(payload).not.toHaveProperty('visualReferences')
    wrapper.unmount()
  })

  it.each([
    ['visualReferences', 501],
    ['carrierPhone', 21],
    ['label', 101],
  ] as const)('refuses %s longer than the server limit', async (field, length) => {
    const { modal, wrapper } = mountAddressModal()
    await nextTick()
    const vm = modal.vm as unknown as { formState: ExtraState }
    vm.formState.street = 'Av. Reforma'
    vm.formState[field] = 'x'.repeat(length)
    expect((await submit(wrapper))).not.toHaveBeenCalled()
    vm.formState[field] = 'x'.repeat(length - 1)
    expect((await submit(wrapper))).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })
})
