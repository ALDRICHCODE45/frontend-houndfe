// linked-customers T3b (handoff 76 §9.7; Risk item 1, money): the POS charge with store credit of
// several linked branches. With `linkedStoreCredit` the «Saldo a favor» entry shows each branch
// (this one first, «Aquí»), fills this branch first, never takes more than a branch's available nor
// more than the total, and sends one part per branch (`sourceTenantId` only for the others). Without
// it the tender is byte-identical to main. One click sends one charge.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { computed, defineComponent, h, reactive, ref } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import UApp from '@nuxt/ui/runtime/components/App.vue'
import PaymentModal from '../PaymentModal.vue'

vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    accessToken: 't',
    currentTenantId: 'norte',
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

const CUSTOMER = { id: 'c-1', firstName: 'Prueba LC', lastName: 'T3a Dinero' }
const LINKED = {
  totalAvailableCents: 52000,
  branches: [
    { tenantId: 'norte', name: 'Sucursal Norte', balanceCents: 17000, current: true },
    { tenantId: 'centro', name: 'Sucursal Centro', balanceCents: 35000, current: false },
  ],
}

type SubmitEvent = { saleId: string; payload: unknown; idempotencyKey: string }

const mounted: VueWrapper[] = []
afterEach(() => {
  mounted.splice(0).forEach((wrapper) => wrapper.unmount())
  document.body.innerHTML = ''
})

function mountSheet(initial: Record<string, unknown>) {
  const props = reactive<Record<string, unknown>>({
    open: true,
    totalCents: 30000,
    saleId: 'sale-1',
    customer: CUSTOMER,
    ...initial,
  })
  const submits: SubmitEvent[] = []
  const Host = defineComponent({
    setup: () => () =>
      h(UApp, null, {
        default: () => h(PaymentModal, { ...props, onSubmit: (event: SubmitEvent) => void submits.push(event) } as never),
      }),
  })
  mounted.push(mount(Host, { global: { plugins: [[VueQueryPlugin, { queryClient: new QueryClient() }]] }, attachTo: document.body }))
  return { props, submits, ready: flushPromises() }
}

const q = (selector: string) => document.querySelector<HTMLElement>(selector)
async function click(selector: string) {
  q(selector)!.click()
  await flushPromises()
}
async function typeInto(selector: string, value: string) {
  const input = q(selector) as HTMLInputElement
  input.value = value
  input.dispatchEvent(new Event('input'))
  input.dispatchEvent(new Event('blur'))
  await flushPromises()
}
const sourceInput = (tenantId: string) => q(`input[data-testid="store-credit-source-${tenantId}"]`) as HTMLInputElement | null
const confirmDisabled = () => (q('[data-testid="confirm-charge"]') as HTMLButtonElement).disabled

describe('PaymentModal — without linkedStoreCredit (byte-identical to main)', () => {
  it.each([undefined, null])('linkedStoreCredit %s: store credit alone, store credit + cash, cash alone, card alone', async (linked) => {
    const one = mountSheet({ storeCreditBalanceCents: 50000, linkedStoreCredit: linked })
    await one.ready
    expect(q('[data-testid="store-credit-sources"]')).toBeNull()
    await click('[data-method="store_credit"]')
    await click('[data-testid="confirm-charge"]')
    expect(one.submits[0]!.payload).toEqual({ payments: [{ method: 'store_credit', amountCents: 30000 }] })
    mounted.splice(0).forEach((wrapper) => wrapper.unmount())

    const two = mountSheet({ storeCreditBalanceCents: 5000, linkedStoreCredit: linked })
    await two.ready
    await click('[data-method="store_credit"]')
    await click('[data-method="cash"]')
    await click('[data-testid="confirm-charge"]')
    expect(two.submits[0]!.payload).toEqual({
      payments: [
        { method: 'store_credit', amountCents: 5000 },
        { method: 'cash', amountCents: 25000 },
      ],
    })
    mounted.splice(0).forEach((wrapper) => wrapper.unmount())

    const three = mountSheet({ storeCreditBalanceCents: 5000, linkedStoreCredit: linked })
    await three.ready
    await click('[data-method="cash"]')
    await click('[data-testid="confirm-charge"]')
    expect(three.submits[0]!.payload).toEqual({ method: 'cash', amountCents: 30000 })
    mounted.splice(0).forEach((wrapper) => wrapper.unmount())

    const four = mountSheet({ linkedStoreCredit: linked })
    await four.ready
    await click('[data-method="card_debit"]')
    await click('[data-testid="confirm-charge"]')
    expect(four.submits[0]!.payload).toEqual({ method: 'card_debit', amountCents: 30000 })
  })
})

// L15-L5: more tenders with and without `linkedStoreCredit`, each body pinned as main sends it (the
// literals were captured by running these same scenarios against main's PaymentModal.vue). The block
// being present must change nothing when store credit is not used.
describe('PaymentModal — transfer, on account and split stay as on main (L15-L5)', () => {
  const MAIN_BODIES = {
    transfer: { method: 'transfer', amountCents: 30000 },
    onAccount: { payments: [] },
    partial: { method: 'cash', amountCents: 10000 },
    split: {
      payments: [
        { method: 'card_credit', amountCents: 12000 },
        { method: 'transfer', amountCents: 18000, reference: 'SPEI-778' },
      ],
    },
  }

  async function scenario(name: keyof typeof MAIN_BODIES, linked: unknown) {
    const sheet = mountSheet({ storeCreditBalanceCents: 17000, linkedStoreCredit: linked })
    await sheet.ready
    if (name === 'transfer') {
      await click('[data-method="transfer"]')
      // Main's single-payment shape carries no reference (pinned below as captured).
      await typeInto('input[data-testid="payment-reference-0"]', 'SPEI-778')
    } else if (name === 'partial') {
      await click('[data-method="cash"]')
      await typeInto('input[data-testid="payment-amount-0"]', '100')
    } else if (name === 'split') {
      await click('[data-method="card_credit"]')
      await typeInto('input[data-testid="payment-amount-0"]', '120')
      await click('[data-method="transfer"]')
      await typeInto('input[data-testid="payment-reference-1"]', 'SPEI-778')
    }
    await click('[data-testid="confirm-charge"]')
    const body = sheet.submits[0]?.payload
    mounted.splice(0).forEach((wrapper) => wrapper.unmount())
    document.body.innerHTML = ''
    return body
  }

  it.each(['transfer', 'onAccount', 'partial', 'split'] as const)('%s: the same body without the block, with null and with it', async (name) => {
    for (const linked of [undefined, null, LINKED]) {
      expect(await scenario(name, linked)).toEqual(MAIN_BODIES[name])
    }
  })
})

describe('PaymentModal — store credit from linked branches', () => {
  it('shows each branch (this one first, «Aquí») and fills this branch first, then the next', async () => {
    const { ready, submits } = mountSheet({ storeCreditBalanceCents: 17000, linkedStoreCredit: LINKED })
    await ready
    expect(q('[data-method="store_credit"]')?.textContent).toContain('$520.00')
    await click('[data-method="store_credit"]')
    const rows = [...document.querySelectorAll<HTMLElement>('[data-testid="store-credit-source-row"]')]
    expect(rows.map((row) => row.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      expect.stringContaining('Sucursal Norte'),
      expect.stringContaining('Sucursal Centro'),
    ])
    expect(rows[0]!.textContent).toContain('Aquí')
    expect(rows[0]!.textContent).toContain('Disponible $170.00')
    expect(rows[1]!.textContent).toContain('Disponible $350.00')
    expect(sourceInput('norte')!.value).toBe('170.00')
    expect(sourceInput('centro')!.value).toBe('130.00')
    expect(q('[data-testid="store-credit-parts"]')!.textContent).toContain('Saldo a favor · Sucursal Centro $130.00')
    await click('[data-testid="confirm-charge"]')
    expect(submits).toHaveLength(1)
    expect(submits[0]!.payload).toEqual({
      payments: [
        { method: 'store_credit', amountCents: 17000 },
        { method: 'store_credit', amountCents: 13000, sourceTenantId: 'centro' },
      ],
    })
  })

  it('the tile appears with the linked total even when this branch has no balance', async () => {
    const linked = { totalAvailableCents: 35000, branches: [{ ...LINKED.branches[0]!, balanceCents: 0 }, LINKED.branches[1]!] }
    const { ready, submits } = mountSheet({ storeCreditBalanceCents: 0, linkedStoreCredit: linked })
    await ready
    await click('[data-method="store_credit"]')
    expect(sourceInput('norte')).toBeNull()
    await click('[data-testid="confirm-charge"]')
    expect(submits[0]!.payload).toEqual({ payments: [{ method: 'store_credit', amountCents: 30000, sourceTenantId: 'centro' }] })
  })

  it('the cashier takes from another branch only; the body follows and the key changes', async () => {
    const { ready, submits } = mountSheet({ storeCreditBalanceCents: 17000, linkedStoreCredit: LINKED, totalCents: 10000 })
    await ready
    await click('[data-method="store_credit"]')
    expect(sourceInput('norte')!.value).toBe('100.00')
    await typeInto('input[data-testid="store-credit-source-norte"]', '0')
    await typeInto('input[data-testid="store-credit-source-centro"]', '100')
    await click('[data-testid="confirm-charge"]')
    expect(submits[0]!.payload).toEqual({ payments: [{ method: 'store_credit', amountCents: 10000, sourceTenantId: 'centro' }] })
  })

  it('never more than a branch available: the branch says it and the confirm is off', async () => {
    const { ready, submits } = mountSheet({ storeCreditBalanceCents: 17000, linkedStoreCredit: LINKED, totalCents: 60000 })
    await ready
    await click('[data-method="store_credit"]')
    await typeInto('input[data-testid="store-credit-source-centro"]', '360')
    expect(q('[data-testid="store-credit-source-error-centro"]')!.textContent).toContain('Sucursal Centro tiene $350.00 disponibles.')
    expect(confirmDisabled()).toBe(true)
    await click('[data-testid="confirm-charge"]')
    expect(submits).toHaveLength(0)
  })

  it('never more than the total due: store credit gives no change', async () => {
    const { ready, submits } = mountSheet({ storeCreditBalanceCents: 17000, linkedStoreCredit: LINKED, totalCents: 30000 })
    await ready
    await click('[data-method="store_credit"]')
    await typeInto('input[data-testid="store-credit-source-centro"]', '350')
    expect(q('[data-testid="payment-store-credit-error-0"]')!.textContent).toContain('no da cambio')
    expect(confirmDisabled()).toBe(true)
    await click('[data-testid="confirm-charge"]')
    expect(submits).toHaveLength(0)
  })

  it('«Lo que falta» and a cash tender: store credit refills this branch first, the body keeps one part per branch', async () => {
    const { ready, submits } = mountSheet({ storeCreditBalanceCents: 17000, linkedStoreCredit: LINKED, totalCents: 60000 })
    await ready
    await click('[data-method="store_credit"]')
    expect(sourceInput('norte')!.value).toBe('170.00')
    expect(sourceInput('centro')!.value).toBe('350.00')
    await click('[data-method="cash"]')
    await click('[data-testid="confirm-charge"]')
    expect(submits[0]!.payload).toEqual({
      payments: [
        { method: 'store_credit', amountCents: 17000 },
        { method: 'store_credit', amountCents: 35000, sourceTenantId: 'centro' },
        { method: 'cash', amountCents: 8000 },
      ],
    })
  })

  it('a different split of the same total mints a new idempotency key', async () => {
    const { ready, submits } = mountSheet({ storeCreditBalanceCents: 17000, linkedStoreCredit: LINKED, totalCents: 10000 })
    await ready
    await click('[data-method="store_credit"]')
    await click('[data-testid="confirm-charge"]')
    await typeInto('input[data-testid="store-credit-source-norte"]', '50')
    await typeInto('input[data-testid="store-credit-source-centro"]', '50')
    await click('[data-testid="confirm-charge"]')
    expect(submits).toHaveLength(2)
    expect(submits[1]!.idempotencyKey).not.toBe(submits[0]!.idempotencyKey)
  })

  it('removing the tender drops every part', async () => {
    const { ready, submits } = mountSheet({ storeCreditBalanceCents: 17000, linkedStoreCredit: LINKED })
    await ready
    await click('[data-method="store_credit"]')
    await click('[data-method="store_credit"]')
    expect(q('[data-testid="store-credit-sources"]')).toBeNull()
    await click('[data-method="cash"]')
    await click('[data-testid="confirm-charge"]')
    expect(submits[0]!.payload).toEqual({ method: 'cash', amountCents: 30000 })
  })
})

// L15-L3: after 422 STORE_CREDIT_INSUFFICIENT {tenantId, availableCents} the parent hands the refusal
// over; that branch's available drops here at once (like «Registrar pago» and «Cobrar todo») until fresh
// server data arrives, so the part over it is flagged and the confirm stays off.
describe('PaymentModal — a refused branch available (L15-L3)', () => {
  it('lowers that branch to the server available, flags the part and blocks the confirm', async () => {
    const { ready, props, submits } = mountSheet({ storeCreditBalanceCents: 17000, linkedStoreCredit: LINKED })
    await ready
    await click('[data-method="store_credit"]')
    expect(sourceInput('centro')!.value).toBe('130.00')
    props.storeCreditRefusal = { tenantId: 'centro', availableCents: 9000 }
    await flushPromises()
    expect(document.body.textContent).toContain('Sucursal Centro tiene $90.00 disponibles.')
    expect(confirmDisabled()).toBe(true)
    await click('[data-testid="confirm-charge"]')
    expect(submits).toHaveLength(0)
  })

  it('fresh server balances replace the lowered available', async () => {
    const { ready, props } = mountSheet({ storeCreditBalanceCents: 17000, linkedStoreCredit: LINKED })
    await ready
    await click('[data-method="store_credit"]')
    props.storeCreditRefusal = { tenantId: 'centro', availableCents: 9000 }
    await flushPromises()
    props.linkedStoreCredit = { ...LINKED, branches: [LINKED.branches[0]!, { ...LINKED.branches[1]!, balanceCents: 20000 }] }
    await flushPromises()
    expect(document.body.textContent).not.toContain('Sucursal Centro tiene $90.00 disponibles.')
  })

  it('without linkedStoreCredit the prop does nothing (main)', async () => {
    const { ready, props, submits } = mountSheet({ storeCreditBalanceCents: 50000 })
    await ready
    await click('[data-method="store_credit"]')
    props.storeCreditRefusal = { tenantId: 'norte', availableCents: 100 }
    await flushPromises()
    await click('[data-testid="confirm-charge"]')
    expect(submits[0]!.payload).toEqual({ payments: [{ method: 'store_credit', amountCents: 30000 }] })
  })
})

describe('PaymentModal — one click, one charge', () => {
  it('a double click on «Confirmar cobro» emits one submit', async () => {
    const { ready, submits } = mountSheet({ storeCreditBalanceCents: 17000, linkedStoreCredit: LINKED })
    await ready
    await click('[data-method="store_credit"]')
    const button = q('[data-testid="confirm-charge"]')!
    button.click()
    button.click()
    await flushPromises()
    expect(submits).toHaveLength(1)
  })

  // L15-L2: the latch is the store-credit path's; other tenders never wait for it.
  it('a cash-only charge is never latched (a second click is the parent\'s to ignore)', async () => {
    const { ready, submits } = mountSheet({ linkedStoreCredit: LINKED })
    await ready
    await click('[data-method="cash"]')
    const button = q('[data-testid="confirm-charge"]')!
    button.click()
    button.click()
    await flushPromises()
    expect(submits).toHaveLength(2)
  })

  it('store credit: a refusal in the sheet (externalError) releases the latch at once', async () => {
    const { ready, submits, props } = mountSheet({ storeCreditBalanceCents: 17000, linkedStoreCredit: LINKED })
    await ready
    await click('[data-method="store_credit"]')
    q('[data-testid="confirm-charge"]')!.click()
    await flushPromises()
    q('[data-testid="confirm-charge"]')!.click()
    await flushPromises()
    expect(submits).toHaveLength(1)
    props.externalError = 'Sucursal Centro ya no tiene ese saldo a favor.'
    await flushPromises()
    q('[data-testid="confirm-charge"]')!.click()
    await flushPromises()
    expect(submits).toHaveLength(2)
  })

  it('after the parent answered (no longer submitting) the cashier may confirm again, with the same key', async () => {
    const { ready, submits, props } = mountSheet({ linkedStoreCredit: LINKED })
    await ready
    await click('[data-method="cash"]')
    q('[data-testid="confirm-charge"]')!.click()
    props.isSubmitting = true
    await flushPromises()
    props.isSubmitting = false
    await flushPromises()
    await click('[data-testid="confirm-charge"]')
    expect(submits).toHaveLength(2)
    expect(submits[1]!.idempotencyKey).toBe(submits[0]!.idempotencyKey)
  })
})
