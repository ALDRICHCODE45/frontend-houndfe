// zero-price-lines S5 (handoff 52 §2 / 67): a sale whose total is $0.00 — here only because a line was
// gifted — is charged through the REAL payment sheet and the REAL manager dialog (Nuxt UI inside UApp),
// with the real drafts composable against a mocked http layer.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { computed, defineComponent, h, inject, ref } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import UApp from '@nuxt/ui/runtime/components/App.vue'
import type { Sale } from '../../interfaces/sale.types'
import SalesView from '../SalesView.vue'
import { SALE_LINE_ZERO_PRICE_KEY } from '../../components/zeroPrice/saleLineZeroPrice'
import { http } from '@/core/shared/api/http'

const addToast = vi.hoisted(() => vi.fn())
vi.stubGlobal('useToast', () => ({ add: addToast }))
vi.mock('@nuxt/ui/composables/useToast', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@nuxt/ui/composables/useToast')>()
  return { ...actual, useToast: () => ({ ...actual.useToast(), add: addToast }) }
})
vi.mock('@/core/shared/api/http', () => ({
  http: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))
vi.mock('@/features/auth/composables/useSafeTenantId', () => ({ useSafeTenantId: () => ref('tenant-1') }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    accessToken: 'token',
    user: { id: 'u-me', name: 'Paola Gómez', email: 'p@x.mx' },
    userCan: (action: string, subject: string) => !(action === 'read' && subject === 'CashSession'),
    currentTenantId: 'tenant-1',
    permissionCodes: [],
    permissionsLoaded: true,
  }),
}))
vi.mock('../../api/approval.api', () => ({
  loadApprovers: vi.fn(async () => ({
    source: 'approvers',
    approvers: [{ id: 'mgr-1', name: 'Manager Centro', hasPin: true, lockedUntil: null }],
  })),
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
vi.mock('../../composables/useApplicablePromotions', () => ({
  useApplicablePromotions: () => ({
    data: ref({ saleId: 'sale-1', promotions: [] }),
    isPending: ref(false),
    isFetching: ref(false),
    isError: ref(false),
    error: ref(null),
  }),
}))
vi.mock('../../composables/useDraftLinePets', () => ({
  useDraftLinePets: () => ({ pets: ref([]), canReadPets: ref(false), setLinePet: vi.fn(), isPending: ref(false) }),
}))
vi.mock('../../composables/useDraftCustomerAssignment', () => ({
  useDraftCustomerAssignment: () => ({
    assignCustomer: vi.fn(),
    unassignCustomer: vi.fn(),
    clearShippingAddress: vi.fn(),
    isPending: ref(false),
  }),
}))
vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return { ...actual, useRouter: () => ({ push: vi.fn() }) }
})

const conditioner: Sale['items'][number] = {
  id: 'item-1',
  productId: 'prod-1',
  variantId: null,
  productName: 'Acondicionador de Agua 250 ml',
  variantName: null,
  quantity: 1,
  unitPriceCents: 12900,
  unitPriceCurrency: 'MXN',
}
const gifted: Sale['items'][number] = {
  ...conditioner,
  unitPriceCents: 0,
  prePriceCentsBeforeDiscount: 12900,
  discountType: 'percentage',
  discountValue: 100,
  discountAmountCents: 12900,
  discountTitle: 'Regalo',
  subtotalCents: 0,
  zeroPriceApproval: { kind: 'gift', approverUserId: 'mgr-1', approverName: 'Manager Centro', reason: null },
}
const draft = (items: Sale['items'], totalCents: number): Sale => ({
  id: 'sale-1',
  userId: 'u-me',
  status: 'DRAFT',
  items,
  subtotalCents: 12900,
  discountCents: 12900 - totalCents,
  totalCents,
  createdAt: '2026-12-08T10:00:00Z',
  updatedAt: '2026-12-08T10:00:00Z',
})

const stubs = {
  ProductSearchPanel: true,
  SalesTabsStrip: true,
  VariantPickerModal: true,
  PromotionCapacityRequoteModal: true,
  PaymentSuccessModal: { props: ['open', 'folio'], template: '<div data-testid="success">{{ open ? folio : "" }}</div>' },
  AssignCustomerSlideover: true,
  SaleToQuotationModal: true,
  OrderWorkspace: true,
  OrderSummaryPanel: true,
  EmptyState: true,
  ConfirmModal: true,
  PromotionRemovalDialog: true,
  GlobalDiscountModal: true,
  AppResponsiveDrawer: true,
  ActiveSalePanel: {
    name: 'ActiveSalePanel',
    props: ['activeDraft'],
    emits: ['charge-click'],
    setup() {
      return { zp: inject(SALE_LINE_ZERO_PRICE_KEY, null) }
    },
    template:
      '<div>' +
      '<button data-testid="zp-gift-1" @click="zp.requestGift(activeDraft.id, activeDraft.items[0])">g</button>' +
      '<p data-testid="cart-total">{{ activeDraft?.totalCents }}</p>' +
      '<button data-testid="charge-click" @click="$emit(\'charge-click\')">c</button>' +
      '</div>',
  },
}

let serverDrafts: Sale[] = []
const mounted: VueWrapper[] = []

function q<T extends HTMLElement = HTMLElement>(selector: string): T | null {
  return document.body.querySelector<T>(selector)
}
function buttonByText(text: string): HTMLButtonElement | undefined {
  return [...document.body.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === text)
}
function typeInto(el: HTMLInputElement, value: string) {
  el.value = value
  el.dispatchEvent(new Event('input', { bubbles: true }))
}
async function settle() {
  await flushPromises()
  await new Promise((resolve) => setTimeout(resolve, 0))
  await flushPromises()
}
async function click(el: HTMLElement | null | undefined) {
  expect(el).toBeTruthy()
  el!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
  el!.click()
  await settle()
}
async function approve(confirm: string, reason?: string) {
  await settle()
  await click(q('[data-testid="approver-mgr-1"]'))
  typeInto(q<HTMLInputElement>('[data-testid="approval-pin"]')!, '1357')
  if (reason) typeInto(q<HTMLInputElement>('[data-testid="approval-reason"]')!, reason)
  await settle()
  await click(buttonByText(confirm))
}

async function mountView(items: Sale['items'] = [conditioner], totalCents = 12900) {
  serverDrafts = [draft(items, totalCents)]
  localStorage.setItem('pos:active-tab', 'sale-1')
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const Host = defineComponent({ setup: () => () => h(UApp, null, { default: () => h(SalesView) }) })
  const wrapper = mount(Host, { global: { plugins: [[VueQueryPlugin, { queryClient }]], stubs }, attachTo: document.body })
  mounted.push(wrapper)
  await settle()
  return wrapper
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(http.get).mockImplementation(async (url: string) => {
    if (url === '/sales/drafts') return { data: serverDrafts }
    return { data: { variants: [], mainImage: null } }
  })
})
afterEach(() => {
  mounted.splice(0).forEach((wrapper) => wrapper.unmount())
  document.body.innerHTML = ''
  localStorage.clear()
})

describe('SalesView — a $0.00 total only because of a gift (S5, live bug of 1142cdc6)', () => {
  it('a plain $0.00 total (manual price $0.00) also goes straight to the approval', async () => {
    vi.mocked(http.post).mockImplementation(async (url: string) => {
      throw new Error(`unexpected POST ${url}`)
    })
    await mountView([{ ...conditioner, unitPriceCents: 0, priceSource: 'custom', customPriceCents: 0 }], 0)
    await click(q('[data-testid="charge-click"]'))
    await settle()
    expect(q('[data-testid="confirm-charge"]')).toBeNull()
    expect(q('[data-testid="manager-approval"]')).toBeTruthy()
  })

  it('«Cobrar» goes to the $0.00 manager approval (PIN + reason) and charges', async () => {
    const charges: unknown[] = []
    vi.mocked(http.post).mockImplementation(async (url: string, body: unknown) => {
      if (url.endsWith('/gift')) return { data: draft([gifted], 0) }
      if (url.endsWith('/charge')) {
        charges.push(JSON.parse(JSON.stringify(body)))
        return {
          data: {
            saleId: 'sale-1',
            folio: 'A-202612-000040',
            subtotalCents: 12900,
            discountCents: 12900,
            totalCents: 0,
            paidCents: 0,
            debtCents: 0,
            changeDueCents: 0,
            paymentStatus: 'PAID',
            confirmedAt: '2026-12-08T18:00:00.000Z',
          },
        }
      }
      throw new Error(`unexpected POST ${url}`)
    })
    await mountView()

    await click(q('[data-testid="zp-gift-1"]'))
    await approve('Autorizar regalo')
    expect(q('[data-testid="cart-total"]')!.textContent).toBe('0')

    await click(q('[data-testid="charge-click"]'))
    await settle()

    // Nothing to collect: no payment sheet under the manager step, straight to the $0.00 approval.
    expect(q('[data-testid="confirm-charge"]')).toBeNull()
    expect(q('[data-testid="manager-approval"]')).toBeTruthy()
    expect(document.body.textContent).toContain('Cobrar una venta en $0.00 necesita la autorización de un gerente.')
    expect(charges).toHaveLength(0)

    await approve('Autorizar y aplicar', 'Cortesía de la casa')

    expect(charges).toEqual([
      {
        method: 'cash',
        amountCents: 0,
        reason: 'Cortesía de la casa',
        approval: { approverUserId: 'mgr-1', pin: '1357' },
      },
    ])
    expect(q('[data-testid="success"]')!.textContent).toBe('A-202612-000040')
  })
})
