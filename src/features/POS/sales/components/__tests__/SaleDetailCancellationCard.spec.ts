import { describe, expect, it } from 'vitest'
import { mountWithUApp } from '@/test/mountWithUApp'
import type { SaleDetail } from '../../interfaces/sale.types'
import SaleDetailCancellationCard from '../SaleDetailCancellationCard.vue'

// BE handoff 24 §4: a HOLD_EXPIRED sale was cancelled by the system (canceledBy null → «Sistema»).
function sale(over: Partial<SaleDetail>): SaleDetail {
  return {
    status: 'CANCELED',
    canceledAt: '2026-11-19T18:30:00.000Z',
    cancelReason: 'CUSTOMER_REQUEST',
    canceledBy: { id: 'u1', name: 'Ana' },
    ...over,
  } as SaleDetail
}

describe('SaleDetailCancellationCard', () => {
  it('labels HOLD_EXPIRED and names the system as the canceller', () => {
    const wrapper = mountWithUApp(SaleDetailCancellationCard, {
      props: { sale: sale({ cancelReason: 'HOLD_EXPIRED', canceledBy: null }) },
    })
    expect(wrapper.text()).toContain('Plazo vencido')
    expect(wrapper.get('[data-testid="sale-detail-cancel-explanation"]').text()).toBe(
      'Cancelada porque venció el plazo del apartado sin pagarse',
    )
    expect(wrapper.get('.sale-detail-cancel-by').text()).toBe('Cancelada por Sistema')
  })

  it('names the person who made the hold expire instead of «Sistema»', () => {
    const wrapper = mountWithUApp(SaleDetailCancellationCard, {
      props: { sale: sale({ cancelReason: 'HOLD_EXPIRED', canceledBy: { id: 'u2', name: 'Luis' } }) },
    })
    expect(wrapper.get('.sale-detail-cancel-by').text()).toBe('Cancelada por Luis')
  })

  // hold-expire-now L5: hold.expiredAt (= canceledAt) only on a sale the expiry cancelled.
  it('shows «Venció el {fecha}» when the hold carries expiredAt', () => {
    const wrapper = mountWithUApp(SaleDetailCancellationCard, {
      props: {
        sale: sale({
          cancelReason: 'HOLD_EXPIRED',
          canceledBy: { id: 'u2', name: 'Luis' },
          hold: {
            paymentIntent: 'IN_STORE',
            expiresAt: '2026-11-20T18:30:00.000Z',
            reminderAt: null,
            stage: 2,
            version: 1,
            expiredAt: '2026-11-19T18:30:00.000Z',
          },
        }),
      },
    })
    expect(wrapper.get('[data-testid="sale-detail-hold-expired-at"]').text()).toMatch(/^Venció el jue 19 nov(?: 2026)?, 12:30$/)
    expect(wrapper.get('.sale-detail-cancel-by').text()).toBe('Cancelada por Luis')
  })

  it('has no «Venció el» line without hold.expiredAt', () => {
    const wrapper = mountWithUApp(SaleDetailCancellationCard, { props: { sale: sale({ cancelReason: 'HOLD_EXPIRED' }) } })
    expect(wrapper.find('[data-testid="sale-detail-hold-expired-at"]').exists()).toBe(false)
  })

  it('keeps the staff reason and the person', () => {
    const wrapper = mountWithUApp(SaleDetailCancellationCard, { props: { sale: sale({}) } })
    expect(wrapper.text()).toContain('Solicitud del cliente')
    expect(wrapper.get('.sale-detail-cancel-by').text()).toBe('Cancelada por Ana')
    expect(wrapper.find('[data-testid="sale-detail-cancel-explanation"]').exists()).toBe(false)
  })

  it('shows no canceller when a staff cancellation lost its user', () => {
    const wrapper = mountWithUApp(SaleDetailCancellationCard, { props: { sale: sale({ canceledBy: null }) } })
    expect(wrapper.find('.sale-detail-cancel-by').exists()).toBe(false)
  })

  // D8 (handoff 58): the note written when cancelling.
  it('shows the cancellation note when there is one', () => {
    const wrapper = mountWithUApp(SaleDetailCancellationCard, {
      props: { sale: sale({ cancelReason: 'OTHER', cancelNote: 'El cliente se llevó otro modelo' }) },
    })
    expect(wrapper.get('[data-testid="sale-detail-cancel-note"]').text()).toContain('El cliente se llevó otro modelo')
    expect(wrapper.text()).toContain('Nota')
  })

  it('has no note row without a note', () => {
    const wrapper = mountWithUApp(SaleDetailCancellationCard, { props: { sale: sale({ cancelNote: null }) } })
    expect(wrapper.find('[data-testid="sale-detail-cancel-note"]').exists()).toBe(false)
  })
  // Bot cancellations T1 (handoff 74 §3): a «Canal» row from canceledVia.
  it.each([
    ['BOT', 'Cancelada por el cliente (WhatsApp)'],
    ['POS', 'Cancelada en el POS'],
    ['SYSTEM', 'Cancelada por el sistema'],
  ] as const)('shows the channel row for %s', (via, label) => {
    const wrapper = mountWithUApp(SaleDetailCancellationCard, { props: { sale: sale({ canceledVia: via }) } })
    const row = wrapper.get('[data-testid="sale-detail-canceled-via"]')
    expect(row.get('dt').text()).toBe('Canal')
    expect(row.get('dd').text()).toBe(label)
  })

  it('has no channel row without canceledVia (cancelled before T1)', () => {
    for (const over of [{}, { canceledVia: null }]) {
      const wrapper = mountWithUApp(SaleDetailCancellationCard, { props: { sale: sale(over) } })
      expect(wrapper.find('[data-testid="sale-detail-canceled-via"]').exists()).toBe(false)
      expect(wrapper.text()).not.toContain('Canal')
    }
  })
})
