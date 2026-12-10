import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick, reactive, ref } from 'vue'
import { columnLabel } from '@/core/shared/components/DataTable/columnLayout.utils'
import type { Refund } from '@/features/POS/sales/interfaces/pending-refund.types'
import { newRefund } from '../../__tests__/fixtures'
import { toRefundView, type RefundView } from '../../utils/refundView'

const list = vi.hoisted(() => ({
  rows: null as unknown as import('vue').Ref<RefundView[]>,
  loading: null as unknown as import('vue').Ref<boolean>,
  error: null as unknown as import('vue').Ref<boolean>,
  mode: null as unknown as import('vue').Ref<'full' | 'legacy'>,
  openCount: null as unknown as import('vue').Ref<number>,
  settledCount: null as unknown as import('vue').Ref<number | null>,
  refetch: vi.fn(),
  lastOptions: null as null | {
    enabled: () => boolean
    filters: { value: { tab: string; destination: string | null; canceledVia: string | null } }
    search: { value: string }
    page: () => number
    limit: () => number
  },
}))

vi.mock('../../composables/useRefundsList', async () => {
  const { computed } = await vi.importActual<typeof import('vue')>('vue')
  return {
    useRefundsList: (options: never) => {
      list.lastOptions = options
      return {
        rows: list.rows,
        mode: list.mode,
        openCount: list.openCount,
        settledCount: list.settledCount,
        total: computed(() => list.rows.value.length),
        totalPages: computed(() => 1),
        isInitialLoading: list.loading,
        isFetching: computed(() => false),
        isError: list.error,
        refetch: list.refetch,
      }
    },
  }
})

const auth = vi.hoisted(() => ({ grants: new Set<string>() }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    currentTenantId: 'tenant-1',
    userCan: (action: string, subject: string) => auth.grants.has(`${action}:${subject}`),
  }),
}))

const router = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  route: null as unknown as { query: Record<string, string | undefined> },
}))
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: router.push, replace: router.replace }),
  useRoute: () => router.route,
}))

vi.mock('../../components/SettleRefundSlideover.vue', () => ({
  default: {
    name: 'SettleRefundSlideover',
    props: ['open', 'refund'],
    template: '<div v-if="open" data-testid="settle-panel">{{ refund && refund.folioLabel }}</div>',
  },
}))

vi.mock('../../components/RefundDetailSlideover.vue', () => ({
  default: {
    name: 'RefundDetailSlideover',
    props: ['open', 'refundId', 'fallback'],
    emits: ['update:open', 'settle'],
    template: '<div v-if="open" data-testid="detail-panel">{{ refundId }}</div>',
  },
}))

vi.mock('@/core/shared/components/DataTable/AppDataTable.vue', () => ({
  default: {
    name: 'AppDataTable',
    props: [
      'data', 'loading', 'error', 'errorMessage', 'emptyState', 'filtered', 'rowOpen', 'columns', 'totalCount',
      'columnOrder', 'columnPinning', 'columnSizing', 'columnVisibility', 'density', 'persistLayout', 'pagination',
      'pageSizeOptions', 'globalFilter', 'searchPlaceholder',
    ],
    emits: [
      'refresh', 'update:pagination', 'update:globalFilter', 'clear-filters', 'reset-columns', 'update:columnOrder',
      'update:columnPinning', 'update:columnSizing', 'update:columnVisibility', 'update:density',
    ],
    template: `
      <div data-testid="table">
        <span v-for="c in columns" :key="c.id" data-testid="column-header" :data-column="c.id">{{ c.header }}</span>
        <slot name="filters" />
        <div v-if="loading" data-testid="table-skeleton" />
        <div v-else-if="error" data-testid="table-error-state" role="alert">{{ errorMessage }}<button data-testid="retry" @click="$emit('refresh')">Reintentar</button></div>
        <div v-else-if="data.length === 0" data-testid="table-empty">{{ emptyState && emptyState.title }}</div>
        <div v-for="row in data" v-else :key="row.id" data-testid="row">
          <slot name="folio-cell" :row="{ original: row }" />
          <slot name="customer-cell" :row="{ original: row }" />
          <slot name="channel-cell" :row="{ original: row }" />
          <slot name="destination-cell" :row="{ original: row }" />
          <slot name="remainingCents-cell" :row="{ original: row }" />
          <slot name="age-cell" :row="{ original: row }" />
          <slot name="actions-cell" :row="{ original: row }" />
        </div>
      </div>`,
  },
}))

vi.mock('@/core/shared/components/DataTable/ToolbarSelectFilter.vue', () => ({
  default: {
    name: 'ToolbarSelectFilter',
    props: ['modelValue', 'items', 'label', 'testId'],
    emits: ['update:modelValue'],
    template: `<select :data-testid="testId" :value="modelValue" @change="$emit('update:modelValue', $event.target.value)"><option v-for="i in items" :key="i.value" :value="i.value">{{ i.label }}</option></select>`,
  },
}))

vi.mock('@/core/shared/components/RowActionsMenu.vue', () => ({
  default: {
    name: 'RowActionsMenu',
    props: ['actions', 'rowLabel'],
    emits: ['select'],
    template: `<div data-testid="row-actions"><button v-for="a in actions" :key="a.key" :data-action="a.key" @click="$emit('select', a.key)">{{ a.label }}</button></div>`,
  },
}))

import PendingRefundsView from '../PendingRefundsView.vue'

function view(patch: Record<string, unknown> = {}): RefundView {
  return toRefundView(newRefund(patch) as unknown as Refund)
}

function mountView() {
  return mount(PendingRefundsView, { attachTo: document.body })
}

function resetState() {
  list.rows = ref([
    view(),
    view({ id: 'r2', status: 'PENDING', settledCents: 0, remainingCents: 79900, outstandingCents: 79900, canceledVia: 'POS', destination: null, settlements: [] }),
  ])
  list.loading = ref(false)
  list.error = ref(false)
  list.mode = ref('full')
  list.openCount = ref(7)
  list.settledCount = ref(null)
  list.refetch.mockReset()
  router.push.mockReset()
  router.replace.mockReset()
  router.route = reactive({ query: {} })
  auth.grants = new Set(['read:SaleRefund', 'update:SaleRefund'])
}

describe('PendingRefundsView', () => {
  beforeEach(resetState)

  it('has the Pendientes and Pagados tabs, with the open count from the list response', async () => {
    const wrapper = mountView()
    const tabs = wrapper.findAll('[role="tab"]')
    expect(tabs.map((tab) => tab.find('.hf-views__name').text())).toEqual(['Pendientes', 'Pagados'])
    expect(tabs[0]!.get('.hf-views__count').text()).toBe('7')
    expect(tabs[1]!.find('.hf-views__count').exists()).toBe(false)
    expect(tabs[0]!.attributes('aria-selected')).toBe('true')
    expect(list.lastOptions!.filters.value.tab).toBe('OPEN')

    await tabs[1]!.trigger('click')
    expect(list.lastOptions!.filters.value.tab).toBe('SETTLED')
    expect(list.lastOptions!.page()).toBe(1)
  })

  // L3: counts.settled shows on «Pagados»; a backend without it shows no count there.
  it('shows counts.settled on «Pagados» when the backend sends it', async () => {
    list.settledCount = ref(31)
    const wrapper = mountView()
    const tabs = wrapper.findAll('[role="tab"]')
    expect(tabs[1]!.get('.hf-views__count').text()).toBe('31')
    expect(tabs[0]!.get('.hf-views__count').text()).toBe('7')
  })

  it('filters by destination and channel and searches on the server', async () => {
    const wrapper = mountView()
    await wrapper.get('[data-testid="refunds-destination-filter"]').setValue('BANK_TRANSFER')
    await wrapper.get('[data-testid="refunds-channel-filter"]').setValue('BOT')
    expect(list.lastOptions!.filters.value).toMatchObject({ destination: 'BANK_TRANSFER', canceledVia: 'BOT' })

    await wrapper.get('[data-testid="refunds-destination-filter"]').setValue('ALL')
    expect(list.lastOptions!.filters.value.destination).toBeNull()

    wrapper.findComponent({ name: 'AppDataTable' }).vm.$emit('update:globalFilter', 'Juan')
    await nextTick()
    expect(list.lastOptions!.search.value).toBe('Juan')
  })

  it('has the §5.7 columns', () => {
    const headers = mountView().findAll('[data-testid="column-header"]')
    expect(headers.map((h) => h.attributes('data-column'))).toEqual([
      'folio', 'customer', 'channel', 'destination', 'netCents', 'settledCents', 'remainingCents', 'age', 'actions',
    ])
    const labels = (mountView().getComponent({ name: 'AppDataTable' }).props('columns') as Parameters<typeof columnLabel>[0][]).map(columnLabel)
    expect(labels).toEqual(['Folio', 'Cliente', 'Canal', 'Destino', 'Neto', 'Pagado', 'Pendiente', 'Antigüedad', 'Acciones'])
  })

  it('marks «Parcial» and «WhatsApp», and masks the destination', () => {
    const rows = mountView().findAll('[data-testid="row"]')
    expect(rows[0]!.text()).toContain('Parcial')
    expect(rows[0]!.text()).toContain('WhatsApp')
    expect(rows[0]!.get('[data-testid="refund-destination"]').attributes('title')).toBe('•••• 7891 · BBVA MEXICO · Juan Pérez López')
    expect(rows[0]!.text()).toContain('•••• 7891')
    expect(rows[0]!.text()).toContain('BBVA MEXICO · Juan Pérez López')
    expect(rows[1]!.text()).not.toContain('Parcial')
    expect(rows[1]!.text()).not.toContain('WhatsApp')
    expect(rows[1]!.text()).toContain('Sin destino')
  })

  // Live check T3 #1: at 1440 the folio, the «Parcial» / «WhatsApp» badges and the destination
  // were cut with no tooltip (design/system.md «Status badge in a narrow column», «Labels wrap»).
  describe('cells are never cut (live check T3 #1)', () => {
    type Col = { id: string; size?: number; minSize?: number }
    const columnsOf = () => mountView().getComponent({ name: 'AppDataTable' }).props('columns') as Col[]
    const col = (id: string) => columnsOf().find((column) => column.id === id)!

    it('gives the folio, the customer, the channel and the destination floors they never shrink below', () => {
      expect(col('folio')).toMatchObject({ size: 184, minSize: 160 })
      expect(col('customer')).toMatchObject({ size: 184, minSize: 144 })
      expect(col('channel')).toMatchObject({ size: 128, minSize: 120 })
      expect(col('destination')).toMatchObject({ size: 216, minSize: 140 })
      // T4 recheck: the «Antigüedad» header needs ~75px of text after padding, grip and menu.
      expect(col('age')).toMatchObject({ size: 112, minSize: 104 })
    })

    // Live check T4 D3: at 1440 with the sidebar open the surface is 1022px; the floors added up to
    // 1048 (Cliente at 96px, ~72px of text) so the table scrolled and «Antigüedad» was cut.
    describe('fits 1022px at 1440 with the sidebar open (live check T4 D3)', () => {
      const SURFACE = 1022
      const SHRINK_FLOOR = 96
      const ACTIONS = 64
      // AppDataTable's rule: an unsized column shrinks toward max(its minimum, min(96, its size)).
      const floorOf = (column: Col) => {
        const size = column.size ?? 128
        const min = column.minSize ?? Math.min(80, size)
        return Math.max(min, Math.min(SHRINK_FLOOR, size))
      }
      const data = () => columnsOf().filter((column) => column.id !== 'actions')

      it('the floors fit the surface, so it never scrolls sideways', () => {
        const floors = data().reduce((sum, column) => sum + floorOf(column), 0) + ACTIONS
        expect(floors).toBeLessThanOrEqual(SURFACE)
      })

      it('after shrinking to 1022px, «Cliente» keeps at least 140px and every column stays at or above its floor', () => {
        const columns = data()
        const sizes = columns.map((column) => column.size ?? 128)
        const overflow = sizes.reduce((sum, size) => sum + size, 0) + ACTIONS - SURFACE
        const rooms = columns.map((column, index) => sizes[index]! - floorOf(column))
        const room = rooms.reduce((sum, value) => sum + value, 0)
        expect(room).toBeGreaterThanOrEqual(overflow)
        const widths = columns.map((_, index) => sizes[index]! - Math.ceil((Math.max(0, overflow) * rooms[index]!) / room))
        const byId = Object.fromEntries(columns.map((column, index) => [column.id, widths[index]!]))
        expect(byId.customer).toBeGreaterThanOrEqual(144)
        expect(byId.age).toBeGreaterThanOrEqual(104)
        columns.forEach((column, index) => expect(widths[index]!).toBeGreaterThanOrEqual(floorOf(column)))
      })

      it('the customer name is the first line with its title; the phone goes under it', () => {
        const row = mountView().get('[data-testid="row"]')
        const name = row.get('[data-testid="refund-customer"]')
        expect(name.attributes('title')).toBe('Juan Pérez')
        expect(name.classes()).toContain('hf-row-primary')
        const phone = row.get('[data-testid="refund-customer-phone"]')
        expect(phone.text()).toBe('55 **** 9901')
        expect(phone.classes()).toContain('hf-row-secondary')
      })

      it('«Pase de saldo a favor» (a payout, no folio) wraps instead of overflowing the folio column', () => {
        list.rows = ref([view({ origin: 'STORE_CREDIT_PAYOUT', sale: null, saleId: null, canceledVia: null })])
        const folio = mountView().get('[data-testid="refund-folio"]')
        expect(folio.text()).toBe('Pase de saldo a favor')
        expect(folio.classes()).toContain('refund-folio--label')
      })
    })

    it('the folio stays whole with its title; «Parcial» and «WhatsApp» wrap, each with its title', () => {
      list.rows = ref([view({ sale: { id: 'sale-1', folio: 'A-202612-000031', deliveryMethod: 'OWN_ROUTE' } })])
      const row = mountView().get('[data-testid="row"]')
      const folio = row.get('[data-testid="refund-folio"]')
      expect(folio.text()).toBe('A-202612-000031')
      expect(folio.attributes('title')).toBe('A-202612-000031')
      expect(folio.classes()).toContain('refund-folio')
      const badges = row.findAll('.hf-status-badge')
      expect(badges.map((badge) => [badge.text(), badge.attributes('data-wrap'), badge.attributes('title')])).toEqual([
        ['Parcial', 'true', 'Parcial'],
        ['WhatsApp', 'true', 'WhatsApp'],
      ])
      expect(row.get('.refund-primary-line').classes()).toContain('refund-primary-line--wrap')
    })

    it('shows the destination on two lines (masked number, then bank · holder) with the full label as title', () => {
      list.rows = ref([view({ destination: { type: 'BANK_TRANSFER', holderName: 'Juan Pérez López', bankName: 'BANAMEX', clabeLast4: '6788' } })])
      const cell = mountView().get('[data-testid="refund-destination"]')
      expect(cell.attributes('title')).toBe('•••• 6788 · BANAMEX · Juan Pérez López')
      expect(cell.get('.refund-destination-cell__number').text()).toBe('•••• 6788')
      expect(cell.get('.refund-destination-cell__owner').text()).toBe('BANAMEX · Juan Pérez López')
    })

    it('a destination without a bank account is one line with its title', () => {
      list.rows = ref([view({ destination: null })])
      const cell = mountView().get('[data-testid="refund-destination"]')
      expect(cell.text()).toBe('Sin destino')
      expect(cell.attributes('title')).toBe('Sin destino')
      expect(cell.find('.refund-destination-cell__owner').exists()).toBe(false)
    })

    it('the customer name keeps its full text as title (a resized column can still cut it)', () => {
      const row = mountView().get('[data-testid="row"]')
      expect(row.get('[data-testid="refund-customer"]').attributes('title')).toBe('Juan Pérez')
    })
  })

  it('opens the detail from ?reembolso=<id> and clears it on close', async () => {
    router.route.query = { reembolso: 'r2' }
    const wrapper = mountView()
    await flushPromises()
    expect(wrapper.get('[data-testid="detail-panel"]').text()).toBe('r2')

    wrapper.findComponent({ name: 'RefundDetailSlideover' }).vm.$emit('update:open', false)
    await flushPromises()
    expect(router.replace).toHaveBeenCalledWith({ query: {} })
  })

  it('a row opens its detail through the query', async () => {
    const wrapper = mountView()
    await wrapper.findAll('[data-action="detail"]')[0]!.trigger('click')
    expect(router.replace).toHaveBeenCalledWith({ query: { reembolso: 'cmw4k2a0b0000r9a1x2y3z4w5' } })
    expect(wrapper.findComponent({ name: 'AppDataTable' }).props('rowOpen')).toBeTypeOf('function')
  })

  it('«Registrar pago» opens the settle panel; never without update:SaleRefund', async () => {
    const wrapper = mountView()
    await wrapper.findAll('[data-action="settle"]')[0]!.trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="settle-panel"]').text()).toBe('A-2612-000031')

    auth.grants = new Set(['read:SaleRefund'])
    const readOnly = mountView()
    expect(readOnly.find('[data-action="settle"]').exists()).toBe(false)
    expect(readOnly.find('[data-action="detail"]').exists()).toBe(true)
  })

  it('the detail «settle» event opens the settle panel', async () => {
    router.route.query = { reembolso: 'r2' }
    const wrapper = mountView()
    await flushPromises()
    wrapper.findComponent({ name: 'RefundDetailSlideover' }).vm.$emit('settle', list.rows.value[1])
    await flushPromises()
    expect(wrapper.find('[data-testid="settle-panel"]').exists()).toBe(true)
  })

  it('before backend T3 (legacy list) hides the tabs and filters and says why', () => {
    list.mode.value = 'legacy'
    const wrapper = mountView()
    expect(wrapper.find('[role="tab"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="refunds-destination-filter"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="refunds-legacy-note"]').text()).toContain('Pagados')
  })

  it('loading, empty, error and forbidden states', async () => {
    list.loading.value = true
    expect(mountView().find('[data-testid="table-skeleton"]').exists()).toBe(true)
    list.loading.value = false

    list.rows.value = []
    expect(mountView().get('[data-testid="table-empty"]').text()).toBe('No hay reembolsos pendientes')

    list.error.value = true
    const failed = mountView()
    await failed.get('[data-testid="retry"]').trigger('click')
    expect(list.refetch).toHaveBeenCalled()

    auth.grants = new Set()
    const forbidden = mountView()
    expect(forbidden.find('[data-testid="table"]').exists()).toBe(false)
    expect(forbidden.get('.hf-empty-state').attributes('data-kind')).toBe('forbidden')
    expect(list.lastOptions!.enabled()).toBe(false)
  })

  it('«Ver venta» opens the cancelled sale', async () => {
    const wrapper = mountView()
    await wrapper.findAll('[data-action="sale"]')[0]!.trigger('click')
    expect(router.push).toHaveBeenCalledWith('/pos/ventas/6f1d2c3b-4a5e-4f60-8172-93a4b5c6d7e8')
  })
})

describe('PendingRefundsView — page size and layout', () => {
  beforeEach(() => {
    localStorage.clear()
    resetState()
  })
  afterEach(() => localStorage.clear())

  it('remembers a chosen size under pos-pending-refunds', async () => {
    const first = mountView()
    expect(list.lastOptions!.limit()).toBe(20)
    first.getComponent({ name: 'AppDataTable' }).vm.$emit('update:pagination', { pageIndex: 0, pageSize: 35 })
    await nextTick()
    expect(localStorage.getItem('table-page-size-pos-pending-refunds')).toBe('35')
    first.unmount()
    mountView()
    expect(list.lastOptions!.limit()).toBe(35)
  })

  it('persists the column layout', async () => {
    const table = mountView().getComponent({ name: 'AppDataTable' })
    expect(table.props('persistLayout')).toBe(true)
    table.vm.$emit('update:columnVisibility', { channel: false })
    await nextTick()
    expect(JSON.parse(localStorage.getItem('table-preferences-pos-pending-refunds') ?? '{}')).toMatchObject({
      visibility: { channel: false },
    })
  })
})

// Live check T4 D4: the list also holds store credit passed to a transfer (no sale).
describe('PendingRefundsView — subtitle (live check T4 D4)', () => {
  it('names both origins, short', () => {
    const subtitle = mountView().get('.hf-page-subtitle').text()
    expect(subtitle).toBe('Dinero por devolver a clientes: ventas canceladas y saldo a favor pasado a transferencia.')
  })
})
