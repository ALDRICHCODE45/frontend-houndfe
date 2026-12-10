// bot-cancellations-refunds T6 (handoff 74 §7, §8.4): «Saldo a favor» as a fixed tender of the POS
// charge — only with a customer and balance, capped at min(saldo, lo pendiente), combinable through
// the split, and the existing methods' bodies untouched.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { computed, defineComponent, h, reactive, ref } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import UApp from '@nuxt/ui/runtime/components/App.vue'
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

const CUSTOMER = { id: 'c-1', firstName: 'Ana', lastName: 'López' }

type SubmitEvent = { saleId: string; payload: unknown; idempotencyKey: string }

const mounted: VueWrapper[] = []
afterEach(() => {
  mounted.splice(0).forEach((wrapper) => wrapper.unmount())
  document.body.innerHTML = ''
})

function mountSheet(initial: Record<string, unknown>) {
  const props = reactive<Record<string, unknown>>({
    open: true,
    totalCents: 20000,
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
async function typeAmount(index: number, value: string) {
  const input = q(`input[data-testid="payment-amount-${index}"]`) as HTMLInputElement
  input.value = value
  input.dispatchEvent(new Event('input'))
  input.dispatchEvent(new Event('blur'))
  await flushPromises()
}
const tile = () => q('[data-method="store_credit"]')
const confirmDisabled = () => (q('[data-testid="confirm-charge"]') as HTMLButtonElement).disabled

describe('PaymentModal — store credit tile visibility', () => {
  it('shows «Saldo a favor · $X disponible» with a customer and balance > 0', async () => {
    const { ready } = mountSheet({ storeCreditBalanceCents: 12500 })
    await ready
    expect(tile()?.textContent?.replace(/\s+/g, ' ').trim()).toContain('Saldo a favor · $125.00 disponible')
    expect(tile()?.getAttribute('data-testid')).toBe('payment-method-tile-store_credit')
  })

  it('shows «Saldo a favor: $X» next to the customer', async () => {
    const { ready } = mountSheet({ storeCreditBalanceCents: 12500 })
    await ready
    const line = q('[data-testid="payment-customer-store-credit"]')!
    expect(line.textContent?.replace(/\s+/g, ' ')).toContain('Ana López')
    expect(line.textContent?.replace(/\s+/g, ' ')).toContain('Saldo a favor: $125.00')
  })

  it.each([
    ['no customer', { customer: null, storeCreditBalanceCents: 12500 }],
    ['balance 0', { storeCreditBalanceCents: 0 }],
    ['balance absent', {}],
  ])('no tile and no balance line with %s', async (_case, props) => {
    const { ready } = mountSheet(props)
    await ready
    expect(tile()).toBeNull()
    expect(q('[data-testid="payment-customer-store-credit"]')).toBeNull()
  })
})

describe('PaymentModal — store credit amount', () => {
  // §8.4 documents store credit only inside `payments[]`, so even alone it never takes the legacy
  // single-payment shape (the other methods keep theirs).
  it('enters with min(saldo, total) and charges it alone inside payments[]', async () => {
    const { ready, submits } = mountSheet({ storeCreditBalanceCents: 50000 })
    await ready
    await click('[data-method="store_credit"]')
    expect((q('input[data-testid="payment-amount-0"]') as HTMLInputElement).value).toBe('200.00')
    expect(q('[data-testid="payment-method-0"]')!.textContent).toContain('Saldo a favor')
    expect(q('[data-testid="payment-reference-0"]')).toBeNull()
    await click('[data-testid="confirm-charge"]')
    expect(submits[0]!.payload).toEqual({ payments: [{ method: 'store_credit', amountCents: 20000 }] })
  })

  it('combines with cash through the split body (store credit first, the rest in cash)', async () => {
    const { ready, submits } = mountSheet({ storeCreditBalanceCents: 5000 })
    await ready
    await click('[data-method="store_credit"]')
    expect((q('input[data-testid="payment-amount-0"]') as HTMLInputElement).value).toBe('50.00')
    await click('[data-method="cash"]')
    expect((q('input[data-testid="payment-amount-1"]') as HTMLInputElement).value).toBe('150.00')
    await click('[data-testid="confirm-charge"]')
    expect(submits[0]!.payload).toEqual({
      payments: [
        { method: 'store_credit', amountCents: 5000 },
        { method: 'cash', amountCents: 15000 },
      ],
    })
  })

  it('enters with what the other tenders leave pending', async () => {
    const { ready } = mountSheet({ storeCreditBalanceCents: 50000 })
    await ready
    await click('[data-method="card_debit"]')
    await typeAmount(0, '150')
    await click('[data-method="store_credit"]')
    expect((q('input[data-testid="payment-amount-1"]') as HTMLInputElement).value).toBe('50.00')
  })

  it('blocks an amount over the balance with the available amount', async () => {
    const { ready, submits } = mountSheet({ storeCreditBalanceCents: 5000 })
    await ready
    await click('[data-method="store_credit"]')
    await typeAmount(0, '60')
    expect(q('[data-testid="payment-store-credit-error-0"]')!.textContent).toContain('El saldo a favor disponible es $50.00.')
    expect(confirmDisabled()).toBe(true)
    await click('[data-testid="confirm-charge"]')
    expect(submits).toHaveLength(0)
  })

  it('blocks an amount over what is left to charge (no change), even with cash beside it', async () => {
    const { ready } = mountSheet({ storeCreditBalanceCents: 50000 })
    await ready
    await click('[data-method="card_debit"]')
    await typeAmount(0, '150')
    await click('[data-method="store_credit"]')
    await typeAmount(1, '80')
    expect(q('[data-testid="payment-store-credit-error-1"]')!.textContent).toContain(
      'El saldo a favor no da cambio: usa hasta $50.00.',
    )
    expect(confirmDisabled()).toBe(true)
  })

  it('drops the store credit entry when the customer goes away', async () => {
    const { ready, props } = mountSheet({ storeCreditBalanceCents: 5000 })
    await ready
    await click('[data-method="store_credit"]')
    await click('[data-method="cash"]')
    props.customer = null
    await flushPromises()
    expect(tile()).toBeNull()
    expect(q('[data-testid="payment-entry-1"]')).toBeNull()
    expect(q('[data-testid="payment-method-0"]')!.textContent).toContain('Efectivo')
  })
})

describe('PaymentModal — existing methods unchanged with a balance', () => {
  it.each([
    ['cash', { method: 'cash', amountCents: 20000 }],
    ['card_credit', { method: 'card_credit', amountCents: 20000 }],
    ['transfer', { method: 'transfer', amountCents: 20000 }],
  ])('%s alone sends the same body as without store credit', async (method, expected) => {
    const withBalance = mountSheet({ storeCreditBalanceCents: 12500 })
    await withBalance.ready
    await click(`[data-method="${method}"]`)
    await click('[data-testid="confirm-charge"]')
    mounted.splice(0).forEach((wrapper) => wrapper.unmount())
    document.body.innerHTML = ''

    const without = mountSheet({})
    await without.ready
    await click(`[data-method="${method}"]`)
    await click('[data-testid="confirm-charge"]')

    expect(withBalance.submits[0]!.payload).toEqual(expected)
    expect(JSON.stringify(withBalance.submits[0]!.payload)).toBe(JSON.stringify(without.submits[0]!.payload))
  })

  it('cash + card split body is byte-identical', async () => {
    const run = async (props: Record<string, unknown>) => {
      const sheet = mountSheet(props)
      await sheet.ready
      await click('[data-method="cash"]')
      await typeAmount(0, '100')
      await click('[data-method="card_debit"]')
      await click('[data-testid="confirm-charge"]')
      mounted.splice(0).forEach((wrapper) => wrapper.unmount())
      document.body.innerHTML = ''
      return JSON.stringify(sheet.submits[0]!.payload)
    }
    const withBalance = await run({ storeCreditBalanceCents: 12500 })
    const without = await run({})
    expect(withBalance).toBe(without)
    expect(JSON.parse(withBalance)).toEqual({
      payments: [
        { method: 'cash', amountCents: 10000 },
        { method: 'card_debit', amountCents: 10000 },
      ],
    })
  })
})
