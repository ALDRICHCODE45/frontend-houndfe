import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import SaleDetailTotalsCard from '../SaleDetailTotalsCard.vue'

// WU-E: global stubs so the test environment provides a pass-through UCard
// (testid + classes pass via $attrs) and a neutral UButton. The card's
// header + body now live inside the UCard, so we need it to render its
// slots and forward attrs to the root div to keep testid lookups working.
const globalStubs = {
  UCard: { template: '<div v-bind="$attrs"><slot /></div>' },
  UButton: { template: '<button v-bind="$attrs"><slot /></button>' },
}

// Helper so every `mount(SaleDetailTotalsCard, ...)` call picks up the WU-E
// stubs without per-test boilerplate.
type CardProps = InstanceType<typeof SaleDetailTotalsCard>['$props']
function mountCard(options: { props: CardProps; global?: { stubs?: Record<string, unknown> } }) {
  const stubs = { ...globalStubs, ...options.global?.stubs }
  return mount(SaleDetailTotalsCard, { ...options, global: { ...options.global, stubs } })
}

describe('SaleDetailTotalsCard', () => {
  it('renders subtotal discount and total values', () => {
    const wrapper = mountCard({
      props: {
        subtotalCents: 127000,
        discountCents: 0,
        totalCents: 127000,
        paidCents: 127000,
        debtCents: 0,
        changeDueCents: 0,
      },
    })

    expect(wrapper.text()).toContain('Subtotal')
    expect(wrapper.text()).toContain('$1,270.00')
  })

  it('hides Descuentos row when discountCents is 0', () => {
    const wrapper = mountCard({
      props: {
        subtotalCents: 100000,
        discountCents: 0,
        totalCents: 100000,
        paidCents: 100000,
        debtCents: 0,
        changeDueCents: 0,
      },
    })

    expect(wrapper.text()).not.toContain('Descuentos')
  })

  it('shows Descuentos row when discountCents > 0', () => {
    const wrapper = mountCard({
      props: {
        subtotalCents: 100000,
        discountCents: 5000,
        totalCents: 95000,
        paidCents: 95000,
        debtCents: 0,
        changeDueCents: 0,
      },
    })

    expect(wrapper.text()).toContain('Descuentos')
    expect(wrapper.text()).toContain('$50.00')
  })

  it('renders discount value with a leading minus sign', () => {
    const wrapper = mountCard({
      props: {
        subtotalCents: 340000,
        discountCents: 14000,
        totalCents: 326000,
        paidCents: 326000,
        debtCents: 0,
        changeDueCents: 0,
      },
    })

    const discountValue = wrapper.get('[data-testid="totals-discount-value"]')
    expect(discountValue.text()).toBe('\u2212$140.00')
  })

  // sales-detail-redesign: receipt totals now show the full payment
  // summary (Pagado, Deuda, Cambio) below the highlighted Total, matching
  // the PDF receipt layout.
  it('always renders Pagado and Deuda rows with the formatted cents', () => {
    const wrapper = mountCard({
      props: {
        subtotalCents: 100000,
        discountCents: 0,
        totalCents: 100000,
        paidCents: 60000,
        debtCents: 40000,
        changeDueCents: 0,
      },
    })

    expect(wrapper.text()).toContain('Pagado')
    expect(wrapper.text()).toContain('$600.00')
    expect(wrapper.text()).toContain('Deuda')
    expect(wrapper.text()).toContain('$400.00')
  })

  it('hides Cambio row when changeDueCents is 0', () => {
    const wrapper = mountCard({
      props: {
        subtotalCents: 100000,
        discountCents: 0,
        totalCents: 100000,
        paidCents: 100000,
        debtCents: 0,
        changeDueCents: 0,
      },
    })

    expect(wrapper.find('[data-testid="totals-change-row"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Cambio')
  })

  it('shows Cambio row when changeDueCents > 0', () => {
    const wrapper = mountCard({
      props: {
        subtotalCents: 100000,
        discountCents: 0,
        totalCents: 100000,
        paidCents: 110000,
        debtCents: 0,
        changeDueCents: 10000,
      },
    })

    expect(wrapper.find('[data-testid="totals-change-row"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('$100.00')
  })

  it('colors Deuda with the warning role when there is outstanding debt (pending, not wrong)', () => {
    const wrapper = mountCard({
      props: {
        subtotalCents: 100000,
        discountCents: 0,
        totalCents: 100000,
        paidCents: 50000,
        debtCents: 50000,
        changeDueCents: 0,
      },
    })

    const debtRow = wrapper.get('[data-testid="totals-debt-row"]')
    const valueSpan = debtRow.findAll('span').find((s) => s.text().includes('$500.00'))
    expect(valueSpan).toBeDefined()
    expect(valueSpan?.classes()).toContain('text-(--hf-warning)')
  })

  it('colors Deuda with the success role when there is no debt', () => {
    const wrapper = mountCard({
      props: {
        subtotalCents: 100000,
        discountCents: 0,
        totalCents: 100000,
        paidCents: 100000,
        debtCents: 0,
        changeDueCents: 0,
      },
    })

    const debtRow = wrapper.get('[data-testid="totals-debt-row"]')
    const valueSpan = debtRow.findAll('span').find((s) => s.text().includes('$0.00'))
    expect(valueSpan).toBeDefined()
    expect(valueSpan?.classes()).toContain('text-(--hf-success)')
  })

  // One primary per view: the header (desktop) or the sticky bar (mobile)
  // owns "Registrar pago", so the totals card never renders a button.
  it('has no payment button of its own', () => {
    const wrapper = mountCard({
      props: {
        subtotalCents: 100000,
        discountCents: 0,
        totalCents: 100000,
        paidCents: 50000,
        debtCents: 50000,
        changeDueCents: 0,
      },
    })

    expect(wrapper.find('button').exists()).toBe(false)
    expect(wrapper.find('[data-testid="register-debt-payment"]').exists()).toBe(false)
  })

  // ── sale-detail-redesign WU-E — wrap totals in UCard with header
  describe('SaleDetailTotalsCard card wrapping (WU-E)', () => {
    it('wraps the totals in a UCard with "Totales" header inside the header slot', () => {
      const wrapper = mountCard({
        props: {
          subtotalCents: 100000,
          discountCents: 0,
          totalCents: 100000,
          paidCents: 100000,
          debtCents: 0,
          changeDueCents: 0,
        },
      })

      // "Totales" title is rendered inside an <h3> (header text)
      const headers = wrapper.findAll('h3').filter((h) => h.text().includes('Totales'))
      expect(headers.length).toBeGreaterThan(0)
      expect(headers[0]?.text()).toBe('Totales')

      // Strong structural assertion: the root element rendered by the
      // component is now the UCard wrapper (data-slot="root" on real UCard,
      // or our pass-through stub div carrying the UCard signature). The
      // previous <section> root is gone.
      const root = wrapper.element as HTMLElement
      // The component root no longer has the "space-y-2" classes the old
      // <section> used — those moved into the inner content div.
      expect(root.className).not.toContain('space-y-2')
    })

    it('preserves all totals-* testids inside the UCard body', () => {
      const wrapper = mountCard({
        props: {
          subtotalCents: 100000,
          discountCents: 5000,
          totalCents: 95000,
          paidCents: 50000,
          debtCents: 45000,
          changeDueCents: 0,
        },
      })

      expect(wrapper.find('[data-testid="totals-subtotal-value"]').exists()).toBe(true)
      expect(wrapper.find('[data-testid="totals-discount-row"]').exists()).toBe(true)
      expect(wrapper.find('[data-testid="totals-discount-value"]').exists()).toBe(true)
      expect(wrapper.find('[data-testid="totals-total-value"]').exists()).toBe(true)
      expect(wrapper.find('[data-testid="totals-paid-row"]').exists()).toBe(true)
      expect(wrapper.find('[data-testid="totals-debt-row"]').exists()).toBe(true)
    })
  })
})

// ENVIOS-09: an order's total includes the shipping charge; «Totales» shows it so the figures add up
// ($1,599.00 − $100.00 + $111.00 = $1,610.00).
describe('SaleDetailTotalsCard — the shipping of an order (ENVIOS-09)', () => {
  it('shows the shipping row when the total is above the products minus discounts', () => {
    const wrapper = mountCard({
      props: { subtotalCents: 159900, discountCents: 10000, totalCents: 161000, paidCents: 161000, debtCents: 0, changeDueCents: 0 },
    })
    expect(wrapper.get('[data-testid="totals-shipping-row"]').text()).toContain('Envío')
    expect(wrapper.get('[data-testid="totals-shipping-row"]').text()).toContain('$111.00')
  })

  it('shows no shipping row for a counter sale', () => {
    const wrapper = mountCard({
      props: { subtotalCents: 159900, discountCents: 10000, totalCents: 149900, paidCents: 149900, debtCents: 0, changeDueCents: 0 },
    })
    expect(wrapper.find('[data-testid="totals-shipping-row"]').exists()).toBe(false)
  })

  // Live audit M10: a sale with debt shows when it is due.
  it('shows «Vence el 19 dic 2026» under Deuda when there is debt and a due date', () => {
    const base = { subtotalCents: 18900, discountCents: 0, totalCents: 18900, paidCents: 0, debtCents: 18900, changeDueCents: 0 }
    const withDue = mountCard({ props: { ...base, dueDate: '2026-12-19T11:33:34.000Z' } })
    expect(withDue.get('[data-testid="totals-due-date"]').text()).toBe('Vence el 19 dic 2026')
    const paid = mountCard({ props: { ...base, debtCents: 0, paidCents: 18900, dueDate: '2026-12-19T11:33:34.000Z' } })
    expect(paid.find('[data-testid="totals-due-date"]').exists()).toBe(false)
    const none = mountCard({ props: { ...base, dueDate: null } })
    expect(none.find('[data-testid="totals-due-date"]').exists()).toBe(false)
  })
})
