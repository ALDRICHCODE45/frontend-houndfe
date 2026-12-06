import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { computed, ref, nextTick } from 'vue'
import { mountWithUApp } from '@/test/mountWithUApp'
import SaleDetailView from '../SaleDetailView.vue'
import { saleApi } from '../../api/sale.api'

const debtSubmit = vi.fn()
const debtSubmittingRef = ref(false)
const addToast = vi.fn()

vi.mock('../../api/sale.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/sale.api')>()
  return {
    ...actual,
    saleApi: {
      ...actual.saleApi,
      getById: vi.fn(),
      getPdfBlob: vi.fn(),
    },
  }
})

// sale-detail-redesign: the view mounts the real SaleDetailSalesDataCard
// which owns the price-list fetch. Mock productApi so `priceListName`
// stays at 'PUBLICO' (no id) and the fetch resolves to an empty list —
// keeps the existing HST-REQ-002 reflow-card assertions deterministic
// without stubbing the entire SalesDataCard component.
vi.mock('@/features/POS/products/api/product.api', () => ({
  productApi: {
    getGlobalPriceLists: vi.fn().mockResolvedValue([]),
  },
}))

// Intercept Nuxt UI's useToast. Nuxt UI's vite plugin auto-imports useToast
// as a module import at compile time (not as a free variable), so
// vi.stubGlobal cannot override it. Mocking the module replaces the import
// binding both in the compiled SaleDetailView module and in the real <UApp>
// Toaster that mountWithUApp renders.
//
// `toasts` MUST be a real empty ref (or array). Toaster renders it with
// `v-for="toast of toasts"`: a plain `{ value: [] }` object is not
// auto-unwrapped in the template and is iterated as an object, producing one
// bogus entry that mounts a real UToast and schedules reka-ui's 5s close
// timer. That timer fires after jsdom teardown and throws
// "ReferenceError: document is not defined" from ToastRootImpl.
vi.mock('@nuxt/ui/composables/useToast', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@nuxt/ui/composables/useToast')>()
  return {
    ...actual,
    useToast: () => ({
      add: addToast,
      update: vi.fn(),
      remove: vi.fn(),
      clear: vi.fn(),
      toasts: ref([]),
    }),
  }
})

vi.mock('../../components/AssignSellerSlideover.vue', () => ({
  default: { template: '<div />', props: ['open', 'saleId'], emits: ['update:open'] },
}))

const routerPush = vi.hoisted(() => vi.fn())
vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { id: 'sale-1' } }),
  useRouter: () => ({ push: routerPush }),
}))

const mockSaleDetail = vi.hoisted(() => ({ value: null as unknown }))

vi.mock('../../composables/useSaleDetail', () => ({
  useSaleDetail: () => ({
    sale: computed(() => mockSaleDetail.value),
    isLoading: computed(() => false),
    isError: computed(() => false),
  }),
}))

vi.mock('../../composables/useDebtPayment', () => ({
  useDebtPayment: () => ({
    submit: debtSubmit,
    submitSafe: debtSubmit,
    isSubmitting: computed(() => debtSubmittingRef.value),
    externalError: computed(() => null),
    externalErrorCode: computed(() => null),
    shouldClose: computed(() => false),
    resetError: vi.fn(),
  }),
}))

// custom-payment-methods S4B: DebtPaymentModal now consumes the POS
// payment-methods projection (useSalePaymentMethods → useQuery). Mock it
// to keep the view tests framework-light (same convention as the other
// Query-client composables above) — no QueryClient setup needed.
vi.mock('../../composables/useSalePaymentMethods', () => ({
  useSalePaymentMethods: () => ({
    data: computed(() => []),
    isLoading: computed(() => false),
    isFetching: computed(() => false),
    isError: computed(() => false),
    error: computed(() => null),
    refetch: vi.fn(),
  }),
}))

// BE handoff 24 §3 (T2b): DebtPaymentModal reads the user's OPEN cash sessions (useCashSaleSession →
// useQuery + auth store). Mocked with no session so the modal mounts without a QueryClient/Pinia.
vi.mock('@/features/POS/cash-register/composables/useCashSaleSession', () => ({
  useCashSaleSession: () => ({
    canReadSessions: computed(() => false),
    availableSessions: computed(() => []),
    selectedId: ref<string | null>(null),
    isSelectionEligible: computed(() => false),
    page: computed(() => 1),
    pageSize: computed(() => 25),
    total: computed(() => 0),
    pageCount: computed(() => 1),
    isFetching: computed(() => false),
    isError: computed(() => false),
    selectSession: vi.fn(),
    clearSelection: vi.fn(),
    isSelectionScopeCurrent: () => false,
    revalidateSelection: () => false,
    setPage: vi.fn(),
    refetch: vi.fn(),
  }),
}))

// Live check D2/D3: DebtPaymentModal also reads canOpenSession (auth store) and the register
// names (useQuery). Mocked so the modal still mounts without a QueryClient/Pinia.
vi.mock('@/features/POS/cash-register/composables/useCashAccess', () => ({
  useCashAccess: () => ({ canOpenSession: computed(() => false) }),
}))
vi.mock('../../composables/useCashRegisterNames', () => ({
  useCashRegisterNames: () => computed(() => ({})),
}))

vi.mock('../../composables/useSaleComments', () => ({
  useSaleComments: () => ({
    addComment: vi.fn().mockResolvedValue(undefined),
    updateComment: vi.fn().mockResolvedValue(undefined),
    deleteComment: vi.fn().mockResolvedValue(undefined),
    isPending: computed(() => false),
    lastError: computed(() => null),
  }),
}))

// sales-pos-charge WU-B.7: the view owns the reference-edit mutation. The
// composable installs TanStack Query state; mocking it keeps the view tests
// framework-light (no QueryClient setup needed) and isolates the view layer
// from the mutation contract that has its own dedicated test file.
const updateReferenceMock = vi.fn()
const referencePendingRef = ref(false)
vi.mock('../../composables/useUpdatePaymentReference', () => ({
  useUpdatePaymentReference: () => ({
    updateReference: updateReferenceMock,
    isPending: computed(() => referencePendingRef.value),
    lastError: computed(() => null),
  }),
}))

vi.mock('../../components/PaymentsListSection.vue', () => ({
  default: {
    template: '<div data-testid="payments-list-section" />',
    props: ['payments', 'loading'],
    emits: ['submit'],
  },
}))

// PCA-3: the view now installs the cancellation mutation at setup. Like every
// other sale composable above, mock it here so this spec stays
// framework-light (no QueryClient/VueQueryPlugin needed).
// hold-expire-now T2: the detail also mounts «Vencer apartado ahora» (its own spec covers it).
vi.mock('../../composables/useSaleHoldExpire', () => ({
  useSaleHoldExpire: () => ({ expireHold: vi.fn(), resetAttempt: vi.fn(), isPending: computed(() => false) }),
}))
vi.mock('../../composables/useSaleCancellation', () => ({
  useSaleCancellation: () => ({
    cancelSale: vi.fn().mockResolvedValue(undefined),
    isPending: computed(() => false),
  }),
}))

vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ userCan: vi.fn(() => true) }),
}))

const defaultSale = {
  id: 'sale-1',
  folio: 'A-202605-000012',
  status: 'CONFIRMED' as const,
  channel: 'POS',
  register: 'Principal',
  confirmedAt: '2026-05-06T14:43:00.000Z',
  subtotalCents: 127000,
  discountCents: 0,
  totalCents: 127000,
  paidCents: 127000,
  debtCents: 0,
  changeDueCents: 0,
  paymentStatus: 'PAID' as const,
  deliveryStatus: 'DELIVERED' as const,
  customer: null,
  cashier: { id: 'u1', name: 'Cajero' },
  seller: null,
  items: [],
  payments: [],
  timeline: [],
}

describe('SaleDetailView', () => {
  beforeEach(() => {
    mockSaleDetail.value = defaultSale
    debtSubmittingRef.value = false
    addToast.mockReset()
    vi.mocked(saleApi.getPdfBlob).mockReset()
  })

  // sales-pdf-download: a tiny UDropdownMenu stub that renders each item as a
  // real <button> wired to the item's onSelect handler, so the test can drive
  // "user clicked the dropdown item" without depending on Nuxt UI internals.
  function pdfDropdownStub() {
    return {
      props: ['items'],
      template: `
        <div data-testid="dropdown">
          <button
            v-for="item in items"
            :key="item.label"
            :disabled="item.disabled || item.loading"
            :data-testid="'pdf-item-' + item.label"
            :data-loading="item.loading ? 'true' : 'false'"
            @click="item.onSelect && item.onSelect($event)"
          >
            {{ item.label }}
          </button>
        </div>
      `,
    }
  }

  function findActionItem(label: string) {
    return (
      items: Array<{
        label: string
        disabled?: boolean
        loading?: boolean
        onSelect?: (e: Event) => void
      }>,
    ) => items.find((i) => i.label === label)
  }

  // PDF tests need to vary sale.status across CONFIRMED / DRAFT / CANCELED,
  // so widen the helper's input type away from the CONFIRMED-only default.
  type TestSale = Omit<typeof defaultSale, 'status'> & {
    status: typeof defaultSale.status | 'DRAFT' | 'CANCELED'
  }

  function mountWithDropdown(sale: TestSale) {
    mockSaleDetail.value = sale as typeof defaultSale
    return mountWithUApp(SaleDetailView, {
      global: {
        stubs: {
          UDropdownMenu: pdfDropdownStub(),
          DebtPaymentModal: { template: '<div />' },
          AssignSellerSlideover: { template: '<div />' },
        },
      },
    })
  }

  // sale-detail-redesign: layout is a pinned header above a flat two-column
  // grid (1fr / 360px). Left column stacks PRODUCTOS (items) + DATOS
  // (sidebar-data-reflow + 5 reflow cards) + HISTORIAL (timeline + composer);
  // right column stacks TOTALES + PAGOS REGISTRADOS. All four body stubs
  // (items, totals, timeline, comment-input) still coexist in the DOM, now
  // mounted directly via the flat grid instead of inside UTabs panels.
  it('renders flat two-column layout with header title', () => {
    const wrapper = mountWithUApp(SaleDetailView, {
      global: {
        stubs: {
          UCard: { template: '<div><slot /></div>' },
          UButton: { template: '<button v-bind="$attrs"><slot /></button>' },
          UDropdownMenu: { template: '<div data-testid="dropdown"><slot /></div>' },

          SaleDetailItemsList: { template: '<div data-testid="items" />' },
          SaleDetailTotalsCard: { template: '<div data-testid="totals" />' },
          SaleDetailTimeline: { template: '<div data-testid="timeline" />' },
          SaleCommentInput: { template: '<div data-testid="comment-input" />' },
        },
      },
    })

    expect(wrapper.get('[data-testid="sale-detail-layout"]')).toBeTruthy()
    expect(wrapper.text()).toContain('Venta A-202605-000012')
    // All four tab panels are mounted (unmount-on-hide=false) inside the
    // UTabs body — items, totals, timeline, comment-input coexist in the DOM.
    expect(wrapper.find('[data-testid="items"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="totals"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="timeline"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="comment-input"]').exists()).toBe(true)
    // Pinned workbench header is present.
    expect(wrapper.find('[data-testid="sale-detail-header"]').exists()).toBe(true)
    // Sidebar testid is gone with the deleted sidebar component.
    expect(wrapper.find('[data-testid="sidebar"]').exists()).toBe(false)

    // The header paints on the surface role (translucency kept for the
    // blur) through the owned class, not through legacy palette utilities.
    const header = wrapper.get('[data-testid="sale-detail-header"]')
    expect(header.classes()).toEqual(
      expect.arrayContaining(['sales-detail-sticky-header', 'backdrop-blur-sm']),
    )
    expect(header.classes().join(' ')).not.toContain('coco-')
    expect(header.classes()).not.toContain('bg-white/90')

    // detail-page-frame S1/S3: the shared frame pins the header (never sticky,
    // which left a blank strip above it) over the full-width scroll area.
    expect(wrapper.get('[data-slot="header"] [data-testid="sale-detail-header"]')).toBeTruthy()
    const scroll = wrapper.get('[data-slot="scroll"]')
    expect(scroll.attributes('data-testid')).toBe('sale-detail-layout')
    expect(scroll.find('[data-testid="sale-detail-layout-body"]').exists()).toBe(true)
    expect(header.classes().some((name) => name.includes('sticky') && name !== 'sales-detail-sticky-header')).toBe(false)
    expect(header.classes()).not.toContain('top-0')

    // The folio is the 600-weight detail title, never bold.
    expect(wrapper.get('[data-testid="header-folio"]').classes()).toContain('sale-detail-title')

    // Every Datos fact is a plain definition row, never a tinted box.
    for (const testid of [
      'reflow-cajero',
      'reflow-vendedor',
      'reflow-cliente',
      'reflow-price-list',
      'reflow-payment-methods',
    ]) {
      const fact = wrapper.get(`[data-testid="${testid}"]`)
      expect(fact.find('dt').exists()).toBe(true)
      expect(fact.classes().join(' ')).not.toMatch(/coco-|bg-white|border|rounded/)
    }
  })

  // HST-REQ-003: the header "Registrar pago" UButton (when canRegisterPayment
  // is true) follows the Cobrar precedent (shared primary control).
  it('uses the shared primary control on the register-payment-header button (HST-REQ-003)', () => {
    mockSaleDetail.value = {
      ...defaultSale,
      paymentStatus: 'PARTIAL',
      debtCents: 50000,
      paidCents: 77000,
    }

    const wrapper = mountWithUApp(SaleDetailView, {
      global: {
        stubs: {
          UButton: { template: '<button v-bind="$attrs"><slot /></button>' },
          UCard: { template: '<div><slot /></div>' },
          SaleDetailItemsList: { template: '<div data-testid="items" />' },
          SaleDetailTotalsCard: { template: '<div data-testid="totals" />' },
          SaleDetailTimeline: { template: '<div data-testid="timeline" />' },
          SaleCommentInput: { template: '<div data-testid="comment-input" />' },
        },
      },
    })

    const button = wrapper.get('[data-testid="register-payment-header"]')
    expect(button.classes()).toEqual(
      expect.arrayContaining(['hf-primary-control', 'sales-detail-primary-action']),
    )
    expect(button.classes().join(' ')).not.toContain('brand-action')
  })

  // sales-detail-redesign Slice 4: sidebar data (Cajero, Vendedor, Cliente,
  // Lista de precios, Métodos de pago) lives inside the Datos tab as simple
  // bordered cards. All tab panels are mounted (unmount-on-hide=false).
  it('renders the sidebar data reflow section with all five simple cards', () => {
    const wrapper = mountWithUApp(SaleDetailView, {
      global: {
        stubs: {
          UCard: { template: '<div><slot /></div>' },
          UButton: { template: '<button v-bind="$attrs"><slot /></button>' },
          UDropdownMenu: { template: '<div data-testid="dropdown"><slot /></div>' },

          SaleDetailItemsList: { template: '<div data-testid="items" />' },
          SaleDetailTotalsCard: { template: '<div data-testid="totals" />' },
          SaleDetailTimeline: { template: '<div data-testid="timeline" />' },
          SaleCommentInput: { template: '<div data-testid="comment-input" />' },
        },
      },
    })

    expect(wrapper.find('[data-testid="sidebar-data-reflow"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="reflow-cajero"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="reflow-vendedor"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="reflow-cliente"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="reflow-price-list"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="reflow-payment-methods"]').exists()).toBe(true)
    // Cajero from defaultSale = 'Cajero'; customer falls back to 'Público en general'.
    expect(wrapper.find('[data-testid="reflow-cajero"]').text()).toContain('Cajero')
    expect(wrapper.find('[data-testid="reflow-cliente"]').text()).toContain('Público en general')
    // No seller on defaultSale → fallback "Sin asignar".
    expect(wrapper.find('[data-testid="reflow-vendedor"]').text()).toContain('Sin asignar')
  })

  // The one primary ("Registrar pago") lives in the header (desktop) or the
  // sticky bar (mobile); the totals card has no button of its own.
  describe('debt payment CTA (sales-detail-redesign)', () => {
    const stubs = {
      UCard: { template: '<div><slot /></div>' },
      UButton: { template: '<button v-bind="$attrs"><slot /></button>' },
      SaleDetailItemsList: { template: '<div data-testid="items" />' },
      SaleDetailTotalsCard: { template: '<div data-testid="totals" />' },
      SaleDetailTimeline: { template: '<div data-testid="timeline" />' },
      SaleCommentInput: { template: '<div data-testid="comment-input" />' },
    }

    it('shows debt payment CTA for non-PAID sale and opens modal', async () => {
      mockSaleDetail.value = {
        ...defaultSale,
        paymentStatus: 'PARTIAL',
        paidCents: 90000,
        debtCents: 37000,
      }

      const wrapper = mountWithUApp(SaleDetailView, {
        global: {
          stubs: {
            ...stubs,
            DebtPaymentModal: {
              props: ['open', 'saleId', 'debtCents'],
              emits: ['submit', 'update:open'],
              template:
                '<div v-if="open"><button data-testid="submit-debt-payment" @click="$emit(\'submit\', { method: \'cash\', amountCents: debtCents })">submit</button></div>',
            },
          },
        },
      })

      await wrapper.get('[data-testid="register-payment-header"]').trigger('click')
      expect(wrapper.find('[data-testid="submit-debt-payment"]').exists()).toBe(true)
    })

    it('shows register payment button when sale is CREDIT or PARTIAL and CONFIRMED; hides when PAID', () => {
      mockSaleDetail.value = {
        ...defaultSale,
        paymentStatus: 'PARTIAL',
        debtCents: 50000,
        paidCents: 77000,
      }
      const partialWrapper = mountWithUApp(SaleDetailView, { global: { stubs } })
      expect(partialWrapper.find('[data-testid="register-payment-header"]').exists()).toBe(true)

      mockSaleDetail.value = {
        ...defaultSale,
        paymentStatus: 'CREDIT',
        debtCents: 127000,
        paidCents: 0,
      }
      const creditWrapper = mountWithUApp(SaleDetailView, { global: { stubs } })
      expect(creditWrapper.find('[data-testid="register-payment-header"]').exists()).toBe(true)

      mockSaleDetail.value = { ...defaultSale, paymentStatus: 'PAID' }
      const paidWrapper = mountWithUApp(SaleDetailView, { global: { stubs } })
      expect(paidWrapper.find('[data-testid="register-payment-header"]').exists()).toBe(false)
    })

    it('disables register payment button while submitting', () => {
      debtSubmittingRef.value = true
      mockSaleDetail.value = {
        ...defaultSale,
        paymentStatus: 'PARTIAL',
        debtCents: 50000,
        paidCents: 77000,
      }

      const wrapper = mountWithUApp(SaleDetailView, { global: { stubs } })

      expect(
        wrapper.get('[data-testid="register-payment-header"]').attributes('disabled'),
      ).toBeDefined()
    })
  })

  it('renders payment badge with correct label for PAID status', () => {
    const wrapper = mountWithUApp(SaleDetailView, {
      global: {
        stubs: {
          UCard: { template: '<div><slot /></div>' },
          UButton: { template: '<button v-bind="$attrs"><slot /></button>' },
          UDropdownMenu: { template: '<div><slot /></div>' },

          SaleDetailItemsList: { template: '<div />' },
          SaleDetailTotalsCard: { template: '<div />' },
          SaleDetailTimeline: { template: '<div />' },
          SaleCommentInput: { template: '<div />' },
        },
      },
    })

    const badges = wrapper.findAll('[data-testid="badge"]')
    expect(badges).toHaveLength(2) // delivery + payment
    expect(badges[1]?.text()).toBe('Pagada')
  })

  it('renders payment badge with correct label for PARTIAL status', () => {
    mockSaleDetail.value = { ...defaultSale, paymentStatus: 'PARTIAL' }

    const wrapper = mountWithUApp(SaleDetailView, {
      global: {
        stubs: {
          UCard: { template: '<div><slot /></div>' },
          UButton: { template: '<button v-bind="$attrs"><slot /></button>' },
          UDropdownMenu: { template: '<div><slot /></div>' },

          SaleDetailItemsList: { template: '<div />' },
          SaleDetailTotalsCard: { template: '<div />' },
          SaleDetailTimeline: { template: '<div />' },
          SaleCommentInput: { template: '<div />' },
        },
      },
    })

    const badges = wrapper.findAll('[data-testid="badge"]')
    expect(badges[1]?.text()).toBe('Parcial')
  })

  it('renders payment badge with correct label for CREDIT status', () => {
    mockSaleDetail.value = { ...defaultSale, paymentStatus: 'CREDIT' }

    const wrapper = mountWithUApp(SaleDetailView, {
      global: {
        stubs: {
          UCard: { template: '<div><slot /></div>' },
          UButton: { template: '<button v-bind="$attrs"><slot /></button>' },
          UDropdownMenu: { template: '<div><slot /></div>' },

          SaleDetailItemsList: { template: '<div />' },
          SaleDetailTotalsCard: { template: '<div />' },
          SaleDetailTimeline: { template: '<div />' },
          SaleCommentInput: { template: '<div />' },
        },
      },
    })

    const badges = wrapper.findAll('[data-testid="badge"]')
    expect(badges[1]?.text()).toBe('Deuda')
  })

  it('does not render payment badge when paymentStatus is null', () => {
    mockSaleDetail.value = { ...defaultSale, paymentStatus: null }

    const wrapper = mountWithUApp(SaleDetailView, {
      global: {
        stubs: {
          UCard: { template: '<div><slot /></div>' },
          UButton: { template: '<button v-bind="$attrs"><slot /></button>' },
          UDropdownMenu: { template: '<div><slot /></div>' },

          SaleDetailItemsList: { template: '<div />' },
          SaleDetailTotalsCard: { template: '<div />' },
          SaleDetailTimeline: { template: '<div />' },
          SaleCommentInput: { template: '<div />' },
        },
      },
    })

    const badges = wrapper.findAll('[data-testid="badge"]')
    expect(badges).toHaveLength(1) // only delivery badge
  })

  // sales-pdf-download: actionItems computed wires CONFIRMED/DRAFT/CANCELED
  // to the right PDF entry state. CANCELED MUST hide PDF entries entirely
  // (R7). CONFIRMED enables both. DRAFT keeps them visible-but-disabled so
  // the sticky header can show the "Solo disponible para ventas
  // confirmadas" tooltip (R1).
  describe('actionItems PDF entries (sales-pdf-download)', () => {
    it('CONFIRMED sale exposes both Recibo A4 and Recibo ticket enabled with onSelect handlers', () => {
      const wrapper = mountWithDropdown({ ...defaultSale, status: 'CONFIRMED' })
      const items = wrapper.vm.actionItems as Array<{
        label: string
        disabled: boolean
        onSelect?: () => void
      }>

      const a4 = findActionItem('Recibo A4')(items)
      const ticket = findActionItem('Recibo ticket')(items)

      expect(a4).toBeDefined()
      expect(a4?.disabled).toBe(false)
      expect(typeof a4?.onSelect).toBe('function')

      expect(ticket).toBeDefined()
      expect(ticket?.disabled).toBe(false)
      expect(typeof ticket?.onSelect).toBe('function')
    })

    it('DRAFT sale shows both PDF entries disabled (header renders the tooltip)', () => {
      const draftSale = { ...defaultSale, status: 'DRAFT' as TestSale['status'] }
      const wrapper = mountWithDropdown(draftSale)
      const items = wrapper.vm.actionItems as Array<{ label: string; disabled: boolean }>

      const a4 = findActionItem('Recibo A4')(items)
      const ticket = findActionItem('Recibo ticket')(items)

      expect(a4).toBeDefined()
      expect(a4?.disabled).toBe(true)
      expect(ticket).toBeDefined()
      expect(ticket?.disabled).toBe(true)
    })

    it('CANCELED sale hides all action items entirely (R7)', () => {
      const canceledSale = { ...defaultSale, status: 'CANCELED' as TestSale['status'] }
      const wrapper = mountWithDropdown(canceledSale)
      const items = wrapper.vm.actionItems as Array<{ label: string }>

      expect(items).toEqual([])
    })
  })

  // sales-pdf-download: handlePreviewPdf fetches the blob, creates an object
  // URL, opens it in a new tab, and revokes the URL after a 1-second timeout.
  // Nuxt UI's UDropdownMenu hides items in a Teleport until clicked, so we
  // drive the handler directly through the actionItems wiring instead of
  // through DOM clicks — the onSelect callback IS the click handler.
  describe('handlePreviewPdf (sales-pdf-download)', () => {
    let createObjectURLSpy: ReturnType<typeof vi.spyOn>
    let revokeObjectURLSpy: ReturnType<typeof vi.spyOn>
    let windowOpenSpy: ReturnType<typeof vi.spyOn>

    beforeEach(() => {
      createObjectURLSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-url-123')
      revokeObjectURLSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
      windowOpenSpy = vi.spyOn(window, 'open').mockReturnValue(null)
    })

    afterEach(() => {
      createObjectURLSpy.mockRestore()
      revokeObjectURLSpy.mockRestore()
      windowOpenSpy.mockRestore()
      vi.useRealTimers()
    })

    function triggerPreviewPdf(
      wrapper: ReturnType<typeof mountWithDropdown>,
      label: 'Recibo A4' | 'Recibo ticket',
    ) {
      const items = wrapper.vm.actionItems as Array<{ label: string; onSelect?: () => void }>
      const item = items.find((i) => i.label === label)
      expect(item?.onSelect).toBeTypeOf('function')
      item?.onSelect?.()
    }

    it('CONFIRMED click on "Recibo A4" fetches the blob, opens it in a new tab, and revokes the URL after 1s', async () => {
      vi.useFakeTimers()
      const pdfBlob = new Blob(['%PDF fake'], { type: 'application/pdf' })
      vi.mocked(saleApi.getPdfBlob).mockResolvedValue(pdfBlob)

      const wrapper = mountWithDropdown({ ...defaultSale, status: 'CONFIRMED' as const })
      triggerPreviewPdf(wrapper, 'Recibo A4')
      // Let the awaited getPdfBlob + window.open microtasks flush.
      await nextTick()
      await nextTick()

      expect(saleApi.getPdfBlob).toHaveBeenCalledWith('sale-1', 'receipt-a4', expect.any(Object))
      expect(createObjectURLSpy).toHaveBeenCalledWith(pdfBlob)
      expect(windowOpenSpy).toHaveBeenCalledWith('blob:mock-url-123', '_blank')

      // Before the timeout fires, the URL must NOT be revoked yet.
      expect(revokeObjectURLSpy).not.toHaveBeenCalled()

      vi.advanceTimersByTime(1000)
      expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:mock-url-123')

      vi.useRealTimers()
    })

    it('CONFIRMED click on "Recibo ticket" passes receipt-ticket format', async () => {
      vi.mocked(saleApi.getPdfBlob).mockResolvedValue(
        new Blob(['%PDF'], { type: 'application/pdf' }),
      )

      const wrapper = mountWithDropdown({ ...defaultSale, status: 'CONFIRMED' as const })
      triggerPreviewPdf(wrapper, 'Recibo ticket')
      await nextTick()
      await nextTick()

      expect(saleApi.getPdfBlob).toHaveBeenCalledWith(
        'sale-1',
        'receipt-ticket',
        expect.any(Object),
      )
    })

    // customer-pets S2 (owner): «Para: <nombre>» shows in the sale detail, never on the printed
    // ticket. The ticket is the server PDF; the POS asks for it by sale and format only.
    it('a line with a pet shows «Para: Bruno» in the detail while the ticket request stays format-only', async () => {
      vi.mocked(saleApi.getPdfBlob).mockResolvedValue(
        new Blob(['%PDF'], { type: 'application/pdf' }),
      )
      const petLine = {
        productName: 'Croquetas',
        variantName: null,
        imageUrl: null,
        unitPriceCents: 10000,
        quantity: 1,
        discountCents: 0,
        subtotalCents: 10000,
        pet: { id: 'p1', name: 'Bruno', species: 'DOG', status: 'ACTIVE' },
      }

      const wrapper = mountWithDropdown({
        ...defaultSale,
        items: [petLine] as unknown as typeof defaultSale.items,
      })
      expect(wrapper.text()).toContain('Para: Bruno')

      triggerPreviewPdf(wrapper, 'Recibo ticket')
      await nextTick()
      await nextTick()

      const call = vi.mocked(saleApi.getPdfBlob).mock.calls[0]!
      expect(call.slice(0, 2)).toEqual(['sale-1', 'receipt-ticket'])
      expect(Object.keys(call[2] ?? {})).toEqual(['signal'])
      expect(JSON.stringify(call[2])).not.toContain('Bruno')
    })

    // VENTAS-24: the fallback download is named after the folio («recibo-A-202605-000012.pdf»), not
    // the raw `attachment; filename=…` header text.
    it('names the fallback download after the folio', async () => {
      vi.mocked(saleApi.getPdfBlob).mockResolvedValue(new Blob(['%PDF'], { type: 'application/pdf' }))
      windowOpenSpy.mockReturnValue(null)
      const downloads: string[] = []
      const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
        downloads.push(this.download)
      })

      const wrapper = mountWithDropdown({ ...defaultSale, status: 'CONFIRMED' as const })
      triggerPreviewPdf(wrapper, 'Recibo ticket')
      await nextTick()
      await nextTick()

      expect(downloads).toEqual([`recibo-${defaultSale.folio}.pdf`])
      clickSpy.mockRestore()
    })

    // CLIENTES-15 / handoff 49 §7: when the server names the file, the download keeps that name.
    it('prefers the server file name for the fallback download', async () => {
      vi.mocked(saleApi.getPdfBlob).mockResolvedValue(new File(['%PDF'], 'Recibo - José - A-1.pdf', { type: 'application/pdf' }))
      windowOpenSpy.mockReturnValue(null)
      const downloads: string[] = []
      const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
        downloads.push(this.download)
      })

      const wrapper = mountWithDropdown({ ...defaultSale, status: 'CONFIRMED' as const })
      triggerPreviewPdf(wrapper, 'Recibo ticket')
      await nextTick()
      await nextTick()

      expect(downloads).toEqual(['Recibo - José - A-1.pdf'])
      clickSpy.mockRestore()
    })

    it('shows an info toast with download fallback when window.open returns null (popup blocked)', async () => {
      vi.mocked(saleApi.getPdfBlob).mockResolvedValue(
        new Blob(['%PDF'], { type: 'application/pdf' }),
      )
      windowOpenSpy.mockReturnValue(null)

      const wrapper = mountWithDropdown({ ...defaultSale, status: 'CONFIRMED' as const })
      triggerPreviewPdf(wrapper, 'Recibo A4')
      await nextTick()
      await nextTick()

      expect(addToast).toHaveBeenCalledWith(
        expect.objectContaining({
          color: 'primary',
          description: expect.stringContaining('descargó el recibo'),
        }),
      )
    })
  })

  // sales-pdf-download: every documented backend error code maps to a
  // distinct toast (R3). Toast assertions are pinned against the exact
  // wording from the spec — these messages are user-facing copy.
  describe('handlePreviewPdf error toasts (sales-pdf-download)', () => {
    beforeEach(() => {
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-url')
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
      vi.spyOn(window, 'open').mockReturnValue(null)
    })

    afterEach(() => {
      vi.restoreAllMocks()
    })

    async function clickAndExpectToast(
      sale: typeof defaultSale,
      label: 'Recibo A4' | 'Recibo ticket',
      expectedDescription: string,
      expectedColor: 'error' | 'warning',
    ) {
      const wrapper = mountWithDropdown(sale)
      const items = wrapper.vm.actionItems as Array<{ label: string; onSelect?: () => void }>
      const item = items.find((i) => i.label === label)
      expect(item?.onSelect).toBeTypeOf('function')
      item?.onSelect?.()
      await nextTick()
      await nextTick()
      expect(addToast).toHaveBeenCalledWith(
        expect.objectContaining({ description: expectedDescription, color: expectedColor }),
      )
    }

    it('400 INVALID_FORMAT → "Formato de recibo no válido"', async () => {
      const { SalePdfError } = await import('../../api/sale.api')
      vi.mocked(saleApi.getPdfBlob).mockRejectedValue(new SalePdfError('INVALID_FORMAT'))

      await clickAndExpectToast(
        { ...defaultSale, status: 'CONFIRMED' as const },
        'Recibo A4',
        'Formato de recibo no válido',
        'error',
      )
    })

    it('400 SALE_NOT_CONFIRMED → "Solo ventas confirmadas pueden descargar recibo"', async () => {
      const { SalePdfError } = await import('../../api/sale.api')
      vi.mocked(saleApi.getPdfBlob).mockRejectedValue(new SalePdfError('SALE_NOT_CONFIRMED'))

      await clickAndExpectToast(
        { ...defaultSale, status: 'CONFIRMED' as const },
        'Recibo A4',
        'Solo ventas confirmadas pueden descargar recibo',
        'error',
      )
    })

    it('401 → "Sesión expirada. Inicia sesión nuevamente"', async () => {
      vi.mocked(saleApi.getPdfBlob).mockRejectedValue({ response: { status: 401 } })

      await clickAndExpectToast(
        { ...defaultSale, status: 'CONFIRMED' as const },
        'Recibo A4',
        'Sesión expirada. Inicia sesión nuevamente',
        'error',
      )
    })

    it('403 → "No tienes permiso para descargar este recibo"', async () => {
      vi.mocked(saleApi.getPdfBlob).mockRejectedValue({ response: { status: 403 } })

      await clickAndExpectToast(
        { ...defaultSale, status: 'CONFIRMED' as const },
        'Recibo A4',
        'No tienes permiso para descargar este recibo',
        'error',
      )
    })

    it('404 → "Venta no encontrada"', async () => {
      vi.mocked(saleApi.getPdfBlob).mockRejectedValue({ response: { status: 404 } })

      await clickAndExpectToast(
        { ...defaultSale, status: 'CONFIRMED' as const },
        'Recibo A4',
        'Venta no encontrada',
        'error',
      )
    })

    it('500 PDF_GENERATION_FAILED → "Error al generar el PDF. Intenta nuevamente"', async () => {
      const { SalePdfError } = await import('../../api/sale.api')
      vi.mocked(saleApi.getPdfBlob).mockRejectedValue(new SalePdfError('PDF_GENERATION_FAILED'))

      await clickAndExpectToast(
        { ...defaultSale, status: 'CONFIRMED' as const },
        'Recibo A4',
        'Error al generar el PDF. Intenta nuevamente',
        'error',
      )
    })

    it('network error (no axios response) → "Error de conexión. Verifica tu red"', async () => {
      vi.mocked(saleApi.getPdfBlob).mockRejectedValue(new Error('Network Error'))

      await clickAndExpectToast(
        { ...defaultSale, status: 'CONFIRMED' as const },
        'Recibo A4',
        'Error de conexión. Verifica tu red',
        'error',
      )
    })
  })

  // sale-detail-redesign: the flat grid root carries
  // [data-testid="sale-detail-layout-body"]; its two columns are dissolved below
  // lg so the sections interleave by order-* utility classes.
  describe('flat two-column grid layout (sale-detail-redesign)', () => {
    it('renders flat two-column grid with correct column order', () => {
      const wrapper = mountWithUApp(SaleDetailView, {
        global: {
          stubs: {
            UCard: { template: '<div><slot /></div>' },
            UButton: { template: '<button v-bind="$attrs"><slot /></button>' },
            UDropdownMenu: { template: '<div data-testid="dropdown"><slot /></div>' },
            SaleDetailItemsList: { template: '<div data-testid="items" />' },
            SaleDetailTotalsCard: { template: '<div data-testid="totals" />' },
            SaleDetailTimeline: { template: '<div data-testid="timeline" />' },
            SaleCommentInput: { template: '<div data-testid="comment-input" />' },
          },
        },
      })

      const grid = wrapper.get('[data-testid="sale-detail-layout-body"]')
      // .get() throws if missing; no .exists() needed.
      void grid.text()

      // Two direct child columns — DOM order: main first, side second. Below lg the
      // columns dissolve (`contents`) so each section takes its own mobile `order-N`
      // (Productos first, then Totales); from lg they are the two real columns.
      expect(grid.element.children).toHaveLength(2)

      const leftColEl = grid.element.children[0] as HTMLElement
      const rightColEl = grid.element.children[1] as HTMLElement

      expect(leftColEl.className).toContain('contents')
      expect(leftColEl.className).toContain('lg:block')
      expect(rightColEl.className).toContain('contents')
      expect(rightColEl.className).toContain('lg:block')

      // Left column owns items + DATOS (reflow cards) + HISTORIAL.
      expect(leftColEl.querySelector('[data-testid="items"]')).toBeTruthy()
      expect(leftColEl.querySelector('[data-testid="sidebar-data-reflow"]')).toBeTruthy()
      expect(leftColEl.querySelector('[data-testid="timeline"]')).toBeTruthy()
      expect(leftColEl.querySelector('[data-testid="comment-input"]')).toBeTruthy()

      // Right column owns TOTALES + PAGOS REGISTRADOS (totals stub).
      expect(rightColEl.querySelector('[data-testid="totals"]')).toBeTruthy()
    })

    // REQ-LAYOUT-001 S2: UTabs workbench is removed; the four body stubs
    // still coexist in the flat grid.
    it('removes the UTabs workbench while keeping all four body stubs', () => {
      const wrapper = mountWithUApp(SaleDetailView, {
        global: {
          stubs: {
            UCard: { template: '<div><slot /></div>' },
            UButton: { template: '<button v-bind="$attrs"><slot /></button>' },
            UDropdownMenu: { template: '<div data-testid="dropdown"><slot /></div>' },
            SaleDetailItemsList: { template: '<div data-testid="items" />' },
            SaleDetailTotalsCard: { template: '<div data-testid="totals" />' },
            SaleDetailTimeline: { template: '<div data-testid="timeline" />' },
            SaleCommentInput: { template: '<div data-testid="comment-input" />' },
          },
        },
      })

      // sale-detail-tabs testid is gone.
      expect(wrapper.find('[data-testid="sale-detail-tabs"]').exists()).toBe(false)

      // Four body stubs still coexist in the flat grid.
      expect(wrapper.find('[data-testid="items"]').exists()).toBe(true)
      expect(wrapper.find('[data-testid="totals"]').exists()).toBe(true)
      expect(wrapper.find('[data-testid="timeline"]').exists()).toBe(true)
      expect(wrapper.find('[data-testid="comment-input"]').exists()).toBe(true)
    })

    // REQ-LAYOUT-003 S1 / PCA-3: CONFIRMED sale renders the ⋮ actions menu
    // (RowActionsMenu): receipts, assign seller and the destructive cancel.
    it('labels the action dropdown trigger for CONFIRMED sale', async () => {
      const wrapper = mountWithDropdown({
        ...defaultSale,
        status: 'CONFIRMED' as TestSale['status'],
      })

      // The ⋮ trigger is icon-only and names the record it acts on.
      const trigger = wrapper.find('[aria-label="Más acciones de la venta"]')
      expect(trigger.exists()).toBe(true)
      expect(trigger.text()).toBe('')

      // The trigger is the dropdown menu trigger (aria-haspopup="menu").
      expect(trigger.attributes('aria-haspopup')).toBe('menu')

      // Clicking the trigger opens the dropdown.
      await trigger.trigger('click')
      expect(trigger.attributes('aria-expanded')).toBe('true')
    })

    // REQ-LAYOUT-003 S3 / PCA-3: DRAFT sale keeps the disabled + tooltip
    // affordance on the same icon-only trigger.
    it('keeps icon-only DRAFT trigger with tooltip and no visible label', () => {
      const wrapper = mountWithDropdown({ ...defaultSale, status: 'DRAFT' as TestSale['status'] })

      // The DRAFT branch sets triggerTooltipText to the DRAFT-only tooltip
      // message ("Solo disponible para ventas confirmadas"). The UTooltip's
      // text is rendered into a portal popover that may not appear in HTML
      // until hovered, so we verify the computed directly.
      expect(wrapper.vm.triggerTooltipText).toBe('Solo disponible para ventas confirmadas')

      // The DRAFT trigger is the same icon-only ⋮ button.
      const trigger = wrapper.find('[aria-label="Más acciones de la venta"]')
      expect(trigger.exists()).toBe(true)
      expect(trigger.text()).toBe('')
    })

    // REQ-LAYOUT-008: the sm:hidden mobile header total is removed. The
    // right-column totals card owns TOTAL at all sizes.
    it('renders no sm:hidden mobile header total', () => {
      const wrapper = mountWithUApp(SaleDetailView, {
        global: {
          stubs: {
            UCard: { template: '<div><slot /></div>' },
            UButton: { template: '<button v-bind="$attrs"><slot /></button>' },
            UDropdownMenu: { template: '<div><slot /></div>' },
            SaleDetailItemsList: { template: '<div data-testid="items" />' },
            SaleDetailTotalsCard: { template: '<div data-testid="totals-total-value" />' },
            SaleDetailTimeline: { template: '<div data-testid="timeline" />' },
            SaleCommentInput: { template: '<div data-testid="comment-input" />' },
          },
        },
      })

      // No element renders with the sm:hidden utility class.
      const smHidden = wrapper.findAll('.sm\\:hidden')
      expect(smHidden).toHaveLength(0)

      // The desktop header total (hidden sm:block) is allowed by the spec.
      // We just confirm no sm:hidden duplicate exists.
      const header = wrapper.find('[data-testid="sale-detail-header"]')
      expect(header.exists()).toBe(true)
    })
  })
})

// odd quotation-sale-conversion T3: «Desde cotización» opens the quotation detail.
describe('SaleDetailView — sale from a quotation (T3)', () => {
  beforeEach(() => {
    routerPush.mockReset()
  })

  it('«Ver cotización» in the sales data card opens /pos/cotizaciones/:id', async () => {
    mockSaleDetail.value = { ...defaultSale, quotationId: 'q-77' }
    const wrapper = mountWithUApp(SaleDetailView, {
      global: {
        stubs: {
          DebtPaymentModal: { template: '<div />' },
          AssignSellerSlideover: { template: '<div />' },
        },
      },
    })
    await wrapper.vm.$nextTick()

    await wrapper.get('[data-testid="open-quotation"]').trigger('click')
    expect(routerPush).toHaveBeenCalledWith('/pos/cotizaciones/q-77')
  })
})
