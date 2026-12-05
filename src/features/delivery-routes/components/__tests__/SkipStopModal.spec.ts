// SkipStopModal.spec.ts — handoff 48 §4 (D25 / ENVIOS-17): «No entregada» needs a reason (3–500
// chars after trimming). The dialog owns the mutation call; a failure keeps it open with the reason.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import SkipStopModal from '../SkipStopModal.vue'
import { DELIVERY_ROUTE_STOP_ACTION_REASON_MAP } from '../../interfaces/errors'
import type { DeliveryRouteStop } from '../../interfaces/delivery-route.types'

const skipMock = vi.fn()
vi.mock('../../composables/useSkipStop', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../composables/useSkipStop')>()),
  useSkipStop: () => ({ mutateAsync: skipMock, isPending: ref(false), error: ref(null) }),
}))

const UModal = defineComponent({
  name: 'UModal', props: { open: Boolean, title: String, description: String, dismissible: Boolean, close: Boolean, ui: Object }, emits: ['update:open'],
  setup(props, { slots }) { return () => (props.open ? h('div', { 'data-testid': 'skip-modal' }, [h('h2', props.title), slots.body?.(), slots.footer?.()]) : null) },
})
const UButton = defineComponent({
  name: 'UButton', inheritAttrs: false, props: { label: String, disabled: Boolean, loading: Boolean, color: String, variant: String, size: String }, emits: ['click'],
  setup(props, { attrs, emit, slots }) { return () => h('button', { ...attrs, type: 'button', disabled: props.disabled, onClick: () => emit('click') }, props.label ?? slots.default?.()) },
})
const UTextarea = defineComponent({
  name: 'UTextarea', inheritAttrs: false, props: { modelValue: String, disabled: Boolean }, emits: ['update:modelValue'],
  setup(props, { attrs, emit }) { return () => h('textarea', { ...attrs, value: props.modelValue, onInput: (e: Event) => emit('update:modelValue', (e.target as HTMLTextAreaElement).value) }) },
})
const UFormField = defineComponent({ name: 'UFormField', props: { label: String, error: [String, Boolean], hint: String }, setup(props, { slots }) { return () => h('label', [props.label, slots.default?.(), props.error ? h('p', { 'data-testid': 'field-error' }, String(props.error)) : null]) } })

const STOP = { id: 'stop-1', saleId: 'sale-1', saleFolio: 'A-1', sortOrder: 1, status: 'PENDING', checkedInAt: null, completedAt: null, customer: { id: 'c', name: 'Ana', email: null }, shippingAddress: null } as DeliveryRouteStop

function mountModal() {
  return mount(SkipStopModal, {
    props: { open: true, routeId: 'route-1', stop: STOP },
    global: { stubs: { UModal, Modal: UModal, UButton, Button: UButton, UTextarea, Textarea: UTextarea, UFormField, FormField: UFormField, UIcon: { template: '<i />' }, Icon: { template: '<i />' } } },
  })
}

beforeEach(() => { skipMock.mockReset() })

describe('SkipStopModal', () => {
  it('names the stop and blocks the submit until the reason has 3+ characters (trimmed)', async () => {
    const w = mountModal()
    expect(w.text()).toContain('Ana')
    const submit = () => w.get('[data-testid="skip-stop-submit"]')
    expect(submit().attributes('disabled')).toBeDefined()
    await w.get('[data-testid="skip-stop-reason"]').setValue('  ab  ')
    expect(submit().attributes('disabled')).toBeDefined()
    await w.get('[data-testid="skip-stop-reason"]').setValue('Cliente ausente')
    expect(submit().attributes('disabled')).toBeUndefined()
  })

  it('a quick reason fills the field', async () => {
    const w = mountModal()
    await w.get('[data-testid="skip-stop-quick-reason-0"]').trigger('click')
    expect((w.get('[data-testid="skip-stop-reason"]').element as HTMLTextAreaElement).value.length).toBeGreaterThan(2)
  })

  it('more than 500 characters is refused before the request', async () => {
    const w = mountModal()
    await w.get('[data-testid="skip-stop-reason"]').setValue('x'.repeat(501))
    expect(w.get('[data-testid="skip-stop-submit"]').attributes('disabled')).toBeDefined()
    expect(w.text()).toContain('500')
  })

  it('submits the trimmed reason, emits skipped and closes', async () => {
    skipMock.mockResolvedValue({})
    const w = mountModal()
    await w.get('[data-testid="skip-stop-reason"]').setValue('  Cliente ausente ')
    await w.get('[data-testid="skip-stop-submit"]').trigger('click')
    await flushPromises()
    expect(skipMock).toHaveBeenCalledWith({ id: 'route-1', stopId: 'stop-1', reason: 'Cliente ausente' })
    expect(w.emitted('skipped')).toHaveLength(1)
    expect(w.emitted('update:open')?.slice(-1)[0]).toEqual([false])
  })

  it('a 422 keeps the dialog open with the Spanish reason', async () => {
    skipMock.mockRejectedValue({ response: { status: 422, data: { error: 'DELIVERY_ROUTE_INVALID_TRANSITION', details: { reason: 'SKIP_NOT_ACTIVE' } } } })
    const w = mountModal()
    await w.get('[data-testid="skip-stop-reason"]').setValue('Cliente ausente')
    await w.get('[data-testid="skip-stop-submit"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="skip-stop-error"]').text()).toBe(DELIVERY_ROUTE_STOP_ACTION_REASON_MAP.SKIP_NOT_ACTIVE)
    expect(w.emitted('update:open')).toBeUndefined()
  })
})
