// reserved-stock T2 (handoff 70 §8.2): «Autorizar venta de stock apartado». Same dialog, approvers of
// purpose RESERVED_STOCK, no reason, and the charge re-sent with `reservedStockApproval`. Risk item 2:
// the PIN is blanked from the sent body and the axios error after success AND failure.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import ManagerApprovalDialog from '../ManagerApprovalDialog.vue'
import { loadApprovers } from '../../../api/approval.api'
import type { ApproverOption } from '../../../interfaces/approval.types'

vi.mock('../../../api/approval.api', () => ({ loadApprovers: vi.fn() }))

const auth = {
  user: { id: 'u-me', name: 'Paola Gómez', email: 'p@x.mx' },
  userCan: vi.fn((action: string, subject: string) => action === 'approve' && subject === 'ReservedStockOverride'),
}
vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => auth }))

const PIN = '4321'
const APPROVERS: ApproverOption[] = [
  { id: 'u-ana', name: 'Ana López', hasPin: true, lockedUntil: null },
  { id: 'u-me', name: 'Paola Gómez', hasPin: true, lockedUntil: null },
]

const inputStub = {
  inheritAttrs: false,
  props: ['modelValue'],
  emits: ['update:modelValue'],
  template: '<input v-bind="$attrs" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
}
const stubs = {
  UModal: { props: ['title', 'description'], template: '<div><h2>{{ title }}</h2><p>{{ description }}</p><slot name="body" /><slot name="footer" /></div>' },
  UButton: {
    props: ['label', 'disabled', 'loading'],
    emits: ['click'],
    template: '<button type="button" :disabled="disabled" @click="$emit(\'click\')">{{ label }}<slot /></button>',
  },
  UInput: inputStub,
  // Like Nuxt's field: the #error slot renders under the input when there is an error.
  UFormField: { props: ['label', 'error'], template: '<div><span>{{ label }}</span><slot /><div v-if="typeof error === \'string\' && error" :id="`${label}-error`"><slot name="error" :error="error">{{ error }}</slot></div></div>' },
  UAlert: { props: ['description'], template: '<p role="alert">{{ description }}</p>' },
  UIcon: { template: '<i />' },
}
Object.assign(stubs, { Modal: stubs.UModal, Button: stubs.UButton, Input: stubs.UInput, FormField: stubs.UFormField, Alert: stubs.UAlert, Icon: stubs.UIcon })

const mounted: VueWrapper[] = []

async function openDialog(send = vi.fn().mockResolvedValue({ ok: true }), body: Record<string, unknown> = { method: 'cash', amountCents: 6000 }) {
  vi.mocked(loadApprovers).mockResolvedValue({ approvers: APPROVERS, source: 'approvers' })
  const wrapper = mount(ManagerApprovalDialog, {
    props: { open: true, reservedStock: { available: 2, reservedForDeferredSales: 8 }, body, send },
    global: { stubs },
    attachTo: document.body,
  })
  mounted.push(wrapper)
  await flushPromises()
  return { wrapper, send }
}

const confirm = (wrapper: VueWrapper) => wrapper.findAll('button').find((b) => b.text() === 'Autorizar y cobrar')!

async function fillAndConfirm(wrapper: VueWrapper) {
  await wrapper.get('[data-testid="approver-u-ana"]').trigger('click')
  await wrapper.get('[data-testid="approval-pin"]').setValue(PIN)
  await confirm(wrapper).trigger('click')
  await flushPromises()
}

function rejection(status: number, data: Record<string, unknown>) {
  return Object.assign(new Error('Request failed'), {
    isAxiosError: true,
    response: { status, data },
    config: { data: JSON.stringify({ reservedStockApproval: { approverUserId: 'u-ana', pin: PIN } }) },
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  auth.userCan.mockImplementation((action: string, subject: string) => action === 'approve' && subject === 'ReservedStockOverride')
})
afterEach(() => {
  mounted.splice(0).forEach((wrapper) => wrapper.unmount())
  document.body.innerHTML = ''
})

// The emitted DOM events carry timestamps (`_vts`, `timeStamp`) that can contain the PIN digits by
// chance; leave them out so the check only looks at what the dialog emits.
function emittedText(wrapper: { emitted: () => Record<string, unknown[]> }): string {
  return JSON.stringify(wrapper.emitted(), (key, value) => (key === '_vts' || key === 'timeStamp' ? undefined : value))
}

describe('ManagerApprovalDialog — reserved stock', () => {
  it('asks for RESERVED_STOCK approvers, explains the figures and has no reason field', async () => {
    const { wrapper } = await openDialog()
    expect(loadApprovers).toHaveBeenCalledWith('RESERVED_STOCK')
    expect(wrapper.find('h2').text()).toBe('Autorizar venta de stock apartado')
    const summary = wrapper.get('[data-testid="approval-summary"]').text()
    expect(summary).toContain('Solo hay 2 disponibles; 8 están apartados para ventas por entregar.')
    expect(summary).toContain('faltante')
    expect(wrapper.find('[data-testid="approval-reason"]').exists()).toBe(false)
    // approve:ReservedStockOverride preselects the current user.
    expect(wrapper.get('[data-testid="approver-u-me"]').attributes('aria-checked')).toBe('true')
  })

  it('re-sends the SAME charge body plus reservedStockApproval once, then blanks the PIN', async () => {
    const body = { method: 'cash', amountCents: 6000 }
    const sent: string[] = []
    const send = vi.fn(async (value: unknown) => {
      sent.push(JSON.stringify(value))
      return { ok: true }
    })
    const { wrapper } = await openDialog(send, body)
    await fillAndConfirm(wrapper)
    expect(send).toHaveBeenCalledTimes(1)
    expect(JSON.parse(sent[0]!)).toEqual({
      method: 'cash',
      amountCents: 6000,
      reservedStockApproval: { approverUserId: 'u-ana', pin: PIN },
    })
    expect(body).toEqual({ method: 'cash', amountCents: 6000 })
    expect(JSON.stringify(send.mock.calls)).not.toContain(PIN)
    expect(emittedText(wrapper)).not.toContain(PIN)
    expect(wrapper.emitted('approved')).toHaveLength(1)
  })

  it('on a wrong PIN shows it inline, blanks the body PIN and drops the axios config.data', async () => {
    const error = rejection(422, { error: 'APPROVAL_PIN_INVALID', remainingAttempts: 4 })
    const send = vi.fn().mockRejectedValue(error)
    const { wrapper } = await openDialog(send)
    await fillAndConfirm(wrapper)
    expect(wrapper.get('[data-testid="approval-error"]').text()).toContain('PIN incorrecto')
    expect(JSON.stringify(send.mock.calls)).not.toContain(PIN)
    expect(JSON.stringify(error.config)).not.toContain(PIN)
    expect((wrapper.get('[data-testid="approval-pin"]').element as HTMLInputElement).value).toBe('')
  })

  it('names the reserved-stock permission when the approver is not allowed', async () => {
    const { wrapper } = await openDialog(vi.fn().mockRejectedValue(rejection(422, { error: 'APPROVAL_NOT_ALLOWED' })))
    await fillAndConfirm(wrapper)
    expect(wrapper.get('[data-testid="approval-error"]').text()).toBe(
      'Ana López no puede autorizar la venta de stock apartado en esta sucursal. Elige a otra persona.',
    )
  })

  it('says who to ask when nobody can approve', async () => {
    vi.mocked(loadApprovers).mockResolvedValue({ approvers: [], source: 'approvers' })
    const wrapper = mount(ManagerApprovalDialog, {
      props: { open: true, reservedStock: { available: 0, reservedForDeferredSales: 3 }, body: {}, send: vi.fn() },
      global: { stubs },
    })
    mounted.push(wrapper)
    await flushPromises()
    expect(wrapper.get('[data-testid="approvers-empty"]').text()).toContain('«Autorizar la venta de stock apartado»')
  })
})
