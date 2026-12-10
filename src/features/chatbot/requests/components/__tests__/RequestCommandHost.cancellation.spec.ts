/**
 * RequestCommandHost — resolve a CANCELLATION approval (handoff 74 §4.2, L2): the exact bodies of
 * approve, approve with edited deductions and reject; the permission gates (approve:SaleCancellation,
 * update:RefundDeduction); the es-MX errors. The api module is mocked; bodies are read from its calls.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { chatbotRequestKeys } from '../../constants/queryKeys'
import { axiosError } from '../../composables/__tests__/withQuery'
import { makeCancellationDetail } from '../../utils/detail-fixture'
import type {
  ChatbotRequestAction,
  ChatbotRequestCommandResponse,
  ChatbotRequestDetail,
} from '../../interfaces/chatbot-request.types'

vi.mock('../../api/chatbot-request.api', () => ({
  chatbotRequestApi: {
    claim: vi.fn(),
    release: vi.fn(),
    reassign: vi.fn(),
    cancel: vi.fn(),
    merge: vi.fn(),
    linkCustomer: vi.fn(),
    resolve: vi.fn(),
    reply: vi.fn(),
    finish: vi.fn(),
    reschedule: vi.fn(),
    getSchedulingSlots: vi.fn(),
    listAssignableUsers: vi.fn(),
    listMergeCandidates: vi.fn(),
    getZoneImpact: vi.fn(),
  },
}))

const auth = vi.hoisted(() => ({ perms: new Set<string>() }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    currentTenantId: 'tenant-1',
    user: { id: 'u-1' },
    userCan: (action: string, subject: string) => auth.perms.has(`${action}:${subject}`),
  }),
}))

const toastAdd = vi.hoisted(() => vi.fn())
vi.mock('@nuxt/ui/runtime/composables/useToast', () => ({ useToast: () => ({ add: toastAdd }) }))

import { chatbotRequestApi } from '../../api/chatbot-request.api'
import RequestCommandHost from '../RequestCommandHost.vue'

const api = vi.mocked(chatbotRequestApi)

const ok = (): ChatbotRequestCommandResponse => ({
  request: {
    id: 'req-1',
    folio: 'S-000123',
    kind: 'DECISION',
    subtype: 'CANCELLATION',
    status: 'RESOLVED',
    displayStatus: 'RESOLVED',
    version: 4,
    assignee: null,
    claimedAt: null,
    overdueAt: null,
    closedAt: null,
  },
})

const STUBS = {
  UIcon: { template: '<span />' },
  UButton: {
    props: ['label', 'disabled', 'loading', 'type'],
    emits: ['click'],
    template:
      '<button :type="type || \'button\'" :disabled="disabled || loading" @click="$emit(\'click\')"><slot>{{ label }}</slot></button>',
  },
  AppResponsiveDrawer: {
    props: ['open', 'title', 'description'],
    emits: ['update:open'],
    template:
      '<section v-if="open" data-testid="drawer"><h2 data-testid="drawer-title">{{ title }}</h2><slot name="body" /></section>',
  },
}

function mountHost(detail: ChatbotRequestDetail = makeCancellationDetail(), client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  return mount(RequestCommandHost, {
    props: { detail },
    global: { plugins: [[VueQueryPlugin, { queryClient: client }]], stubs: STUBS },
  })
}

const start = async (wrapper: VueWrapper, action: ChatbotRequestAction) => {
  ;(wrapper.vm as unknown as { start: (a: ChatbotRequestAction) => void }).start(action)
  await flushPromises()
}
const byId = (wrapper: VueWrapper, id: string) => wrapper.get(`[data-testid="${id}"]`)
const submit = async (wrapper: VueWrapper) => {
  await wrapper.get('form').trigger('submit')
  await flushPromises()
}
const pick = (wrapper: VueWrapper, value: string) => byId(wrapper, `radio-${value}`).trigger('click')
const KEY = expect.stringMatching(/^[0-9a-f-]{36}$/)
const body = () => api.resolve.mock.calls[0]![1]

const APPROVER = ['read:ChatbotRequest', 'update:ChatbotRequest', 'approve:SaleCancellation']

beforeEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset())
  toastAdd.mockReset()
  auth.perms = new Set(APPROVER)
})

describe('CANCELLATION resolve — bodies', () => {
  it('titles the sheet with the subtype and preloads the expected deductions', async () => {
    const wrapper = mountHost()
    await start(wrapper, 'RESOLVE')

    expect(byId(wrapper, 'drawer-title').text()).toBe('Resolver · Cancelación de pedido')
    expect(wrapper.find('[data-testid="cancellation-form"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Envío pagado')
    expect(byId(wrapper, 'deductions-net').text()).toContain('$799.00')
  })

  it('approve sends only expectedVersion and the action (expected deductions applied as is)', async () => {
    api.resolve.mockResolvedValue(ok())
    const wrapper = mountHost()
    await start(wrapper, 'RESOLVE')
    await submit(wrapper)

    expect(api.resolve).toHaveBeenCalledWith('req-1', { expectedVersion: 3, action: 'APPROVE_CANCELLATION' }, KEY)
    expect(toastAdd.mock.calls[0]![0].title).toBe('Solicitud resuelta')
  })

  it('approve with an internal note sends it trimmed as `reason`', async () => {
    api.resolve.mockResolvedValue(ok())
    const wrapper = mountHost()
    await start(wrapper, 'RESOLVE')
    await byId(wrapper, 'cancellation-note').setValue('  Todo en orden  ')
    await submit(wrapper)

    expect(body()).toEqual({ expectedVersion: 3, action: 'APPROVE_CANCELLATION', reason: 'Todo en orden' })
  })

  it('approve with edited deductions sends the whole list, a reason on each changed or added item', async () => {
    auth.perms = new Set([...APPROVER, 'update:RefundDeduction'])
    api.resolve.mockResolvedValue(ok())
    const wrapper = mountHost()
    await start(wrapper, 'RESOLVE')

    // T9 / doc 74 «Diferencias (T2)» #2: SHIPPING is the server's (bare, no amount); MANUAL carries
    // its amount and optional note.
    expect(wrapper.find('[data-testid="deduction-amount-0"]').exists()).toBe(false)
    await byId(wrapper, 'deduction-add').trigger('click')
    await byId(wrapper, 'deduction-amount-1').setValue('20')
    await byId(wrapper, 'deduction-note-1').setValue('Bolsa abierta')

    await submit(wrapper)
    expect(api.resolve).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Escribe el motivo del ajuste.')

    await byId(wrapper, 'deduction-reason-1').setValue('Bolsa de regalo abierta')
    await submit(wrapper)

    expect(body()).toEqual({
      expectedVersion: 3,
      action: 'APPROVE_CANCELLATION',
      deductions: [
        { kind: 'SHIPPING' },
        { kind: 'MANUAL', amountCents: 2000, note: 'Bolsa abierta', reason: 'Bolsa de regalo abierta' },
      ],
    })
  })

  // L3: a removed expected deduction travels as `removedDeductions[] {kind, reason}`; the internal
  // note stays optional (it replaced the earlier «note required on removal» workaround).
  it('removing every deduction sends `deductions: []` and `removedDeductions` with the removal reason', async () => {
    auth.perms = new Set([...APPROVER, 'update:RefundDeduction'])
    api.resolve.mockResolvedValue(ok())
    const wrapper = mountHost()
    await start(wrapper, 'RESOLVE')
    await byId(wrapper, 'deduction-remove-0').trigger('click')

    await submit(wrapper)
    expect(api.resolve).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Escribe por qué la quitas.')

    await byId(wrapper, 'deduction-removed-reason-0').setValue('No se cobra el envío')
    await submit(wrapper)
    expect(body()).toEqual({
      expectedVersion: 3,
      action: 'APPROVE_CANCELLATION',
      deductions: [],
      removedDeductions: [{ kind: 'SHIPPING', reason: 'No se cobra el envío' }],
    })
  })

  it('blocks locally deductions above the paid amount (the net never goes below 0)', async () => {
    auth.perms = new Set([...APPROVER, 'update:RefundDeduction'])
    const wrapper = mountHost()
    await start(wrapper, 'RESOLVE')
    await byId(wrapper, 'deduction-add').trigger('click')
    await byId(wrapper, 'deduction-amount-1').setValue('900')
    await byId(wrapper, 'deduction-reason-1').setValue('Error')
    await submit(wrapper)

    expect(api.resolve).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Las deducciones no pueden pasar de lo pagado ($898.00).')
  })

  it('reject requires the internal reason and the customer message, both trimmed', async () => {
    api.resolve.mockResolvedValue(ok())
    const wrapper = mountHost()
    await start(wrapper, 'RESOLVE')
    await pick(wrapper, 'REJECT')
    expect(wrapper.find('[data-testid="deductions-editor"]').exists()).toBe(false)

    await submit(wrapper)
    expect(api.resolve).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Escribe el motivo interno.')
    expect(wrapper.text()).toContain('El mensaje para el cliente es obligatorio.')

    await byId(wrapper, 'cancellation-reason').setValue(' Ya salió a ruta ')
    await byId(wrapper, 'cancellation-customer-reason').setValue(' Tu pedido ya está en camino; te llega hoy. ')
    await submit(wrapper)

    expect(body()).toEqual({
      expectedVersion: 3,
      action: 'REJECT_CANCELLATION',
      reason: 'Ya salió a ruta',
      customerReason: 'Tu pedido ya está en camino; te llega hoy.',
    })
  })

  it('a customer message over 300 characters is blocked', async () => {
    const wrapper = mountHost()
    await start(wrapper, 'RESOLVE')
    await pick(wrapper, 'REJECT')
    await byId(wrapper, 'cancellation-reason').setValue('x')
    await byId(wrapper, 'cancellation-customer-reason').setValue('a'.repeat(301))
    await submit(wrapper)
    expect(api.resolve).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Máximo 300 caracteres.')
  })

  it('a request that can no longer be cancelled only offers to reject, and says why', async () => {
    const wrapper = mountHost(makeCancellationDetail({ cancellable: false, cancelBlockReason: 'SHIPPED' }))
    await start(wrapper, 'RESOLVE')

    expect(wrapper.find('[data-testid="radio-APPROVE"]').exists()).toBe(false)
    expect(byId(wrapper, 'cancellation-blocked').text()).toContain(
      'El pedido ya se envió o se entregó: no se puede cancelar. Recházala y explícale al cliente.',
    )
    expect(wrapper.find('[data-testid="cancellation-reason"]').exists()).toBe(true)
  })
})

describe('CANCELLATION resolve — permission gates', () => {
  it('without update:RefundDeduction the expected deductions are read-only', async () => {
    const wrapper = mountHost()
    await start(wrapper, 'RESOLVE')
    expect(wrapper.find('[data-testid="deduction-amount-0"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="deduction-add"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('−$99.00')
    // F6: the permission as the role screen names it.
    expect(byId(wrapper, 'deductions-readonly-hint').text()).toContain('«Cambiar las deducciones de un reembolso»')
  })

  it('with update:RefundDeduction they are editable', async () => {
    auth.perms = new Set([...APPROVER, 'update:RefundDeduction'])
    const wrapper = mountHost()
    await start(wrapper, 'RESOLVE')
    expect(wrapper.find('[data-testid="deduction-remove-0"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="deduction-add"]').exists()).toBe(true)
  })

  it('without approve:SaleCancellation the form says so and nothing is sent', async () => {
    auth.perms = new Set(['read:ChatbotRequest', 'update:ChatbotRequest'])
    const wrapper = mountHost()
    await start(wrapper, 'RESOLVE')

    expect(byId(wrapper, 'cancellation-forbidden').text()).toContain('No tienes permiso para aprobar o rechazar cancelaciones.')
    expect(wrapper.find('[data-testid="radio-APPROVE"]').exists()).toBe(false)
    expect(api.resolve).not.toHaveBeenCalled()
  })
})

describe('CANCELLATION resolve — errors in es-MX', () => {
  async function failWith(status: number, data: Record<string, unknown>, edit = false) {
    if (edit) auth.perms = new Set([...APPROVER, 'update:RefundDeduction'])
    api.resolve.mockRejectedValueOnce(axiosError(status, { statusCode: status, message: 'x', ...data }))
    const wrapper = mountHost()
    await start(wrapper, 'RESOLVE')
    if (edit) {
      await byId(wrapper, 'deduction-add').trigger('click')
      await byId(wrapper, 'deduction-amount-1').setValue('50')
      await byId(wrapper, 'deduction-reason-1').setValue('Motivo')
    }
    await submit(wrapper)
    return wrapper
  }

  it('409 VERSION_CONFLICT asks to refresh', async () => {
    const wrapper = await failWith(409, { code: 'VERSION_CONFLICT', current: { version: 5 } })
    expect(byId(wrapper, 'command-notice-title').text()).toBe('La solicitud cambió mientras la mirabas')
  })

  it.each([
    ['SALE_NOT_CANCELLABLE', 'La venta ya no se puede cancelar.'],
    ['SALE_DELIVERED_CANNOT_CANCEL', 'El pedido ya se entregó: no se puede cancelar.'],
    ['SHIPMENT_ACTIVE', 'El pedido tiene un envío en curso: no se puede cancelar.'],
  ])('409 %s explains it and offers to refresh', async (code, copy) => {
    const wrapper = await failWith(409, { code, shipmentId: 'sh-1' })
    expect(byId(wrapper, 'command-notice-title').text()).toBe('No se puede cancelar el pedido')
    expect(byId(wrapper, 'command-notice').text()).toContain(copy)
    expect(byId(wrapper, 'command-notice').text()).not.toContain(`: ${code}`)
  })

  it('403 REFUND_DEDUCTION_FORBIDDEN says the deductions cannot be changed', async () => {
    const wrapper = await failWith(403, { code: 'REFUND_DEDUCTION_FORBIDDEN' }, true)
    expect(byId(wrapper, 'command-notice').text()).toContain('No tienes permiso para cambiar las deducciones.')
    // F6: the permission as the role screen names it.
    expect(byId(wrapper, 'command-notice').text()).toContain('«Cambiar las deducciones de un reembolso»')
    expect(byId(wrapper, 'command-notice').text()).not.toContain('«Editar deducciones»')
  })

  it('400 REFUND_DEDUCTION_REASON_REQUIRED lands on the deductions', async () => {
    const wrapper = await failWith(400, { code: 'REFUND_DEDUCTION_REASON_REQUIRED' }, true)
    expect(byId(wrapper, 'deductions-server-error').text()).toBe(
      'Escribe el motivo de cada deducción que cambiaste o agregaste.',
    )
    expect(wrapper.find('[data-testid="command-notice"]').exists()).toBe(false)
  })

  it('422 DEDUCTIONS_EXCEED_GROSS lands on the deductions with the gross', async () => {
    const wrapper = await failWith(422, { code: 'DEDUCTIONS_EXCEED_GROSS', grossCents: 80000 }, true)
    expect(byId(wrapper, 'deductions-server-error').text()).toBe(
      'Las deducciones no pueden pasar de lo pagado ($800.00).',
    )
  })

  // L3: error details always come under `details`, read first.
  it('422 DEDUCTIONS_EXCEED_GROSS reads the gross under `details` first', async () => {
    const wrapper = await failWith(422, { code: 'DEDUCTIONS_EXCEED_GROSS', grossCents: 1, details: { grossCents: 70000 } }, true)
    expect(byId(wrapper, 'deductions-server-error').text()).toBe(
      'Las deducciones no pueden pasar de lo pagado ($700.00).',
    )
  })

  // T9 / doc 74 «Diferencias (T2)» #6: resolve errors use the inbox envelope {statusCode, code, message, current}.
  const CURRENT = { version: 3, status: 'IN_PROGRESS', claimedBy: { id: 'u-1', displayName: 'Laura' } }

  it('400 VALIDATION_ERROR on an approval (an invalid deduction) lands on the deductions, without a notice', async () => {
    const wrapper = await failWith(400, { code: 'VALIDATION_ERROR', message: 'VALIDATION_ERROR', current: CURRENT }, true)
    expect(byId(wrapper, 'deductions-server-error').text()).toBe(
      'Revisa las deducciones: un ajuste manual necesita un monto de al menos $0.01 y el porcentaje va de 0.01 a 100.',
    )
    expect(wrapper.find('[data-testid="command-notice"]').exists()).toBe(false)
  })

  it('after a rejection, the corrected retry is sent with a new Idempotency-Key', async () => {
    const wrapper = await failWith(400, { code: 'VALIDATION_ERROR', message: 'VALIDATION_ERROR', current: CURRENT }, true)
    api.resolve.mockResolvedValueOnce(ok())
    await byId(wrapper, 'deduction-amount-1').setValue('60')
    await submit(wrapper)
    expect(api.resolve).toHaveBeenCalledTimes(2)
    expect(api.resolve.mock.calls[1]![1]).toMatchObject({
      deductions: [{ kind: 'SHIPPING' }, { kind: 'MANUAL', amountCents: 6000, reason: 'Motivo' }],
    })
    expect(api.resolve.mock.calls[1]![2]).not.toBe(api.resolve.mock.calls[0]![2])
    expect(toastAdd.mock.calls[toastAdd.mock.calls.length - 1]![0].title).toBe('Solicitud resuelta')
  })

  it.each([
    [403, 'REFUND_DEDUCTION_FORBIDDEN', 'command-notice', 'No tienes permiso para cambiar las deducciones.'],
    [400, 'REFUND_DEDUCTION_REASON_REQUIRED', 'deductions-server-error', 'Escribe el motivo de cada deducción que cambiaste o agregaste.'],
    [422, 'DEDUCTIONS_EXCEED_GROSS', 'deductions-server-error', 'Las deducciones no pueden pasar de lo pagado ($898.00).'],
  ])('the exact inbox envelope %i %s is read by its code', async (status, code, where, copy) => {
    const wrapper = await failWith(status, { code, message: code, current: CURRENT, grossCents: 89800 }, true)
    expect(byId(wrapper, where).text()).toContain(copy)
  })
})

// T9 / doc 74 «Diferencias (T2)» #14: approving or rejecting a request whose sale was already
// cancelled elsewhere answers 200 with the request CANCELLED (SALE_CANCELED), not a 409.
describe('CANCELLATION resolve — the sale was already cancelled elsewhere', () => {
  const closedBySystem = (): ChatbotRequestCommandResponse => ({
    request: { ...ok().request, status: 'CANCELLED', displayStatus: 'CANCELLED', cancelReason: 'SALE_CANCELED' },
  })

  it.each(['APPROVE', 'REJECT'])('%s: a neutral notice, never «resuelta», and the request and counts refresh', async (option) => {
    api.resolve.mockResolvedValue(closedBySystem())
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    client.setQueryData(chatbotRequestKeys.counts('tenant-1'), { open: 1 })
    const wrapper = mountHost(makeCancellationDetail(), client)
    await start(wrapper, 'RESOLVE')
    if (option === 'REJECT') {
      await pick(wrapper, 'REJECT')
      await byId(wrapper, 'cancellation-reason').setValue('Ya salió')
      await byId(wrapper, 'cancellation-customer-reason').setValue('Tu pedido va en camino.')
    }
    await submit(wrapper)

    expect(toastAdd).toHaveBeenCalledExactlyOnceWith({
      title: 'La venta ya se canceló por otro lado; la solicitud se cerró.',
      color: 'neutral',
    })
    expect(JSON.stringify(toastAdd.mock.calls)).not.toMatch(/resuelta|aprob|rechaz/i)
    expect(client.getQueryState(chatbotRequestKeys.counts('tenant-1'))?.isInvalidated).toBe(true)
    expect(wrapper.find('[data-testid="cancellation-form"]').exists()).toBe(false)
  })

  it('a RESOLVED answer keeps the success toast', async () => {
    api.resolve.mockResolvedValue(ok())
    const wrapper = mountHost()
    await start(wrapper, 'RESOLVE')
    await submit(wrapper)
    expect(toastAdd.mock.calls[0]![0].title).toBe('Solicitud resuelta')
  })
})

// T10 / doc 74 «Diferencias (T3)» #16: the masked destination the customer gave; without one, an
// approval that leaves a net > 0 creates a refund with no destination, and the form says so.
describe('CANCELLATION resolve — refund without a destination', () => {
  const NOTE = 'El cliente no dio destino; el reembolso quedará para pagar en mostrador o cambiarle el destino después.'
  const noDestination = (expectedDeductions: { kind: 'SHIPPING' | 'PERCENT'; amountCents: number; percent: number | null }[], net: number) =>
    makeCancellationDetail({
      salePaidCents: 9900,
      refundPreview: { grossCents: 9900, expectedDeductions, expectedNetCents: net, deductions: null, netCents: null, destination: null },
    })

  it('shows the masked destination when the customer gave one, and no note', async () => {
    const wrapper = mountHost()
    await start(wrapper, 'RESOLVE')
    expect(byId(wrapper, 'cancellation-destination-line').text()).toContain('•••• 7891 · BBVA MEXICO · Juan Pérez López')
    expect(wrapper.find('[data-testid="cancellation-no-destination"]').exists()).toBe(false)
  })

  it('without a destination and a net > 0, says the refund will have none', async () => {
    const wrapper = mountHost(noDestination([], 9900))
    await start(wrapper, 'RESOLVE')
    expect(byId(wrapper, 'cancellation-no-destination').text()).toBe(NOTE)
  })

  it('without a destination and a net of 0, says nothing until an edit leaves money to return', async () => {
    auth.perms = new Set([...APPROVER, 'update:RefundDeduction'])
    const wrapper = mountHost(noDestination([{ kind: 'SHIPPING', amountCents: 9900, percent: null }], 0))
    await start(wrapper, 'RESOLVE')
    expect(wrapper.find('[data-testid="cancellation-no-destination"]').exists()).toBe(false)
    await byId(wrapper, 'deduction-remove-0').trigger('click')
    expect(byId(wrapper, 'cancellation-no-destination').text()).toBe(NOTE)
  })

  it('the reject option never shows the note', async () => {
    const wrapper = mountHost(noDestination([], 9900))
    await start(wrapper, 'RESOLVE')
    await pick(wrapper, 'REJECT')
    expect(wrapper.find('[data-testid="cancellation-no-destination"]').exists()).toBe(false)
  })
})
