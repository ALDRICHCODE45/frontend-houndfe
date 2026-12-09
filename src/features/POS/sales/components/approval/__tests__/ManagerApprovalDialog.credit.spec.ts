// customer-credit T1 (handoff 72 §5.2): «Autorizar venta a crédito». Same dialog, approvers of purpose
// CREDIT_LIMIT, no reason, and the charge re-sent with `creditApproval`. Risk item 2: the PIN is
// blanked from the sent body and the axios error after success AND failure.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import ManagerApprovalDialog from '../ManagerApprovalDialog.vue'
import { loadApprovers } from '../../../api/approval.api'
import type { ApproverOption } from '../../../interfaces/approval.types'
import type { CreditRefusal } from '../../../utils/creditCharge.utils'

vi.mock('../../../api/approval.api', () => ({ loadApprovers: vi.fn() }))

const auth = {
  user: { id: 'u-me', name: 'Paola Gómez', email: 'p@x.mx' },
  userCan: vi.fn((action: string, subject: string) => action === 'approve' && subject === 'CreditLimitOverride'),
}
vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => auth }))

const PIN = '4321'
const CREDIT: CreditRefusal = {
  code: 'CREDIT_LIMIT_EXCEEDED',
  reasons: ['OVER_LIMIT'],
  limitCents: 1000,
  openDebtCents: 0,
  requestedCents: 2000,
  overdueDebtCents: 0,
  availableCents: 1000,
  pinOverrideAllowed: true,
}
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
    props: { open: true, credit: CREDIT, body, send },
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
    config: { data: JSON.stringify({ creditApproval: { approverUserId: 'u-ana', pin: PIN } }) },
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  auth.userCan.mockImplementation((action: string, subject: string) => action === 'approve' && subject === 'CreditLimitOverride')
})
afterEach(() => {
  mounted.splice(0).forEach((wrapper) => wrapper.unmount())
  document.body.innerHTML = ''
})

describe('ManagerApprovalDialog — credit', () => {
  it('asks for CREDIT_LIMIT approvers, shows the handoff summary and has no reason field', async () => {
    const { wrapper } = await openDialog()
    expect(loadApprovers).toHaveBeenCalledWith('CREDIT_LIMIT')
    expect(wrapper.find('h2').text()).toBe('Autorizar venta a crédito')
    expect(wrapper.get('[data-testid="approval-summary"]').text()).toContain(
      'El cliente supera su límite de crédito: disponible $10.00, esta venta $20.00.',
    )
    expect(wrapper.find('[data-testid="approval-reason"]').exists()).toBe(false)
    // approve:CreditLimitOverride preselects the current user.
    expect(wrapper.get('[data-testid="approver-u-me"]').attributes('aria-checked')).toBe('true')
  })

  it('re-sends the SAME charge body plus creditApproval once, then blanks the PIN', async () => {
    const body = { method: 'credit', amountCents: 0 }
    const sent: string[] = []
    const send = vi.fn(async (value: unknown) => {
      sent.push(JSON.stringify(value))
      return { ok: true }
    })
    const { wrapper } = await openDialog(send, body)
    await fillAndConfirm(wrapper)
    expect(send).toHaveBeenCalledTimes(1)
    expect(JSON.parse(sent[0]!)).toEqual({ method: 'credit', amountCents: 0, creditApproval: { approverUserId: 'u-ana', pin: PIN } })
    expect(body).toEqual({ method: 'credit', amountCents: 0 })
    expect((send.mock.calls[0]![0] as { creditApproval: { pin: string } }).creditApproval.pin).toBe('')
    expect(JSON.stringify(wrapper.emitted())).not.toContain(PIN)
  })

  it('on a wrong PIN shows it inline, blanks the body PIN and drops the axios config.data', async () => {
    const error = rejection(422, { error: 'APPROVAL_PIN_INVALID', remainingAttempts: 2 })
    const send = vi.fn().mockRejectedValue(error)
    const { wrapper } = await openDialog(send)
    await fillAndConfirm(wrapper)
    expect(wrapper.get('[data-testid="approval-error"]').text()).toContain('PIN incorrecto')
    expect((send.mock.calls[0]![0] as { creditApproval: { pin: string } }).creditApproval.pin).toBe('')
    expect(JSON.stringify(error.config)).not.toContain(PIN)
  })

  it('names the credit permission when the approver is not allowed, and when nobody can approve', async () => {
    const { wrapper } = await openDialog(vi.fn().mockRejectedValue(rejection(422, { error: 'APPROVAL_NOT_ALLOWED' })))
    await fillAndConfirm(wrapper)
    expect(wrapper.get('[data-testid="approval-error"]').text()).toBe(
      'Ana López no puede autorizar ventas a crédito sobre el límite en esta sucursal. Elige a otra persona.',
    )
    vi.mocked(loadApprovers).mockResolvedValue({ approvers: [], source: 'approvers' })
    const empty = mount(ManagerApprovalDialog, { props: { open: true, credit: CREDIT, body: {}, send: vi.fn() }, global: { stubs } })
    mounted.push(empty)
    await flushPromises()
    expect(empty.get('[data-testid="approvers-empty"]').text()).toContain(
      '«Autorizar ventas a crédito sobre el límite o con deuda vencida»',
    )
  })
})

// Live audit M6, M7, M8, L3.
describe('ManagerApprovalDialog — live audit', () => {
  it('a wrong PIN names the approver, marks the field invalid, links it and is announced', async () => {
    const { wrapper } = await openDialog(vi.fn().mockRejectedValue(rejection(422, { error: 'APPROVAL_PIN_INVALID', remainingAttempts: 4 })))
    await fillAndConfirm(wrapper)
    const error = wrapper.get('[data-testid="approval-error"]')
    expect(error.text()).toBe('PIN incorrecto de Ana López. Quedan 4 intentos antes de que se bloquee 15 minutos.')
    const pin = wrapper.get('[data-testid="approval-pin"]')
    expect(pin.attributes('aria-invalid')).toBe('true')
    // The message is the live region under the PIN; the field owns aria-describedby (checked with the
    // real UFormField below and in ManagerApprovalDialog.aria.spec).
    expect(error.attributes('role')).toBe('alert')
    expect(error.text()).toContain('PIN incorrecto de Ana López')
  })

  it('a step reopened by the server shows its initialError under the PIN from the start', async () => {
    vi.mocked(loadApprovers).mockResolvedValue({ approvers: APPROVERS, source: 'approvers' })
    const wrapper = mount(ManagerApprovalDialog, {
      props: { open: true, credit: CREDIT, body: {}, send: vi.fn(), initialError: 'PIN incorrecto de Ana López.' },
      global: { stubs },
      attachTo: document.body,
    })
    mounted.push(wrapper)
    await flushPromises()
    const error = wrapper.get('[data-testid="approval-error"]')
    expect(error.text()).toBe('PIN incorrecto de Ana López.')
    expect(error.attributes('role')).toBe('alert')
    expect(wrapper.get('[data-testid="approval-pin"]').attributes('aria-invalid')).toBe('true')
  })

  it('focuses the PIN field when it opens with an approver preselected', async () => {
    const { wrapper } = await openDialog()
    expect(wrapper.get('[data-testid="approver-u-me"]').attributes('aria-checked')).toBe('true')
    expect(document.activeElement).toBe(wrapper.get('[data-testid="approval-pin"]').element)
  })

  it('the footer buttons are 44px controls', async () => {
    const { wrapper } = await openDialog()
    for (const label of ['Cancelar', 'Autorizar y cobrar']) {
      expect(wrapper.findAll('button').find((b) => b.text() === label)!.classes()).toContain('min-h-11')
    }
  })

  it('the summary is a sentence: «…: disponible $10.00, esta venta $20.00.»', async () => {
    const { wrapper } = await openDialog()
    expect(wrapper.get('[data-testid="approval-summary"]').text()).toContain(
      'El cliente supera su límite de crédito: disponible $10.00, esta venta $20.00.',
    )
  })
})

// Live audit M7 (found live): with the REAL Nuxt field, a plain aria-invalid was overridden by the
// form field state. The error goes through the field (`:error` + #error, UX audit 3.6), so the field's
// own error state keeps aria-invalid="true" on the input and links the message.
describe('ManagerApprovalDialog — real PIN field', () => {
  it('keeps aria-invalid="true" and the describedby link on the real input after a wrong PIN', async () => {
    const { mountWithUApp } = await import('@/test/mountWithUApp')
    vi.mocked(loadApprovers).mockResolvedValue({ approvers: APPROVERS, source: 'approvers' })
    const send = vi.fn().mockRejectedValue(rejection(422, { error: 'APPROVAL_PIN_INVALID', remainingAttempts: 4 }))
    const wrapper = mountWithUApp(ManagerApprovalDialog, {
      props: { open: true, credit: CREDIT, body: { method: 'credit', amountCents: 0 }, send },
      global: { stubs: { UModal: stubs.UModal, Modal: stubs.UModal } },
      attachTo: document.body,
    })
    await flushPromises()
    const pin = () => document.querySelector<HTMLInputElement>('input[data-testid="approval-pin"]')!
    pin().value = PIN
    pin().dispatchEvent(new Event('input'))
    await flushPromises()
    document.querySelectorAll<HTMLButtonElement>('button').forEach((b) => { if (b.textContent?.trim() === 'Autorizar y cobrar') b.click() })
    await flushPromises()
    expect(pin().getAttribute('aria-invalid')).toBe('true')
    // The field's error container is the describer; the announced message (role=alert) sits inside it.
    const describer = document.getElementById(pin().getAttribute('aria-describedby') ?? '')
    const live = describer?.querySelector('[role="alert"]')
    expect(live).toBeTruthy()
    expect(live?.textContent).toContain('PIN incorrecto de')
    wrapper.vm.$root?.$?.appContext.app.unmount()
  })
})
