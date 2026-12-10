/**
 * The CANCELLATION approval in the request detail (handoff 74 §4.1, §9, §11, §13-2): sale, customer,
 * paid amount, destination, refund preview with expected deductions, waiting time and reminder, no
 * SLA clock, and no «Cancelar solicitud» / «Unir» even if a server listed them. Existing subtypes keep
 * their actions.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { DETAIL_STUBS, makeCancellationDecision, makeCancellationDetail, makeDetail } from '../../utils/detail-fixture'
import type { CancellationDecision, ChatbotRequestDetail } from '../../interfaces/chatbot-request.types'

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

// T9 / doc 74 «Diferencias (T2)» #6: `resolution` = {action, reason?, customerReason?, deductions?,
// removedDeductions?} plus resolvedBy/resolvedAt; the resolved detail shows each part.
describe('CANCELLATION detail — the resolution', () => {
  const resolved = (resolution: Record<string, unknown>) =>
    makeCancellationDetail(
      { resolution: { resolvedBy: { id: 'u-2', displayName: 'Ana' }, resolvedAt: '2026-12-11T18:00:00.000Z', ...resolution } as CancellationDecision['resolution'] },
      { status: 'RESOLVED', displayStatus: 'RESOLVED', allowedActions: [] },
    )

  it('an approval with edited deductions shows the note, each deduction and each removed one with its reason', async () => {
    const wrapper = await mountView(
      resolved({
        action: 'APPROVE_CANCELLATION',
        reason: 'Todo en orden',
        deductions: [
          { kind: 'PERCENT', percent: 5, reason: 'Se acordó 5 %' },
          { kind: 'MANUAL', amountCents: 2000, note: 'Bolsa abierta', reason: 'Bolsa de regalo abierta' },
        ],
        removedDeductions: [{ kind: 'SHIPPING', reason: 'Recogió en tienda' }],
      }),
    )
    const block = wrapper.get('[data-testid="cancellation-resolution"]')
    expect(block.get('[data-testid="cancellation-resolution-note"]').text()).toContain('Todo en orden')
    const rows = block.findAll('[data-testid="cancellation-resolution-deduction"]')
    expect(rows).toHaveLength(2)
    expect(rows[0]!.text()).toContain('Cargo por cancelación (5 %)')
    expect(rows[0]!.text()).toContain('Se acordó 5 %')
    expect(rows[1]!.text()).toContain('Ajuste manual')
    expect(rows[1]!.text()).toContain('−$20.00')
    expect(rows[1]!.text()).toContain('Bolsa abierta')
    expect(block.get('[data-testid="cancellation-resolution-removed"]').text()).toContain('Envío pagado')
    expect(block.get('[data-testid="cancellation-resolution-removed"]').text()).toContain('Recogió en tienda')
    expect(wrapper.get('[data-testid="decision-resolution"]').text()).toContain('Ana')
  })

  it('an approval without edits says the branch deductions applied', async () => {
    const wrapper = await mountView(resolved({ action: 'APPROVE_CANCELLATION' }))
    expect(wrapper.get('[data-testid="cancellation-resolution"]').text()).toContain('Se aplicaron las deducciones de la sucursal.')
  })

  it('a rejection shows the internal reason and the message sent to the customer', async () => {
    const wrapper = await mountView(
      resolved({ action: 'REJECT_CANCELLATION', reason: 'Ya salió a ruta', customerReason: 'Tu pedido ya está en camino; te llega hoy.' }),
    )
    const block = wrapper.get('[data-testid="cancellation-resolution"]')
    expect(block.get('[data-testid="cancellation-resolution-note"]').text()).toContain('Ya salió a ruta')
    expect(block.get('[data-testid="cancellation-resolution-customer"]').text()).toContain('Tu pedido ya está en camino; te llega hoy.')
    expect(block.find('[data-testid="cancellation-resolution-deduction"]').exists()).toBe(false)
  })

  // Live check (Norte) #1: on read, a resolved request's preview is recomputed on a cancelled sale
  // (paid 0, T2 #5): «Reembolso esperado: Pagado $0.00» is misleading, so it is hidden.
  it.each([
    ['resolved', { status: 'RESOLVED', displayStatus: 'RESOLVED' }],
    ['cancelled', { status: 'CANCELLED', displayStatus: 'CANCELLED', cancelReason: 'SALE_CANCELED' }],
  ])('a %s request hides the expected refund block', async (_label, state) => {
    const wrapper = await mountView(
      makeCancellationDetail(
        {
          salePaidCents: 0,
          refundPreview: { grossCents: 0, expectedDeductions: [], expectedNetCents: 0, deductions: null, netCents: null, destination: null },
          resolution: state.status === 'RESOLVED'
            ? ({ action: 'APPROVE_CANCELLATION', resolvedBy: { id: 'u-2', displayName: 'Ana' }, resolvedAt: '2026-12-11T18:00:00.000Z' } as CancellationDecision['resolution'])
            : null,
        },
        { ...state, allowedActions: [] } as Partial<ChatbotRequestDetail>,
      ),
    )
    const decision = wrapper.get('[data-testid="cancellation-decision"]')
    expect(decision.text()).not.toContain('Reembolso esperado')
    expect(decision.find('[data-testid="deductions-editor"]').exists()).toBe(false)
    expect(decision.find('[data-testid="cancellation-expected-refund"]').exists()).toBe(false)
  })

  it('an open request keeps the expected refund block', async () => {
    const wrapper = await mountView(makeCancellationDetail())
    expect(wrapper.get('[data-testid="cancellation-expected-refund"]').text()).toContain('Reembolso esperado')
  })

  // Live check (Norte) #1: each applied line shows its amount (or «x %» for a PERCENT without one), in
  // its own row list, never inside the narrow label column of the key/value grid.
  it('shows the amount of each applied deduction, or the percent, in a row list outside the key/value grid', async () => {
    const wrapper = await mountView(
      resolved({
        action: 'APPROVE_CANCELLATION',
        deductions: [
          { kind: 'SHIPPING', amountCents: 9900, reason: null },
          { kind: 'PERCENT', percent: 5, reason: 'Se acordó 5 %' },
          { kind: 'MANUAL', amountCents: 2000, note: 'Bolsa abierta', reason: 'Bolsa de regalo abierta' },
        ],
        removedDeductions: [{ kind: 'SHIPPING', reason: 'Recogió en tienda' }],
      }),
    )
    const rows = wrapper.findAll('[data-testid="cancellation-resolution-deduction"]')
    const amounts = rows.map((row) => row.get('[data-testid="cancellation-resolution-amount"]').text())
    expect(amounts).toEqual(['−$99.00', '5 %', '−$20.00'])
    const list = wrapper.get('[data-testid="cancellation-resolution-list"]')
    expect(list.classes()).not.toContain('rd-kv')
    expect(list.classes()).toContain('rd-deduction-list')
  })

  it('an open request has no resolution block', async () => {
    const wrapper = await mountView(makeCancellationDetail())
    expect(wrapper.find('[data-testid="cancellation-resolution"]').exists()).toBe(false)
  })
})

// T9 / doc 74 «Diferencias (T2)» #7: the exact T2 decision (reminderCount/lastReminderAt instead of
// reminderSentAt; `deductions` / `netCents` null before approval; no overdueAt).
describe('CANCELLATION detail — the T2 decision', () => {
  it('reads the expected deductions and net, and the reminders, with deductions/netCents null', async () => {
    const { reminderSentAt: _omitted, ...base } = makeCancellationDecision()
    const decision: CancellationDecision = {
      ...base,
      refundPreview: {
        grossCents: 89800,
        expectedDeductions: [{ kind: 'SHIPPING', amountCents: 9900, percent: null }],
        expectedNetCents: 79900,
        deductions: null,
        netCents: null,
        destination: { type: 'BANK_TRANSFER', holderName: 'Juan Pérez López', bankName: 'BBVA MEXICO', clabeLast4: '7899' },
      },
      reminderCount: 2,
      lastReminderAt: '2026-11-12T17:00:00.000Z',
    }
    const wrapper = await mountView(makeCancellationDetail(decision, { overdueAt: null, createdAt: '2026-11-11T17:00:00.000Z' }))
    const preview = wrapper.get('[data-testid="cancellation-decision"]').get('[data-testid="deductions-editor"]')
    expect(preview.text()).toContain('Envío pagado')
    expect(preview.get('[data-testid="deductions-net"]').text()).toContain('$799.00')
    expect(wrapper.get('[data-testid="sla-panel"]').get('[data-testid="no-clock"]').text()).toContain('Sin tiempo límite')
    expect(wrapper.get('[data-testid="sla-panel"]').text()).toContain('Se recordó 2 veces')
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

// T11 gap 1 (doc 74 «Diferencias (T4)» 6–7): an approved STORE_CREDIT request was credited at once.
describe('CANCELLATION detail — approved to store credit (T4)', () => {
  const approved = (destination: Record<string, unknown> | null) =>
    makeCancellationDetail(
      {
        refundPreview: { grossCents: 89800, expectedDeductions: [], expectedNetCents: 89800, destination } as CancellationDecision['refundPreview'],
        resolution: { action: 'APPROVE_CANCELLATION', resolvedBy: { id: 'u-2', displayName: 'Ana' }, resolvedAt: '2026-12-11T18:00:00.000Z' } as CancellationDecision['resolution'],
      },
      { status: 'RESOLVED', displayStatus: 'RESOLVED', allowedActions: [] },
    )

  it('shows the resolved destination as «Saldo a favor», credited when approving', async () => {
    const wrapper = await mountView(approved({ type: 'STORE_CREDIT' }))
    expect(wrapper.get('[data-testid="cancellation-destination"]').text()).toBe('Saldo a favor')
    expect(wrapper.get('[data-testid="cancellation-resolution-destination"]').text()).toBe(
      'Saldo a favor · se abonó al aprobar',
    )
  })

  it('a bank-transfer approval shows no credited line', async () => {
    const wrapper = await mountView(
      approved({ type: 'BANK_TRANSFER', holderName: 'Juan Pérez López', bankName: 'BBVA MEXICO', clabeLast4: '7891' }),
    )
    expect(wrapper.find('[data-testid="cancellation-resolution-destination"]').exists()).toBe(false)
  })
})
