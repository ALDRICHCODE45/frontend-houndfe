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

// linked-customers T3b (handoff 76 §9.7, doc 74 «Diferencias (T4)» 6): a sale paid with store credit returns
// that part at once (`remainingCents` below `netCents`, no destination). Live: a sale paid only with
// store credit read «Por devolver $300.00 · Pagar en mostrador» although nothing was left to return.
describe('SaleCancelRefundSummary — store credit returned at cancel', () => {
  const PAID_WITH_STORE_CREDIT: SaleCancellationRefund = {
    refundId: 'r-2', grossCents: 30000, deductions: [], netCents: 30000, remainingCents: 0, destination: null,
  }

  it('says it went back to the store credit, nothing left to return, no counter destination', () => {
    const wrapper = mount(SaleCancelRefundSummary, {
      props: { refund: PAID_WITH_STORE_CREDIT, storeCreditSources: true, customerName: 'Prueba LC Ana' },
      global: { stubs: { RouterLink: { template: '<a><slot /></a>' } } },
    })
    // L15-L4: «a su sucursal» (sources known, another branch used) and the deleted-source case (§9.7).
    expect(wrapper.get('[data-testid="sale-cancel-summary-store-credit-returned"]').text()).toBe(
      'Volvieron $300.00 al saldo a favor, cada parte a su sucursal; si el cliente ya no existe allá, al saldo a favor de Prueba LC Ana aquí.',
    )
    expect(wrapper.get('[data-testid="sale-cancel-summary-net"]').text()).toBe('$0.00')
    expect(wrapper.find('[data-testid="sale-cancel-summary-destination"]').exists()).toBe(false)
  })

  it('part in store credit and part pending: both said; the pending part keeps its destination', () => {
    const wrapper = mountSummary({ refund: { ...PAID_WITH_STORE_CREDIT, netCents: 50000, grossCents: 50000, remainingCents: 20000 } })
    expect(wrapper.get('[data-testid="sale-cancel-summary-store-credit-returned"]').text()).toBe('Volvieron $300.00 al saldo a favor.')
    expect(wrapper.get('[data-testid="sale-cancel-summary-net"]').text()).toBe('$200.00')
    expect(wrapper.get('[data-testid="sale-cancel-summary-destination"]').text()).toBe('Pagar en mostrador')
  })

  it('nothing returned at cancel: as before', () => {
    const wrapper = mountSummary({ refund: { ...PAID_WITH_STORE_CREDIT, remainingCents: 30000 } })
    expect(wrapper.find('[data-testid="sale-cancel-summary-store-credit-returned"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="sale-cancel-summary-net"]').text()).toBe('$300.00')
    expect(wrapper.get('[data-testid="sale-cancel-summary-destination"]').text()).toBe('Pagar en mostrador')
  })
})

// L15-L4: without known sources (GET /sales/:id today) or paid only with this branch's credit, the plain
// wording: it never claims another branch.
describe('SaleCancelRefundSummary — store credit wording without known sources (L15-L4)', () => {
  const REFUND_BACK: SaleCancellationRefund = { refundId: 'r-4', grossCents: 30000, deductions: [], netCents: 30000, remainingCents: 0, destination: null }

  it.each([undefined, false])('storeCreditSources %s: «Volvieron $300.00 al saldo a favor.»', (sources) => {
    const wrapper = mount(SaleCancelRefundSummary, {
      props: { refund: REFUND_BACK, storeCreditSources: sources, customerName: 'Prueba LC Ana' },
      global: { stubs: { RouterLink: { template: '<a><slot /></a>' } } },
    })
    const said = wrapper.get('[data-testid="sale-cancel-summary-store-credit-returned"]').text()
    expect(said).toBe('Volvieron $300.00 al saldo a favor.')
    expect(said).not.toContain('sucursal')
  })

  it('sources known without a customer name: «de este cliente»', () => {
    const wrapper = mount(SaleCancelRefundSummary, {
      props: { refund: REFUND_BACK, storeCreditSources: true },
      global: { stubs: { RouterLink: { template: '<a><slot /></a>' } } },
    })
    expect(wrapper.get('[data-testid="sale-cancel-summary-store-credit-returned"]').text()).toBe(
      'Volvieron $300.00 al saldo a favor, cada parte a su sucursal; si el cliente ya no existe allá, al saldo a favor de este cliente aquí.',
    )
  })
})
