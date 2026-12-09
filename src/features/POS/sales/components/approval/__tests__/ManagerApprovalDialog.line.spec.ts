// zero-price-lines T2/T3 (handoff 67 parte 2): the manager step of ONE line — sell an unpriced line at
// $0.00 (S3) or gift a line (S4). Same approver + PIN as always; the reason is optional (3–200).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type ComponentMountingOptions, type VueWrapper } from '@vue/test-utils'
import ManagerApprovalDialog from '../ManagerApprovalDialog.vue'
import { loadApprovers } from '../../../api/approval.api'
import type { ApproverOption } from '../../../interfaces/approval.types'

vi.mock('../../../api/approval.api', () => ({ loadApprovers: vi.fn() }))

const auth = {
  user: { id: 'u-me', name: 'Paola Gómez', email: 'p@x.mx' },
  userCan: vi.fn(() => false),
}
vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => auth }))

const PIN = '2468'
const APPROVERS: ApproverOption[] = [{ id: 'u-ana', name: 'Gerente Uno', hasPin: true, lockedUntil: null }]

const buttonStub = {
  props: ['label', 'disabled', 'loading'],
  emits: ['click'],
  template: '<button type="button" :disabled="disabled" @click="$emit(\'click\')">{{ label }}<slot /></button>',
}
const inputStub = {
  inheritAttrs: false,
  props: ['modelValue'],
  emits: ['update:modelValue'],
  template: '<input v-bind="$attrs" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
}
type Stubs = NonNullable<NonNullable<ComponentMountingOptions<typeof ManagerApprovalDialog>['global']>['stubs']>
const stubs: Record<string, Exclude<Stubs, string[]>[string]> = {
  UModal: { props: ['title', 'description'], template: '<div><h2>{{ title }}</h2><p data-testid="desc">{{ description }}</p><slot name="body" /><slot name="footer" /></div>' },
  UButton: buttonStub,
  UInput: inputStub,
  UFormField: { props: ['label', 'error'], template: '<div><span>{{ label }}</span><slot /><div v-if="typeof error === \'string\' && error" :id="`${label}-error`"><slot name="error" :error="error">{{ error }}</slot></div></div>' },
  UAlert: { props: ['description'], template: '<p role="alert">{{ description }}</p>' },
  UIcon: { template: '<i />' },
}
Object.assign(stubs, { Modal: stubs.UModal, Button: stubs.UButton, Input: stubs.UInput, FormField: stubs.UFormField, Alert: stubs.UAlert, Icon: stubs.UIcon })

const mounted: VueWrapper[] = []

async function openLine(kind: 'unpriced' | 'gift', send = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(loadApprovers).mockResolvedValue({ approvers: APPROVERS, source: 'approvers' })
  const wrapper = mount(ManagerApprovalDialog, {
    props: {
      open: true,
      line: { kind, productLabel: 'Arnés Acolchado para Paseo · Mediano', amountCents: kind === 'gift' ? 38900 : 0 },
      body: {},
      send,
    },
    global: { stubs },
    attachTo: document.body,
  })
  mounted.push(wrapper)
  await flushPromises()
  return { wrapper, send }
}

const confirm = (wrapper: VueWrapper, label: string) => wrapper.findAll('button').find((b) => b.text() === label)!

async function fill(wrapper: VueWrapper) {
  await wrapper.get('[data-testid="approver-u-ana"]').trigger('click')
  await wrapper.get('[data-testid="approval-pin"]').setValue(PIN)
}

beforeEach(() => vi.clearAllMocks())
afterEach(() => {
  mounted.splice(0).forEach((wrapper) => wrapper.unmount())
  document.body.innerHTML = ''
})

describe('ManagerApprovalDialog — a line without price (S3)', () => {
  it('says what is approved, the reason is optional and the body carries only the approval', async () => {
    const { wrapper, send } = await openLine('unpriced')

    expect(wrapper.get('[data-testid="desc"]').text()).toBe(
      'Vender en $0.00 un producto sin precio necesita la autorización de un gerente.',
    )
    const summary = wrapper.get('[data-testid="approval-summary"]').text()
    expect(summary).toContain('Arnés Acolchado para Paseo · Mediano')
    expect(summary).toContain('$0.00')
    expect(summary).toContain('El PIN se revisa al cobrar.')
    expect(wrapper.text()).toContain('Motivo (opcional)')

    await fill(wrapper)
    const button = confirm(wrapper, 'Autorizar')
    expect(button.attributes('disabled')).toBeUndefined()
    await button.trigger('click')
    await flushPromises()

    expect(send).toHaveBeenCalledTimes(1)
    expect(send.mock.calls[0]![0]).toEqual({ approval: { approverUserId: 'u-ana', pin: expect.any(String) } })
    expect(send.mock.calls[0]![1]).toEqual({ approverName: 'Gerente Uno' })
    expect(wrapper.emitted('update:open')).toEqual([[false]])
  })

  it('a reason, when written, is trimmed and must be 3–200 characters', async () => {
    const { wrapper, send } = await openLine('unpriced')
    await fill(wrapper)
    await wrapper.get('[data-testid="approval-reason"]').setValue('ab')
    expect(confirm(wrapper, 'Autorizar').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('Escribe de 3 a 200 caracteres.')

    await wrapper.get('[data-testid="approval-reason"]').setValue('  Muestra sin precio  ')
    await confirm(wrapper, 'Autorizar').trigger('click')
    await flushPromises()
    expect(send.mock.calls[0]![0]).toEqual({
      reason: 'Muestra sin precio',
      approval: { approverUserId: 'u-ana', pin: expect.any(String) },
    })
  })
})

describe('ManagerApprovalDialog — gift a line (S4)', () => {
  it('shows the gifted amount and sends the approval once', async () => {
    const { wrapper, send } = await openLine('gift')

    expect(wrapper.get('[data-testid="desc"]').text()).toBe('Regalar un producto necesita la autorización de un gerente.')
    const summary = wrapper.get('[data-testid="approval-summary"]').text()
    expect(summary).toContain('Arnés Acolchado para Paseo · Mediano')
    expect(summary).toContain('−$389.00')

    await fill(wrapper)
    await confirm(wrapper, 'Autorizar regalo').trigger('click')
    await flushPromises()
    expect(send).toHaveBeenCalledTimes(1)
    expect(send.mock.calls[0]![0]).toEqual({ approval: { approverUserId: 'u-ana', pin: expect.any(String) } })
  })

  it('a PIN error stays inline and the PIN of the sent body is blanked', async () => {
    const send = vi.fn().mockRejectedValue({ response: { status: 422, data: { error: 'APPROVAL_PIN_INVALID', remainingAttempts: 3 } } })
    const { wrapper } = await openLine('gift', send)
    await fill(wrapper)
    await confirm(wrapper, 'Autorizar regalo').trigger('click')
    await flushPromises()

    expect(wrapper.get('[data-testid="approval-error"]').text()).toBe(
      'PIN incorrecto de Gerente Uno. Quedan 3 intentos antes de que se bloquee 15 minutos.',
    )
    expect(send.mock.calls[0]![0].approval.pin).toBe('')
    expect(wrapper.emitted('update:open')).toBeUndefined()
  })
})
