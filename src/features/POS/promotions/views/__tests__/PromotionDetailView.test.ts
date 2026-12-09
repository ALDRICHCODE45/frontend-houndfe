import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { VueQueryPlugin, QueryClient } from '@tanstack/vue-query'
import PromotionDetailView from '../PromotionDetailView.vue'
import { promotionApi } from '../../api/promotion.api'
import type { PromotionType } from '../../interfaces/promotion.types'

// ── Mocks ──────────────────────────────────────────────────────────────────────

const mockPush = vi.fn()
const mockToastAdd = vi.fn()

const mockRoute = vi.fn<() => { params: Record<string, string>; query: Record<string, string> }>(
  () => ({ params: { type: 'PRODUCT_DISCOUNT' }, query: {} }),
)

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: mockPush }),
  useRoute: () => mockRoute(),
}))

const userCanMock = vi.fn<(action: string, subject: string) => boolean>(() => true)

vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    currentTenantId: '',
    userCan: (action: string, subject: string) => userCanMock(action, subject),
  }),
}))

vi.mock('../../api/promotion.api', () => ({
  promotionApi: {
    getById: vi.fn().mockResolvedValue(null),
    create: vi.fn().mockResolvedValue({ id: 'new-id' }),
    update: vi.fn().mockResolvedValue({ id: 'existing-id' }),
  },
}))

// ── Stubs ─────────────────────────────────────────────────────────────────────

const STUBS = {
  PromotionForm: {
    props: ['type', 'mode', 'initialData', 'loading', 'formId', 'apiErrors', 'readonly'],
    emits: ['submit', 'cancel', 'errorsCleared'],
    template: `<div data-testid="promotion-form" :data-readonly="readonly ? 'true' : 'false'" :data-mode="mode" :data-type="type" :data-api-errors="JSON.stringify(apiErrors)"><button data-testid="form-submit-btn" @click="$emit('submit', { title: 'Test Promotion', type: 'PRODUCT_DISCOUNT', method: 'AUTOMATIC', discountType: 'PERCENTAGE', discountValue: '10', appliesTo: 'PRODUCTS', targetItems: [], hasMinPurchase: false, minPurchaseAmountCents: '', buyQuantity: '', getQuantity: '', getDiscountPercent: '', buyTargetType: '', buyTargetItems: [], getTargetType: '', getTargetItems: [], hasVigencia: false, startDate: '', endDate: '', customerScope: 'ALL', customerIds: [], hasPriceLists: false, priceListIds: [], hasDaysOfWeek: false, daysOfWeek: [] })" /><button data-testid="form-cancel-btn" @click="$emit('cancel')" /><button data-testid="form-change-btn" @click="$emit('errorsCleared')" /></div>`,
  },
  UButton: {
    props: ['label', 'color', 'variant', 'icon', 'loading', 'disabled', 'type', 'form'],
    emits: ['click'],
    template:
      '<button :data-testid="label || $attrs[\'data-testid\'] || \'btn\'" :disabled="disabled" @click="$emit(\'click\')"><slot>{{ label }}</slot></button>',
  },
  UBadge: {
    props: ['color', 'variant'],
    template: '<span data-testid="badge"><slot /></span>',
  },
  UIcon: { template: '<span />' },
  UCard: {
    inheritAttrs: false,
    template: '<div v-bind="$attrs"><slot name="header" /><slot /></div>',
  },
  USkeleton: {
    props: ['class'],
    template: '<div data-testid="skeleton" />',
  },
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, enabled: false }, mutations: { retry: false } },
  })
}

function mountCreate(type: PromotionType = 'PRODUCT_DISCOUNT') {
  mockRoute.mockReturnValue({ params: { type }, query: {} })
  return mount(PromotionDetailView, {
    global: {
      plugins: [[VueQueryPlugin, { queryClient: makeQueryClient() }]],
      stubs: STUBS,
      mocks: {
        useToast: () => ({ add: mockToastAdd }),
      },
    },
  })
}

function mountEdit(id: string = 'promo-123') {
  mockRoute.mockReturnValue({ params: { id }, query: {} })
  const queryClient = makeQueryClient()
  // Pre-seed query data to skip loading state
  queryClient.setQueryData(['promotions', '', 'detail', id], {
    id,
    title: 'Test Promotion',
    type: 'PRODUCT_DISCOUNT',
    method: 'AUTOMATIC',
    status: 'ACTIVE',
    startDate: null,
    endDate: null,
    customerScope: 'ALL',
    discountType: 'PERCENTAGE',
    discountValue: 10,
    minPurchaseAmountCents: null,
    appliesTo: 'PRODUCTS',
    buyQuantity: null,
    getQuantity: null,
    getDiscountPercent: null,
    buyTargetType: null,
    getTargetType: null,
    targetItems: [],
    customers: [],
    priceLists: [],
    daysOfWeek: [],
    maxProductUnits: null,
    consumedProductUnits: 0,
    remainingProductUnits: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  })
  return mount(PromotionDetailView, {
    global: {
      plugins: [[VueQueryPlugin, { queryClient }]],
      stubs: STUBS,
      mocks: {
        useToast: () => ({ add: mockToastAdd }),
      },
    },
  })
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('PromotionDetailView — Create Mode', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('mounts without error in create mode', () => {
    expect(mountCreate().exists()).toBe(true)
  })

  it('renders PromotionForm in create mode', () => {
    const wrapper = mountCreate('PRODUCT_DISCOUNT')
    expect(wrapper.find('[data-testid="promotion-form"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="promotion-form"]').attributes('data-mode')).toBe('create')
  })

  it('passes type from route param to PromotionForm', () => {
    const wrapper = mountCreate('ORDER_DISCOUNT')
    expect(wrapper.find('[data-testid="promotion-form"]').attributes('data-type')).toBe(
      'ORDER_DISCOUNT',
    )
  })

  it('passes BUY_X_GET_Y type to PromotionForm', () => {
    const wrapper = mountCreate('BUY_X_GET_Y')
    expect(wrapper.find('[data-testid="promotion-form"]').attributes('data-type')).toBe(
      'BUY_X_GET_Y',
    )
  })

  it('passes ADVANCED type to PromotionForm', () => {
    const wrapper = mountCreate('ADVANCED')
    expect(wrapper.find('[data-testid="promotion-form"]').attributes('data-type')).toBe('ADVANCED')
  })

  it('shows "Nueva promoción" in header for create mode', () => {
    const wrapper = mountCreate()
    expect(wrapper.text()).toContain('Nueva promoción')
  })

  it('cancel navigates back to promotions list', async () => {
    const wrapper = mountCreate()
    await wrapper.find('[data-testid="form-cancel-btn"]').trigger('click')
    await wrapper.vm.$nextTick()
    expect(mockPush).toHaveBeenCalledWith('/pos/promociones')
  })
})

describe('PromotionDetailView — Edit Mode', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('mounts without error in edit mode', () => {
    expect(mountEdit().exists()).toBe(true)
  })

  it('renders PromotionForm in edit mode', () => {
    const wrapper = mountEdit()
    expect(wrapper.find('[data-testid="promotion-form"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="promotion-form"]').attributes('data-mode')).toBe('edit')
  })

  it('shows "Editar promoción" in header for edit mode', () => {
    const wrapper = mountEdit()
    expect(wrapper.text()).toContain('Editar promoción')
  })

  it('cancel navigates back to promotions list in edit mode', async () => {
    const wrapper = mountEdit()
    await wrapper.find('[data-testid="form-cancel-btn"]').trigger('click')
    await wrapper.vm.$nextTick()
    expect(mockPush).toHaveBeenCalledWith('/pos/promociones')
  })
})

describe('PromotionDetailView — Invalid Type Guard (CRITICAL 4)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('shows a not-found state instead of redirecting with a toast when the type is invalid', async () => {
    mockRoute.mockReturnValue({ params: { type: 'INVALID_TYPE' }, query: {} })
    const wrapper = mount(PromotionDetailView, {
      global: {
        plugins: [[VueQueryPlugin, { queryClient: makeQueryClient() }]],
        stubs: { ...STUBS, EmptyState: false },
        mocks: {
          useToast: () => ({ add: mockToastAdd }),
        },
      },
    })
    await flushPromises()
    expect(mockPush).not.toHaveBeenCalled()
    expect(mockToastAdd).not.toHaveBeenCalled()
    const empty = wrapper.get('[data-testid="detail-not-found"] .hf-empty-state')
    expect(empty.attributes('data-kind')).toBe('empty')
    expect(empty.get('.hf-empty-state__title').text()).toBe('No encontramos ese tipo de promoción')
    expect(wrapper.find('[data-testid="promotion-form"]').exists()).toBe(false)
    await wrapper.get('[data-testid="detail-not-found-back"]').trigger('click')
    expect(mockPush).toHaveBeenCalledWith('/pos/promociones')
  })

  it('does NOT redirect when type param is PRODUCT_DISCOUNT', async () => {
    mockRoute.mockReturnValue({ params: { type: 'PRODUCT_DISCOUNT' }, query: {} })
    mount(PromotionDetailView, {
      global: {
        plugins: [[VueQueryPlugin, { queryClient: makeQueryClient() }]],
        stubs: STUBS,
        mocks: {
          useToast: () => ({ add: mockToastAdd }),
        },
      },
    })
    await new Promise((r) => setTimeout(r, 0))
    expect(mockPush).not.toHaveBeenCalledWith('/pos/promociones')
  })

  it('does NOT redirect when type param is BUY_X_GET_Y', async () => {
    mockRoute.mockReturnValue({ params: { type: 'BUY_X_GET_Y' }, query: {} })
    mount(PromotionDetailView, {
      global: {
        plugins: [[VueQueryPlugin, { queryClient: makeQueryClient() }]],
        stubs: STUBS,
        mocks: {
          useToast: () => ({ add: mockToastAdd }),
        },
      },
    })
    await new Promise((r) => setTimeout(r, 0))
    expect(mockPush).not.toHaveBeenCalledWith('/pos/promociones')
  })
})

describe('PromotionDetailView — Create success (S37)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(promotionApi.create).mockResolvedValue({ id: 'new-promo-id' } as never)
  })

  it('S37: on create success, calls promotionApi.create with form state payload', async () => {
    const wrapper = mountCreate('PRODUCT_DISCOUNT')
    await wrapper.find('[data-testid="form-submit-btn"]').trigger('click')
    await flushPromises()
    expect(promotionApi.create).toHaveBeenCalledOnce()
  })

  it('S37: on create success, navigates to /pos/promociones', async () => {
    const wrapper = mountCreate('PRODUCT_DISCOUNT')
    await wrapper.find('[data-testid="form-submit-btn"]').trigger('click')
    await flushPromises()
    expect(mockPush).toHaveBeenCalledWith('/pos/promociones')
  })

  it('S37: create with ORDER_DISCOUNT type calls promotionApi.create', async () => {
    const wrapper = mountCreate('ORDER_DISCOUNT')
    await wrapper.find('[data-testid="form-submit-btn"]').trigger('click')
    await flushPromises()
    expect(promotionApi.create).toHaveBeenCalledOnce()
  })
})

describe('PromotionDetailView — Edit success (S41)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(promotionApi.update).mockResolvedValue({ id: 'promo-123' } as never)
  })

  it('S41: on edit success, calls promotionApi.update with promotion id', async () => {
    const wrapper = mountEdit('promo-123')
    await wrapper.find('[data-testid="form-submit-btn"]').trigger('click')
    await flushPromises()
    expect(promotionApi.update).toHaveBeenCalledWith('promo-123', expect.any(Object))
  })

  it('S41: on edit success, navigates to /pos/promociones', async () => {
    const wrapper = mountEdit('promo-123')
    await wrapper.find('[data-testid="form-submit-btn"]').trigger('click')
    await flushPromises()
    expect(mockPush).toHaveBeenCalledWith('/pos/promociones')
  })
})

describe('PromotionDetailView — S38: Create 400 validation stays on page', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('S38: on create 400 error, does NOT navigate away (stays on form)', async () => {
    const axiosErr = {
      response: { data: { error: 'INVALID_DATE_RANGE', message: 'date range invalid' } },
      isAxiosError: true,
    }
    vi.mocked(promotionApi.create).mockRejectedValueOnce(axiosErr)

    const wrapper = mountCreate()
    await wrapper.find('[data-testid="form-submit-btn"]').trigger('click')
    await flushPromises()
    await flushPromises()
    await wrapper.vm.$nextTick()

    // Router push should NOT have been called with the list route
    expect(mockPush).not.toHaveBeenCalledWith('/pos/promociones')
  })

  it('S38: on create 400 error, apiErrors are set (field errors shown inline)', async () => {
    const axiosErr = {
      response: { data: { error: 'INVALID_DATE_RANGE', message: 'date range invalid' } },
      isAxiosError: true,
    }
    vi.mocked(promotionApi.create).mockRejectedValueOnce(axiosErr)

    const wrapper = mountCreate()
    await wrapper.find('[data-testid="form-submit-btn"]').trigger('click')
    await flushPromises()
    await flushPromises()
    await wrapper.vm.$nextTick()

    const form = wrapper.find('[data-testid="promotion-form"]')
    const errors = JSON.parse(form.attributes('data-api-errors') ?? '[]')
    expect(errors.length).toBeGreaterThan(0)
    // PromotionForm is still rendered (not navigated away)
    expect(form.exists()).toBe(true)
  })
})

describe('PromotionDetailView — S40: Edit mode pre-populates form', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('S40: edit mode passes fetched promotion data as initialData to PromotionForm', () => {
    // mountEdit pre-seeds the query client with promotion data
    const wrapper = mountEdit('promo-123')
    const form = wrapper.find('[data-testid="promotion-form"]')
    expect(form.exists()).toBe(true)
    // form mode is 'edit'
    expect(form.attributes('data-mode')).toBe('edit')
    // The promotion type from seeded data should be passed
    expect(form.attributes('data-type')).toBe('PRODUCT_DISCOUNT')
  })

  it('S40: edit mode shows "Editar promoción" header (form pre-populated from fetched data)', () => {
    const wrapper = mountEdit()
    expect(wrapper.text()).toContain('Editar promoción')
  })
})

describe('PromotionDetailView — Field-level API errors (FIX 2)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('passes empty apiErrors array to PromotionForm by default', () => {
    const wrapper = mountCreate()
    const form = wrapper.find('[data-testid="promotion-form"]')
    const rawErrors = form.attributes('data-api-errors')
    const errors = JSON.parse(rawErrors ?? '[]')
    expect(Array.isArray(errors)).toBe(true)
    expect(errors).toHaveLength(0)
  })

  it('sets field-level apiErrors when create mutation returns INVALID_DATE_RANGE', async () => {
    const axiosErr = {
      response: { data: { error: 'INVALID_DATE_RANGE', message: 'date range invalid' } },
      isAxiosError: true,
    }
    vi.mocked(promotionApi.create).mockRejectedValueOnce(axiosErr)

    const wrapper = mountCreate()
    await wrapper.find('[data-testid="form-submit-btn"]').trigger('click')
    // Multiple flushes to drain TanStack Query's async pipeline
    await flushPromises()
    await flushPromises()
    await wrapper.vm.$nextTick()

    const form = wrapper.find('[data-testid="promotion-form"]')
    const rawErrors = form.attributes('data-api-errors')
    const errors = JSON.parse(rawErrors ?? '[]')
    expect(errors).toHaveLength(1)
    expect(errors[0].path).toBe('endDate')
  })

  it('sets field-level apiErrors on targetItems when create mutation returns DUPLICATE_TARGET (S39)', async () => {
    const axiosErr = {
      response: { data: { error: 'DUPLICATE_TARGET', message: 'dup' } },
      isAxiosError: true,
    }
    vi.mocked(promotionApi.create).mockRejectedValueOnce(axiosErr)

    const wrapper = mountCreate()
    await wrapper.find('[data-testid="form-submit-btn"]').trigger('click')
    await flushPromises()
    await flushPromises()
    await wrapper.vm.$nextTick()

    // apiErrors must contain a targetItems field error (S39 requires field-level binding)
    const form = wrapper.find('[data-testid="promotion-form"]')
    const errors = JSON.parse(form.attributes('data-api-errors') ?? '[]')
    expect(errors).toHaveLength(1)
    expect(errors[0].path).toBe('targetItems')
    expect(errors[0].message).toBe('Hay targets duplicados. Revisa que no haya items repetidos.')
  })

  it('a PROMOTION_BULK_NOT_SUPPORTED answer (code in `error`) reads in Spanish on targetItems, no toast', async () => {
    const axiosErr = {
      response: {
        status: 400,
        data: { statusCode: 400, error: 'PROMOTION_BULK_NOT_SUPPORTED', message: 'BUY_X_GET_Y promotions cannot target products sold in bulk' },
      },
      isAxiosError: true,
    }
    vi.mocked(promotionApi.create).mockRejectedValueOnce(axiosErr)

    const wrapper = mountCreate()
    await wrapper.find('[data-testid="form-submit-btn"]').trigger('click')
    await flushPromises()
    await flushPromises()
    await wrapper.vm.$nextTick()

    const form = wrapper.find('[data-testid="promotion-form"]')
    const errors = JSON.parse(form.attributes('data-api-errors') ?? '[]')
    expect(errors).toEqual([
      {
        path: 'targetItems',
        message: 'Un producto a granel entra en «Lleva X paga Y» solo por paquete: elige un paquete (por ejemplo, «Bolsa 400 g»). Lo vendido por peso o por monto no cuenta.',
      },
    ])
    expect(mockToastAdd).not.toHaveBeenCalledWith(expect.objectContaining({ color: 'error' }))
  })

  it('clears apiErrors when PromotionForm emits errorsCleared', async () => {
    const axiosErr = {
      response: { data: { error: 'INVALID_DATE_RANGE', message: 'date range' } },
      isAxiosError: true,
    }
    vi.mocked(promotionApi.create).mockRejectedValueOnce(axiosErr)

    const wrapper = mountCreate()
    await wrapper.find('[data-testid="form-submit-btn"]').trigger('click')
    await flushPromises()
    await flushPromises()
    await wrapper.vm.$nextTick()

    const form = wrapper.find('[data-testid="promotion-form"]')
    let errors = JSON.parse(form.attributes('data-api-errors') ?? '[]')
    // Confirm errors were set after mutation failure
    expect(errors).toHaveLength(1)

    // Simulate user modifying the form — errorsCleared event propagates
    await wrapper.find('[data-testid="form-change-btn"]').trigger('click')
    await wrapper.vm.$nextTick()

    errors = JSON.parse(form.attributes('data-api-errors') ?? '[]')
    expect(errors).toHaveLength(0)
  })
})

// ── S10: the four page states ────────────────────────────────────────────────

describe('PromotionDetailView — page states (S10)', () => {
  function mountEditUnseeded(id = 'promo-404') {
    mockRoute.mockReturnValue({ params: { id }, query: {} })
    return mount(PromotionDetailView, {
      global: {
        plugins: [[VueQueryPlugin, { queryClient: makeQueryClient() }]],
        stubs: { ...STUBS, EmptyState: false },
        mocks: { useToast: () => ({ add: mockToastAdd }) },
      },
    })
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('empty: create mode opens the blank form with a single primary action', () => {
    const wrapper = mountCreate()
    expect(wrapper.find('[data-testid="promotion-form"]').attributes('data-mode')).toBe('create')
    expect(wrapper.text()).toContain('Crear promoción')
    expect(wrapper.text()).not.toContain('Cancelar')
    expect(wrapper.find('[aria-label="Volver a promociones"]').exists()).toBe(true)
  })

  it('loading: shows a page skeleton shaped like the form, not the form', () => {
    vi.mocked(promotionApi.getById).mockReturnValue(new Promise(() => {}))
    const wrapper = mountEditUnseeded()
    const loading = wrapper.get('[data-testid="detail-loading"]')
    expect(loading.attributes('aria-busy')).toBe('true')
    expect(loading.findAll('.animate-pulse').length).toBeGreaterThanOrEqual(3)
    expect(wrapper.find('[data-testid="promotion-form"]').exists()).toBe(false)
  })

  it('data: edit mode renders the form with "Guardar cambios" as the one primary', () => {
    const wrapper = mountEdit()
    expect(wrapper.find('[data-testid="promotion-form"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Guardar cambios')
    expect(wrapper.find('[data-testid="detail-error"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="detail-loading"]').exists()).toBe(false)
  })

  it('error: offers Reintentar, which fetches the promotion again', async () => {
    vi.mocked(promotionApi.getById).mockRejectedValue(new Error('boom'))
    const wrapper = mountEditUnseeded()
    await flushPromises()
    const error = wrapper.get('[data-testid="detail-error"] .hf-empty-state')
    expect(error.attributes('data-kind')).toBe('error')
    expect(wrapper.text()).not.toContain('boom')

    const calls = vi.mocked(promotionApi.getById).mock.calls.length
    await wrapper.get('[data-testid="detail-error-retry"]').trigger('click')
    await flushPromises()
    expect(vi.mocked(promotionApi.getById).mock.calls.length).toBeGreaterThan(calls)
    // A failed request stays on the page: no toast, no redirect.
    expect(mockPush).not.toHaveBeenCalled()
    expect(mockToastAdd).not.toHaveBeenCalled()
  })
})

describe('PromotionDetailView — review round 1', () => {
  function mountEditUnseeded(id = 'promo-404') {
    mockRoute.mockReturnValue({ params: { id }, query: {} })
    return mount(PromotionDetailView, {
      global: {
        plugins: [[VueQueryPlugin, { queryClient: makeQueryClient() }]],
        stubs: { ...STUBS, EmptyState: false },
        mocks: { useToast: () => ({ add: mockToastAdd }) },
      },
    })
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('not found: an empty state with a way back, no toast and no redirect', async () => {
    vi.mocked(promotionApi.getById).mockRejectedValue(
      Object.assign(new Error('Not found'), { response: { status: 404 } }),
    )
    const wrapper = mountEditUnseeded()
    await flushPromises()
    const empty = wrapper.get('[data-testid="detail-not-found"] .hf-empty-state')
    expect(empty.attributes('data-kind')).toBe('empty')
    expect(empty.get('.hf-empty-state__title').text()).toBe('No encontramos la promoción')
    expect(wrapper.find('[data-testid="detail-error"]').exists()).toBe(false)
    expect(mockToastAdd).not.toHaveBeenCalled()
    expect(mockPush).not.toHaveBeenCalled()

    await wrapper.get('[data-testid="detail-not-found-back"]').trigger('click')
    expect(mockPush).toHaveBeenCalledWith('/pos/promociones')
  })

  it('shows no save action while loading, on error or when not found', async () => {
    vi.mocked(promotionApi.getById).mockReturnValue(new Promise(() => {}))
    const loading = mountEditUnseeded()
    expect(loading.text()).not.toContain('Guardar cambios')
    expect(loading.find('[data-testid="mobile-action-bar"]').exists()).toBe(false)

    vi.mocked(promotionApi.getById).mockRejectedValue(new Error('boom'))
    const failed = mountEditUnseeded()
    await flushPromises()
    expect(failed.text()).not.toContain('Guardar cambios')
    expect(failed.find('[data-testid="mobile-action-bar"]').exists()).toBe(false)
  })

  it('loading: the skeleton is shaped like the form (type badge, name field, sections)', () => {
    vi.mocked(promotionApi.getById).mockReturnValue(new Promise(() => {}))
    const wrapper = mountEditUnseeded()
    const loading = wrapper.get('[data-testid="detail-loading"]')
    expect(loading.findAll('[data-skeleton="section"]').length).toBeGreaterThanOrEqual(3)
    expect(loading.find('[data-skeleton="field"]').exists()).toBe(true)
  })

  // detail-page-frame S2/S3: the shared frame pins the header (never sticky) and the full-width
  // area scrolls; the max-w-6xl column only centres the content inside it.
  it('renders in the shared detail frame: header pinned, full-width scroll area, centred column', () => {
    const wrapper = mountCreate()
    const header = wrapper.get('[data-slot="header"] .promotions-workspace-header')
    expect(header.classes().some((name) => name.includes('sticky'))).toBe(false)
    const scroll = wrapper.get('[data-slot="scroll"]')
    expect(scroll.classes().some((name) => name.startsWith('max-w'))).toBe(false)
    const column = scroll.get(':scope > .max-w-6xl')
    expect(column.classes()).toEqual(expect.arrayContaining(['mx-auto', 'w-full', 'gap-6']))
    expect(column.classes()).not.toContain('overflow-y-auto')
    expect(column.find('[data-testid="promotion-form"]').exists()).toBe(true)
  })

  it('mobile: the single primary rides in the bottom bar and submits the form', () => {
    const wrapper = mountCreate()
    const bar = wrapper.get('[data-testid="mobile-action-bar"]')
    expect(bar.classes()).toContain('md:hidden')
    expect(bar.element.closest('[data-slot="footer"]')).not.toBeNull()
    const submit = bar.get('button[type="submit"]')
    expect(submit.attributes('form')).toBe('promotion-detail-form')
    expect(submit.text()).toBe('Crear promoción')
  })

  it('the title never shares a squeezed row with the primary below md', () => {
    const wrapper = mountCreate()
    const header = wrapper.get('.promotions-workspace-header')
    expect(header.get('h1').classes()).toContain('min-w-0')
    expect(header.get('[data-testid="header-submit"]').classes()).toContain('hidden')
  })
})

describe('PromotionDetailView — read-only by permission (COT-12)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    userCanMock.mockImplementation((action) => action !== 'update')
  })

  afterEach(() => {
    userCanMock.mockImplementation(() => true)
  })

  it('without update:Promotion the promotion opens read-only, titled «Ver promoción»', () => {
    const wrapper = mountEdit('promo-123')
    expect(wrapper.find('h1').text()).toBe('Ver promoción')
    expect(wrapper.find('[data-testid="promotion-form"]').attributes('data-readonly')).toBe('true')
  })

  it('without update:Promotion there is no «Guardar cambios» anywhere', () => {
    const wrapper = mountEdit('promo-123')
    expect(wrapper.text()).not.toContain('Guardar cambios')
    expect(wrapper.find('[data-testid="header-submit"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="mobile-action-bar"]').exists()).toBe(false)
  })

  it('without update:Promotion says why the form cannot be edited', () => {
    const wrapper = mountEdit('promo-123')
    expect(wrapper.find('[data-testid="promotion-readonly-notice"]').text()).toContain(
      'No tienes permiso para editar promociones',
    )
  })

  it('without update:Promotion a submit never reaches the API', async () => {
    const wrapper = mountEdit('promo-123')
    await wrapper.find('[data-testid="form-submit-btn"]').trigger('click')
    await flushPromises()
    expect(promotionApi.update).not.toHaveBeenCalled()
  })

  it('with update:Promotion the form stays editable', () => {
    userCanMock.mockImplementation(() => true)
    const wrapper = mountEdit('promo-123')
    expect(wrapper.find('h1').text()).toBe('Editar promoción')
    expect(wrapper.find('[data-testid="promotion-form"]').attributes('data-readonly')).toBe('false')
    expect(wrapper.find('[data-testid="promotion-readonly-notice"]').exists()).toBe(false)
  })
})
