// Live check T4 D2: after the server refuses with STORE_CREDIT_INSUFFICIENT {availableCents}, the card, the
// dialog header and the error agree: the cached customer takes the available balance at once.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { QueryClient, VueQueryPlugin, useQuery } from '@tanstack/vue-query'
import { customerQueryKeys } from '@/core/shared/constants/query-keys'
import { mountWithUApp } from '@/test/mountWithUApp'
import type { CustomerDetail } from '../../../interfaces/customer.types'
import CustomerStoreCreditCard from '../CustomerStoreCreditCard.vue'

const api = vi.hoisted(() => ({ getMovements: vi.fn(), adjust: vi.fn(), payout: vi.fn() }))
vi.mock('../../../api/customer-store-credit.api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  customerStoreCreditApi: api,
}))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ currentTenantId: 'tenant-1', userCan: (action: string) => action === 'update' }),
}))

const KEY = customerQueryKeys.detail('tenant-1', 'c-1')
const customer = (balance: number): CustomerDetail => ({
  id: 'c-1', firstName: 'Ana', lastName: 'López', fullName: 'Ana López', phoneCountryCode: null, phone: null,
  email: null, globalPriceListId: null, globalPriceListName: null, comments: null,
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  businessName: null, fiscalZipCode: null, rfc: null, fiscalRegime: null, billingStreet: null,
  billingExteriorNumber: null, billingInteriorNumber: null, billingZipCode: null, billingNeighborhood: null,
  billingMunicipality: null, billingCity: null, billingState: null, addresses: [],
  storeCreditBalanceCents: balance,
})
const insufficient = (availableCents: number) =>
  Object.assign(new Error('422'), {
    isAxiosError: true,
    response: { status: 422, data: { statusCode: 422, error: 'STORE_CREDIT_INSUFFICIENT', availableCents, details: { availableCents } } },
  })

let wrapper: VueWrapper | undefined
/** What a refetch of the customer answers: the server's real balance (= the refusal's availableCents). */
const server = { balance: 0 }
function mountPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 }, mutations: { retry: false } } })
  client.setQueryData(KEY, customer(12500))
  // The customer page: the card is fed from the cached customer (useCustomerDetail, staleTime 30 s).
  const Page = defineComponent({
    setup() {
      const query = useQuery({ queryKey: KEY, queryFn: async () => customer(server.balance), staleTime: 30_000 })
      return () => (query.data.value ? h(CustomerStoreCreditCard, { customer: query.data.value }) : null)
    },
  })
  wrapper = mountWithUApp(Page, { attachTo: document.body, global: { plugins: [[VueQueryPlugin, { queryClient: client }]] } })
  return client
}
const q = (selector: string) => document.body.querySelector<HTMLElement>(selector)
const text = (selector: string) => q(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? ''
async function click(selector: string) {
  q(selector)!.click()
  await flushPromises()
}
async function type(selector: string, value: string) {
  const input = q(selector) as HTMLInputElement | HTMLTextAreaElement
  input.value = value
  input.dispatchEvent(new Event('input'))
  input.dispatchEvent(new Event('blur'))
  await flushPromises()
}

beforeEach(() => {
  document.body.innerHTML = ''
  api.getMovements.mockReset().mockResolvedValue({ items: [], nextCursor: null })
  api.adjust.mockReset()
  api.payout.mockReset()
})
afterEach(() => {
  wrapper?.vm.$root?.$?.appContext.app.unmount()
  wrapper = undefined
})

describe('STORE_CREDIT_INSUFFICIENT {availableCents} — card, header and error agree', () => {
  it('«Ajustar saldo» (restar)', async () => {
    api.adjust.mockRejectedValue(insufficient(3000))
    server.balance = 3000
    const client = mountPage()
    await flushPromises()
    expect(text('[data-testid="customer-store-credit-balance"]')).toBe('$125.00')
    await click('[data-testid="customer-store-credit-adjust"]')
    const minus = [...document.body.querySelectorAll<HTMLElement>('[data-testid="store-credit-adjust-kind"] [role="radio"]')].find(
      (node) => node.textContent?.trim() === 'Restar',
    )!
    minus.click()
    await flushPromises()
    await type('[data-testid="store-credit-adjust-amount"]', '100')
    await type('[data-testid="store-credit-adjust-reason"]', 'Corrección')
    await click('[data-testid="store-credit-adjust-save"]')

    expect(text('[data-testid="store-credit-adjust-error"]')).toBe('El saldo a favor disponible es $30.00.')
    expect((client.getQueryData(KEY) as CustomerDetail).storeCreditBalanceCents).toBe(3000)
    expect(text('[data-testid="customer-store-credit-balance"]')).toBe('$30.00')
    expect(document.body.textContent).toContain('Saldo actual: $30.00')
    expect(document.body.textContent).not.toContain('Saldo actual: $125.00')
  })

  it('«Pasar a transferencia»', async () => {
    api.payout.mockRejectedValue(insufficient(2000))
    server.balance = 2000
    const client = mountPage()
    await flushPromises()
    await click('[data-testid="customer-store-credit-payout"]')
    await type('[data-testid="store-credit-payout-amount"]', '100')
    await type('[data-testid="store-credit-payout-clabe"]', '012180001234567899')
    await type('[data-testid="store-credit-payout-holder"]', 'Ana López')
    await type('[data-testid="store-credit-payout-reason"]', 'Pidió su dinero')
    await click('[data-testid="store-credit-payout-save"]')

    expect(text('[data-testid="store-credit-payout-error"]')).toBe('El saldo a favor disponible es $20.00.')
    expect((client.getQueryData(KEY) as CustomerDetail).storeCreditBalanceCents).toBe(2000)
    expect(text('[data-testid="customer-store-credit-balance"]')).toBe('$20.00')
    expect(document.body.textContent).toContain('Saldo disponible: $20.00')
  })
})
