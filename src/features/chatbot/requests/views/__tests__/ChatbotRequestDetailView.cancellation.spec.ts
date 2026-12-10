/**
 * The CANCELLATION approval in the request detail (handoff 74 §4.1, §9, §11, §13-2): sale, customer,
 * paid amount, destination, refund preview with expected deductions, waiting time and reminder, no
 * SLA clock, and no «Cancelar solicitud» / «Unir» even if a server listed them. Existing subtypes keep
 * their actions.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { DETAIL_STUBS, makeCancellationDetail, makeDetail } from '../../utils/detail-fixture'
import type { ChatbotRequestDetail } from '../../interfaces/chatbot-request.types'

vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { id: 'req-1' } }),
  useRouter: () => ({ push: vi.fn() }),
}))
vi.mock('../../api/chatbot-request.api', () => ({
  chatbotRequestApi: { getDetail: vi.fn(), listAudit: vi.fn() },
}))
vi.mock('../../api/chatbot-conversation.api', () => ({
  chatbotConversationApi: { getPage: vi.fn(), getMedia: vi.fn() },
}))

const auth = vi.hoisted(() => ({ perms: new Set<string>() }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    currentTenantId: 'tenant-1',
    user: { id: 'u-1' },
    userCan: (action: string, subject: string) => auth.perms.has(`${action}:${subject}`),
  }),
}))

import { chatbotRequestApi } from '../../api/chatbot-request.api'
import { chatbotConversationApi } from '../../api/chatbot-conversation.api'
import ChatbotRequestDetailView from '../ChatbotRequestDetailView.vue'

const getDetail = vi.mocked(chatbotRequestApi.getDetail)

const APPROVER = ['read:ChatbotRequest', 'update:ChatbotRequest', 'approve:SaleCancellation', 'read:CustomerPhone']

async function mountView(detail: ChatbotRequestDetail) {
  getDetail.mockResolvedValue(detail)
  const wrapper = mount(ChatbotRequestDetailView, {
    global: {
      plugins: [[VueQueryPlugin, { queryClient: new QueryClient({ defaultOptions: { queries: { retry: false } } }) }]],
      stubs: DETAIL_STUBS,
    },
  })
  await flushPromises()
  return wrapper
}

const panel = (wrapper: Awaited<ReturnType<typeof mountView>>) => wrapper.get('[data-testid="action-panel"]')

beforeEach(() => {
  getDetail.mockReset()
  vi.mocked(chatbotRequestApi.listAudit).mockReset()
  vi.mocked(chatbotConversationApi.getPage).mockResolvedValue({ items: [], hasMoreBefore: false })
  auth.perms = new Set(APPROVER)
})

describe('CANCELLATION detail — what it shows', () => {
  it('shows the sale folio with a link, the customer, the paid amount and the subtype', async () => {
    auth.perms = new Set([...APPROVER, 'read:Sale'])
    const wrapper = await mountView(makeCancellationDetail())
    const decision = wrapper.get('[data-testid="cancellation-decision"]')

    expect(wrapper.get('[data-slot="header"]').text()).toContain('Cancelación de pedido')
    expect(decision.get('[data-testid="cancellation-sale"]').text()).toContain('A-2612-000031')
    const link = decision.get('[data-testid="cancellation-sale-link"]')
    expect(JSON.parse(link.attributes('data-to')!)).toEqual({ name: 'pos-sale-detail', params: { id: 'sale-31' } })
    expect(decision.get('[data-testid="cancellation-customer"]').text()).toBe('Juan Pérez')
    expect(decision.get('[data-testid="cancellation-paid"]').text()).toContain('$898.00')
    expect(decision.get('[data-testid="cancellation-reason"]').text()).toBe('Lo pidió el cliente')
  })

  it('without read:Sale the folio shows with no link', async () => {
    const wrapper = await mountView(makeCancellationDetail())
    expect(wrapper.get('[data-testid="cancellation-sale"]').text()).toContain('A-2612-000031')
    expect(wrapper.find('[data-testid="cancellation-sale-link"]').exists()).toBe(false)
  })

  it('masks a bank destination as «•••• 7891 · banco · titular»', async () => {
    const wrapper = await mountView(makeCancellationDetail())
    expect(wrapper.get('[data-testid="cancellation-destination"]').text()).toBe(
      'Transferencia · •••• 7891 · BBVA MEXICO · Juan Pérez López',
    )
  })

  it('reads «Saldo a favor» for a store-credit destination and «Sin destino» without one', async () => {
    const credit = await mountView(
      makeCancellationDetail({
        refundPreview: { grossCents: 89800, expectedDeductions: [], expectedNetCents: 89800, destination: { type: 'STORE_CREDIT' } },
      }),
    )
    expect(credit.get('[data-testid="cancellation-destination"]').text()).toBe('Saldo a favor')

    const none = await mountView(
      makeCancellationDetail({
        refundPreview: { grossCents: 89800, expectedDeductions: [], expectedNetCents: 89800, destination: null },
      }),
    )
    expect(none.get('[data-testid="cancellation-destination"]').text()).toBe('Sin destino')
  })

  it('shows the refund preview with the expected deductions and the expected net, read-only', async () => {
    const wrapper = await mountView(makeCancellationDetail())
    const preview = wrapper.get('[data-testid="cancellation-decision"]').get('[data-testid="deductions-editor"]')
    expect(preview.text()).toContain('Envío pagado')
    expect(preview.text()).toContain('−$99.00')
    expect(preview.get('[data-testid="deductions-net"]').text()).toContain('$799.00')
    expect(preview.find('input').exists()).toBe(false)
  })

  it('also reads a preview with the pre-L2 `deductions` / `netCents` names', async () => {
    const wrapper = await mountView(
      makeCancellationDetail({
        refundPreview: {
          grossCents: 89800,
          deductions: [{ kind: 'PERCENT', amountCents: 8980, percent: 10 }],
          netCents: 80820,
          destination: null,
        },
      }),
    )
    expect(wrapper.text()).toContain('Cargo por cancelación (10 %)')
    expect(wrapper.get('[data-testid="deductions-net"]').text()).toContain('$808.20')
  })

  it('warns when the order can no longer be cancelled', async () => {
    const wrapper = await mountView(makeCancellationDetail({ cancellable: false, cancelBlockReason: 'DELIVERED' }))
    expect(wrapper.get('[data-testid="cancellation-not-cancellable"]').text()).toContain(
      'El pedido ya se envió o se entregó: no se puede cancelar. Recházala y explícale al cliente.',
    )
  })

  it('shows the resolution of an approved request', async () => {
    const wrapper = await mountView(
      makeCancellationDetail(
        {
          resolution: {
            action: 'APPROVE_CANCELLATION',
            resolvedBy: { id: 'u-2', displayName: 'Ana' },
            resolvedAt: '2026-11-11T18:00:00.000Z',
          },
        },
        { status: 'RESOLVED', displayStatus: 'RESOLVED', allowedActions: [] },
      ),
    )
    expect(wrapper.get('[data-testid="decision-resolution"]').text()).toContain('Aprobó la cancelación')
  })
})

describe('CANCELLATION detail — no SLA clock, waiting time and reminder', () => {
  it('the rail says it has no time limit, how long it waits and that a reminder was sent', async () => {
    const wrapper = await mountView(
      makeCancellationDetail({ reminderSentAt: '2026-11-12T17:00:00.000Z' }, { createdAt: '2026-11-11T17:00:00.000Z' }),
    )
    const rail = wrapper.get('[data-testid="sla-panel"]')
    expect(rail.find('[data-testid="sla-indicator"]').exists()).toBe(false)
    expect(rail.get('[data-testid="no-clock"]').text()).toContain('Sin tiempo límite')
    expect(rail.get('[data-testid="waiting-since"]').text()).toContain('Esperando desde')
    expect(rail.get('[data-testid="reminder-sent"]').text()).toContain('Se envió un recordatorio al equipo')
  })

  it('says nothing about a reminder before one was sent', async () => {
    const wrapper = await mountView(makeCancellationDetail())
    expect(wrapper.find('[data-testid="reminder-sent"]').exists()).toBe(false)
  })

  it('other subtypes keep their SLA panel', async () => {
    const wrapper = await mountView(makeDetail())
    expect(wrapper.get('[data-testid="sla-panel"]').find('[data-testid="sla-indicator"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="no-clock"]').exists()).toBe(false)
  })
})

describe('CANCELLATION detail — actions', () => {
  it('never offers «Cancelar solicitud» or «Unir», even if listed', async () => {
    const wrapper = await mountView(
      makeCancellationDetail({}, {
        allowedActions: ['RELEASE', 'RESOLVE', 'MERGE', 'CANCEL'],
        deniedActions: [{ action: 'CANCEL', code: 'CANCEL_NOT_ALLOWED' }],
      }),
    )
    expect(panel(wrapper).find('[data-testid="action-RESOLVE"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="action-CANCEL"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="action-MERGE"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="denied-reason-CANCEL"]').exists()).toBe(false)
  })

  it('without approve:SaleCancellation «Resolver» is disabled with the reason', async () => {
    auth.perms = new Set(['read:ChatbotRequest', 'update:ChatbotRequest'])
    const wrapper = await mountView(makeCancellationDetail())
    const resolve = panel(wrapper).get('[data-testid="action-RESOLVE"]')
    expect(resolve.attributes('disabled')).toBeDefined()
    expect(panel(wrapper).get('[data-testid="denied-reason-RESOLVE"]').text()).toBe('No tienes permiso para hacerlo.')
    expect(panel(wrapper).find('[data-testid="action-RELEASE"]').attributes('disabled')).toBeUndefined()
  })

  it('existing subtypes keep CANCEL and MERGE', async () => {
    const wrapper = await mountView(
      makeDetail({ status: 'IN_PROGRESS', assignee: { id: 'u-1', displayName: 'Laura' }, allowedActions: ['RESOLVE', 'MERGE', 'CANCEL'] }),
    )
    expect(panel(wrapper).find('[data-testid="action-CANCEL"]').exists()).toBe(true)
    expect(panel(wrapper).find('[data-testid="action-MERGE"]').exists()).toBe(true)
    expect(panel(wrapper).find('[data-testid="action-RESOLVE"]').attributes('disabled')).toBeUndefined()
  })
})
