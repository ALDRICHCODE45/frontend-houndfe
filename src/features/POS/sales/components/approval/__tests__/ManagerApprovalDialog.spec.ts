// ManagerApprovalDialog — the manager step opened by 422 APPROVAL_REQUIRED (handoff 44 §4).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import ManagerApprovalDialog from '../ManagerApprovalDialog.vue'
import { loadApprovers } from '../../../api/approval.api'
import type { ApprovalRequiredDetails, ApproverOption } from '../../../interfaces/approval.types'

vi.mock('../../../api/approval.api', () => ({ loadApprovers: vi.fn() }))

const auth = {
  user: { id: 'u-me', name: 'Paola Gómez', email: 'p@x.mx' } as { id: string; name: string; email: string } | null,
  userCan: vi.fn((action: string, subject: string) => action === 'validate' && subject === 'PriceOverride'),
}
vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => auth }))

const PIN = '4821'

const DETAILS: ApprovalRequiredDetails = {
  requestedReductionPercent: 30,
  thresholdPercent: 20,
  referencePriceCents: 1000,
  kind: 'PRICE_OVERRIDE',
  itemId: 'item-1',
  itemIds: ['item-1'],
}

const APPROVERS: ApproverOption[] = [
  { id: 'u-ana', name: 'Ana López', hasPin: true, lockedUntil: null },
  { id: 'u-beto', name: 'Beto Ruiz', hasPin: false, lockedUntil: null },
  { id: 'u-carla', name: 'Carla Díaz', hasPin: true, lockedUntil: '2999-01-01T16:45:00.000Z' },
  { id: 'u-me', name: 'Paola Gómez', hasPin: true, lockedUntil: null },
]

const inputStub = {
  inheritAttrs: false,
  props: ['modelValue'],
  emits: ['update:modelValue'],
  template:
    '<input v-bind="$attrs" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
}
const buttonStub = {
  props: ['label', 'disabled', 'loading'],
  emits: ['click'],
  template: '<button type="button" :disabled="disabled" @click="$emit(\'click\')">{{ label }}<slot /></button>',
}
const stubs = {
  UModal: { props: ['title', 'description', 'dismissible', 'close'], template: '<div><h2>{{ title }}</h2><p>{{ description }}</p><slot name="body" /><slot name="footer" /></div>' },
  UButton: buttonStub,
  UInput: inputStub,
  UTextarea: {
    inheritAttrs: false,
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<textarea v-bind="$attrs" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
  UFormField: { props: ['label', 'error'], template: '<div><span>{{ label }}</span><slot /><div v-if="typeof error === \'string\' && error" :id="`${label}-error`"><slot name="error" :error="error">{{ error }}</slot></div></div>' },
  UAlert: { props: ['description'], template: '<p role="alert">{{ description }}</p>' },
  UIcon: { template: '<i />' },
}
// Nuxt UI resolves the components without the prefix too.
Object.assign(stubs, {
  Modal: stubs.UModal,
  Button: stubs.UButton,
  Input: stubs.UInput,
  Textarea: stubs.UTextarea,
  FormField: stubs.UFormField,
  Alert: stubs.UAlert,
  Icon: stubs.UIcon,
})

const mounted: VueWrapper[] = []

async function openDialog(options: { send?: ReturnType<typeof vi.fn>; approvers?: ApproverOption[]; source?: 'approvers' | 'assignable'; initialReason?: string; body?: Record<string, unknown> } = {}) {
  vi.mocked(loadApprovers).mockResolvedValue({ approvers: options.approvers ?? APPROVERS, source: options.source ?? 'approvers' })
  const send = options.send ?? vi.fn().mockResolvedValue({ ok: true })
  const wrapper = mount(ManagerApprovalDialog, {
    props: {
      open: true,
      details: DETAILS,
      body: options.body ?? { customPriceCents: 700, reason: 'Cliente frecuente' },
      send: send as (body: object) => Promise<unknown>,
      initialReason: options.initialReason ?? 'Cliente frecuente',
    },
    global: { stubs },
    attachTo: document.body,
  })
  mounted.push(wrapper)
  await flushPromises()
  return { wrapper, send }
}

const approverRow = (wrapper: VueWrapper, id: string) => wrapper.get(`[data-testid="approver-${id}"]`)
const pinInput = (wrapper: VueWrapper) => wrapper.get('[data-testid="approval-pin"]')
const reasonInput = (wrapper: VueWrapper) => wrapper.get('[data-testid="approval-reason"]')
// UX audit 3.1: «Autorizar y aplicar» for a price or discount, «Autorizar y cobrar» for a $0.00 charge.
const confirmButton = (wrapper: VueWrapper) => wrapper.findAll('button').find((b) => /Autorizar y (aplicar|cobrar)/.test(b.text()))!

function rejection(status: number, data: Record<string, unknown>) {
  return Object.assign(new Error('Request failed'), {
    isAxiosError: true,
    response: { status, data },
    config: { data: JSON.stringify({ approval: { approverUserId: 'u-ana', pin: PIN } }) },
  })
}

async function fillAndConfirm(wrapper: VueWrapper, approverId = 'u-ana') {
  await approverRow(wrapper, approverId).trigger('click')
  await pinInput(wrapper).setValue(PIN)
  await confirmButton(wrapper).trigger('click')
  await flushPromises()
}

let consoleSpies: ReturnType<typeof vi.spyOn>[] = []

beforeEach(() => {
  vi.clearAllMocks()
  auth.user = { id: 'u-me', name: 'Paola Gómez', email: 'p@x.mx' }
  auth.userCan.mockImplementation((action: string, subject: string) => action === 'validate' && subject === 'PriceOverride')
  consoleSpies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) =>
    vi.spyOn(console, method).mockImplementation(() => {}),
  )
})

afterEach(() => {
  mounted.splice(0).forEach((wrapper) => wrapper.unmount())
  consoleSpies.forEach((spy) => spy.mockRestore())
  document.body.innerHTML = ''
})

function expectPinNowhere(wrapper: VueWrapper) {
  for (const spy of consoleSpies) {
    expect(JSON.stringify(spy.mock.calls)).not.toContain(PIN)
  }
  expect(JSON.stringify(wrapper.emitted())).not.toContain(PIN)
  expect((pinInput(wrapper).element as HTMLInputElement).value).toBe('')
}

describe('ManagerApprovalDialog — what needs approval', () => {
  it('shows the requested reduction against the threshold, the reference price and the kind', async () => {
    const { wrapper } = await openDialog()
    const summary = wrapper.get('[data-testid="approval-summary"]').text()
    expect(summary).toContain('Precio manual')
    expect(summary).toContain('30 %')
    expect(summary).toContain('20 %')
    expect(summary).toContain('$10.00')
  })
})

describe('ManagerApprovalDialog — approver picker', () => {
  it('lists the approvers, disables «Sin PIN» and locked ones, and preselects the current user', async () => {
    const { wrapper } = await openDialog()
    expect(loadApprovers).toHaveBeenCalledTimes(1)
    expect(approverRow(wrapper, 'u-ana').attributes('disabled')).toBeUndefined()
    expect(approverRow(wrapper, 'u-beto').attributes('disabled')).toBeDefined()
    expect(approverRow(wrapper, 'u-beto').text()).toContain('Sin PIN')
    expect(approverRow(wrapper, 'u-carla').attributes('disabled')).toBeDefined()
    expect(approverRow(wrapper, 'u-carla').text()).toContain('Bloqueado hasta')
    expect(approverRow(wrapper, 'u-me').attributes('aria-checked')).toBe('true')
    expect(approverRow(wrapper, 'u-me').text()).toContain('(tú)')
  })

  it('with the /users/assignable fallback explains who may approve and adds the current approver', async () => {
    const { wrapper } = await openDialog({ approvers: [{ id: 'u-ana', name: 'Ana López', hasPin: null, lockedUntil: null }], source: 'assignable' })
    expect(wrapper.text()).toContain('Solo puede aprobar quien tiene permiso para autorizar precios')
    expect(approverRow(wrapper, 'u-me').attributes('aria-checked')).toBe('true')
  })

  it('does not preselect the current user without validate:PriceOverride', async () => {
    auth.userCan.mockReturnValue(false)
    const { wrapper } = await openDialog({ approvers: [{ id: 'u-ana', name: 'Ana López', hasPin: null, lockedUntil: null }], source: 'assignable' })
    expect(wrapper.find('[data-testid="approver-u-me"]').exists()).toBe(false)
    expect(approverRow(wrapper, 'u-ana').attributes('aria-checked')).toBe('false')
  })

  it('says so when nobody can approve and keeps the confirm disabled', async () => {
    auth.userCan.mockReturnValue(false)
    const { wrapper } = await openDialog({ approvers: [] })
    expect(wrapper.text()).toContain('No hay nadie en esta sucursal que pueda autorizar precios')
    expect(confirmButton(wrapper).attributes('disabled')).toBeDefined()
  })
})

describe('ManagerApprovalDialog — PIN and reason fields', () => {
  it('masks the PIN as a numeric field without autocomplete and keeps digits only', async () => {
    const { wrapper } = await openDialog()
    const input = pinInput(wrapper)
    expect(input.attributes('type')).toBe('password')
    expect(input.attributes('inputmode')).toBe('numeric')
    expect(input.attributes('autocomplete')).toBe('off')
    expect(input.attributes('name')).toBeUndefined()
    await input.setValue('12ab3456789')
    expect((input.element as HTMLInputElement).value).toBe('123456')
  })

  it('prefills the reason and requires 3 to 200 characters and a 4–6 digit PIN', async () => {
    const { wrapper } = await openDialog({ initialReason: '' })
    await approverRow(wrapper, 'u-ana').trigger('click')
    await pinInput(wrapper).setValue('123')
    await reasonInput(wrapper).setValue('Igualar precio')
    expect(confirmButton(wrapper).attributes('disabled')).toBeDefined()
    await pinInput(wrapper).setValue('1234')
    expect(confirmButton(wrapper).attributes('disabled')).toBeUndefined()
    await reasonInput(wrapper).setValue('  a ')
    expect(confirmButton(wrapper).attributes('disabled')).toBeDefined()
  })
})

describe('ManagerApprovalDialog — re-send', () => {
  it('re-sends the SAME original body plus reason and approval exactly once, then emits approved without the PIN', async () => {
    const body = { customPriceCents: 700, reason: 'Cliente frecuente' }
    const { wrapper, send } = await openDialog({ body })
    await reasonInput(wrapper).setValue('Igualar precio de otra tienda')
    await approverRow(wrapper, 'u-ana').trigger('click')
    await pinInput(wrapper).setValue(PIN)

    const sentBodies: string[] = []
    send.mockImplementation(async (sent: unknown) => {
      sentBodies.push(JSON.stringify(sent))
      return { ok: true }
    })
    await confirmButton(wrapper).trigger('click')
    await confirmButton(wrapper).trigger('click')
    await flushPromises()

    expect(send).toHaveBeenCalledTimes(1)
    expect(JSON.parse(sentBodies[0]!)).toEqual({
      customPriceCents: 700,
      reason: 'Igualar precio de otra tienda',
      approval: { approverUserId: 'u-ana', pin: PIN },
    })
    expect(body).toEqual({ customPriceCents: 700, reason: 'Cliente frecuente' })
    expect(wrapper.emitted('approved')).toHaveLength(1)
    expect(wrapper.emitted('update:open')).toEqual([[false]])
    // The body kept by a caller (e.g. a mutation cache) has the PIN blanked after the request.
    expect(JSON.stringify(send.mock.calls)).not.toContain(PIN)
    expectPinNowhere(wrapper)
  })

  it('never auto-retries: an error leaves one call and waits for the user', async () => {
    const send = vi.fn().mockRejectedValue(rejection(422, { error: 'APPROVAL_PIN_INVALID', remainingAttempts: 4 }))
    const { wrapper } = await openDialog({ send })
    await fillAndConfirm(wrapper)
    await flushPromises()
    expect(send).toHaveBeenCalledTimes(1)
    expect(wrapper.emitted('approved')).toBeUndefined()
  })

  it.each([
    [{ error: 'APPROVAL_PIN_INVALID', remainingAttempts: 3 }, 'PIN incorrecto de Ana López. Quedan 3 intentos antes de que se bloquee 15 minutos.'],
    [{ error: 'APPROVAL_PIN_NOT_SET' }, 'Ana López todavía no tiene PIN. Puede crearlo en Mi perfil, o elige a otra persona.'],
    [{ error: 'APPROVAL_NOT_ALLOWED' }, 'Ana López no puede autorizar precios en esta sucursal. Elige a otra persona.'],
    [{ error: 'APPROVAL_REASON_REQUIRED' }, 'Escribe el motivo del cambio (de 3 a 200 caracteres).'],
  ])('maps %o to an inline Spanish error', async (data, message) => {
    const send = vi.fn().mockRejectedValue(rejection(422, { statusCode: 422, message: data.error, ...data }))
    const { wrapper } = await openDialog({ send })
    await fillAndConfirm(wrapper)
    expect(wrapper.get('[data-testid="approval-error"]').text()).toBe(message)
    expectPinNowhere(wrapper)
  })

  it('maps APPROVAL_PIN_LOCKED with unlockAt and disables that approver', async () => {
    const send = vi.fn().mockRejectedValue(rejection(422, { error: 'APPROVAL_PIN_LOCKED', unlockAt: '2999-01-01T16:45:00.000Z' }))
    const { wrapper } = await openDialog({ send })
    await fillAndConfirm(wrapper)
    const text = wrapper.get('[data-testid="approval-error"]').text()
    expect(text).toContain('El PIN de Ana López está bloqueado hasta')
    expect(text).toContain('creando un PIN nuevo en Mi perfil')
    expect(approverRow(wrapper, 'u-ana').attributes('disabled')).toBeDefined()
    expectPinNowhere(wrapper)
  })

  it('drops the serialized request (with the PIN) from the axios error', async () => {
    const error = rejection(422, { error: 'APPROVAL_PIN_INVALID', remainingAttempts: 2 })
    const { wrapper } = await openDialog({ send: vi.fn().mockRejectedValue(error) })
    await fillAndConfirm(wrapper)
    expect(JSON.stringify(error.config)).not.toContain(PIN)
  })

  it('shows a generic error for anything else', async () => {
    const { wrapper } = await openDialog({ send: vi.fn().mockRejectedValue(new Error('Network Error')) })
    await fillAndConfirm(wrapper)
    expect(wrapper.get('[data-testid="approval-error"]').text()).toBe(
      'No se pudo aplicar el cambio. Revisa tu conexión e intenta de nuevo.',
    )
  })

  it('clears the PIN when cancelled', async () => {
    const { wrapper, send } = await openDialog()
    await pinInput(wrapper).setValue(PIN)
    await wrapper.findAll('button').find((b) => b.text() === 'Cancelar')!.trigger('click')
    expect(send).not.toHaveBeenCalled()
    expect(wrapper.emitted('update:open')).toEqual([[false]])
    expectPinNowhere(wrapper)
  })
})

// Security verify F2 (eb3ffb7a): with a request in flight the dialog cannot vanish — Cancel and ✕
// are disabled and Esc / outside click do not close it.
describe('ManagerApprovalDialog — locked while sending', () => {
  it('disables Cancel and ✕, makes the modal non-dismissible and ignores close requests until the request ends', async () => {
    let resolveSend!: (value: unknown) => void
    const send = vi.fn(() => new Promise((resolve) => (resolveSend = resolve)))
    const { wrapper } = await openDialog({ send })
    await approverRow(wrapper, 'u-ana').trigger('click')
    await pinInput(wrapper).setValue(PIN)
    await confirmButton(wrapper).trigger('click')
    await flushPromises()
    expect(send).toHaveBeenCalledTimes(1)

    const modal = wrapper.findComponent(stubs.UModal)
    expect(modal.props('dismissible')).toBe(false)
    // Live audit M6: the ✕ keeps its 44px target while disabled.
    expect(modal.props('close')).toMatchObject({ disabled: true })
    const cancel = wrapper.findAll('button').find((b) => b.text() === 'Cancelar')!
    expect(cancel.attributes('disabled')).toBeDefined()

    // Esc / outside click / ✕ reach the dialog as update:open(false): ignored while sending.
    modal.vm.$emit('update:open', false)
    await cancel.trigger('click')
    await flushPromises()
    expect(wrapper.emitted('update:open')).toBeUndefined()

    resolveSend({ ok: true })
    await flushPromises()
    expect(wrapper.emitted('update:open')).toEqual([[false]])
    expect(modal.props('dismissible')).toBe(true)
    expect(modal.props('close')).not.toHaveProperty('disabled')
  })
})

// D9 / VENTAS-06 (backend handoff 52 §2): a $0.00 charge needs a manager. The same dialog opens
// without price details, says why and re-sends the charge body with `reason` + `approval`.
describe('ManagerApprovalDialog — a $0.00 sale (D9)', () => {
  it('explains the $0.00 sale and re-sends the charge body with the reason and the approval', async () => {
    vi.mocked(loadApprovers).mockResolvedValue({ approvers: APPROVERS, source: 'approvers' })
    const send = vi.fn().mockResolvedValue({ ok: true })
    const wrapper = mount(ManagerApprovalDialog, {
      props: { open: true, zeroTotal: true, body: { method: 'cash', amountCents: 0 }, send },
      global: { stubs },
      attachTo: document.body,
    })
    mounted.push(wrapper)
    await flushPromises()

    expect(wrapper.text()).toContain('Cobrar una venta en $0.00 necesita la autorización de un gerente.')
    expect(wrapper.get('[data-testid="approval-summary"]').text()).toContain('Total a cobrar')
    expect(wrapper.get('[data-testid="approval-summary"]').text()).toContain('$0.00')
    expect(wrapper.text()).not.toContain('Baja')

    await reasonInput(wrapper).setValue('Cortesía por reclamo')
    await fillAndConfirm(wrapper)

    expect(send).toHaveBeenCalledWith(
      {
        method: 'cash',
        amountCents: 0,
        reason: 'Cortesía por reclamo',
        approval: { approverUserId: 'u-ana', pin: expect.any(String) },
      },
      // customer-credit follow-up: charge steps tell who approved (a reopened step names them).
      { approverName: 'Ana López' },
    )
  })
})

// UX audit 2026-12-09 3.1 and 3.6. The owner keeps the $0.00 approval (odd/tasks/zero-price-lines.md
// S5); its copy now says what it authorizes. The approver is a single choice (radio), the PIN takes
// the focus and its error sits under it with aria-invalid.
describe('ManagerApprovalDialog — UX audit (3.1, 3.6)', () => {
  async function openZeroTotal() {
    vi.mocked(loadApprovers).mockResolvedValue({ approvers: APPROVERS, source: 'approvers' })
    const send = vi.fn().mockResolvedValue({ ok: true })
    const wrapper = mount(ManagerApprovalDialog, {
      props: { open: true, zeroTotal: true, body: { method: 'cash', amountCents: 0 }, send },
      global: { stubs },
      attachTo: document.body,
    })
    mounted.push(wrapper)
    await flushPromises()
    return { wrapper, send }
  }

  it('3.1 — the $0.00 charge asks «Por qué se cobra en $0.00» and confirms with «Autorizar y cobrar»', async () => {
    const { wrapper } = await openZeroTotal()

    expect(reasonInput(wrapper).attributes('placeholder')).toBe('Por qué se cobra en $0.00')
    expect(wrapper.findAll('button').some((b) => b.text() === 'Autorizar y cobrar')).toBe(true)
    expect(wrapper.text()).not.toContain('Autorizar y aplicar')
    expect(wrapper.get('[data-testid="approval-summary"]').text()).toContain('autoriza cobrar toda la venta en $0.00')
  })

  it('3.6 — «Quién autoriza» is a radio group with the mark at the start', async () => {
    const { wrapper } = await openDialog()

    expect(wrapper.find('[role="radiogroup"]').exists()).toBe(true)
    expect(approverRow(wrapper, 'u-ana').attributes('role')).toBe('radio')
    expect(approverRow(wrapper, 'u-me').attributes('aria-checked')).toBe('true')
    expect(approverRow(wrapper, 'u-ana').attributes('aria-checked')).toBe('false')
  })

  it('3.6 — a PIN error sits under the PIN field and marks it invalid', async () => {
    const send = vi.fn().mockRejectedValue(rejection(422, { error: 'APPROVAL_PIN_INVALID', remainingAttempts: 3 }))
    const { wrapper } = await openDialog({ send })
    await fillAndConfirm(wrapper)

    const pin = pinInput(wrapper)
    expect(pin.attributes('aria-invalid')).toBe('true')
    // The field owns aria-describedby (checked with the real UFormField in ManagerApprovalDialog.aria.spec).
    expect(wrapper.get('[data-testid="approval-error"]').text()).toContain('PIN incorrecto')
  })

  it('3.6 — the PIN field takes the initial focus once the approvers load', async () => {
    const { wrapper } = await openDialog()
    await flushPromises()
    expect(document.activeElement).toBe(pinInput(wrapper).element)
  })
})

