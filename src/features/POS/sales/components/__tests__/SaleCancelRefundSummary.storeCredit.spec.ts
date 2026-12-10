// bot-cancellations-refunds T11 (doc 74 «Diferencias (T4)» 6): after a cancel with destination STORE_CREDIT
// the summary says it was credited at once, how much and to whom.
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import SaleCancelRefundSummary from '../SaleCancelRefundSummary.vue'
import type { SaleCancellationRefund } from '../../interfaces/sale.types'

const REFUND: SaleCancellationRefund = {
  refundId: 'r-1',
  grossCents: 89800,
  deductions: [],
  netCents: 89800,
  remainingCents: 0,
  destination: { type: 'STORE_CREDIT' },
}

const mountSummary = (props: { refund: SaleCancellationRefund; customerName?: string | null }) =>
  mount(SaleCancelRefundSummary, { props, global: { stubs: { RouterLink: { template: '<a><slot /></a>' } } } })

describe('SaleCancelRefundSummary — store credit', () => {
  it('«Se abonaron $898.00 al saldo a favor de Ana López»', () => {
    const wrapper = mountSummary({ refund: REFUND, customerName: 'Ana López' })
    expect(wrapper.get('[data-testid="sale-cancel-summary-credited"]').text()).toBe(
      'Se abonaron $898.00 al saldo a favor de Ana López',
    )
  })

  it('without a name, «del cliente»', () => {
    const wrapper = mountSummary({ refund: REFUND })
    expect(wrapper.get('[data-testid="sale-cancel-summary-credited"]').text()).toBe(
      'Se abonaron $898.00 al saldo a favor del cliente',
    )
  })

  it('not for a transfer', () => {
    const wrapper = mountSummary({
      refund: { ...REFUND, remainingCents: 89800, destination: { type: 'BANK_TRANSFER', holderName: 'Ana', bankName: null, clabeLast4: '7899' } },
      customerName: 'Ana López',
    })
    expect(wrapper.find('[data-testid="sale-cancel-summary-credited"]').exists()).toBe(false)
  })
})
