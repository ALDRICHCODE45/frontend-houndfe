import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import PaymentSuccessModal from '../PaymentSuccessModal.vue'

const stubs = {
  UModal: {
    props: ['open', 'title', 'description', 'ui'],
    emits: ['update:open'],
    template: '<div><slot name="body" /><slot name="footer" /></div>',
  },
  Modal: {
    props: ['open', 'title', 'description', 'ui'],
    emits: ['update:open'],
    template: '<div><slot name="body" /><slot name="footer" /></div>',
  },
  UIcon: { template: '<span />' },
  UBadge: { props: ['color', 'variant'], template: '<span :data-color="color"><slot /></span>' },
  Badge: { props: ['color', 'variant'], template: '<span :data-color="color"><slot /></span>' },
  UButton: { template: '<button v-bind="$attrs"><slot /></button>' },
  Button: { template: '<button v-bind="$attrs"><slot /></button>' },
}

function mountModal(overrides: Record<string, unknown> = {}) {
  return mount(PaymentSuccessModal, {
    props: {
      open: true,
      folio: 'A-1',
      totalCents: 10000,
      paidCents: 10000,
      changeDueCents: 0,
      confirmedAt: '2026-05-15T12:00:00.000Z',
      ...overrides,
    },
    global: { stubs },
  })
}

describe('PaymentSuccessModal', () => {
  it('hides debt section when debtCents is 0', () => {
    const wrapper = mountModal({ debtCents: 0, paymentStatus: 'PAID' })

    expect(wrapper.text()).not.toContain('Deuda generada')
  })

  it('shows debt row with warning badge for PARTIAL status', () => {
    const wrapper = mountModal({ debtCents: 3500, paymentStatus: 'PARTIAL' })

    expect(wrapper.text()).toContain('Deuda generada')
    expect(wrapper.text()).toContain('$35.00')
    expect(wrapper.text()).toContain('Parcial')
    expect(wrapper.find('[data-color="warning"]').exists()).toBe(true)
  })

  it('shows debt row with error badge for CREDIT status', () => {
    const wrapper = mountModal({ debtCents: 10000, paymentStatus: 'CREDIT' })

    expect(wrapper.text()).toContain('Deuda generada')
    expect(wrapper.text()).toContain('$100.00')
    expect(wrapper.text()).toContain('Crédito')
    expect(wrapper.find('[data-color="error"]').exists()).toBe(true)
  })

  it('Cambio dd renders heading ink when changeDueCents > 0 [PMT-REQ-003]', () => {
    const wrapper = mountModal({ changeDueCents: 500 })

    const cambioRow = wrapper.find('dd.text-\\(--hf-heading\\)')
    expect(cambioRow.exists()).toBe(true)
    expect(cambioRow.text()).toContain('$5.00')
  })

  // style-cleanup U3: Venta (the only caller) always passes the sales entry portal, so Cerrar
  // is the portal's paired primary action; the unused fallback branch is gone.
  it('Cerrar button takes the Venta paired primary action [PMT-REQ-004]', () => {
    const wrapper = mountModal()

    const closeButton = wrapper.get('button')
    expect(closeButton.classes()).toContain('sales-entry-primary-action')
    expect(closeButton.classes()).not.toContain('!bg-(--brand-action)')
  })
})

// VENTAS-20: «Cobro confirmado» gives direct access to the ticket and to the sale.
describe('PaymentSuccessModal next steps (VENTAS-20)', () => {
  const linkStubs = {
    ...stubs,
    UButton: { props: ['to'], template: '<button v-bind="$attrs" :data-to="to"><slot /></button>' },
    Button: { props: ['to'], template: '<button v-bind="$attrs" :data-to="to"><slot /></button>' },
  }

  it('links to the sale and asks for its ticket', async () => {
    const wrapper = mount(PaymentSuccessModal, {
      props: { open: true, saleId: 'sale-9', folio: 'A-202612-000014', totalCents: 100, paidCents: 100, confirmedAt: '2026-12-05T15:00:00.000Z' },
      global: { stubs: linkStubs },
    })

    expect(wrapper.get('[data-testid="success-open-sale"]').attributes('data-to')).toBe('/pos/ventas/sale-9')
    await wrapper.get('[data-testid="success-print-ticket"]').trigger('click')
    expect(wrapper.emitted('print-ticket')).toEqual([['sale-9']])
  })

  it('offers neither without a sale id', () => {
    const wrapper = mount(PaymentSuccessModal, {
      props: { open: true, folio: 'A-1', totalCents: 100, paidCents: 100, confirmedAt: '2026-12-05T15:00:00.000Z' },
      global: { stubs: linkStubs },
    })

    expect(wrapper.find('[data-testid="success-open-sale"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="success-print-ticket"]').exists()).toBe(false)
  })
})

// VENTAS-24: «Confirmado» uses the sale date format (no «5/12/2026, 8:58:32 a.m.»).
describe('PaymentSuccessModal date format (VENTAS-24)', () => {
  it('shows the confirmation time like the rest of the sale screens', () => {
    const wrapper = mountModal({ confirmedAt: new Date().toISOString() })
    expect(wrapper.text()).toMatch(/Confirmado: Hoy a las \d{2}:\d{2}(?!:)/)
  })
})

// linked-customers T3b (handoff 76 §9.7): the receipt names each store-credit part by branch.
describe('PaymentSuccessModal — store credit of linked branches', () => {
  it('lists each part in words', () => {
    const wrapper = mountModal({ storeCreditParts: ['Saldo a favor · Sucursal Norte $170.00', 'Saldo a favor · Sucursal Centro $130.00'] })
    expect(wrapper.findAll('[data-testid="success-store-credit-parts"] li').map((li) => li.text())).toEqual([
      'Saldo a favor · Sucursal Norte $170.00',
      'Saldo a favor · Sucursal Centro $130.00',
    ])
  })
  it('nothing new without parts (main)', () => {
    expect(mountModal().find('[data-testid="success-store-credit-parts"]').exists()).toBe(false)
    expect(mountModal({ storeCreditParts: [] }).find('[data-testid="success-store-credit-parts"]').exists()).toBe(false)
  })
})
