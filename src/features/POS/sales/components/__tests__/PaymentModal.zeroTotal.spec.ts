// zero-price-lines S5 (live check of 1142cdc6): with the REAL Nuxt UI slideover, a $0.00 total keeps the
// sheet open when a method is picked and lets «Confirmar cobro» submit the $0.00 tender.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { computed, defineComponent, h, ref } from 'vue'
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

const mounted: VueWrapper[] = []
afterEach(() => {
  mounted.splice(0).forEach((wrapper) => wrapper.unmount())
  document.body.innerHTML = ''
})

describe('PaymentModal (real slideover) — a $0.00 total', () => {
  it('picking «Transferencia» keeps the sheet open and «Confirmar cobro» submits $0.00', async () => {
    const updates: boolean[] = []
    const submits: unknown[] = []
    const Host = defineComponent({
      setup: () => () =>
        h(UApp, null, {
          default: () =>
            h(PaymentModal, {
              open: true,
              totalCents: 0,
              saleId: 'sale-1',
              'onUpdate:open': (value: boolean) => updates.push(value),
              onSubmit: (event: { payload: unknown }) => submits.push(event.payload),
            }),
        }),
    })
    mounted.push(
      mount(Host, { global: { plugins: [[VueQueryPlugin, { queryClient: new QueryClient() }]] }, attachTo: document.body }),
    )
    await flushPromises()

    const confirm = () => document.querySelector<HTMLButtonElement>('[data-testid="confirm-charge"]')
    expect(confirm()?.disabled).toBe(true)
    document.querySelector<HTMLButtonElement>('[data-method="transfer"]')!.click()
    await flushPromises()

    expect(updates).toEqual([])
    expect(confirm()?.disabled).toBe(false)
    confirm()!.click()
    await flushPromises()
    expect(submits).toEqual([{ method: 'transfer', amountCents: 0 }])
  })
})
