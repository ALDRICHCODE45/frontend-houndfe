// customer-credit T1 (handoff 72 §4, §6, §11 «Cobro»): with a customer and debt the sheet shows the
// available credit before charging, and the due-date field says where the default term comes from.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { computed, defineComponent, h, ref } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import UApp from '@nuxt/ui/runtime/components/App.vue'
import type { CustomerCreditBlock } from '@/features/POS/customers/interfaces/customer.types'
import PaymentModal from '../PaymentModal.vue'

vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    accessToken: 't',
    currentTenantId: 'tenant-1',
    user: { id: 'u' },
    permissionCodes: [],
    permissionsLoaded: true,
    userCan: () => false,
  }),
}))
vi.mock('../../composables/useSalePaymentMethods', () => ({
  useSalePaymentMethods: () => ({
    data: computed(() => []),
    isLoading: ref(false),
    isFetching: ref(false),
    isError: ref(false),
    error: ref(null),
    refetch: vi.fn(),
  }),
}))

const CREDIT: CustomerCreditBlock = {
  enabled: true,
  limitCents: 10000,
  days: 15,
  note: null,
  openDebtCents: 5000,
  overdueDebtCents: 3000,
  availableCents: 5000,
  source: 'BRANCH',
}

const mounted: VueWrapper[] = []
afterEach(() => {
  mounted.splice(0).forEach((wrapper) => wrapper.unmount())
  document.body.innerHTML = ''
})

function mountSheet(props: Record<string, unknown>) {
  const Host = defineComponent({
    setup: () => () =>
      h(UApp, null, {
        default: () =>
          h(PaymentModal, {
            open: true,
            totalCents: 20000,
            saleId: 'sale-1',
            customer: { id: 'c-1', firstName: 'Ana', lastName: 'López' },
            ...props,
          }),
      }),
  })
  mounted.push(mount(Host, { global: { plugins: [[VueQueryPlugin, { queryClient: new QueryClient() }]] }, attachTo: document.body }))
  return flushPromises()
}

const q = (selector: string) => document.querySelector<HTMLElement>(selector)

describe('PaymentModal — customer credit', () => {
  it('shows the available credit, its origin and the overdue debt in red next to the debt to leave', async () => {
    await mountSheet({ customerCredit: CREDIT, creditDaysSource: 'BRANCH' })
    const line = q('[data-testid="payment-customer-credit"]')!
    expect(line.textContent).toContain('Crédito disponible: $50.00 de $100.00 (vence a 15 días)')
    expect(line.textContent).toContain('(de la sucursal)')
    const overdue = q('[data-testid="payment-customer-credit-overdue"]')!
    expect(overdue.textContent).toContain('Deuda vencida: $30.00')
    expect(overdue.className).toContain('--hf-danger')
  })

  it('«Sin crédito» when the customer has no credit', async () => {
    await mountSheet({ customerCredit: { ...CREDIT, enabled: false, availableCents: 0, overdueDebtCents: 0 } })
    expect(q('[data-testid="payment-customer-credit"]')!.textContent).toContain('Sin crédito')
  })

  it('says the default due date comes from the customer’s own term', async () => {
    await mountSheet({ customerCredit: { ...CREDIT, days: 30 }, creditDaysSource: 'CUSTOMER' })
    expect(q('[data-testid="due-date-default"]')!.textContent).toContain(
      'Si no eliges fecha, vence a 30 días (plazo del cliente).',
    )
  })

  it('…or from the branch', async () => {
    await mountSheet({ customerCredit: CREDIT, creditDaysSource: 'BRANCH' })
    expect(q('[data-testid="due-date-default"]')!.textContent).toContain(
      'Si no eliges fecha, vence a 15 días (plazo de la sucursal).',
    )
  })

  it('without the credit block nothing about credit is shown', async () => {
    await mountSheet({})
    expect(q('[data-testid="payment-customer-credit"]')).toBeNull()
    expect(q('[data-testid="due-date-default"]')).toBeNull()
  })

  // Live audit L13: the default due date only matters when the charge leaves debt.
  it('hides the due-date default once the payments cover the total', async () => {
    await mountSheet({ customerCredit: CREDIT, creditDaysSource: 'BRANCH' })
    expect(q('[data-testid="due-date-default"]')).not.toBeNull()
    q('[data-method="cash"]')!.click()
    await flushPromises()
    expect(q('[data-testid="due-date-default"]')).toBeNull()
  })

  // Live audit M6: the sheet's footer buttons are 44px controls.
  it('«Cancelar» and «Confirmar cobro» are 44px controls', async () => {
    await mountSheet({})
    const actions = [...q('[data-testid="payment-actions"]')!.querySelectorAll('button')]
    expect(actions).toHaveLength(2)
    for (const button of actions) expect(button.className).toContain('min-h-11')
  })
})
