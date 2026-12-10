/**
 * bot-cancellations-refunds T11 gap 1 (doc 74 «Diferencias (T4)» 6–7, §11): approving a CANCELLATION whose
 * destination is STORE_CREDIT credits the net at once, so the success says «Se abonaron $X al saldo a
 * favor de <cliente>» (X = the approved net); the store-credit refusals of the approval in es-MX.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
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

const APPROVER = ['read:ChatbotRequest', 'update:ChatbotRequest', 'approve:SaleCancellation']

beforeEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset())
  toastAdd.mockReset()
  auth.perms = new Set(APPROVER)
})


const STORE_CREDIT = {
  refundPreview: {
    grossCents: 89800,
    expectedDeductions: [{ kind: 'SHIPPING' as const, amountCents: 9900, percent: null }],
    expectedNetCents: 79900,
    destination: { type: 'STORE_CREDIT' as const },
  },
}

describe('CANCELLATION approve — STORE_CREDIT destination (T4)', () => {
  it('«Se abonaron $799.00 al saldo a favor de Juan Pérez» instead of the generic success', async () => {
    api.resolve.mockResolvedValue(ok())
    const wrapper = mountHost(makeCancellationDetail(STORE_CREDIT))
    await start(wrapper, 'RESOLVE')
    await submit(wrapper)
    expect(toastAdd).toHaveBeenCalledExactlyOnceWith({
      title: 'Se abonaron $799.00 al saldo a favor de Juan Pérez',
      color: 'success',
    })
  })

  it('X is the approved net: with an edited deduction, gross − the edited deductions', async () => {
    auth.perms = new Set([...APPROVER, 'update:RefundDeduction'])
    api.resolve.mockResolvedValue(ok())
    const wrapper = mountHost(makeCancellationDetail(STORE_CREDIT))
    await start(wrapper, 'RESOLVE')
    await byId(wrapper, 'deduction-add').trigger('click')
    await byId(wrapper, 'deduction-amount-1').setValue('50')
    await byId(wrapper, 'deduction-reason-1').setValue('Bolsa abierta')
    await submit(wrapper)
    expect(toastAdd.mock.calls[0]![0].title).toBe('Se abonaron $749.00 al saldo a favor de Juan Pérez')
  })

  it('a bank-transfer destination keeps «Solicitud resuelta»', async () => {
    api.resolve.mockResolvedValue(ok())
    const wrapper = mountHost()
    await start(wrapper, 'RESOLVE')
    await submit(wrapper)
    expect(toastAdd.mock.calls[0]![0].title).toBe('Solicitud resuelta')
  })

  it('a rejection credits nothing: «Solicitud resuelta»', async () => {
    api.resolve.mockResolvedValue(ok())
    const wrapper = mountHost(makeCancellationDetail(STORE_CREDIT))
    await start(wrapper, 'RESOLVE')
    await pick(wrapper, 'REJECT')
    await byId(wrapper, 'cancellation-reason').setValue('Ya salió')
    await byId(wrapper, 'cancellation-customer-reason').setValue('Tu pedido va en camino.')
    await submit(wrapper)
    expect(toastAdd.mock.calls[0]![0].title).toBe('Solicitud resuelta')
  })

  it.each([
    [422, 'STORE_CREDIT_CUSTOMER_REQUIRED', 'La venta ya no tiene cliente: no se puede abonar a saldo a favor. No se aprobó nada.'],
    [409, 'CONCURRENT_UPDATE_CONFLICT', 'El cliente de la venta cambió en ese momento. No se aprobó nada: vuelve a intentarlo.'],
  ])('%i %s is explained (inbox envelope) and nothing is credited', async (status, code, copy) => {
    api.resolve.mockRejectedValueOnce(
      axiosError(status, { statusCode: status, code, message: code, current: { version: 3, status: 'IN_PROGRESS' } }),
    )
    const wrapper = mountHost(makeCancellationDetail(STORE_CREDIT))
    await start(wrapper, 'RESOLVE')
    await submit(wrapper)
    expect(byId(wrapper, 'command-notice').text()).toContain(copy)
    // The code only rides in the «Detalle técnico» line ("422 CODE"), never as the explanation.
    expect(byId(wrapper, 'command-notice').text()).not.toContain(`: ${code}`)
    expect(JSON.stringify(toastAdd.mock.calls)).not.toContain('Se abonaron')
  })
})
