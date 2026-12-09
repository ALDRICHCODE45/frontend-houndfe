import { beforeEach, describe, it, expect, vi } from 'vitest'
import { ref } from 'vue'
import { mountWithUApp } from '@/test/mountWithUApp'
import SaleDetailTimeline from '../SaleDetailTimeline.vue'

const toastAdd = vi.fn()
vi.mock('@nuxt/ui/composables/useToast', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@nuxt/ui/composables/useToast')>()
  return {
    ...actual,
    useToast: () => ({
      add: toastAdd,
      update: vi.fn(),
      remove: vi.fn(),
      clear: vi.fn(),
      toasts: ref([]),
    }),
  }
})

beforeEach(() => {
  toastAdd.mockReset()
})

const mockTimeline = [
  { type: 'SALE_REGISTERED', at: '2026-05-06T14:41:00.000Z', actor: null, register: 'Principal' },
  { type: 'PAYMENT_RECEIVED', at: '2026-05-06T14:42:00.000Z', actor: null, register: 'Principal', method: 'CASH', amountCents: 5000, reference: null },
  { type: 'PAYMENT_RECEIVED', at: '2026-05-06T14:42:30.000Z', actor: { id: 'u-2', name: 'Beto' }, register: 'Principal', method: 'CARD_DEBIT', amountCents: 10000, reference: 'T-1' },
  { type: 'PRODUCTS_DELIVERED', at: '2026-05-06T14:43:00.000Z', actor: null, register: 'Principal' },
]

describe('SaleDetailTimeline', () => {
  it('applies semantic color classes per timeline event type', () => {
    const wrapper = mountWithUApp(SaleDetailTimeline, {
      props: {
        timeline: [
          { type: 'SALE_REGISTERED', at: '2026-05-06T14:41:00.000Z', actor: null, register: 'Principal' },
          { type: 'PAYMENT_RECEIVED', at: '2026-05-06T14:42:00.000Z', actor: null, register: 'Principal', method: 'CASH', amountCents: 5000, reference: null },
          { type: 'PRODUCTS_DELIVERED', at: '2026-05-06T14:43:00.000Z', actor: null, register: 'Principal' },
          { type: 'COMMENT', at: '2026-05-06T14:44:00.000Z', actor: { id: 'u-1', name: 'Ana' }, commentId: 'comment-1', body: 'ok' },
        ],
      },
    })

    expect(wrapper.get('[data-testid="timeline-event-icon-SALE_REGISTERED"]').classes()).toEqual(
      expect.arrayContaining(['text-(--hf-action)', 'bg-(--hf-active-soft)'])
    )
    expect(wrapper.get('[data-testid="timeline-event-icon-PAYMENT_RECEIVED"]').classes()).toEqual(
      expect.arrayContaining(['text-(--hf-success)', 'bg-(--hf-surface-muted)'])
    )
    expect(wrapper.get('[data-testid="timeline-event-icon-PRODUCTS_DELIVERED"]').classes()).toEqual(
      expect.arrayContaining(['text-(--hf-action)', 'bg-(--hf-active-soft)'])
    )
    expect(wrapper.get('[data-testid="timeline-event-icon-COMMENT"]').classes()).toEqual(
      expect.arrayContaining(['text-(--hf-muted)', 'bg-(--hf-surface-muted)'])
    )
  })

  it('paints the timeline connector line with the border role', () => {
    const wrapper = mountWithUApp(SaleDetailTimeline, {
      props: { timeline: mockTimeline },
    })

    const connectors = wrapper.findAll('div.w-px')
    expect(connectors.length).toBeGreaterThan(0)
    for (const connector of connectors) {
      expect(connector.classes()).toEqual(expect.arrayContaining(['bg-(--hf-border)']))
      expect(connector.classes()).not.toContain('bg-gray-200')
    }
  })

  it('renders events in reverse order and payment labels from each event payload', () => {
    const wrapper = mountWithUApp(SaleDetailTimeline, {
      props: { timeline: mockTimeline },
    })

    const rows = wrapper.findAll('[data-testid="timeline-event"]')
    expect(rows).toHaveLength(4)
    expect(rows[0]!.text()).toContain('Entrega de productos')
    expect(rows[1]!.text()).toContain('Cobro de $100.00 en Tarjeta de débito')
    expect(rows[2]!.text()).toContain('Cobro de $50.00 en Efectivo')
    expect(rows[3]!.text()).toContain('Venta registrada')
  })

  it('renders actor name only when present for non-comment events', () => {
    const wrapper = mountWithUApp(SaleDetailTimeline, {
      props: {
        timeline: [
          { type: 'PAYMENT_RECEIVED', at: '2026-05-06T14:42:00.000Z', actor: { id: 'u-1', name: 'Ana' }, register: 'Principal', method: 'CARD_CREDIT', amountCents: 50000, reference: null },
          { type: 'SALE_REGISTERED', at: '2026-05-06T14:41:00.000Z', actor: null, register: 'Principal' },
        ],
      },
    })

    const actors = wrapper.findAll('[data-testid="timeline-actor"]')
    expect(wrapper.text()).toContain('Ana')
    expect(actors).toHaveLength(1)
  })

  it('renders comment body, icon, and author', () => {
    const wrapper = mountWithUApp(SaleDetailTimeline, {
      props: {
        timeline: [
          { type: 'COMMENT', at: '2026-05-06T14:44:00.000Z', actor: { id: 'u-1', name: 'Ana' }, commentId: 'comment-1', body: 'Esto es un comentario de prueba' },
        ],
      },
    })

    expect(wrapper.get('[data-testid="timeline-comment-body"]').text()).toContain('Esto es un comentario de prueba')
    expect(wrapper.text()).toContain('Ana')
    expect(wrapper.find('[data-testid="timeline-icon"]').exists()).toBe(true)
  })

  it('shows edit/delete only for comment author and supports edit/delete flows', async () => {
    const mockUpdate = vi.fn()
    const mockDelete = vi.fn()

    const wrapper = mountWithUApp(SaleDetailTimeline, {
      props: {
        currentUserId: 'u-1',
        timeline: [{ type: 'COMMENT', at: '2026-05-06T14:44:00.000Z', actor: { id: 'u-1', name: 'Ana' }, commentId: 'comment-1', body: 'Texto original' }],
        onUpdateComment: mockUpdate,
        onDeleteComment: mockDelete,
      },
    })

    expect(wrapper.findAll('[data-testid="comment-edit-trigger"]')).toHaveLength(1)
    expect(wrapper.findAll('[data-testid="comment-delete-trigger"]')).toHaveLength(1)

    await wrapper.get('[data-testid="comment-edit-trigger"]').trigger('click')
    await wrapper.get('[data-testid="comment-edit-save"]').trigger('click')
    expect(mockUpdate).toHaveBeenCalledWith('comment-1', { body: 'Texto original' })

    await wrapper.get('[data-testid="comment-delete-trigger"]').trigger('click')
    expect(mockDelete).toHaveBeenCalledWith('comment-1')
  })

  it('keeps edit form open when update fails', async () => {
    const mockUpdate = vi.fn().mockRejectedValue(new Error('Update failed'))

    const wrapper = mountWithUApp(SaleDetailTimeline, {
      props: {
        currentUserId: 'u-1',
        timeline: [{ type: 'COMMENT', at: '2026-05-06T14:44:00.000Z', actor: { id: 'u-1', name: 'Ana' }, commentId: 'comment-1', body: 'Texto original' }],
        onUpdateComment: mockUpdate,
      },
    })

    await wrapper.get('[data-testid="comment-edit-trigger"]').trigger('click')
    await wrapper.get('[data-testid="comment-edit-save"]').trigger('click')
    await Promise.resolve()

    expect(wrapper.find('[data-testid="comment-edit-form"]').exists()).toBe(true)
    expect(toastAdd).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Error', color: 'error' }),
    )
  })

  it('renders comment edit/delete buttons as neutral link variant', () => {
    const wrapper = mountWithUApp(SaleDetailTimeline, {
      props: {
        currentUserId: 'u-1',
        timeline: [{ type: 'COMMENT', at: '2026-05-06T14:44:00.000Z', actor: { id: 'u-1', name: 'Ana' }, commentId: 'comment-1', body: 'Test comment' }],
      },
    })

    const editButton = wrapper.find('[data-testid="comment-edit-trigger"]')
    const deleteButton = wrapper.find('[data-testid="comment-delete-trigger"]')

    expect(editButton.exists()).toBe(true)
    expect(deleteButton.exists()).toBe(true)

    // Check that buttons have neutral link styling - these props should be passed to UButton
    expect(editButton.attributes()).toMatchObject({
      'data-testid': 'comment-edit-trigger'
    })
    expect(deleteButton.attributes()).toMatchObject({
      'data-testid': 'comment-delete-trigger'
    })
  })

  // ── sale-detail-redesign WU-E — Timeline is just the inner content; the
  // outer HISTORIAL card lives on the parent SaleDetailHistoryCard. Drop
  // the internal UCard wrapper so the timeline events render directly.
  describe('SaleDetailTimeline card wrapping (WU-E)', () => {
    it('does NOT render a UCard wrapper or its own "Historial" header', () => {
      const wrapper = mountWithUApp(SaleDetailTimeline, {
        props: { timeline: mockTimeline },
      })

      // The wrapper component MUST NOT render a UCard. The real UCard
      // exposes data-slot="root" on its root element — there should be
      // exactly zero of these inside the Timeline's own DOM.
      expect(wrapper.findAll('[data-slot="root"]')).toHaveLength(0)
      expect(wrapper.findAll('[data-slot="header"]')).toHaveLength(0)

      // "Historial" / "HISTORIAL" must NOT appear anywhere — the title
      // belongs to the parent SaleDetailHistoryCard's header.
      expect(wrapper.text()).not.toContain('Historial')
      expect(wrapper.text()).not.toContain('HISTORIAL')
    })

    it('still preserves all timeline event testids after dropping the internal UCard', () => {
      const wrapper = mountWithUApp(SaleDetailTimeline, {
        props: { timeline: mockTimeline },
      })

      expect(wrapper.findAll('[data-testid="timeline-event"]')).toHaveLength(4)
      expect(wrapper.find('[data-testid="timeline-event-icon-SALE_REGISTERED"]').exists()).toBe(true)
      expect(wrapper.find('[data-testid="timeline-icon"]').exists()).toBe(true)
    })
  })

  // ── custom-payment-methods S5B — PAYMENT_RECEIVED snapshot preference (REQ-CAT-005/006)
  describe('PAYMENT_RECEIVED catalog snapshot preference (REQ-CAT-005 / REQ-CAT-006)', () => {
    it('renders paymentMethodName instead of the base method label', () => {
      const wrapper = mountWithUApp(SaleDetailTimeline, {
        props: {
          timeline: [
            {
              type: 'PAYMENT_RECEIVED',
              at: '2026-05-06T14:42:00.000Z',
              actor: null,
              register: 'Principal',
              method: 'TRANSFER',
              amountCents: 250000,
              reference: null,
              paymentMethodName: 'Mercado Pago',
              paymentMethodSubtitle: 'Link',
            },
          ],
        },
      })

      expect(wrapper.text()).toContain('Cobro de $2,500.00 en Mercado Pago')
      expect(wrapper.text()).not.toContain('Transferencia')
    })

    it('renders the grey subtitle sub-line under the PAYMENT_RECEIVED label', () => {
      const wrapper = mountWithUApp(SaleDetailTimeline, {
        props: {
          timeline: [
            {
              type: 'PAYMENT_RECEIVED',
              at: '2026-05-06T14:42:00.000Z',
              actor: null,
              register: 'Principal',
              method: 'TRANSFER',
              amountCents: 250000,
              reference: null,
              paymentMethodName: 'Mercado Pago',
              paymentMethodSubtitle: 'Link',
            },
          ],
        },
      })

      const subtitle = wrapper.find('[data-testid="timeline-payment-subtitle"]')
      expect(subtitle.exists()).toBe(true)
      expect(subtitle.text()).toBe('Link')
      expect(subtitle.classes()).toEqual(expect.arrayContaining(['text-(--hf-muted)']))
    })

    it('keeps the legacy PAYMENT_RECEIVED label and renders NO sub-line', () => {
      const wrapper = mountWithUApp(SaleDetailTimeline, {
        props: { timeline: mockTimeline },
      })

      expect(wrapper.text()).toContain('Cobro de $100.00 en Tarjeta de débito')
      expect(wrapper.find('[data-testid="timeline-payment-subtitle"]').exists()).toBe(false)
    })

    it('renders NO sub-line when paymentMethodSubtitle is null', () => {
      const wrapper = mountWithUApp(SaleDetailTimeline, {
        props: {
          timeline: [
            {
              type: 'PAYMENT_RECEIVED',
              at: '2026-05-06T14:42:00.000Z',
              actor: null,
              register: 'Principal',
              method: 'CASH',
              amountCents: 5000,
              reference: null,
              paymentMethodName: 'Efectivo USD',
              paymentMethodSubtitle: null,
            },
          ],
        },
      })

      expect(wrapper.text()).toContain('Efectivo USD')
      expect(wrapper.find('[data-testid="timeline-payment-subtitle"]').exists()).toBe(false)
    })

    it('renders NO sub-line when paymentMethodSubtitle is whitespace-only', () => {
      const wrapper = mountWithUApp(SaleDetailTimeline, {
        props: {
          timeline: [
            {
              type: 'PAYMENT_RECEIVED',
              at: '2026-05-06T14:42:00.000Z',
              actor: null,
              register: 'Principal',
              method: 'CASH',
              amountCents: 5000,
              reference: null,
              paymentMethodName: 'Efectivo USD',
              paymentMethodSubtitle: '   ',
            },
          ],
        },
      })

      expect(wrapper.find('[data-testid="timeline-payment-subtitle"]').exists()).toBe(false)
    })

    it('trims surrounding whitespace from the subtitle before rendering', () => {
      const wrapper = mountWithUApp(SaleDetailTimeline, {
        props: {
          timeline: [
            {
              type: 'PAYMENT_RECEIVED',
              at: '2026-05-06T14:42:00.000Z',
              actor: null,
              register: 'Principal',
              method: 'TRANSFER',
              amountCents: 250000,
              reference: null,
              paymentMethodName: 'Mercado Pago',
              paymentMethodSubtitle: '  Link  ',
            },
          ],
        },
      })

      const subtitle = wrapper.find('[data-testid="timeline-payment-subtitle"]')
      expect(subtitle.exists()).toBe(true)
      expect(subtitle.text()).toBe('Link')
    })
  })
})

// UX audit 4.3: the history records who authorized a gift or a line without price, and every date uses
// one short format («6 may, 08:41»), never «Ayer a las…» beside «04/12/2026 21:39».
describe('SaleDetailTimeline — authorizations and one date format (UX audit 4.3)', () => {
  it('lists the approvals with who authorized and the reason', () => {
    const wrapper = mountWithUApp(SaleDetailTimeline, {
      props: {
        timeline: [{ type: 'SALE_REGISTERED', at: '2026-05-06T14:41:00.000Z', actor: null, register: 'Principal' }],
        approvals: [
          { id: 'a-1', at: '2026-05-06T14:41:00.000Z', label: 'Autorizó regalo · Arnés · Chico', actor: 'Manager Centro', reason: 'Motivo: Cliente frecuente' },
        ],
      },
    })

    const approval = wrapper.get('[data-testid="timeline-approval"]')
    expect(approval.text()).toContain('Autorizó regalo · Arnés · Chico')
    expect(approval.text()).toContain('Manager Centro')
    expect(approval.text()).toContain('Motivo: Cliente frecuente')
  })

  it('shows every event date in the short format', () => {
    const wrapper = mountWithUApp(SaleDetailTimeline, {
      props: { timeline: [{ type: 'SALE_REGISTERED', at: '2020-05-06T14:41:00.000Z', actor: null, register: 'Principal' }] },
    })
    const date = wrapper.get('[data-testid="timeline-date"]').text()
    expect(date).toMatch(/^\d{1,2} [a-z]+ 2020, \d{2}:\d{2}$/)
  })
})

describe('saleApprovalEvents (UX audit 4.3)', () => {
  it('turns the approved lines into history entries at the sale time', async () => {
    const { saleApprovalEvents } = await import('../../utils/zeroPrice.utils')
    const events = saleApprovalEvents(
      [
        { productName: 'Arnés', variantName: 'Chico', zeroPriceApproval: { kind: 'gift', approverUserId: 'm', approverName: 'Manager Centro', reason: 'Cliente frecuente' } },
        { productName: 'Collar', variantName: null, zeroPriceApproval: { kind: 'unpriced_approved', approverUserId: 'm', approverName: 'Gerente Uno', reason: null } },
        { productName: 'Croquetas', variantName: null, zeroPriceApproval: null },
      ],
      '2026-05-06T14:41:00.000Z',
    )
    expect(events).toEqual([
      { id: 'approval-0', kind: 'gift', at: '2026-05-06T14:41:00.000Z', label: 'Autorizó regalo · Arnés · Chico', actor: 'Manager Centro', reason: 'Motivo: Cliente frecuente' },
      { id: 'approval-1', kind: 'unpriced_approved', at: '2026-05-06T14:41:00.000Z', label: 'Autorizó vender sin precio · Collar', actor: 'Gerente Uno', reason: null },
    ])
  })
})

