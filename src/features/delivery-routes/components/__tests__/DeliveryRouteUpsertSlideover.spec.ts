// DeliveryRouteUpsertSlideover.spec.ts — STRICT-TDD tests for the manager
// create/edit slideover (sdd delivery-routes S4c, design.md §4.1, §11).
//
// Contract (REQ-DRM-003..007):
//   - mode="create"   : renders EligibleSalesPicker (multi-select) + DriverPicker + notes (≤280).
//                       Emits `create` with `{ saleIds: string[], driverUserId: string, notes?: string }`.
//                       Blocks submission when saleIds is empty or driver is empty
//                       (zod inline errors). notes max 280.
//   - mode="edit"     : renders DriverPicker + notes only. Sales picker is HIDDEN.
//                       Emits `edit` with `{ driverUserId?: string, notes?: string | null }`.
//                       Re-blocks when driver is empty or notes > 280.
//   - never renders the sales picker in edit mode (create-only).
//   - never sends a request itself — emits `create` / `edit` for the parent.
//
// Nuxt UI components are stubbed via `global.stubs`. The pickers are stubbed
// as `defineComponent`s via `global.stubs` so we can drive them through v-model
// without reaching into the Nuxt UI runtime. Each stub exposes the same
// `data-testid` and emit contract the production code consumes.
//
// This spec is intentionally small — it focuses on the slideover's wiring
// (emit shapes, inline error routing, sales-picker visibility per mode). The
// pickers themselves have their own strict-TDD specs.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { defineComponent, h } from 'vue'
import { nextTick } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import DeliveryRouteUpsertSlideover from '../DeliveryRouteUpsertSlideover.vue'

// ─── @nuxt/ui stubs ──────────────────────────────────────────────────────────
const slideoverStub = {
  template:
    '<div data-testid="uslideover-stub" :data-ui-content="ui?.content" :data-ui-description="ui?.description"><slot /><slot name="body" /><slot name="footer" /></div>',
  props: ['open', 'title', 'description', 'side', 'inset', 'ui'],
  emits: ['update:open', 'after-leave'],
}

const formStub = {
  template:
    '<form data-testid="uform-stub" :id="id" @submit.prevent="onSubmit"><slot /></form>',
  props: ['schema', 'state', 'id'],
  emits: ['submit'],
  methods: {
    onSubmit(this: { $emit: (event: string, payload: unknown) => void; state: unknown }) {
      this.$emit('submit', { data: this.state })
    },
  },
}

const formFieldStub = {
  props: ['label', 'help', 'error', 'name', 'required'],
  template:
    '<label data-testid="uform-field-stub" :data-field-name="name" :data-field-error="error"><span>{{ label }}</span><slot /><p v-if="help" data-testid="uform-field-help">{{ help }}</p><p v-if="error" data-testid="uform-field-error">{{ error }}</p></label>',
}

const buttonStub = {
  props: ['disabled', 'loading', 'type', 'form', 'color', 'variant', 'label'],
  template:
    '<button v-bind="$attrs" :disabled="disabled" :form="form" :data-testid="$attrs[\'data-testid\']" @click="$emit(\'click\')"><slot />{{ label }}</button>',
  emits: ['click'],
}

const inputStub = {
  props: ['modelValue', 'disabled', 'type', 'placeholder', 'size'],
  emits: ['update:modelValue'],
  template:
    '<input :value="modelValue" :type="type" :placeholder="placeholder" @input="$emit(\'update:modelValue\', $event.target.value)" />',
}

const textareaStub = {
  props: ['modelValue', 'rows', 'placeholder', 'size'],
  emits: ['update:modelValue'],
  template:
    '<textarea :value="modelValue" :placeholder="placeholder" :rows="rows" data-testid="notes-textarea" @input="$emit(\'update:modelValue\', $event.target.value)" />',
}

// ─── Eligible-sales picker stub ──────────────────────────────────────────────
// The stub is rendered through the parent v-model; the parent receives
// update:selected events but the spec drives the model directly on the
// stub instance (via setProps on the wrapper). Exposes a `data-testid` root
// AND a unique marker data attribute so `findComponent` callers can locate it.
const eligibleSalesStub = defineComponent({
  name: 'EligibleSalesPicker',
  props: {
    modelValue: { type: Array, default: () => [] },
    error: { type: String, default: '' },
    conflictActive: { type: Boolean, default: false },
    conflictSaleIds: { type: Array as () => string[], default: () => [] },
    conflictAttempt: { type: Number, default: 0 },
  },
  emits: ['update:selected', 'update:validity', 'update:conflictActive'],
  template:
    '<div data-testid="eligible-sales-picker" data-stub="eligible-sales-picker" :data-count="modelValue.length" :data-error="error" :data-conflict="String(conflictActive)" :data-conflict-ids="conflictSaleIds.join(\',\')" :data-conflict-attempt="String(conflictAttempt)"><span>{{ error }}</span></div>',
})

// ─── Driver picker stub ──────────────────────────────────────────────────────
const driverStub = defineComponent({
  name: 'DriverPicker',
  props: { modelValue: { type: [String, null], default: null }, error: { type: String, default: '' } },
  emits: ['update:driverUserId'],
  template:
    '<div data-testid="driver-picker" data-stub="driver-picker" :data-value="modelValue" :data-error="error"><span>{{ error }}</span></div>',
})

const stubs = {
  USlideover: slideoverStub,
  Slideover: slideoverStub,
  UForm: formStub,
  Form: formStub,
  UFormField: formFieldStub,
  FormField: formFieldStub,
  UButton: buttonStub,
  Button: buttonStub,
  UInput: inputStub,
  Input: inputStub,
  UTextarea: textareaStub,
  Textarea: textareaStub,
  USelectMenu: { template: '<div data-testid="uselectmenu-stub"><slot /></div>', props: ['modelValue'], emits: ['update:modelValue'] },
  SelectMenu: { template: '<div data-testid="uselectmenu-stub"><slot /></div>', props: ['modelValue'], emits: ['update:modelValue'] },
  USelect: { template: '<select><option v-for="i in items" :key="i.value" :value="i.value">{{ i.label }}</option></select>', props: ['items'], emits: ['update:modelValue'] },
  Select: { template: '<select><option v-for="i in items" :key="i.value" :value="i.value">{{ i.label }}</option></select>', props: ['items'], emits: ['update:modelValue'] },
  UIcon: { template: '<span />' },
  Icon: { template: '<span />' },
  // The real pickers are STUBBED so the spec owns the v-model surface.
  EligibleSalesPicker: eligibleSalesStub,
  DriverPicker: driverStub,
}

vi.stubGlobal('useToast', () => ({ add: vi.fn() }))

function mountSlideover(props: Record<string, unknown> = {}) {
  setActivePinia(createPinia())
  return mount(DeliveryRouteUpsertSlideover, {
    props: { open: true, mode: 'create', ...props },
    global: { stubs },
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  setActivePinia(createPinia())
})

describe('DeliveryRouteUpsertSlideover — create mode (REQ-DRM-003..006)', () => {
  it('renders the sales picker, driver picker, and notes when mode="create"', async () => {
    const wrapper = mountSlideover({ mode: 'create' })
    await flushPromises()
    expect(wrapper.find('[data-testid="eligible-sales-picker"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="driver-picker"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="notes-textarea"]').exists()).toBe(true)
  })

  it('hides the sales picker in edit mode (REQ-DRM-007)', async () => {
    const wrapper = mountSlideover({
      mode: 'edit',
      routeId: 'route-1',
      initialNotes: 'Llevar cambio',
      initialDriverUserId: 'b1111111-1111-4111-8111-111111111111',
    })
    await flushPromises()
    expect(wrapper.find('[data-testid="eligible-sales-picker"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="driver-picker"]').exists()).toBe(true)
  })

  it('emits create with { saleIds, driverUserId } (no notes) after a valid create submission', async () => {
    const wrapper = mountSlideover({ mode: 'create' })
    await flushPromises()
    // Drive the v-models directly via the slideover's exposed test handles.
    // The slideover exposes `__testSelectedSaleIds` / `__testSelectedDriverUserId`
    // for the spec to set the local form state without reaching into the picker DOM.
    const vm = wrapper.vm as unknown as {
      __testSelectedSaleIds: { value: string[] }
      __testSelectedDriverUserId: { value: string | null }
    }
    vm.__testSelectedSaleIds.value = ['a1111111-1111-4111-8111-111111111111', 'a2222222-2222-4222-8222-222222222222']
    vm.__testSelectedDriverUserId.value = 'b1111111-1111-4111-8111-111111111111'
    await nextTick()
    await wrapper.find('form#create-delivery-route-form').trigger('submit')
    await flushPromises()

    const events = wrapper.emitted('create')
    expect(events).toBeTruthy()
    expect(events!.length).toBeGreaterThanOrEqual(1)
    const lastPayload = events![events!.length - 1]![0] as {
      saleIds: string[]
      driverUserId: string
      notes?: string
    }
    expect(lastPayload.saleIds).toEqual(['a1111111-1111-4111-8111-111111111111', 'a2222222-2222-4222-8222-222222222222'])
    expect(lastPayload.driverUserId).toBe('b1111111-1111-4111-8111-111111111111')
    expect(lastPayload.notes).toBeUndefined()
  })

  it('blocks submission when saleIds is empty — inline "Selecciona al menos una venta"', async () => {
    const wrapper = mountSlideover({ mode: 'create' })
    await flushPromises()
    const vm = wrapper.vm as unknown as {
      __testSelectedDriverUserId: { value: string | null }
    }
    vm.__testSelectedDriverUserId.value = 'b1111111-1111-4111-8111-111111111111'
    await nextTick()
    await wrapper.find('form#create-delivery-route-form').trigger('submit')
    await flushPromises()

    expect(wrapper.emitted('create')).toBeFalsy()
    expect(wrapper.text()).toMatch(/al menos una venta/i)
  })

  it('blocks submission when driverUserId is empty — inline driver picker error', async () => {
    const wrapper = mountSlideover({ mode: 'create' })
    await flushPromises()
    const vm = wrapper.vm as unknown as {
      __testSelectedSaleIds: { value: string[] }
    }
    vm.__testSelectedSaleIds.value = ['a1111111-1111-4111-8111-111111111111']
    await nextTick()
    await wrapper.find('form#create-delivery-route-form').trigger('submit')
    await flushPromises()

    expect(wrapper.emitted('create')).toBeFalsy()
    // The driver picker renders an inline error propagated through the `error` prop.
    const driverPicker = wrapper.find('[data-testid="driver-picker"]')
    expect(driverPicker.attributes('data-error')).toBeTruthy()
  })

  it('blocks submission when notes exceed 280 chars — inline "Máximo 280 caracteres"', async () => {
    const wrapper = mountSlideover({ mode: 'create' })
    await flushPromises()
    const vm = wrapper.vm as unknown as {
      __testSelectedSaleIds: { value: string[] }
      __testSelectedDriverUserId: { value: string | null }
      __testNotes: { value: string }
    }
    vm.__testSelectedSaleIds.value = ['a1111111-1111-4111-8111-111111111111']
    vm.__testSelectedDriverUserId.value = 'b1111111-1111-4111-8111-111111111111'
    await nextTick()
    const textarea = wrapper.find('[data-testid="notes-textarea"]')
    expect(textarea.exists()).toBe(true)
    const tooLong = 'x'.repeat(281)
    await textarea.setValue(tooLong)
    await nextTick()
    await wrapper.find('form#create-delivery-route-form').trigger('submit')
    await flushPromises()

    expect(wrapper.emitted('create')).toBeFalsy()
    expect(wrapper.text()).toMatch(/280/)
  })
})

// Audit ENVIOS-12: an empty «Crear ruta» showed each message twice and «Invalid uuid» under Repartidor.
describe('DeliveryRouteUpsertSlideover — one Spanish message per field (ENVIOS-12)', () => {
  it('an empty create shows «Selecciona al menos una venta» and «Selecciona un repartidor» once each, never «Invalid uuid»', async () => {
    const wrapper = mountSlideover({ mode: 'create' })
    await flushPromises()
    await wrapper.find('form#create-delivery-route-form').trigger('submit')
    await flushPromises()
    const text = wrapper.text()
    expect(text.match(/Selecciona al menos una venta/g)).toHaveLength(1)
    expect(text.match(/Selecciona un repartidor/g)).toHaveLength(1)
    expect(text).not.toMatch(/invalid/i)
  })
})

describe('DeliveryRouteUpsertSlideover — clean field errors are undefined (not empty string)', () => {
  it('starts with all field errors absent/undefined on first render', async () => {
    const wrapper = mountSlideover({ mode: 'create' })
    await flushPromises()
    // Clean field state must be `undefined`, NOT `''` — an empty string is
    // truthy for UFormField's `error` prop and paints an invalid ring on a
    // clean field (the root cause of the original bug).
    const fields = wrapper.findAll('[data-testid="uform-field-stub"]')
    expect(fields.length).toBe(3)
    for (const field of fields) {
      expect(field.attributes('data-field-error')).toBeUndefined()
    }
    // Picker `error` props must not surface any message on clean state (the
    // pickers' prop default is '', which is falsy and renders no error block).
    expect(wrapper.find('[data-testid="eligible-sales-picker"]').attributes('data-error')).toBeFalsy()
    expect(wrapper.find('[data-testid="driver-picker"]').attributes('data-error')).toBeFalsy()
    // No inline error blocks rendered.
    expect(wrapper.find('[data-testid="uform-field-error"]').exists()).toBe(false)
  })

  it('reverts inline errors to undefined when the slideover is reopened', async () => {
    const wrapper = mountSlideover({ mode: 'create' })
    await flushPromises()
    // Empty submit → real inline errors on the sales + driver fields.
    await wrapper.find('form#create-delivery-route-form').trigger('submit')
    await flushPromises()
    expect(wrapper.find('[data-testid="uform-field-stub"][data-field-name="saleIds"]').attributes('data-field-error')).toBeTruthy()
    expect(wrapper.find('[data-testid="uform-field-stub"][data-field-name="driverUserId"]').attributes('data-field-error')).toBeTruthy()
    // Close + reopen → the open-reset watcher clears errors back to undefined.
    await wrapper.setProps({ open: false })
    await wrapper.setProps({ open: true })
    await flushPromises()
    const reopened = wrapper.findAll('[data-testid="uform-field-stub"]')
    for (const field of reopened) {
      expect(field.attributes('data-field-error')).toBeUndefined()
    }
  })
})

describe('DeliveryRouteUpsertSlideover — edit mode (REQ-DRM-007)', () => {
  it('renders the driver picker and notes when mode="edit"', async () => {
    const wrapper = mountSlideover({
      mode: 'edit',
      routeId: 'route-1',
      initialNotes: 'Llevar cambio',
      initialDriverUserId: 'b1111111-1111-4111-8111-111111111111',
    })
    await flushPromises()
    expect(wrapper.find('[data-testid="driver-picker"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="eligible-sales-picker"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="notes-textarea"]').exists()).toBe(true)
  })

  it('prefills notes from initialNotes when provided', async () => {
    const wrapper = mountSlideover({
      mode: 'edit',
      routeId: 'route-1',
      initialNotes: 'Llevar cambio',
      initialDriverUserId: 'b1111111-1111-4111-8111-111111111111',
    })
    await flushPromises()
    const textarea = wrapper.find('[data-testid="notes-textarea"]')
    expect(textarea.exists()).toBe(true)
    expect((textarea.element as HTMLTextAreaElement).value).toBe('Llevar cambio')
  })

  it('emits edit with { driverUserId, notes } after a valid edit submission', async () => {
    const wrapper = mountSlideover({
      mode: 'edit',
      routeId: 'route-1',
      initialNotes: 'Llevar cambio',
      initialDriverUserId: 'b1111111-1111-4111-8111-111111111111',
    })
    await flushPromises()
    await wrapper.find('form#edit-delivery-route-form').trigger('submit')
    await flushPromises()

    const events = wrapper.emitted('edit')
    expect(events).toBeTruthy()
    const lastPayload = events![events!.length - 1]![0] as {
      driverUserId?: string
      notes?: string | null
    }
    expect(lastPayload.driverUserId).toBe('b1111111-1111-4111-8111-111111111111')
    expect(lastPayload.notes).toBe('Llevar cambio')
  })

  it('emits edit with notes=null when the user clears the notes field (REQ-DRM-005)', async () => {
    const wrapper = mountSlideover({
      mode: 'edit',
      routeId: 'route-1',
      initialNotes: 'Llevar cambio',
      initialDriverUserId: 'b1111111-1111-4111-8111-111111111111',
    })
    await flushPromises()
    const vm = wrapper.vm as unknown as {
      __testNotes: { value: string }
    }
    vm.__testNotes.value = ''
    await nextTick()
    await wrapper.find('form#edit-delivery-route-form').trigger('submit')
    await flushPromises()

    const events = wrapper.emitted('edit')
    expect(events).toBeTruthy()
    const lastPayload = events![events!.length - 1]![0] as {
      driverUserId?: string
      notes?: string | null
    }
    expect(lastPayload.notes).toBeNull()
  })

  it('blocks submission when driverUserId is empty in edit mode', async () => {
    const wrapper = mountSlideover({
      mode: 'edit',
      routeId: 'route-1',
      initialNotes: 'Llevar cambio',
      initialDriverUserId: null,
    })
    await flushPromises()
    await wrapper.find('form#edit-delivery-route-form').trigger('submit')
    await flushPromises()
    expect(wrapper.emitted('edit')).toBeFalsy()
    // The driver picker renders an inline error propagated through the `error` prop.
    const driverPicker = wrapper.find('[data-testid="driver-picker"]')
    expect(driverPicker.attributes('data-error')).toBeTruthy()
  })
})

describe('DeliveryRouteUpsertSlideover — payload shape (TRIANGULATE)', () => {
  it('create payload contains ONLY saleIds, driverUserId, notes (whitelist)', async () => {
    const wrapper = mountSlideover({ mode: 'create' })
    await flushPromises()
    const vm = wrapper.vm as unknown as {
      __testSelectedSaleIds: { value: string[] }
      __testSelectedDriverUserId: { value: string | null }
    }
    vm.__testSelectedSaleIds.value = ['a1111111-1111-4111-8111-111111111111', 'a2222222-2222-4222-8222-222222222222']
    vm.__testSelectedDriverUserId.value = 'b1111111-1111-4111-8111-111111111111'
    await nextTick()
    await wrapper.find('form#create-delivery-route-form').trigger('submit')
    await flushPromises()
    const events = wrapper.emitted('create')
    expect(events).toBeTruthy()
    const lastPayload = events![events!.length - 1]![0] as Record<string, unknown>
    const keys = Object.keys(lastPayload).sort()
    expect(keys.every((k) => ['saleIds', 'driverUserId', 'notes'].includes(k))).toBe(true)
  })

  it('edit payload contains ONLY driverUserId, notes (saleIds MUST NOT appear)', async () => {
    const wrapper = mountSlideover({
      mode: 'edit',
      routeId: 'route-1',
      initialNotes: 'Llevar cambio',
      initialDriverUserId: 'b1111111-1111-4111-8111-111111111111',
    })
    await flushPromises()
    await wrapper.find('form#edit-delivery-route-form').trigger('submit')
    await flushPromises()
    const events = wrapper.emitted('edit')
    expect(events).toBeTruthy()
    const lastPayload = events![events!.length - 1]![0] as Record<string, unknown>
    const keys = Object.keys(lastPayload).sort()
    expect(keys.every((k) => ['driverUserId', 'notes'].includes(k))).toBe(true)
    expect(keys).not.toContain('saleIds')
  })
})

// ─── T3 S2 — inline create conflict is forwarded to the picker ──────────────
// The slideover OWNS the selection; on a 409 it must keep the form + selection
// intact and forward the conflict to the picker so the alert + reasons render.
describe('DeliveryRouteUpsertSlideover — inline create conflict (S2)', () => {
  it('forwards the conflict state + ids to the picker', async () => {
    const wrapper = mountSlideover({
      mode: 'create',
      createConflict: true,
      conflictSaleIds: ['a1111111-1111-4111-8111-111111111111'],
    })
    await flushPromises()
    const picker = wrapper.find('[data-testid="eligible-sales-picker"]')
    expect(picker.attributes('data-conflict')).toBe('true')
    expect(picker.attributes('data-conflict-ids')).toContain('a1111111-1111-4111-8111-111111111111')
  })

  it('forwards the monotonic conflictAttempt signal to the picker (fix 4)', async () => {
    const wrapper = mountSlideover({
      mode: 'create',
      createConflict: true,
      conflictSaleIds: ['a1111111-1111-4111-8111-111111111111'],
      conflictAttempt: 3,
    })
    await flushPromises()
    expect(
      wrapper.find('[data-testid="eligible-sales-picker"]').attributes('data-conflict-attempt'),
    ).toBe('3')
  })

  it('preserves the current selection when a conflict arrives', async () => {
    const wrapper = mountSlideover({ mode: 'create' })
    await flushPromises()
    const vm = wrapper.vm as unknown as {
      __testSelectedSaleIds: { value: string[] }
    }
    vm.__testSelectedSaleIds.value = ['a1111111-1111-4111-8111-111111111111']
    await nextTick()

    await wrapper.setProps({ createConflict: true, conflictSaleIds: ['a1111111-1111-4111-8111-111111111111'] })
    await flushPromises()

    const picker = wrapper.find('[data-testid="eligible-sales-picker"]')
    // The selection is NOT silently removed by the conflict.
    expect(picker.attributes('data-count')).toBe('1')
    expect(vm.__testSelectedSaleIds.value).toEqual(['a1111111-1111-4111-8111-111111111111'])
  })

  it('renders no conflict state on a clean create form', async () => {
    const wrapper = mountSlideover({ mode: 'create' })
    await flushPromises()
    const picker = wrapper.find('[data-testid="eligible-sales-picker"]')
    expect(picker.attributes('data-conflict')).toBe('false')
    expect(picker.attributes('data-conflict-ids')).toBe('')
  })

  it('forwards the picker conflict-cleared signal to update:createConflict', async () => {
    const wrapper = mountSlideover({ mode: 'create', createConflict: true, conflictSaleIds: ['a1'] })
    await flushPromises()
    wrapper.findComponent(eligibleSalesStub).vm.$emit('update:conflictActive', false)
    await nextTick()
    expect(wrapper.emitted('update:createConflict')).toBeTruthy()
    expect(wrapper.emitted('update:createConflict')![0]).toEqual([false])
  })
})

// ─── Finding 3: block submit on a known-stale/invalid selection ─────────────
describe('DeliveryRouteUpsertSlideover — invalid selection blocks create (finding 3)', () => {
  const SALE = 'a1111111-1111-4111-8111-111111111111'
  const DRIVER = 'b1111111-1111-4111-8111-111111111111'

  async function primeValidForm(wrapper: ReturnType<typeof mountSlideover>) {
    const vm = wrapper.vm as unknown as {
      __testSelectedSaleIds: { value: string[] }
      __testSelectedDriverUserId: { value: string | null }
    }
    vm.__testSelectedSaleIds.value = [SALE]
    vm.__testSelectedDriverUserId.value = DRIVER
    await nextTick()
  }

  it('blocks submission and shows actionable feedback while the picker reports an invalid selection', async () => {
    const wrapper = mountSlideover({ mode: 'create' })
    await flushPromises()
    await primeValidForm(wrapper)
    wrapper.findComponent(eligibleSalesStub).vm.$emit('update:validity', {
      valid: false,
      invalidSaleIds: [SALE],
    })
    await nextTick()

    await wrapper.find('form#create-delivery-route-form').trigger('submit')
    await flushPromises()

    expect(wrapper.emitted('create')).toBeFalsy()
    expect(wrapper.text()).toMatch(/no están disponibles|actualiza la disponibilidad/i)
    // Selection is preserved (never silently removed).
    expect(
      (wrapper.vm as unknown as { __testSelectedSaleIds: { value: string[] } })
        .__testSelectedSaleIds.value,
    ).toEqual([SALE])
  })

  it('allows submission once the picker reports the selection valid again', async () => {
    const wrapper = mountSlideover({ mode: 'create' })
    await flushPromises()
    await primeValidForm(wrapper)
    wrapper.findComponent(eligibleSalesStub).vm.$emit('update:validity', {
      valid: false,
      invalidSaleIds: [SALE],
    })
    await nextTick()
    await wrapper.find('form#create-delivery-route-form').trigger('submit')
    await flushPromises()
    expect(wrapper.emitted('create')).toBeFalsy()

    wrapper.findComponent(eligibleSalesStub).vm.$emit('update:validity', {
      valid: true,
      invalidSaleIds: [],
    })
    await nextTick()
    await wrapper.find('form#create-delivery-route-form').trigger('submit')
    await flushPromises()

    expect(wrapper.emitted('create')).toBeTruthy()
  })
})

describe('DeliveryRouteUpsertSlideover — design-system portal (visual adaptation)', () => {
  it.each(['create', 'edit'] as const)('teleports the %s panel inside the delivery-routes form theme boundary', async (mode) => {
    const wrapper = mountSlideover({ mode, routeId: 'r1' })
    await flushPromises()
    const content = wrapper.find('[data-testid="uslideover-stub"]').attributes('data-ui-content') ?? ''
    for (const marker of ['hf-theme', 'hf-ui', 'hf-form-overlay', 'delivery-routes-form-portal']) {
      expect(content.split(' ')).toContain(marker)
    }
  })

  it('paints the submit action with the shared primary pairing', async () => {
    const wrapper = mountSlideover({ mode: 'create' })
    await flushPromises()
    const submit = wrapper.findAll('button').find((b) => b.text() === 'Crear ruta')
    expect(submit?.classes()).toContain('hf-primary-control')
  })
})

describe('DeliveryRouteUpsertSlideover — text diet', () => {
  it('shows no permanent help text under the fields', async () => {
    const wrapper = mountSlideover({ mode: 'create' })
    await flushPromises()
    expect(wrapper.find('[data-testid="uform-field-help"]').exists()).toBe(false)
  })

  it('keeps the description for assistive tech only and drops the redundant Cancelar button', async () => {
    const wrapper = mountSlideover({ mode: 'create' })
    await flushPromises()
    expect(wrapper.get('[data-testid="uslideover-stub"]').attributes('data-ui-description')).toBe('sr-only')
    expect(wrapper.findAll('button').map((b) => b.text())).toEqual(['Crear ruta'])
  })

  it('shows the notes counter only from 90% of the limit, warning first and danger at the limit', async () => {
    const wrapper = mountSlideover({ mode: 'create' })
    await flushPromises()
    const textarea = wrapper.get('[data-testid="notes-textarea"]')
    await textarea.setValue('a'.repeat(251))
    expect(wrapper.find('[data-testid="notes-counter"]').exists()).toBe(false)
    await textarea.setValue('a'.repeat(252))
    const counter = wrapper.get('[data-testid="notes-counter"]')
    expect(counter.text()).toBe('252 / 280')
    expect(counter.attributes('aria-live')).toBe('polite')
    expect(counter.classes()).not.toContain('is-limit')
    await textarea.setValue('a'.repeat(280))
    expect(wrapper.get('[data-testid="notes-counter"]').classes()).toContain('is-limit')
  })
})
