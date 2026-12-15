// ODD move-sale T2 (S7; doc 79 §8; board 02-b «Entrada»): «Mover a otra sucursal…» in the sale detail ⋮.
//
// Contract:
//   - Shown only with move:Sale here AND a membership in another branch; never for a draft.
//   - Single-branch users and users without move:Sale see EXACTLY the main menu and make no move
//     request (system.md «Single-branch users»).
//   - It sits before the separator; «Cancelar venta…» stays last and destructive.
//   - Nothing is asked to the server until the panel opens.
//
// Like the cancellation spec, the menu is driven through `actionItems` (UDropdownMenu renders in a
// portal only after a click).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { computed, nextTick, ref } from 'vue'
import { mountWithUApp } from '@/test/mountWithUApp'
import SaleDetailView from '../SaleDetailView.vue'
import { saleApi } from '../../api/sale.api'

const saleMoveApiMock = vi.hoisted(() => ({ eligibility: vi.fn(), preview: vi.fn() }))
vi.mock('../../api/saleMove.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/saleMove.api')>()
  return { ...actual, saleMoveApi: saleMoveApiMock }
})

vi.mock('../../api/sale.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/sale.api')>()
  return {
    ...actual,
    saleApi: {
      ...actual.saleApi,
      getById: vi.fn(),
      getPdfBlob: vi.fn(),
      cancelSale: vi.fn(),
    },
  }
})

vi.mock('@/features/POS/products/api/product.api', () => ({
  productApi: {
    getGlobalPriceLists: vi.fn().mockResolvedValue([]),
  },
}))

const addToast = vi.fn()
vi.mock('@nuxt/ui/composables/useToast', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@nuxt/ui/composables/useToast')>()
  return {
    ...actual,
    useToast: () => ({
      add: addToast,
      update: vi.fn(),
      remove: vi.fn(),
      clear: vi.fn(),
      toasts: { value: [] },
    }),
  }
})

const routeState = vi.hoisted(() => ({ query: {} as Record<string, string> }))
const routerReplace = vi.hoisted(() => vi.fn())
vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { id: 'sale-1' }, get query() { return routeState.query } }),
  useRouter: () => ({ push: vi.fn(), replace: routerReplace }),
}))

const mockSaleDetail = vi.hoisted(() => ({ value: null as unknown }))

const refetchSale = vi.hoisted(() => vi.fn())
vi.mock('../../composables/useSaleDetail', () => ({
  useSaleDetail: () => ({
    sale: computed(() => mockSaleDetail.value),
    isLoading: computed(() => false),
    isError: computed(() => false),
    refetch: refetchSale,
  }),
}))

vi.mock('../../composables/useDebtPayment', () => ({
  useDebtPayment: () => ({
    submit: vi.fn(),
    submitSafe: vi.fn(),
    isSubmitting: computed(() => false),
    externalError: computed(() => null),
    externalErrorCode: computed(() => null),
    shouldClose: computed(() => false),
    resetError: vi.fn(),
  }),
}))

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

const commentError = ref<{ code: string } | null>(null)
vi.mock('../../composables/useSaleComments', () => ({
  useSaleComments: () => ({
    addComment: vi.fn().mockResolvedValue(undefined),
    updateComment: vi.fn().mockResolvedValue(undefined),
    deleteComment: vi.fn().mockResolvedValue(undefined),
    isPending: computed(() => false),
    lastError: computed(() => commentError.value),
  }),
}))

vi.mock('../../composables/useUpdatePaymentReference', () => ({
  useUpdatePaymentReference: () => ({
    updateReference: vi.fn(),
    isPending: computed(() => false),
    lastError: computed(() => null),
  }),
}))

vi.mock('../../components/AssignSellerSlideover.vue', () => ({
  default: { template: '<div />', props: ['open', 'saleId'], emits: ['update:open'] },
}))

vi.mock('../../components/PaymentsListSection.vue', () => ({
  default: {
    template: '<div data-testid="payments-list-section" />',
    props: ['payments', 'loading'],
    emits: ['submit'],
  },
}))

const cancelSaleMock = vi.fn()
const cancelPendingRef = ref(false)
// T7: the view passes `onShipmentActive` so a 409 SHIPMENT_ACTIVE can point at «Cancelar guía».
const cancellationOptions = vi.hoisted(() => ({ value: null as { onShipmentActive?: (shipmentId: string | null) => void } | null }))
// hold-expire-now T2: the detail also mounts «Vencer apartado ahora» (its own spec covers it).
vi.mock('../../composables/useSaleHoldExpire', () => ({
  useSaleHoldExpire: () => ({ expireHold: vi.fn(), resetAttempt: vi.fn(), isPending: computed(() => false) }),
}))
vi.mock('../../composables/useSaleCancellation', () => ({
  useSaleCancellation: (_id: unknown, options?: { onShipmentActive?: (shipmentId: string | null) => void }) => {
    cancellationOptions.value = options ?? null
    return {
      cancelSale: cancelSaleMock,
      isPending: computed(() => cancelPendingRef.value),
    }
  },
}))
const revealCancelLabel = vi.hoisted(() => vi.fn(() => true))
vi.mock('@/features/shipping/orders/components/SaleOrderBlock.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      name: 'SaleOrderBlock',
      props: ['sale', 'portalClass'],
      setup(_props, { expose }) {
        expose({ revealCancelLabel })
        return () => h('div', { 'data-testid': 'sale-order-block-stub' })
      },
    }),
  }
})

const userCanMock = vi.hoisted(() => vi.fn<(action: string, subject: string) => boolean>(() => true))
const memberships = vi.hoisted(() => ({ value: [] as Array<{ id: string; name: string; slug: string }> }))
const authState = vi.hoisted(() => ({ tenant: 'centro' }))
const switchTenant = vi.hoisted(() => vi.fn(async (tenantId: string) => {
  authState.tenant = tenantId
}))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    userCan: userCanMock,
    get memberships() {
      return memberships.value
    },
    get currentTenantId() {
      return authState.tenant
    },
    switchTenant,
    user: { id: 'u-1', name: 'Laura' },
  }),
}))

const CENTRO = { id: 'centro', name: 'Sucursal Centro', slug: 'centro' }
const NORTE = { id: 'norte', name: 'Sucursal Norte', slug: 'norte' }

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

interface TestActionItem {
  key: string
  label: string
  disabled?: boolean
  destructive?: boolean
  onSelect?: () => void
}

const movePanelStub = {
  name: 'SaleMovePanel',
  props: ['open', 'saleId', 'folio', 'totalCents', 'confirmedAt', 'portalClass'],
  emits: ['update:open', 'moved'],
  template: '<div data-testid="sale-move-panel-stub" :data-open="open ? \'true\' : \'false\'" :data-sale-id="saleId" />',
}

function mountView(status: 'CONFIRMED' | 'DRAFT' | 'CANCELED' | 'MOVED' = 'CONFIRMED', stubPanel = true, extra: Record<string, unknown> = {}) {
  mockSaleDetail.value = { ...defaultSale, status, ...extra }
  return mountWithUApp(SaleDetailView, {
    global: {
      stubs: {
        ...(stubPanel ? { SaleMovePanel: movePanelStub } : {}),
        SaleCancelDialog: { template: '<div />' },
        DebtPaymentModal: { template: '<div />' },
        AssignSellerSlideover: { template: '<div />' },
        SaleDetailItemsList: { template: '<div />' },
        SaleDetailTotalsCard: { template: '<div />' },
        SaleDetailTimeline: { template: '<div />' },
        SaleCommentInput: { template: '<div />' },
      },
    },
  })
}

type ViewWrapper = ReturnType<typeof mountView>
const actionItems = (wrapper: ViewWrapper) => (wrapper.vm as unknown as { actionItems: TestActionItem[] }).actionItems
const labels = (wrapper: ViewWrapper) => actionItems(wrapper).map((item) => item.label)

// The ⋮ of a CONFIRMED sale on main, for a user with every other permission.
const MAIN_MENU = ['Recibo A4', 'Recibo ticket', 'Asignar vendedor', 'Cancelar venta…']

describe('SaleDetailView «Mover a otra sucursal…» (ODD move-sale T2)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    userCanMock.mockImplementation(() => true)
    memberships.value = [CENTRO, NORTE]
  })

  it('shows the entry with move:Sale and another membership, before the destructive cancel', () => {
    const wrapper = mountView()
    expect(labels(wrapper)).toEqual(['Recibo A4', 'Recibo ticket', 'Asignar vendedor', 'Mover a otra sucursal…', 'Cancelar venta…'])
    const move = actionItems(wrapper).find((item) => item.label === 'Mover a otra sucursal…')
    expect(move).toMatchObject({ key: 'move-sale', disabled: false })
    expect(move?.destructive).toBeFalsy()
    expect(userCanMock).toHaveBeenCalledWith('move', 'Sale')
  })

  it('opens the panel only on select; nothing is asked before', async () => {
    const wrapper = mountView()
    expect(wrapper.find('[data-testid="sale-move-panel-stub"]').exists()).toBe(false)
    actionItems(wrapper).find((item) => item.key === 'move-sale')?.onSelect?.()
    await nextTick()
    const panel = wrapper.find('[data-testid="sale-move-panel-stub"]')
    expect(panel.attributes('data-open')).toBe('true')
    expect(panel.attributes('data-sale-id')).toBe('sale-1')
    expect(saleMoveApiMock.eligibility).not.toHaveBeenCalled()
  })

  it('a cancelled sale also offers it (the panel explains why it cannot move)', () => {
    const wrapper = mountView('CANCELED')
    expect(labels(wrapper)).toEqual(['Mover a otra sucursal…'])
  })

  it('a draft never offers it', () => {
    const wrapper = mountView('DRAFT')
    expect(labels(wrapper)).not.toContain('Mover a otra sucursal…')
  })

  it('single-branch user with move:Sale: exactly the main menu and no move request', async () => {
    memberships.value = [CENTRO]
    const wrapper = mountView('CONFIRMED', false)
    await nextTick()
    expect(labels(wrapper)).toEqual(MAIN_MENU)
    expect(wrapper.find('[data-testid="sale-move-panel"]').exists()).toBe(false)
    expect(saleMoveApiMock.eligibility).not.toHaveBeenCalled()
    expect(saleMoveApiMock.preview).not.toHaveBeenCalled()
  })

  it('multi-branch user without move:Sale: exactly the main menu and no move request', async () => {
    userCanMock.mockImplementation((action: string, subject: string) => !(action === 'move' && subject === 'Sale'))
    const wrapper = mountView('CONFIRMED', false)
    await nextTick()
    expect(labels(wrapper)).toEqual(MAIN_MENU)
    expect(saleMoveApiMock.eligibility).not.toHaveBeenCalled()
  })

  it('memberships not loaded (undefined) reads as single-branch', () => {
    memberships.value = undefined as unknown as []
    const wrapper = mountView()
    expect(labels(wrapper)).toEqual(MAIN_MENU)
  })

  it('the rest of the sale detail renders as before', () => {
    memberships.value = [CENTRO]
    const wrapper = mountView()
    expect(wrapper.find('[data-testid="header-folio"]').text()).toBe('Venta A-202605-000012')
    expect(wrapper.find('[data-testid="sale-detail-header"]').exists()).toBe(true)
  })
})

// ── ODD move-sale T3 (doc 79 §7, §11; board 06) ─────────────────────────────────────────────────

const MOVED_TO = {
  tenantId: 'norte',
  branchName: 'Sucursal Norte',
  saleId: 'sale-n',
  folio: 'A-202612-000031',
  by: { userId: 'u-1', name: 'Laura Méndez' },
  at: '2026-12-14T16:16:00.000Z',
  reason: 'Se registró en Centro por error',
}

describe('SaleDetailView — a MOVED origin is read-only (T3)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    userCanMock.mockImplementation(() => true)
    memberships.value = [CENTRO, NORTE]
    authState.tenant = 'centro'
    routeState.query = {}
    commentError.value = null
    sessionStorage.clear()
  })

  it('no mutating action: the ⋮ keeps only the receipts (no assign, move or cancel), no «Registrar pago»', () => {
    const wrapper = mountView('MOVED', true, { movedTo: MOVED_TO })
    expect(labels(wrapper)).toEqual(['Recibo A4', 'Recibo ticket'])
    expect(actionItems(wrapper).every((item) => !item.disabled)).toBe(true)
    expect(wrapper.find('[data-testid="register-payment-header"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="seller-locked"]').text()).toBe('La venta se movió a otra sucursal.')
    expect(wrapper.find('[data-testid="assign-seller"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="sale-moved-comments-locked"]').text()).toContain('Esta venta se movió: ya no admite comentarios.')
  })

  it('header badge and banner say where it went, who, when, why; «Ver en Norte» switches branch explicitly', async () => {
    const wrapper = mountView('MOVED', true, { movedTo: MOVED_TO })
    expect(wrapper.find('[data-testid="badge-moved"]').text()).toContain('Movida a Norte')
    const banner = wrapper.find('[data-testid="sale-move-trail"]')
    expect(banner.text()).toContain('Esta venta se movió a Sucursal Norte')
    expect(banner.text()).toContain('Ahora es A-202612-000031 en Norte.')
    expect(banner.text()).toContain('Motivo: «Se registró en Centro por error».')
    await banner.find('[data-testid="sale-move-trail-open"]').trigger('click')
    await nextTick()
    await nextTick()
    expect(switchTenant).toHaveBeenCalledWith('norte')
    expect(routerReplace).toHaveBeenCalledWith({ name: 'pos-sale-detail', params: { id: 'sale-n' }, query: { desde: 'centro', desdeVenta: 'sale-1' } })
  })

  it('no readable sale there (saleId null) or not a member: no «Ver en …»', () => {
    const hidden = mountView('MOVED', true, { movedTo: { ...MOVED_TO, saleId: null } })
    expect(hidden.find('[data-testid="sale-move-trail-open"]').exists()).toBe(false)
    memberships.value = [CENTRO]
    const notMember = mountView('MOVED', true, { movedTo: MOVED_TO })
    expect(notMember.find('[data-testid="sale-move-trail-open"]').exists()).toBe(false)
  })

  it('phase 2 backend (status MOVED without movedTo): still read-only, says it plainly', () => {
    const wrapper = mountView('MOVED')
    expect(wrapper.find('[data-testid="badge-moved"]').text()).toContain('Movida a otra sucursal')
    expect(wrapper.find('[data-testid="sale-move-trail"]').text()).toContain('Esta venta se movió a otra sucursal')
    expect(wrapper.find('[data-testid="sale-move-trail-open"]').exists()).toBe(false)
  })

  it('history: the move is an entry with who and why', () => {
    const wrapper = mountView('MOVED', true, { movedTo: MOVED_TO })
    const history = wrapper.findComponent({ name: 'SaleDetailHistoryCard' })
    expect(history.props('approvals')).toEqual([
      expect.objectContaining({ kind: 'move', label: 'Movió la venta a Sucursal Norte · ahora A-202612-000031', actor: 'Laura Méndez' }),
    ])
    expect(history.props('canCreateComments')).toBe(false)
    expect(history.props('onUpdateComment')).toBeUndefined()
  })

  // T4 B4: the server prints a moved sale now; a refusal is said in words, never «todavía no está disponible».
  it('a receipt that fails for a moved sale is said in words (never «intenta nuevamente»)', async () => {
    vi.mocked(saleApi.getPdfBlob).mockRejectedValueOnce({ response: { status: 400, data: new Blob(['{}']) } })
    const wrapper = mountView('MOVED')
    actionItems(wrapper).find((item) => item.key === 'receipt-ticket')?.onSelect?.()
    await new Promise((resolve) => setTimeout(resolve, 0))
    await nextTick()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({
      description: 'No se pudo generar el recibo de esta venta movida. Intenta de nuevo en un momento.',
    }))
  })

  it('422 SALE_MOVED from a comment is said in words and the sale is re-read', async () => {
    mountView()
    commentError.value = { code: 'SALE_MOVED' }
    await nextTick()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Esta venta se movió a otra sucursal' }))
    expect(refetchSale).toHaveBeenCalled()
  })
})

describe('SaleDetailView — after moving (T3 result)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    userCanMock.mockImplementation(() => true)
    memberships.value = [CENTRO, NORTE]
    authState.tenant = 'centro'
    routeState.query = {}
    sessionStorage.clear()
  })

  it('names the new folio, warns in words, re-reads the sale and offers «Ver venta en Norte»', async () => {
    const wrapper = mountView()
    actionItems(wrapper).find((item) => item.key === 'move-sale')?.onSelect?.()
    await nextTick()
    wrapper.findComponent({ name: 'SaleMovePanel' }).vm.$emit('moved', {
      targetTenantId: 'norte', targetName: 'Sucursal Norte', targetSaleId: 'sale-n', targetFolio: 'A-202612-000031', warnings: ['NEGATIVE_STOCK'], confirmedByRead: false,
    })
    await nextTick()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Venta movida a Sucursal Norte', description: 'Ahora es A-202612-000031 en Norte.', color: 'success' }))
    expect(refetchSale).toHaveBeenCalled()
    // The page re-reads the sale (now MOVED); also after a reload of this tab, the banner keeps the
    // result and its warnings (sessionStorage).

    const reloaded = mountView('MOVED')
    const banner = reloaded.find('[data-testid="sale-move-trail"]')
    expect(banner.text()).toContain('Esta venta se movió a Sucursal Norte')
    expect(banner.text()).toContain('Ahora es A-202612-000031 en Norte.')
    expect(banner.text()).toContain('Aviso: un producto quedó con stock negativo en Norte')
    expect(banner.find('[data-testid="sale-move-trail-open"]').text()).toContain('Ver venta en Norte')
  })
})

describe('SaleDetailView — moved, confirmed through the sale after a lost answer', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    memberships.value = [CENTRO, NORTE]
    authState.tenant = 'centro'
    routeState.query = {}
    sessionStorage.clear()
  })

  it('without the new folio yet, the banner says where to find it and offers no link', async () => {
    const wrapper = mountView()
    actionItems(wrapper).find((item) => item.key === 'move-sale')?.onSelect?.()
    await nextTick()
    wrapper.findComponent({ name: 'SaleMovePanel' }).vm.$emit('moved', {
      targetTenantId: 'norte', targetName: 'Sucursal Norte', targetSaleId: null, targetFolio: null, warnings: [], confirmedByRead: true,
    })
    await nextTick()
    const reloaded = mountView('MOVED')
    const banner = reloaded.find('[data-testid="sale-move-trail"]')
    expect(banner.text()).toContain('Esta venta se movió a Sucursal Norte')
    expect(banner.text()).toContain('Ya quedó en Norte con un folio nuevo; búscala en sus ventas.')
    expect(banner.find('[data-testid="sale-move-trail-open"]').exists()).toBe(false)
  })
})

describe('SaleDetailView — the sale that arrived (movedFrom) and the branch jump', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    userCanMock.mockImplementation(() => true)
    memberships.value = [CENTRO, NORTE]
    authState.tenant = 'norte'
    routeState.query = {}
  })

  it('«Movida desde Sucursal Centro» with the old folio; every action of a confirmed sale stays', () => {
    const wrapper = mountView('CONFIRMED', true, {
      movedFrom: { ...MOVED_TO, tenantId: 'centro', branchName: 'Sucursal Centro', saleId: 'sale-0', folio: 'A-202612-000157' },
    })
    const banner = wrapper.find('[data-testid="sale-move-trail"]')
    expect(banner.text()).toContain('Movida desde Sucursal Centro')
    expect(banner.text()).toContain('Viene de Sucursal Centro, donde era A-202612-000157.')
    expect(banner.find('[data-testid="sale-move-trail-open"]').text()).toContain('Ver en Centro')
    expect(labels(wrapper)).toEqual(['Recibo A4', 'Recibo ticket', 'Asignar vendedor', 'Mover a otra sucursal…', 'Cancelar venta…'])
  })

  it('after «Ver en …» the page says «Ahora estás en Sucursal Norte» and offers «Volver a Sucursal Centro»', async () => {
    routeState.query = { desde: 'centro', desdeVenta: 'sale-0' }
    const wrapper = mountView()
    const notice = wrapper.find('[data-testid="sale-branch-jump-notice"]')
    expect(notice.text()).toContain('Ahora estás en Sucursal Norte')
    await notice.find('button').trigger('click')
    await nextTick()
    await nextTick()
    expect(switchTenant).toHaveBeenCalledWith('centro')
    expect(routerReplace).toHaveBeenCalledWith({ name: 'pos-sale-detail', params: { id: 'sale-0' }, query: {} })
  })

  it('a confirmed sale without a move shows no trail (regression)', () => {
    authState.tenant = 'centro'
    const wrapper = mountView()
    expect(wrapper.find('[data-testid="sale-move-trail"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="sale-branch-jump-notice"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="badge-moved"]').exists()).toBe(false)
  })
})

// ODD move-sale T4 Part B items 3 and 4 (doc 79 §7.2): the trail comes from the server (`movedTo` / `movedFrom`
// banners, `timeline` events) and a MOVED origin prints its receipt (the server marks it).
describe('SaleDetailView — trail from the server and receipts (T4)', () => {
  const MOVED_OUT_EVENT = {
    type: 'SALE_MOVED_OUT',
    at: MOVED_TO.at,
    by: { userId: 'u-1', name: 'Laura Méndez' },
    reason: MOVED_TO.reason,
    to: { tenantId: 'norte', branchName: 'Sucursal Norte', folio: MOVED_TO.folio, saleId: 'sale-n' },
  }
  const MOVED_FROM = { ...MOVED_TO, tenantId: 'centro', branchName: 'Sucursal Centro', saleId: 'sale-c', folio: 'A-202612-000159', at: '2026-12-14T15:00:00.000Z' }

  beforeEach(() => {
    vi.clearAllMocks()
    userCanMock.mockImplementation(() => true)
    memberships.value = [CENTRO, NORTE]
    authState.tenant = 'centro'
    routeState.query = {}
    sessionStorage.clear()
  })

  it('the server timeline carries the move: no second, synthesized entry', () => {
    const wrapper = mountView('MOVED', true, { movedTo: MOVED_TO, timeline: [MOVED_OUT_EVENT] })
    const history = wrapper.findComponent({ name: 'SaleDetailHistoryCard' })
    expect(history.props('approvals')).toEqual([])
    expect(history.props('timeline')).toEqual([MOVED_OUT_EVENT])
  })

  it('a chain middle (arrived moved, moved again) shows where it went AND where it came from', () => {
    const wrapper = mountView('MOVED', true, { movedTo: MOVED_TO, movedFrom: MOVED_FROM })
    const trails = wrapper.findAll('[data-testid="sale-move-trail"]').map((trail) => trail.text())
    expect(trails).toHaveLength(2)
    expect(trails[0]).toContain('Esta venta se movió a Sucursal Norte')
    expect(trails[1]).toContain('Movida desde Sucursal Centro')
    expect(trails[1]).toContain('A-202612-000159')
    // Two buttons to the same branch name their own folio.
    expect(wrapper.findAll('[data-testid="sale-move-trail-open"]').map((button) => button.text())).toEqual([
      'Ver A-202612-000031 en Norte',
      'Ver A-202612-000159 en Centro',
    ])
  })

  it('saleId null (no read:Sale there) → names the branch and folio, no «Ver en …»', () => {
    const wrapper = mountView('MOVED', true, { movedTo: { ...MOVED_TO, saleId: null } })
    expect(wrapper.get('[data-testid="sale-move-trail"]').text()).toContain('Ahora es A-202612-000031 en Norte.')
    expect(wrapper.find('[data-testid="sale-move-trail-open"]').exists()).toBe(false)
  })

  it('B4: a MOVED receipt that prints opens it, with no «can’t print» message', async () => {
    vi.mocked(saleApi.getPdfBlob).mockResolvedValueOnce(new Blob(['%PDF'], { type: 'application/pdf' }))
    URL.createObjectURL = vi.fn(() => 'blob:ticket')
    URL.revokeObjectURL = vi.fn()
    const open = vi.spyOn(window, 'open').mockReturnValue({} as Window)
    const wrapper = mountView('MOVED', true, { movedTo: MOVED_TO })
    const ticket = actionItems(wrapper).find((item) => item.key === 'receipt-ticket')!
    expect(ticket.disabled).toBe(false)
    ticket.onSelect?.()
    await new Promise((resolve) => setTimeout(resolve, 0))
    await nextTick()
    expect(open).toHaveBeenCalled()
    expect(addToast).not.toHaveBeenCalledWith(expect.objectContaining({ color: 'error' }))
    open.mockRestore()
  })

  it('B4: a MOVED receipt that fails keeps the error in words (never «todavía no está disponible»)', async () => {
    vi.mocked(saleApi.getPdfBlob).mockRejectedValueOnce({ response: { status: 400, data: new Blob(['{}']) } })
    const wrapper = mountView('MOVED', true, { movedTo: MOVED_TO })
    actionItems(wrapper).find((item) => item.key === 'receipt-ticket')?.onSelect?.()
    await new Promise((resolve) => setTimeout(resolve, 0))
    await nextTick()
    const call = addToast.mock.calls.find(([toast]) => toast.color === 'error')?.[0]
    expect(call).toBeDefined()
    expect(call.description).not.toContain('todavía no está disponible')
    expect(call.description).toBe('No se pudo generar el recibo de esta venta movida. Intenta de nuevo en un momento.')
  })
})
