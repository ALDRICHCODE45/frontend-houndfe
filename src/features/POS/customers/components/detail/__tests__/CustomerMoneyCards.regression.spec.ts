// linked-customers T3a regression (Risk item 1): with both business switches OFF (the default) the
// server sends neither `credit.shared` nor `linkedStoreCredit`, and the «Crédito» and «Saldo a favor»
// cards must render exactly as on main. The snapshots below were captured from the components as they
// are on origin/main (CustomerCreditCard.vue, CustomerStoreCreditCard.vue and the ledger, unchanged
// on this branch before T3a), before any T3a change to them.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mountWithUApp } from '@/test/mountWithUApp'
import type { CustomerCreditBlock, CustomerDetail } from '../../../interfaces/customer.types'
import CustomerCreditCard from '../CustomerCreditCard.vue'
import CustomerStoreCreditCard from '../CustomerStoreCreditCard.vue'

const api = vi.hoisted(() => ({ getMovements: vi.fn(), adjust: vi.fn(), payout: vi.fn() }))
vi.mock('../../../api/customer-store-credit.api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  customerStoreCreditApi: api,
}))
vi.mock('../../../api/customer.api', () => ({ customerApi: { updateCredit: vi.fn() } }))

const perms = vi.hoisted(() => ({ codes: new Set<string>() }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    currentTenantId: 'tenant-1',
    currentTenant: { id: 'tenant-1', name: 'Sucursal Centro' },
    // A single-branch user.
    memberships: [{ id: 'tenant-1', name: 'Sucursal Centro' }],
    userCan: (action: string, subject: string) => perms.codes.has(`${action}:${subject}`),
  }),
}))

const CREDIT: CustomerCreditBlock = {
  enabled: true,
  limitCents: 200000,
  days: 30,
  note: 'Paga los viernes',
  openDebtCents: 230000,
  overdueDebtCents: 20000,
  availableCents: 0,
  source: 'BRANCH',
}

function customer(over: Partial<CustomerDetail> = {}): CustomerDetail {
  return {
    id: 'c-1', firstName: 'Ana', lastName: 'López', fullName: 'Ana López', phoneCountryCode: null, phone: null,
    email: null, globalPriceListId: null, globalPriceListName: null, comments: null,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    businessName: null, fiscalZipCode: null, rfc: null, fiscalRegime: null, billingStreet: null,
    billingExteriorNumber: null, billingInteriorNumber: null, billingZipCode: null, billingNeighborhood: null,
    billingMunicipality: null, billingCity: null, billingState: null, addresses: [],
    credit: CREDIT,
    creditSettings: { creditEnabled: null, creditLimitCents: null, creditDays: 30, creditNote: 'Paga los viernes' },
    storeCreditBalanceCents: 35000,
    ...over,
  }
}

let wrapper: VueWrapper | undefined
async function mount(component: unknown, props: Record<string, unknown>) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  wrapper = mountWithUApp(component as never, {
    props,
    attachTo: document.body,
    global: { plugins: [[VueQueryPlugin, { queryClient }]], stubs: { RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } } },
  })
  await flushPromises()
  return wrapper
}
/** The card markup without the generated ids (they depend on mount order, not on the feature). */
const markup = (testId: string) =>
  (document.body.querySelector(`[data-testid="${testId}"]`)?.outerHTML ?? '')
    .replace(/ (id|aria-labelledby|aria-describedby|for)="[^"]*"/g, ' $1="…"')

beforeEach(() => {
  document.body.innerHTML = ''
  perms.codes = new Set()
  api.getMovements.mockReset().mockResolvedValue({ items: [], nextCursor: null })
})
afterEach(() => {
  wrapper?.vm.$root?.$?.appContext.app.unmount()
  wrapper = undefined
})

describe('money cards with the switches off (no shared keys): exactly as on main', () => {
  it('«Crédito» over the limit with overdue debt and a note, editable', async () => {
    await mount(CustomerCreditCard, { customer: customer(), canEdit: true })
    expect(markup('customer-credit')).toMatchInlineSnapshot(`"<section class="space-y-3 rounded-xl border border-(--hf-border) bg-(--hf-surface) px-4 py-3" aria-labelledby="…" data-testid="customer-credit"><div class="flex flex-wrap items-start justify-between gap-2"><div class="grid min-w-0 gap-1"><h2 id="…" class="text-[15px] font-semibold text-(--hf-heading)">Crédito</h2><p class="text-sm text-(--hf-ink)" data-testid="customer-credit-available"><span class="hf-figure">Crédito disponible: $0.00 de $2,000.00 (vence a 30 días)</span><span class="text-(--hf-muted)">(de la sucursal)</span></p><p class="flex flex-wrap gap-x-3 text-[13px] text-(--hf-muted)"><span class="hf-figure">Debe $2,300.00</span><!--v-if--></p><p class="text-[13px] font-semibold text-(--hf-warning)" data-testid="customer-credit-over-limit"><span class="hf-figure">Pasó su límite por $300.00</span></p><p class="text-[13px] font-semibold text-(--hf-danger)" data-testid="customer-credit-overdue"><span class="hf-figure">Deuda vencida: $200.00</span></p><p class="text-[13px] text-(--hf-ink)" data-testid="customer-credit-note-text"> Nota: Paga los viernes</p></div><button type="button" data-testid="customer-credit-edit" data-slot="base" class="rounded-md font-medium inline-flex items-center disabled:cursor-not-allowed aria-disabled:cursor-not-allowed disabled:opacity-75 aria-disabled:opacity-75 transition-colors px-2.5 py-1.5 text-sm gap-1.5 ring ring-inset ring-accented text-default bg-default hover:bg-elevated active:bg-elevated disabled:bg-default aria-disabled:bg-default focus:outline-none focus-visible:ring-2 focus-visible:ring-inverted min-h-11"><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" aria-hidden="true" role="img" width="1em" height="1em" viewBox="0 0 16 16" data-slot="leadingIcon" class="shrink-0 size-4"></svg><span data-slot="label" class="truncate">Editar crédito</span><!--v-if--></button></div><!--v-if--></section>"`)
  })

  it('«Crédito» without a limit, read only', async () => {
    await mount(CustomerCreditCard, {
      customer: customer({ credit: { ...CREDIT, limitCents: null, availableCents: null, note: null, overdueDebtCents: 0, openDebtCents: 5000 } }),
      canEdit: false,
    })
    expect(markup('customer-credit')).toMatchInlineSnapshot(`"<section class="space-y-3 rounded-xl border border-(--hf-border) bg-(--hf-surface) px-4 py-3" aria-labelledby="…" data-testid="customer-credit"><div class="flex flex-wrap items-start justify-between gap-2"><div class="grid min-w-0 gap-1"><h2 id="…" class="text-[15px] font-semibold text-(--hf-heading)">Crédito</h2><p class="text-sm text-(--hf-ink)" data-testid="customer-credit-available"><span class="hf-figure">Sin límite de crédito</span><span class="text-(--hf-muted)"> (de la sucursal)</span></p><p class="flex flex-wrap gap-x-3 text-[13px] text-(--hf-muted)"><span class="hf-figure">Debe $50.00</span><span>Plazo: 30 días</span></p><!--v-if--><!--v-if--><!--v-if--></div><!--v-if--></div><!--v-if--></section>"`)
  })

  it('«Saldo a favor» with a balance and every action', async () => {
    perms.codes = new Set(['read:CustomerStoreCredit', 'update:CustomerStoreCredit'])
    await mount(CustomerStoreCreditCard, { customer: customer() })
    expect(markup('customer-store-credit')).toMatchInlineSnapshot(`"<section class="space-y-3 rounded-xl border border-(--hf-border) bg-(--hf-surface) px-4 py-3" aria-labelledby="…" data-testid="customer-store-credit"><div class="flex flex-wrap items-start justify-between gap-2"><div class="grid min-w-0 gap-1"><h2 id="…" class="text-[15px] font-semibold text-(--hf-heading)">Saldo a favor</h2><p class="hf-figure text-sm font-semibold text-(--hf-ink)" data-testid="customer-store-credit-balance">$350.00</p><p class="text-[13px] text-(--hf-muted)">Se usa como forma de pago en el POS y en pedidos de WhatsApp.</p></div><div class="flex flex-wrap gap-2"><button type="button" data-testid="customer-store-credit-movements" data-slot="base" class="rounded-md font-medium inline-flex items-center disabled:cursor-not-allowed aria-disabled:cursor-not-allowed disabled:opacity-75 aria-disabled:opacity-75 transition-colors px-2.5 py-1.5 text-sm gap-1.5 ring ring-inset ring-accented text-default bg-default hover:bg-elevated active:bg-elevated disabled:bg-default aria-disabled:bg-default focus:outline-none focus-visible:ring-2 focus-visible:ring-inverted min-h-11"><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" aria-hidden="true" role="img" width="1em" height="1em" viewBox="0 0 16 16" data-slot="leadingIcon" class="shrink-0 size-4"></svg><span data-slot="label" class="truncate">Ver movimientos</span><!--v-if--></button><button type="button" data-testid="customer-store-credit-adjust" data-slot="base" class="rounded-md font-medium inline-flex items-center disabled:cursor-not-allowed aria-disabled:cursor-not-allowed disabled:opacity-75 aria-disabled:opacity-75 transition-colors px-2.5 py-1.5 text-sm gap-1.5 ring ring-inset ring-accented text-default bg-default hover:bg-elevated active:bg-elevated disabled:bg-default aria-disabled:bg-default focus:outline-none focus-visible:ring-2 focus-visible:ring-inverted min-h-11"><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" aria-hidden="true" role="img" width="1em" height="1em" viewBox="0 0 16 16" data-slot="leadingIcon" class="shrink-0 size-4"></svg><span data-slot="label" class="truncate">Ajustar saldo</span><!--v-if--></button><button type="button" data-testid="customer-store-credit-payout" data-slot="base" class="rounded-md font-medium inline-flex items-center disabled:cursor-not-allowed aria-disabled:cursor-not-allowed disabled:opacity-75 aria-disabled:opacity-75 transition-colors px-2.5 py-1.5 text-sm gap-1.5 ring ring-inset ring-accented text-default bg-default hover:bg-elevated active:bg-elevated disabled:bg-default aria-disabled:bg-default focus:outline-none focus-visible:ring-2 focus-visible:ring-inverted min-h-11"><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" aria-hidden="true" role="img" width="1em" height="1em" viewBox="0 0 16 16" data-slot="leadingIcon" class="shrink-0 size-4"></svg><span data-slot="label" class="truncate">Pasar a transferencia</span><!--v-if--></button></div></div><!--v-if--><!--teleport start--><!--teleport end--><!--v-if--><!--v-if--></section>"`)
  })

  it('«Saldo a favor» at $0 without movements: the compact line for staff, nothing for others', async () => {
    perms.codes = new Set(['update:CustomerStoreCredit'])
    await mount(CustomerStoreCreditCard, { customer: customer({ storeCreditBalanceCents: 0 }) })
    expect(markup('customer-store-credit')).toMatchInlineSnapshot(`"<section class="space-y-3 rounded-xl border border-(--hf-border) bg-(--hf-surface) px-4 py-3" aria-labelledby="…" data-testid="customer-store-credit"><div class="flex flex-wrap items-center justify-between gap-2"><h2 id="…" class="text-sm font-semibold text-(--hf-heading)" data-testid="customer-store-credit-compact"> Saldo a favor: <span class="hf-figure">$0.00</span></h2><button type="button" data-testid="customer-store-credit-adjust" data-slot="base" class="rounded-md font-medium inline-flex items-center disabled:cursor-not-allowed aria-disabled:cursor-not-allowed disabled:opacity-75 aria-disabled:opacity-75 transition-colors px-2.5 py-1.5 text-sm gap-1.5 ring ring-inset ring-accented text-default bg-default hover:bg-elevated active:bg-elevated disabled:bg-default aria-disabled:bg-default focus:outline-none focus-visible:ring-2 focus-visible:ring-inverted min-h-11"><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" aria-hidden="true" role="img" width="1em" height="1em" viewBox="0 0 16 16" data-slot="leadingIcon" class="shrink-0 size-4"></svg><span data-slot="label" class="truncate">Ajustar saldo</span><!--v-if--></button></div><!--v-if--><!--v-if--><!--v-if--></section>"`)
    wrapper?.vm.$root?.$?.appContext.app.unmount()
    document.body.innerHTML = ''
    perms.codes = new Set()
    await mount(CustomerStoreCreditCard, { customer: customer({ storeCreditBalanceCents: 0 }) })
    expect(markup('customer-store-credit')).toBe('')
  })
})
