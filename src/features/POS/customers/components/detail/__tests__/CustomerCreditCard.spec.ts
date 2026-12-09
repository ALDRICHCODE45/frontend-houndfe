// customer-credit T1 (handoff 72 §3–§4, §11 «Ficha del cliente»): the «Crédito» card of the customer
// page — the credit block texts and, only with update:CustomerCredit, the credit fields (enabled,
// limit, days, note). The PATCH carries only what changed; a 403 CUSTOMER_CREDIT_FORBIDDEN explains.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mountWithUApp } from '@/test/mountWithUApp'
import type { CustomerCreditBlock, CustomerDetail } from '../../../interfaces/customer.types'
import CustomerCreditCard from '../CustomerCreditCard.vue'

const api = vi.hoisted(() => ({ updateCredit: vi.fn() }))
vi.mock('../../../api/customer.api', () => ({ customerApi: api }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ currentTenantId: 'tenant-1', userCan: () => true }),
}))

const CREDIT: CustomerCreditBlock = {
  enabled: true,
  limitCents: 10000,
  days: 15,
  note: null,
  openDebtCents: 5000,
  overdueDebtCents: 0,
  availableCents: 5000,
  source: 'BRANCH',
}

function customer(credit: Partial<CustomerCreditBlock> = {}, over: Partial<CustomerDetail> = {}): CustomerDetail {
  return {
    id: 'c-1', firstName: 'Ana', lastName: 'López', fullName: 'Ana López', phoneCountryCode: null, phone: null,
    email: null, globalPriceListId: null, globalPriceListName: null, comments: null,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    businessName: null, fiscalZipCode: null, rfc: null, fiscalRegime: null, billingStreet: null,
    billingExteriorNumber: null, billingInteriorNumber: null, billingZipCode: null, billingNeighborhood: null,
    billingMunicipality: null, billingCity: null, billingState: null, addresses: [],
    credit: { ...CREDIT, ...credit },
    creditSettings: { creditEnabled: null, creditLimitCents: null, creditDays: null, creditNote: null },
    ...over,
  }
}

let wrapper: VueWrapper | undefined
let queryClient: QueryClient
function mountCard(props: { customer: CustomerDetail; canEdit: boolean }) {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  wrapper = mountWithUApp(CustomerCreditCard, {
    props,
    attachTo: document.body,
    global: { plugins: [[VueQueryPlugin, { queryClient }]] },
  })
  return wrapper
}
const q = (selector: string) => document.body.querySelector<HTMLElement>(selector)
const text = () => q('[data-testid="customer-credit"]')?.textContent?.replace(/\s+/g, ' ') ?? ''
const click = async (selector: string) => {
  q(selector)!.click()
  await flushPromises()
}
const segment = (group: string, label: string) =>
  [...q(`[data-testid="${group}"]`)!.querySelectorAll<HTMLElement>('[role="radio"]')].find((n) => n.textContent?.trim() === label)!
async function type(selector: string, value: string) {
  const input = q(selector) as HTMLInputElement | HTMLTextAreaElement
  input.value = value
  input.dispatchEvent(new Event('input'))
  await flushPromises()
}

beforeEach(() => {
  document.body.innerHTML = ''
  api.updateCredit.mockReset().mockImplementation(async (_id: string, body: object) => ({ ...customer(), ...body }))
})
afterEach(() => {
  wrapper?.vm.$root?.$?.appContext.app.unmount()
  wrapper = undefined
})

describe('CustomerCreditCard — texts', () => {
  it('shows the available credit with «(de la sucursal)» and the open debt', async () => {
    mountCard({ customer: customer(), canEdit: false })
    await flushPromises()
    expect(text()).toContain('Crédito disponible: $50.00 de $100.00 (vence a 15 días)')
    expect(text()).toContain('(de la sucursal)')
    expect(text()).toContain('Debe $50.00')
  })

  it('shows «Deuda vencida: $30.00» in red', async () => {
    mountCard({ customer: customer({ overdueDebtCents: 3000 }), canEdit: false })
    await flushPromises()
    const overdue = q('[data-testid="customer-credit-overdue"]')!
    expect(overdue.textContent).toContain('Deuda vencida: $30.00')
    expect(overdue.className).toContain('--hf-danger')
  })

  it('«Sin límite de crédito» and «Sin crédito»', async () => {
    mountCard({ customer: customer({ limitCents: null, availableCents: null }), canEdit: false })
    await flushPromises()
    // Live audit L1: a missing limit that comes from the branch says so.
    expect(text()).toContain('Sin límite de crédito (de la sucursal)')
    wrapper!.vm.$root?.$?.appContext.app.unmount()
    document.body.innerHTML = ''
    mountCard({ customer: customer({ enabled: false, availableCents: 0 }), canEdit: false })
    await flushPromises()
    expect(text()).toContain('Sin crédito')
  })

  it('shows the customer note', async () => {
    mountCard({ customer: customer({ note: 'Paga los viernes' }), canEdit: false })
    await flushPromises()
    expect(text()).toContain('Paga los viernes')
  })
})

describe('CustomerCreditCard — editing (update:CustomerCredit)', () => {
  it('offers no editing without the permission', async () => {
    mountCard({ customer: customer(), canEdit: false })
    await flushPromises()
    expect(q('[data-testid="customer-credit-edit"]')).toBeNull()
    expect(q('[data-testid="customer-credit-form"]')).toBeNull()
  })

  it('PATCHes only what changed: an own limit and own days', async () => {
    mountCard({ customer: customer(), canEdit: true })
    await flushPromises()
    await click('[data-testid="customer-credit-edit"]')
    expect(q('[data-testid="customer-credit-form"]')).not.toBeNull()
    expect(document.body.querySelector('input[type="checkbox"]')).toBeNull()
    segment('customer-credit-limit-mode', 'Propio').click()
    await flushPromises()
    await type('[data-testid="customer-credit-limit"] input, input[data-testid="customer-credit-limit"]', '500')
    segment('customer-credit-days-mode', 'Propio').click()
    await flushPromises()
    await type('[data-testid="customer-credit-days"]', '30')
    await click('[data-testid="customer-credit-save"]')
    expect(api.updateCredit).toHaveBeenCalledTimes(1)
    expect(api.updateCredit).toHaveBeenCalledWith('c-1', { creditLimitCents: 50000, creditDays: 30 })
    expect(q('[data-testid="customer-credit-form"]')).toBeNull()
  })

  it('going back to the branch limit sends null; turning credit off sends false', async () => {
    mountCard({
      customer: customer(
        { source: 'CUSTOMER', limitCents: 80000, availableCents: 75000 },
        { creditSettings: { creditEnabled: null, creditLimitCents: 80000, creditDays: null, creditNote: null } },
      ),
      canEdit: true,
    })
    await flushPromises()
    await click('[data-testid="customer-credit-edit"]')
    expect(segment('customer-credit-limit-mode', 'Propio').getAttribute('aria-checked')).toBe('true')
    segment('customer-credit-limit-mode', 'De la sucursal').click()
    await flushPromises()
    q('[data-testid="customer-credit-enabled"]')!.click()
    await flushPromises()
    await click('[data-testid="customer-credit-save"]')
    expect(api.updateCredit).toHaveBeenCalledWith('c-1', { creditEnabled: false, creditLimitCents: null })
  })

  it('an empty note is sent as null', async () => {
    mountCard({
      customer: customer({ note: 'Paga los viernes' }, { creditSettings: { creditEnabled: null, creditLimitCents: null, creditDays: null, creditNote: 'Paga los viernes' } }),
      canEdit: true,
    })
    await flushPromises()
    await click('[data-testid="customer-credit-edit"]')
    await type('[data-testid="customer-credit-note"]', '  ')
    await click('[data-testid="customer-credit-save"]')
    expect(api.updateCredit).toHaveBeenCalledWith('c-1', { creditNote: null })
  })

  it('keeps Guardar disabled while nothing changed', async () => {
    mountCard({ customer: customer(), canEdit: true })
    await flushPromises()
    await click('[data-testid="customer-credit-edit"]')
    expect((q('[data-testid="customer-credit-save"]') as HTMLButtonElement).disabled).toBe(true)
  })

  it('explains a 403 CUSTOMER_CREDIT_FORBIDDEN and keeps the form open', async () => {
    api.updateCredit.mockRejectedValueOnce(
      Object.assign(new Error('Forbidden'), { response: { status: 403, data: { error: 'CUSTOMER_CREDIT_FORBIDDEN' } } }),
    )
    mountCard({ customer: customer(), canEdit: true })
    await flushPromises()
    await click('[data-testid="customer-credit-edit"]')
    segment('customer-credit-days-mode', 'Propio').click()
    await flushPromises()
    await type('[data-testid="customer-credit-days"]', '30')
    await click('[data-testid="customer-credit-save"]')
    expect(q('[data-testid="customer-credit-error"]')?.textContent).toContain(
      'No tienes permiso para cambiar el crédito de los clientes. No se guardó ningún cambio.',
    )
    expect(q('[data-testid="customer-credit-form"]')).not.toBeNull()
  })
})

// Handoff 72 §4 (refreshed): the own values come at the root with the block, so nothing is inferred
// from `source`. A response without them offers no editing (it cannot tell «propio» from «sucursal»).
describe('CustomerCreditCard — own values', () => {
  it('starts from the stored values: own days 30 with a branch limit', async () => {
    mountCard({
      customer: customer({ source: 'BRANCH', days: 30 }, { creditSettings: { creditEnabled: null, creditLimitCents: null, creditDays: 30, creditNote: null } }),
      canEdit: true,
    })
    await flushPromises()
    await click('[data-testid="customer-credit-edit"]')
    expect(segment('customer-credit-limit-mode', 'De la sucursal').getAttribute('aria-checked')).toBe('true')
    expect(segment('customer-credit-days-mode', 'Propio').getAttribute('aria-checked')).toBe('true')
    expect((q('[data-testid="customer-credit-days"]') as HTMLInputElement).value).toBe('30')
  })

  it('without the own values there is no «Editar crédito» (never inferred from source)', async () => {
    mountCard({ customer: customer({ source: 'CUSTOMER' }, { creditSettings: undefined }), canEdit: true })
    await flushPromises()
    expect(text()).toContain('Crédito disponible')
    expect(q('[data-testid="customer-credit-edit"]')).toBeNull()
  })
})

// Live audit M9, L1, L2, L10, M11.
describe('CustomerCreditCard — live audit', () => {
  it('the switch uses «Activado/Desactivado» and its description explains the change', async () => {
    mountCard({ customer: customer(), canEdit: true })
    await flushPromises()
    await click('[data-testid="customer-credit-edit"]')
    const row = q('[data-testid="customer-credit-enabled"]')!
    expect(row.textContent).toContain('Activado')
    expect(row.textContent).not.toMatch(/\bSí\b/)
    expect(row.textContent).toContain('Si lo apagas, solo puede llevarse ventas pagadas completas.')
  })

  it('says «(de la sucursal)» after «Sin límite de crédito» and after the term when both follow the branch', async () => {
    mountCard({ customer: customer({ limitCents: null, availableCents: null }), canEdit: false })
    await flushPromises()
    expect(text()).toContain('Sin límite de crédito (de la sucursal)')
    expect(text()).toContain('Plazo: 15 días (de la sucursal)')
  })

  it('warns when the debt is over the limit: «Pasó su límite por $89.00»', async () => {
    mountCard({ customer: customer({ limitCents: 10000, openDebtCents: 18900, availableCents: 0 }), canEdit: false })
    await flushPromises()
    expect(q('[data-testid="customer-credit-over-limit"]')?.textContent).toContain('Pasó su límite por $89.00')
  })

  it('the edit footer is two equal 44px columns on phones, and the choices wrap and mark selection', async () => {
    mountCard({ customer: customer(), canEdit: true })
    await flushPromises()
    await click('[data-testid="customer-credit-edit"]')
    const footer = q('[data-testid="customer-credit-actions"]')!
    expect(footer.className).toContain('grid-cols-2')
    expect(q('[data-testid="customer-credit-save"]')!.className).toContain('min-h-11')
    expect(q('[data-testid="customer-credit-limit-mode"]')!.className).toContain('customer-credit-choices')
  })
})
