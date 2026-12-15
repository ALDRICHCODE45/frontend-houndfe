// bot-cancellations-refunds T6 (handoff 74 §7, §8.1–§8.3, §10, §11): the «Saldo a favor» card of the
// customer page — the balance for anyone who reads the customer, the movements with
// read:CustomerStoreCredit, «Ajustar saldo» and «Pasar a transferencia» with update:CustomerStoreCredit.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mountWithUApp } from '@/test/mountWithUApp'
import type { CustomerDetail } from '../../../interfaces/customer.types'
import type { StoreCreditMovement } from '../../../interfaces/customer-store-credit.types'
import CustomerStoreCreditCard from '../CustomerStoreCreditCard.vue'

const api = vi.hoisted(() => ({ getMovements: vi.fn(), adjust: vi.fn(), payout: vi.fn() }))
vi.mock('../../../api/customer-store-credit.api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  customerStoreCreditApi: api,
}))

const perms = vi.hoisted(() => ({ codes: new Set<string>() }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    currentTenantId: 'tenant-1',
    userCan: (action: string, subject: string) => perms.codes.has(`${action}:${subject}`),
  }),
}))

const keys = vi.hoisted(() => ({ n: 0 }))
vi.mock('@/features/POS/sales/utils/idempotency.utils', () => ({
  newIdempotencyKey: () => `key-${++keys.n}`,
}))

function movement(over: Partial<StoreCreditMovement> = {}): StoreCreditMovement {
  return {
    id: 'm-1',
    kind: 'REFUND_CREDIT',
    amountCents: 79900,
    balanceAfterCents: 92400,
    reason: 'Reembolso de A-2612-000031',
    sale: { id: 's-1', folio: 'A-2612-000031' },
    refundId: 'r-1',
    byUser: null,
    at: '2026-12-10T18:02:11.000Z',
    ...over,
  }
}

function customer(balance: number): CustomerDetail {
  return {
    id: 'c-1', firstName: 'Ana', lastName: 'López', fullName: 'Ana López', phoneCountryCode: null, phone: null,
    email: null, globalPriceListId: null, globalPriceListName: null, comments: null,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    businessName: null, fiscalZipCode: null, rfc: null, fiscalRegime: null, billingStreet: null,
    billingExteriorNumber: null, billingInteriorNumber: null, billingZipCode: null, billingNeighborhood: null,
    billingMunicipality: null, billingCity: null, billingState: null, addresses: [],
    storeCreditBalanceCents: balance,
  }
}

let wrapper: VueWrapper | undefined
let queryClient: QueryClient
async function mountCard(balance: number, codes: string[] = []) {
  perms.codes = new Set(codes)
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  wrapper = mountWithUApp(CustomerStoreCreditCard, {
    props: { customer: customer(balance) },
    attachTo: document.body,
    global: { plugins: [[VueQueryPlugin, { queryClient }]], stubs: { RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } } },
  })
  await flushPromises()
  return wrapper
}
const q = (selector: string) => document.body.querySelector<HTMLElement>(selector)
const qa = (selector: string) => [...document.body.querySelectorAll<HTMLElement>(selector)]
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
const segment = (group: string, label: string) =>
  qa(`[data-testid="${group}"] [role="radio"]`).find((node) => node.textContent?.trim() === label)!
const axios422 = (data: Record<string, unknown>) => Object.assign(new Error('422'), { isAxiosError: true, response: { status: 422, data } })

beforeEach(() => {
  document.body.innerHTML = ''
  keys.n = 0
  api.getMovements.mockReset().mockResolvedValue({ items: [], nextCursor: null })
  api.adjust.mockReset()
  api.payout.mockReset()
})
afterEach(() => {
  wrapper?.vm.$root?.$?.appContext.app.unmount()
  wrapper = undefined
})

describe('CustomerStoreCreditCard — balance and permissions', () => {
  it('shows the balance to anyone who reads the customer, without actions or movements request', async () => {
    await mountCard(12500)
    expect(text('[data-testid="customer-store-credit-balance"]')).toBe('$125.00')
    expect(text('[data-testid="customer-store-credit"]')).toContain('Saldo a favor')
    expect(text('[data-testid="customer-store-credit"]')).not.toMatch(/vence|vencimiento/i)
    expect(q('[data-testid="customer-store-credit-movements"]')).toBeNull()
    expect(q('[data-testid="customer-store-credit-adjust"]')).toBeNull()
    expect(q('[data-testid="customer-store-credit-payout"]')).toBeNull()
    expect(api.getMovements).not.toHaveBeenCalled()
  })

  it('renders nothing at 0 without the movements permission', async () => {
    await mountCard(0)
    expect(q('[data-testid="customer-store-credit"]')).toBeNull()
  })

  it('renders nothing at 0 when there are no movements', async () => {
    await mountCard(0, ['read:CustomerStoreCredit'])
    expect(api.getMovements).toHaveBeenCalledWith('c-1', { limit: 20 })
    expect(q('[data-testid="customer-store-credit"]')).toBeNull()
  })

  it('at 0 with movements it shows the card and «Ver movimientos»', async () => {
    api.getMovements.mockResolvedValue({ items: [movement({ balanceAfterCents: 0 })], nextCursor: null })
    await mountCard(0, ['read:CustomerStoreCredit'])
    expect(text('[data-testid="customer-store-credit-balance"]')).toBe('$0.00')
    expect(q('[data-testid="customer-store-credit-movements"]')).not.toBeNull()
  })

  it('«Ajustar saldo» and «Pasar a transferencia» need update:CustomerStoreCredit; payout only with balance', async () => {
    await mountCard(12500, ['update:CustomerStoreCredit'])
    expect(q('[data-testid="customer-store-credit-adjust"]')).not.toBeNull()
    expect(q('[data-testid="customer-store-credit-payout"]')).not.toBeNull()
    expect(q('[data-testid="customer-store-credit-movements"]')).toBeNull()
  })
})

describe('CustomerStoreCreditCard — movements (§8.1)', () => {
  it('lists reason, sale link, signed amount, resulting balance, who and when; loads more with the cursor', async () => {
    api.getMovements
      .mockResolvedValueOnce({
        items: [
          movement(),
          movement({ id: 'm-2', kind: 'MANUAL_SUBTRACT', amountCents: -5000, balanceAfterCents: 12500, reason: 'Corrección', sale: null, refundId: null, byUser: { id: 'u-1', name: 'Laura' } }),
        ],
        nextCursor: 'cur-2',
      })
      .mockResolvedValueOnce({ items: [movement({ id: 'm-3', kind: 'PAYOUT', amountCents: -1000, balanceAfterCents: 11500, reason: 'Pidió su dinero', sale: null, refundId: 'r-7' })], nextCursor: null })
    await mountCard(12500, ['read:CustomerStoreCredit'])
    await click('[data-testid="customer-store-credit-movements"]')

    const rows = qa('[data-testid="store-credit-movement"]')
    expect(rows).toHaveLength(2)
    const first = rows[0]!.textContent!.replace(/\s+/g, ' ')
    expect(first).toContain('Reembolso a saldo')
    expect(first).toContain('Reembolso de A-2612-000031')
    expect(first).toContain('+$799.00')
    expect(first).toContain('Saldo: $924.00')
    expect(first).toContain('Automático')
    expect(rows[0]!.querySelector('a[href="/pos/ventas/s-1"]')?.textContent).toContain('A-2612-000031')
    const second = rows[1]!.textContent!.replace(/\s+/g, ' ')
    expect(second).toContain('Ajuste: restar')
    expect(second).toContain('−$50.00')
    expect(second).toContain('Laura')

    await click('[data-testid="store-credit-movements-more"]')
    expect(api.getMovements).toHaveBeenLastCalledWith('c-1', { cursor: 'cur-2', limit: 20 })
    expect(qa('[data-testid="store-credit-movement"]')).toHaveLength(3)
    expect(q('[data-testid="store-credit-movement"]:last-child a[href="/pos/reembolsos?reembolso=r-7"]')).not.toBeNull()
    expect(q('[data-testid="store-credit-movements-more"]')).toBeNull()
  })
})

describe('CustomerStoreCreditCard — «Ajustar saldo» (§8.2)', () => {
  it('subtracts with a signed amount, a required reason and one Idempotency-Key per body', async () => {
    api.adjust.mockResolvedValue({ balanceCents: 7500, movement: movement({ kind: 'MANUAL_SUBTRACT', amountCents: -5000 }) })
    await mountCard(12500, ['update:CustomerStoreCredit'])
    await click('[data-testid="customer-store-credit-adjust"]')

    const save = q('[data-testid="store-credit-adjust-save"]') as HTMLButtonElement
    expect(save.disabled).toBe(true)
    expect(qa('[data-testid="store-credit-adjust-dialog"] input[type="checkbox"]')).toHaveLength(0)

    segment('store-credit-adjust-kind', 'Restar').click()
    await flushPromises()
    await type('[data-testid="store-credit-adjust-amount"]', '50')
    expect(save.disabled).toBe(true) // the reason is required
    await type('[data-testid="store-credit-adjust-reason"]', '  Corrección: se abonó dos veces  ')
    expect(save.disabled).toBe(false)

    await click('[data-testid="store-credit-adjust-save"]')
    expect(api.adjust).toHaveBeenCalledTimes(1)
    const [id, body, key] = api.adjust.mock.calls[0]!
    expect(id).toBe('c-1')
    expect(body).toEqual({ amountCents: -5000, reason: 'Corrección: se abonó dos veces' })
    expect(key).toMatch(/^key-\d+$/)
    expect(q('[data-testid="store-credit-adjust-dialog"]')).toBeNull()
  })

  it('adds with a positive amount', async () => {
    api.adjust.mockResolvedValue({ balanceCents: 13500, movement: movement({ kind: 'MANUAL_ADD', amountCents: 1000 }) })
    await mountCard(12500, ['update:CustomerStoreCredit'])
    await click('[data-testid="customer-store-credit-adjust"]')
    await type('[data-testid="store-credit-adjust-amount"]', '10')
    await type('[data-testid="store-credit-adjust-reason"]', 'Cortesía')
    await click('[data-testid="store-credit-adjust-save"]')
    expect(api.adjust.mock.calls[0]![1]).toEqual({ amountCents: 1000, reason: 'Cortesía' })
  })

  it('a network failure retries with the same key; a changed body gets a new one', async () => {
    api.adjust.mockRejectedValueOnce(new Error('Network Error')).mockRejectedValueOnce(new Error('Network Error'))
    await mountCard(12500, ['update:CustomerStoreCredit'])
    await click('[data-testid="customer-store-credit-adjust"]')
    await type('[data-testid="store-credit-adjust-amount"]', '10')
    await type('[data-testid="store-credit-adjust-reason"]', 'Cortesía')
    await click('[data-testid="store-credit-adjust-save"]')
    expect(text('[data-testid="store-credit-adjust-error"]')).toContain('No se pudo ajustar el saldo')
    await click('[data-testid="store-credit-adjust-save"]')
    const firstKey = api.adjust.mock.calls[0]![2]
    expect(api.adjust.mock.calls[1]![2]).toBe(firstKey)

    await type('[data-testid="store-credit-adjust-amount"]', '11')
    api.adjust.mockResolvedValueOnce({ balanceCents: 13600, movement: movement() })
    await click('[data-testid="store-credit-adjust-save"]')
    expect(api.adjust.mock.calls[2]![2]).not.toBe(firstKey)
  })

  it('shows STORE_CREDIT_INSUFFICIENT with availableCents and keeps the dialog open', async () => {
    api.adjust.mockRejectedValue(axios422({ error: 'STORE_CREDIT_INSUFFICIENT', availableCents: 3000 }))
    await mountCard(12500, ['update:CustomerStoreCredit'])
    await click('[data-testid="customer-store-credit-adjust"]')
    segment('store-credit-adjust-kind', 'Restar').click()
    await flushPromises()
    await type('[data-testid="store-credit-adjust-amount"]', '100')
    await type('[data-testid="store-credit-adjust-reason"]', 'Corrección')
    await click('[data-testid="store-credit-adjust-save"]')
    expect(text('[data-testid="store-credit-adjust-error"]')).toBe('El saldo a favor disponible es $30.00.')
    expect(q('[data-testid="store-credit-adjust-dialog"]')).not.toBeNull()
  })

  it('subtracting more than the balance is stopped before sending', async () => {
    await mountCard(12500, ['update:CustomerStoreCredit'])
    await click('[data-testid="customer-store-credit-adjust"]')
    segment('store-credit-adjust-kind', 'Restar').click()
    await flushPromises()
    await type('[data-testid="store-credit-adjust-amount"]', '200')
    await type('[data-testid="store-credit-adjust-reason"]', 'Corrección')
    expect(document.body.textContent).toContain('El saldo a favor disponible es $125.00.')
    expect((q('[data-testid="store-credit-adjust-save"]') as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('CustomerStoreCreditCard — «Pasar a transferencia» (§8.3)', () => {
  async function fillPayout(amount = '50', clabe = '012180001234567899') {
    await click('[data-testid="customer-store-credit-payout"]')
    await type('[data-testid="store-credit-payout-amount"]', amount)
    await type('[data-testid="store-credit-payout-clabe"]', clabe)
    await type('[data-testid="store-credit-payout-holder"]', ' Juan Pérez López ')
    await type('[data-testid="store-credit-payout-reason"]', 'El cliente pidió su dinero')
  }

  it('creates the BANK_TRANSFER refund with an Idempotency-Key and links to it', async () => {
    api.payout.mockResolvedValue({ balanceCents: 7500, refundId: 'r-9' })
    await mountCard(12500, ['update:CustomerStoreCredit'])
    await fillPayout('50', '0121 8000 1234 5678 99')
    await click('[data-testid="store-credit-payout-save"]')
    expect(api.payout).toHaveBeenCalledTimes(1)
    const [id, body, key] = api.payout.mock.calls[0]!
    expect(id).toBe('c-1')
    expect(body).toEqual({
      amountCents: 5000,
      reason: 'El cliente pidió su dinero',
      destination: { type: 'BANK_TRANSFER', clabe: '012180001234567899', holderName: 'Juan Pérez López' },
    })
    expect(key).toMatch(/^key-\d+$/)
    const link = q('[data-testid="store-credit-payout-refund-link"]')!
    expect(link.getAttribute('href')).toBe('/pos/reembolsos?reembolso=r-9')
  })

  it('validates the CLABE locally (check digit) before sending', async () => {
    await mountCard(12500, ['update:CustomerStoreCredit'])
    await fillPayout('50', '012180001234567891')
    expect(text('[data-testid="store-credit-payout-clabe-error"]')).toBe('La CLABE no es válida; revisa los 18 dígitos.')
    expect((q('[data-testid="store-credit-payout-save"]') as HTMLButtonElement).disabled).toBe(true)
  })

  it('the amount cannot pass the balance', async () => {
    await mountCard(12500, ['update:CustomerStoreCredit'])
    await fillPayout('125.01')
    expect(document.body.textContent).toContain('El saldo a favor disponible es $125.00.')
    expect((q('[data-testid="store-credit-payout-save"]') as HTMLButtonElement).disabled).toBe(true)
  })

  it('maps CLABE_INVALID and STORE_CREDIT_INSUFFICIENT from the server', async () => {
    api.payout.mockRejectedValueOnce(axios422({ error: 'CLABE_INVALID' }))
    await mountCard(12500, ['update:CustomerStoreCredit'])
    await fillPayout()
    await click('[data-testid="store-credit-payout-save"]')
    expect(text('[data-testid="store-credit-payout-error"]')).toBe('La CLABE no es válida; revisa los 18 dígitos.')

    api.payout.mockRejectedValueOnce(axios422({ error: 'STORE_CREDIT_INSUFFICIENT', availableCents: 2000 }))
    await click('[data-testid="store-credit-payout-save"]')
    expect(text('[data-testid="store-credit-payout-error"]')).toBe('El saldo a favor disponible es $20.00.')
  })
})

// Live check T4 D1 (owner S3: staff may add store credit): with update:CustomerStoreCredit the card is
// always there, compact at $0, so «Ajustar saldo» is reachable; without it nothing at $0 as before.
describe('CustomerStoreCreditCard — $0 with no movements (live check T4 D1)', () => {
  it('with update:CustomerStoreCredit: «Saldo a favor: $0.00» with «Ajustar saldo», no «Pasar a transferencia»', async () => {
    await mountCard(0, ['update:CustomerStoreCredit'])
    expect(text('[data-testid="customer-store-credit-compact"]')).toBe('Saldo a favor: $0.00')
    expect(q('[data-testid="customer-store-credit-adjust"]')).not.toBeNull()
    expect(q('[data-testid="customer-store-credit-payout"]')).toBeNull()
    // Compact: not the full card (no big balance line, no explanation).
    expect(q('[data-testid="customer-store-credit-balance"]')).toBeNull()
  })

  it('with read and update, still compact while there are no movements', async () => {
    await mountCard(0, ['read:CustomerStoreCredit', 'update:CustomerStoreCredit'])
    expect(q('[data-testid="customer-store-credit-compact"]')).not.toBeNull()
    expect(q('[data-testid="customer-store-credit-adjust"]')).not.toBeNull()
  })

  it('«Ajustar saldo» from $0 adds store credit', async () => {
    api.adjust.mockResolvedValue({ balanceCents: 5000, movement: movement({ kind: 'MANUAL_ADD', amountCents: 5000 }) })
    await mountCard(0, ['update:CustomerStoreCredit'])
    await click('[data-testid="customer-store-credit-adjust"]')
    await type('[data-testid="store-credit-adjust-amount"]', '50')
    await type('[data-testid="store-credit-adjust-reason"]', 'Cortesía')
    await click('[data-testid="store-credit-adjust-save"]')
    expect(api.adjust.mock.calls[0]![1]).toEqual({ amountCents: 5000, reason: 'Cortesía' })
  })

  it('without update:CustomerStoreCredit it stays hidden at $0 with no movements', async () => {
    await mountCard(0, ['read:CustomerStoreCredit'])
    expect(q('[data-testid="customer-store-credit"]')).toBeNull()
    await mountCard(0, [])
    expect(q('[data-testid="customer-store-credit"]')).toBeNull()
  })
})

// ODD move-user-customer T4 (backend 95b46574): store-credit writes on a moved customer answer 409
// CUSTOMER_MOVED. The read-only origin offers none (`readOnly`); the balance and movements still read.
describe('CustomerStoreCreditCard — read only (moved customer)', () => {
  async function mountReadOnly(balance: number) {
    perms.codes = new Set(['read:CustomerStoreCredit', 'update:CustomerStoreCredit'])
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    wrapper = mountWithUApp(CustomerStoreCreditCard, {
      props: { customer: customer(balance), readOnly: true },
      attachTo: document.body,
      global: { plugins: [[VueQueryPlugin, { queryClient }]], stubs: { RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } } },
    })
    await flushPromises()
  }
  it('no «Ajustar saldo» nor «Pasar a transferencia»; movements stay readable', async () => {
    api.getMovements.mockResolvedValue({ items: [movement()], nextCursor: null })
    await mountReadOnly(12500)
    expect(q('[data-testid="customer-store-credit-adjust"]')).toBeNull()
    expect(q('[data-testid="customer-store-credit-payout"]')).toBeNull()
    expect(q('[data-testid="customer-store-credit-movements"]')).not.toBeNull()
  })
  it('at $0 without movements the compact «Ajustar saldo» line is not shown', async () => {
    await mountReadOnly(0)
    expect(q('[data-testid="customer-store-credit-compact"]')).toBeNull()
    expect(q('[data-testid="customer-store-credit-adjust"]')).toBeNull()
  })
  it('pins: without readOnly the writes are offered as before', async () => {
    await mountCard(12500, ['read:CustomerStoreCredit', 'update:CustomerStoreCredit'])
    expect(q('[data-testid="customer-store-credit-adjust"]')).not.toBeNull()
    expect(q('[data-testid="customer-store-credit-payout"]')).not.toBeNull()
  })
})
