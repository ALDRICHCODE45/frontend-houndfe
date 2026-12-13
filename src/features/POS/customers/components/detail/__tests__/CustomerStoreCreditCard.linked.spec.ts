// linked-customers T3a (handoff 76 §9.7 read side): with «Saldo a favor compartido» on and a real
// group the «Saldo a favor» card shows the usable total and one row per branch (this one «Aquí»), says
// it can be used in this branch's POS, and the ledger names another branch's sale in words. Without
// `linkedStoreCredit` the card is as on main (CustomerMoneyCards.regression.spec.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mountWithUApp } from '@/test/mountWithUApp'
import type { CustomerDetail, LinkedStoreCredit } from '../../../interfaces/customer.types'
import type { StoreCreditMovement } from '../../../interfaces/customer-store-credit.types'
import CustomerStoreCreditCard from '../CustomerStoreCreditCard.vue'
import CustomerStoreCreditMovements from '../CustomerStoreCreditMovements.vue'

const api = vi.hoisted(() => ({ getMovements: vi.fn(), adjust: vi.fn(), payout: vi.fn() }))
vi.mock('../../../api/customer-store-credit.api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  customerStoreCreditApi: api,
}))
const perms = vi.hoisted(() => ({ codes: new Set<string>() }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    currentTenantId: 'norte',
    userCan: (action: string, subject: string) => perms.codes.has(`${action}:${subject}`),
  }),
}))

const LINKED: LinkedStoreCredit = {
  totalAvailableCents: 30000,
  branches: [
    { tenantId: 'norte', name: 'Sucursal Norte', balanceCents: 10000, current: true },
    { tenantId: 'centro', name: 'Sucursal Centro', balanceCents: 20000, current: false },
  ],
}

function customer(balance: number, linked: LinkedStoreCredit | undefined = LINKED): CustomerDetail {
  return {
    id: 'c-1', firstName: 'Ana', lastName: 'López', fullName: 'Ana López', phoneCountryCode: null, phone: null,
    email: null, globalPriceListId: null, globalPriceListName: null, comments: null,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    businessName: null, fiscalZipCode: null, rfc: null, fiscalRegime: null, billingStreet: null,
    billingExteriorNumber: null, billingInteriorNumber: null, billingZipCode: null, billingNeighborhood: null,
    billingMunicipality: null, billingCity: null, billingState: null, addresses: [],
    storeCreditBalanceCents: balance,
    ...(linked ? { linkedStoreCredit: linked } : {}),
  }
}

let wrapper: VueWrapper | undefined
async function mount(component: unknown, props: Record<string, unknown>) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  wrapper = mountWithUApp(component as never, {
    props,
    attachTo: document.body,
    global: { plugins: [[VueQueryPlugin, { queryClient }]], stubs: { RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } } },
  })
  await flushPromises()
}
const q = (selector: string) => document.body.querySelector<HTMLElement>(selector)
const qa = (selector: string) => [...document.body.querySelectorAll<HTMLElement>(selector)]
const text = (selector: string) => q(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? ''
const leafText = (node: HTMLElement) =>
  [...node.querySelectorAll('span')].filter((span) => span.children.length === 0).map((span) => span.textContent!.trim()).join(' ')

beforeEach(() => {
  document.body.innerHTML = ''
  perms.codes = new Set()
  api.getMovements.mockReset().mockResolvedValue({ items: [], nextCursor: null })
})
afterEach(() => {
  wrapper?.vm.$root?.$?.appContext.app.unmount()
  wrapper = undefined
})

describe('CustomerStoreCreditCard — linked store credit (§9.7)', () => {
  it('shows the usable total and one row per branch, this one «Aquí»', async () => {
    await mount(CustomerStoreCreditCard, { customer: customer(10000) })
    expect(text('[data-testid="customer-store-credit-balance"]')).toBe('$300.00')
    expect(qa('[data-testid="customer-store-credit-branch"]').map(leafText)).toEqual([
      'Sucursal Norte Aquí $100.00',
      'Sucursal Centro $200.00',
    ])
  })

  it('says the total can be used in this branch POS', async () => {
    await mount(CustomerStoreCreditCard, { customer: customer(10000) })
    expect(text('[data-testid="customer-store-credit"]')).toContain(
      'Se puede usar completo al cobrar en el punto de venta de esta sucursal.',
    )
  })

  it('shows the card even when only another branch holds a balance', async () => {
    const linked = { totalAvailableCents: 20000, branches: [{ ...LINKED.branches[0], balanceCents: 0 }, LINKED.branches[1]] }
    await mount(CustomerStoreCreditCard, { customer: customer(0, linked) })
    expect(text('[data-testid="customer-store-credit-balance"]')).toBe('$200.00')
  })

  it('keeps «Ajustar saldo» and «Pasar a transferencia» on THIS branch balance, and says so', async () => {
    perms.codes = new Set(['update:CustomerStoreCredit'])
    await mount(CustomerStoreCreditCard, { customer: customer(0, { ...LINKED, totalAvailableCents: 20000, branches: [{ ...LINKED.branches[0], balanceCents: 0 }, LINKED.branches[1]] }) })
    expect(q('[data-testid="customer-store-credit-adjust"]')).not.toBeNull()
    // The payout needs a balance HERE (§9.9: payouts stay per branch).
    expect(q('[data-testid="customer-store-credit-payout"]')).toBeNull()
    expect(text('[data-testid="customer-store-credit"]')).toContain('Ajustar y pasar a transferencia cambian solo el saldo de esta sucursal.')
  })
})

describe('CustomerStoreCreditMovements — another branch sale (§9.7)', () => {
  const movement = (over: Partial<StoreCreditMovement>): StoreCreditMovement => ({
    id: 'm-1', kind: 'SALE_PAYMENT', amountCents: -20000, balanceAfterCents: 0, reason: null,
    sale: { id: 's-1', folio: 'C-1' }, refundId: null, byUser: null, at: '2026-12-12T16:00:00.000Z', ...over,
  })
  const props = (movements: StoreCreditMovement[]) => ({
    open: true, customerName: 'Ana López', movements, loading: false, failed: false, hasNextPage: false, loadingMore: false,
  })

  it('names the branch of a sale from another branch in words, without a link that would open the wrong branch', async () => {
    await mount(CustomerStoreCreditMovements, props([
      movement({ sale: { id: 's-9', folio: 'N-12', branch: { tenantId: 'norte', name: 'Sucursal Norte' } } }),
    ]))
    const row = q('[data-testid="store-credit-movement"]')!
    expect(row.textContent).toContain('Venta N-12 de Sucursal Norte')
    expect(row.querySelector('a')).toBeNull()
  })

  // T3b live: the return of a cancelled sale of another branch carries that branch's refund; its page
  // lives there, so «Ver reembolso» would open a refund this branch cannot find.
  it('a return from another branch\'s sale has no «Ver reembolso» link', async () => {
    await mount(CustomerStoreCreditMovements, props([
      movement({ kind: 'SALE_PAYMENT_RETURN', amountCents: 13000, refundId: 'r-9', sale: { id: 's-9', folio: 'N-12', branch: { tenantId: 'norte', name: 'Sucursal Norte' } } }),
    ]))
    const row = q('[data-testid="store-credit-movement"]')!
    expect(row.textContent).toContain('Venta N-12 de Sucursal Norte')
    expect(row.textContent).not.toContain('Ver reembolso')
  })

  it('an own sale\'s return keeps «Ver reembolso», as before', async () => {
    await mount(CustomerStoreCreditMovements, props([movement({ kind: 'SALE_PAYMENT_RETURN', amountCents: 13000, refundId: 'r-1' })]))
    expect(q('[data-testid="store-credit-movement"]')!.textContent).toContain('Ver reembolso')
  })

  it('keeps an own sale as a link to the sale, as before', async () => {
    await mount(CustomerStoreCreditMovements, props([movement({})]))
    const link = q('[data-testid="store-credit-movement"] a')!
    expect(link.getAttribute('href')).toBe('/pos/ventas/s-1')
    expect(link.textContent!.trim()).toBe('C-1')
  })
})
