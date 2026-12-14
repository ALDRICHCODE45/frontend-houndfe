// linked-customers T3a (handoff 76 §9.6): with «Crédito compartido» on and a real link group the
// «Crédito» card shows the debt in every linked branch against THIS branch's limit, with the per-branch
// breakdown. Absent `shared` keeps the card as on main (CustomerMoneyCards.regression.spec.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mountWithUApp } from '@/test/mountWithUApp'
import type { CustomerCreditBlock, CustomerDetail } from '../../../interfaces/customer.types'
import CustomerCreditCard from '../CustomerCreditCard.vue'

vi.mock('../../../api/customer.api', () => ({ customerApi: { updateCredit: vi.fn() } }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    currentTenantId: 'norte',
    currentTenant: { id: 'norte', name: 'Sucursal Norte' },
    userCan: () => true,
  }),
}))

const CREDIT: CustomerCreditBlock = {
  enabled: true,
  limitCents: 200000,
  days: 30,
  note: null,
  openDebtCents: 50000,
  overdueDebtCents: 0,
  availableCents: 150000,
  source: 'BRANCH',
  shared: {
    openDebtCents: 150000,
    overdueDebtCents: 20000,
    availableCents: 50000,
    branches: [
      { tenantId: 'centro', name: 'Sucursal Centro', openDebtCents: 80000, overdueDebtCents: 20000 },
      { tenantId: null, name: 'Otras sucursales', openDebtCents: 20000, overdueDebtCents: 0 },
    ],
  },
}

function customer(credit: Partial<CustomerCreditBlock> = {}): CustomerDetail {
  return {
    id: 'c-1', firstName: 'Ana', lastName: 'López', fullName: 'Ana López', phoneCountryCode: null, phone: null,
    email: null, globalPriceListId: null, globalPriceListName: null, comments: null,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    businessName: null, fiscalZipCode: null, rfc: null, fiscalRegime: null, billingStreet: null,
    billingExteriorNumber: null, billingInteriorNumber: null, billingZipCode: null, billingNeighborhood: null,
    billingMunicipality: null, billingCity: null, billingState: null, addresses: [],
    credit: { ...CREDIT, ...credit },
    creditSettings: { creditEnabled: null, creditLimitCents: null, creditDays: null, creditNote: null },
  }
}

let wrapper: VueWrapper | undefined
async function mountCard(value: CustomerDetail) {
  const queryClient = new QueryClient()
  wrapper = mountWithUApp(CustomerCreditCard, {
    props: { customer: value, canEdit: true },
    attachTo: document.body,
    global: { plugins: [[VueQueryPlugin, { queryClient }]] },
  })
  await flushPromises()
}
const q = (selector: string) => document.body.querySelector<HTMLElement>(selector)
const text = (selector: string) => q(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? ''

beforeEach(() => {
  document.body.innerHTML = ''
})
afterEach(() => {
  wrapper?.vm.$root?.$?.appContext.app.unmount()
  wrapper = undefined
})

describe('CustomerCreditCard — shared credit (§9.6)', () => {
  it('shows the debt in every linked branch and the available against THIS branch limit', async () => {
    await mountCard(customer())
    const shared = text('[data-testid="customer-credit-shared"]')
    expect(shared).toContain('Deuda en todas las sucursales vinculadas')
    expect(shared).toContain('$1,500.00')
    expect(shared).toContain('Vencido: $200.00')
    expect(text('[data-testid="customer-credit-available"]')).toBe('Disponible: $500.00 de $2,000.00 · Límite de esta sucursal')
  })

  it('never shows the per-branch available as if it were the usable one', async () => {
    await mountCard(customer())
    expect(text('[data-testid="customer-credit"]')).not.toContain('Crédito disponible: $1,500.00')
  })

  it('breaks the debt down by branch: this one «Aquí», the readable ones, then «Otras sucursales»', async () => {
    await mountCard(customer())
    const rows = [...document.body.querySelectorAll<HTMLElement>('[data-testid="customer-credit-shared-row"]')].map((row) =>
      [...row.querySelectorAll('span')]
        .filter((span) => span.children.length === 0)
        .map((span) => span.textContent!.trim())
        .join(' '),
    )
    expect(rows).toEqual([
      'Sucursal Norte Aquí $500.00',
      'Sucursal Centro $800.00 Vencido: $200.00',
      'Otras sucursales $200.00',
    ])
  })

  it('paints the group overdue in the danger tone with words', async () => {
    await mountCard(customer())
    const overdue = q('[data-testid="customer-credit-shared-overdue"]')!
    expect(overdue.textContent).toContain('Vencido: $200.00')
    expect(overdue.className).toContain('--hf-danger')
  })

  it('says by how much the total passes this branch limit, in the warning tone', async () => {
    await mountCard(customer({ shared: { ...CREDIT.shared!, openDebtCents: 230000, availableCents: -30000 } }))
    const over = q('[data-testid="customer-credit-over-limit"]')!
    expect(over.textContent).toContain('La deuda total pasa el límite de esta sucursal por $300.00')
    expect(over.className).toContain('--hf-warning')
  })

  it('keeps «Editar crédito» (it edits this branch only)', async () => {
    await mountCard(customer())
    expect(q('[data-testid="customer-credit-edit"]')).not.toBeNull()
  })
})
