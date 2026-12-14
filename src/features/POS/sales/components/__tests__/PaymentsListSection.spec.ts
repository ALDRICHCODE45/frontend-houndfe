import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mountWithUApp } from '@/test/mountWithUApp'
import PaymentsListSection from '../PaymentsListSection.vue'
import type { SaleDetailPayment } from '../../interfaces/sale.types'

// S6: a store-credit row names its branch only when that branch is not the current one.
const auth = vi.hoisted(() => ({ currentTenantId: 'centro' as string }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => auth }))

function makePayment(overrides: Partial<SaleDetailPayment> = {}): SaleDetailPayment {
  return {
    paymentId: 'pay-1',
    method: 'CARD_DEBIT',
    amountCents: 127000,
    tenderedCents: 127000,
    changeCents: 0,
    reference: 'AUTH-1',
    paidAt: '2026-05-06T14:43:00.000Z',
    ...overrides,
  }
}

function mountSection(props: Record<string, unknown>) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0, staleTime: 0 },
      mutations: { retry: false },
    },
  })
  return mountWithUApp(PaymentsListSection, {
    props,
    attachTo: document.body,
    global: {
      plugins: [[VueQueryPlugin, { queryClient }]],
    },
  })
}

describe('PaymentsListSection', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('renders one row per payment (3 rows for 3 payments)', async () => {
    mountSection({
      payments: [
        makePayment({ paymentId: 'pay-1', method: 'CASH', amountCents: 1000, reference: null }),
        makePayment({ paymentId: 'pay-2', method: 'CARD_DEBIT', amountCents: 5000, reference: 'AUTH-2' }),
        makePayment({ paymentId: 'pay-3', method: 'TRANSFER', amountCents: 2000, reference: 'TRF-3' }),
      ],
      loading: false,
    })
    await flushPromises()

    expect(document.querySelector('[data-testid="payment-row-pay-1"]')).not.toBeNull()
    expect(document.querySelector('[data-testid="payment-row-pay-2"]')).not.toBeNull()
    expect(document.querySelector('[data-testid="payment-row-pay-3"]')).not.toBeNull()
    expect(document.querySelector('[data-testid="payments-count"]')?.textContent).toBe('3')
  })

  // VENTAS-14: «Efectivo $500.00» read as if $500 were charged on a $321.20 sale. The row shows what
  // was charged and, below, what was received and the change.
  it('shows the charged cash and the received amount with its change (change on the sale)', async () => {
    mountSection({
      payments: [
        makePayment({ paymentId: 'pay-1', method: 'CASH', amountCents: 50000, tenderedCents: 50000, changeCents: 0, reference: null }),
      ],
      changeDueCents: 17880,
    })
    await flushPromises()

    expect(document.querySelector('[data-testid="payment-amount-pay-1"]')?.textContent?.trim()).toBe('$321.20')
    expect(document.querySelector('[data-testid="payment-tendered-pay-1"]')?.textContent?.trim()).toBe(
      'Recibido $500.00 · Cambio $178.80',
    )
  })

  it('reads the change of the payment itself when the backend sends it', async () => {
    mountSection({
      payments: [
        makePayment({ paymentId: 'pay-1', method: 'CASH', amountCents: 32120, tenderedCents: 50000, changeCents: 17880, reference: null }),
      ],
      changeDueCents: 17880,
    })
    await flushPromises()

    expect(document.querySelector('[data-testid="payment-amount-pay-1"]')?.textContent?.trim()).toBe('$321.20')
    expect(document.querySelector('[data-testid="payment-tendered-pay-1"]')?.textContent?.trim()).toBe(
      'Recibido $500.00 · Cambio $178.80',
    )
  })

  it('shows no received line for an exact payment', async () => {
    mountSection({ payments: [makePayment({ paymentId: 'pay-1' })], changeDueCents: 0 })
    await flushPromises()

    expect(document.querySelector('[data-testid="payment-tendered-pay-1"]')).toBeNull()
  })

  it('shows the edit button for non-CASH rows', async () => {
    mountSection({
      payments: [makePayment({ paymentId: 'pay-1', method: 'CARD_DEBIT' })],
      loading: false,
    })
    await flushPromises()

    expect(document.querySelector('[data-testid="payment-edit-pay-1"]')).not.toBeNull()
  })

  it('hides the edit button for CASH rows', async () => {
    mountSection({
      payments: [makePayment({ paymentId: 'pay-1', method: 'CASH', reference: null })],
      loading: false,
    })
    await flushPromises()

    expect(document.querySelector('[data-testid="payment-edit-pay-1"]')).toBeNull()
  })

  it('shows an empty hint when there are no payments and not loading', async () => {
    mountSection({ payments: [], loading: false })
    await flushPromises()

    const empty = document.querySelector('[data-testid="payments-list-empty"]')
    expect(empty).not.toBeNull()
    expect(empty?.textContent).toContain('Sin pagos registrados')
  })

  it('renders skeleton rows while loading', async () => {
    mountSection({ payments: [], loading: true })
    await flushPromises()

    expect(document.querySelector('[data-testid="payments-list-skeleton"]')).not.toBeNull()
  })

  it('clicking the edit button opens the slideover and submitting forwards the payload', async () => {
    const wrapper = mountSection({
      payments: [makePayment({ paymentId: 'pay-1', method: 'CARD_DEBIT', reference: 'AUTH-1' })],
      loading: false,
    })
    await flushPromises()

    const editBtn = document.querySelector('[data-testid="payment-edit-pay-1"]') as HTMLElement
    editBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await flushPromises()

    // The embedded slideover teleports to document.body.
    const input = document.querySelector('input[data-testid="edit-reference-input"]') as HTMLInputElement
    expect(input.value).toBe('AUTH-1')

    input.value = 'AUTH-99'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await flushPromises()

    const submitBtn = document.querySelector('[data-testid="edit-reference-submit"]') as HTMLElement
    submitBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }))

    expect(wrapper.emitted('submit')?.[0]).toEqual([
      { paymentId: 'pay-1', reference: 'AUTH-99' },
    ])
  })

  it('truncates reference longer than 20 chars with an ellipsis', async () => {
    const longRef = 'A'.repeat(30)
    mountSection({
      payments: [makePayment({ paymentId: 'pay-1', method: 'CARD_DEBIT', reference: longRef })],
      loading: false,
    })
    await flushPromises()

    const refCell = document.querySelector('[data-testid="payment-reference-pay-1"]') as HTMLElement
    expect(refCell.textContent).toContain('…')
    expect(refCell.textContent?.length ?? 0).toBeLessThan(longRef.length + 1)
  })

  it('shows "Sin referencia" italic when reference is null', async () => {
    mountSection({
      payments: [makePayment({ paymentId: 'pay-1', method: 'CARD_DEBIT', reference: null })],
      loading: false,
    })
    await flushPromises()

    expect(document.body.textContent).toContain('Sin referencia')
  })

  // ── sale-detail-redesign WU-E — wrap payments in UCard with header
  it('wraps the payments list in a UCard with "Pagos registrados" header (icon + title + count badge)', async () => {
    mountSection({
      payments: [
        makePayment({ paymentId: 'pay-1', method: 'CARD_DEBIT' }),
        makePayment({ paymentId: 'pay-2', method: 'CASH' }),
      ],
      loading: false,
    })
    await flushPromises()

    // The section testid is preserved (now on the UCard wrapper)
    expect(document.querySelector('[data-testid="payments-list-section"]')).not.toBeNull()
    // The "Pagos registrados" title is rendered in the header
    expect(document.body.textContent).toContain('Pagos registrados')

    // The count badge testid is preserved (the new <UBadge> re-uses it
    // instead of the inline <span>). With payments.length > 0 and not
    // loading, the badge text must equal the payment count.
    const countBadge = document.querySelector('[data-testid="payments-count"]')
    expect(countBadge).not.toBeNull()
    expect(countBadge?.textContent?.trim()).toBe('2')

    // Strong structural assertion: the previous <header class="flex items-center
    // justify-between"> wrapper is GONE. The header slot lives inside UCard now.
    // We assert by checking that the count badge is no longer a direct child
    // of an element that also contains the old "text-sm font-semibold uppercase"
    // <h3> wrapper that the previous <header> used. After WU-E, the title is
    // wrapped in the UCard #header slot.
    const oldHeader = document.querySelector('header > h3.text-sm.font-semibold.uppercase')
    expect(oldHeader).toBeNull()
  })

  // ── custom-payment-methods S5B — snapshot label preference (REQ-CAT-005/006)
  describe('catalog snapshot label preference (REQ-CAT-005 / REQ-CAT-006)', () => {
    it('renders paymentMethodName instead of the base method label when present', async () => {
      mountSection({
        payments: [
          makePayment({
            paymentId: 'pay-1',
            method: 'TRANSFER',
            paymentMethodName: 'Mercado Pago',
            paymentMethodSubtitle: 'Link',
          }),
        ],
        loading: false,
      })
      await flushPromises()

      const label = document.querySelector('[data-testid="payment-label-pay-1"]')
      expect(label?.textContent?.trim()).toBe('Mercado Pago')
      expect(label?.textContent).not.toContain('Transferencia')
    })

    it('renders the grey subtitle sub-line under the name when present', async () => {
      mountSection({
        payments: [
          makePayment({
            paymentId: 'pay-1',
            method: 'TRANSFER',
            paymentMethodName: 'Mercado Pago',
            paymentMethodSubtitle: 'Link',
          }),
        ],
        loading: false,
      })
      await flushPromises()

      const subtitle = document.querySelector('[data-testid="payment-subtitle-pay-1"]')
      expect(subtitle).not.toBeNull()
      expect(subtitle?.textContent?.trim()).toBe('Link')
      expect(subtitle?.classList.contains('text-muted')).toBe(true)
    })

    it('legacy rows render the base method label with NO sub-line (byte-identical)', async () => {
      mountSection({
        payments: [makePayment({ paymentId: 'pay-1', method: 'CARD_DEBIT', reference: 'AUTH-1' })],
        loading: false,
      })
      await flushPromises()

      const label = document.querySelector('[data-testid="payment-label-pay-1"]')
      expect(label?.textContent?.trim()).toBe('Débito')
      expect(document.body.textContent).not.toContain('Mercado Pago')
      expect(document.querySelector('[data-testid="payment-subtitle-pay-1"]')).toBeNull()
      // The rest of the legacy row is untouched: reference still renders.
      expect(document.querySelector('[data-testid="payment-reference-pay-1"]')?.textContent).toContain('AUTH-1')
    })

    it('renders NO sub-line when paymentMethodSubtitle is null', async () => {
      mountSection({
        payments: [
          makePayment({ paymentId: 'pay-1', method: 'CASH', paymentMethodName: 'Efectivo USD', paymentMethodSubtitle: null }),
        ],
        loading: false,
      })
      await flushPromises()

      expect(document.querySelector('[data-testid="payment-label-pay-1"]')?.textContent?.trim()).toBe('Efectivo USD')
      expect(document.querySelector('[data-testid="payment-subtitle-pay-1"]')).toBeNull()
    })

    it('renders NO sub-line when paymentMethodSubtitle is whitespace-only', async () => {
      mountSection({
        payments: [
          makePayment({ paymentId: 'pay-1', method: 'CASH', paymentMethodName: 'Efectivo USD', paymentMethodSubtitle: '   ' }),
        ],
        loading: false,
      })
      await flushPromises()

      expect(document.querySelector('[data-testid="payment-subtitle-pay-1"]')).toBeNull()
    })

    it('trims surrounding whitespace from the subtitle before rendering', async () => {
      mountSection({
        payments: [
          makePayment({ paymentId: 'pay-1', method: 'TRANSFER', paymentMethodName: 'Mercado Pago', paymentMethodSubtitle: '  Link  ' }),
        ],
        loading: false,
      })
      await flushPromises()

      const subtitle = document.querySelector('[data-testid="payment-subtitle-pay-1"]')
      expect(subtitle?.textContent).toBe('Link')
    })

    it('renders legacy and catalog rows together in one list', async () => {
      mountSection({
        payments: [
          makePayment({ paymentId: 'pay-1', method: 'CASH', paymentMethodName: 'Efectivo USD', paymentMethodSubtitle: 'Dólares' }),
          makePayment({ paymentId: 'pay-2', method: 'CARD_DEBIT', reference: null }),
        ],
        loading: false,
      })
      await flushPromises()

      expect(document.querySelector('[data-testid="payment-label-pay-1"]')?.textContent?.trim()).toBe('Efectivo USD')
      expect(document.querySelector('[data-testid="payment-subtitle-pay-1"]')?.textContent?.trim()).toBe('Dólares')
      expect(document.querySelector('[data-testid="payment-label-pay-2"]')?.textContent?.trim()).toBe('Débito')
      expect(document.querySelector('[data-testid="payment-subtitle-pay-2"]')).toBeNull()
    })
  })
})
// linked-customers fix 13 (handoff 76 §9.7 «Detalle de venta», backend fb1d54d7): each store-credit row
// of GET /sales/:id carries `storeCreditSource` ({ tenantId, branchName } for another branch's part,
// `null` for this branch's and every other method). The row names the branch of another branch's part.
describe('PaymentsListSection — store credit of another branch (fix 13)', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    auth.currentTenantId = 'centro'
  })
  const label = (id: string) => document.querySelector(`[data-testid="payment-label-${id}"]`)?.textContent?.trim()

  it('«Saldo a favor · Sucursal Norte» for another branch\'s part; this branch\'s part reads as on main', async () => {
    mountSection({
      payments: [
        makePayment({ paymentId: 'p-norte', method: 'STORE_CREDIT', amountCents: 13000, tenderedCents: 13000, reference: null, storeCreditSource: { tenantId: 'norte', branchName: 'Sucursal Norte' } }),
        makePayment({ paymentId: 'p-aqui', method: 'STORE_CREDIT', amountCents: 17000, tenderedCents: 17000, reference: null, storeCreditSource: null }),
      ],
    })
    await flushPromises()
    expect(label('p-norte')).toBe('Saldo a favor · Sucursal Norte')
    expect(document.querySelector('[data-testid="payment-amount-p-norte"]')?.textContent?.trim()).toBe('$130.00')
    expect(label('p-aqui')).toBe('Saldo a favor')
  })

  it('a branch that no longer exists (branchName "") reads «otra sucursal»', async () => {
    mountSection({
      payments: [makePayment({ paymentId: 'p-gone', method: 'STORE_CREDIT', reference: null, storeCreditSource: { tenantId: 'gone', branchName: '' } })],
    })
    await flushPromises()
    expect(label('p-gone')).toBe('Saldo a favor · otra sucursal')
  })

  it('a malformed source, or a source on another method, changes nothing', async () => {
    mountSection({
      payments: [
        makePayment({ paymentId: 'p-bad', method: 'STORE_CREDIT', reference: null, storeCreditSource: { tenantId: 3 } as never }),
        makePayment({ paymentId: 'p-cash', method: 'CASH', reference: null, storeCreditSource: { tenantId: 'norte', branchName: 'Sucursal Norte' } }),
      ],
    })
    await flushPromises()
    expect(label('p-bad')).toBe('Saldo a favor')
    expect(label('p-cash')).toBe('Efectivo')
  })

  it('a source whose branch is the current one keeps the plain label (same rule as the cancel)', async () => {
    auth.currentTenantId = 'norte'
    mountSection({
      payments: [
        makePayment({ paymentId: 'p-own', method: 'STORE_CREDIT', reference: null, storeCreditSource: { tenantId: 'norte', branchName: 'Sucursal Norte' } }),
        makePayment({ paymentId: 'p-sur', method: 'STORE_CREDIT', reference: null, storeCreditSource: { tenantId: 'sur', branchName: 'Sucursal Sur' } }),
      ],
    })
    await flushPromises()
    expect(label('p-own')).toBe('Saldo a favor')
    expect(label('p-sur')).toBe('Saldo a favor · Sucursal Sur')
  })

  it('without a current branch nothing claims another branch (plain label)', async () => {
    auth.currentTenantId = ''
    mountSection({
      payments: [makePayment({ paymentId: 'p-x', method: 'STORE_CREDIT', reference: null, storeCreditSource: { tenantId: 'norte', branchName: 'Sucursal Norte' } })],
    })
    await flushPromises()
    expect(label('p-x')).toBe('Saldo a favor')
  })
})
