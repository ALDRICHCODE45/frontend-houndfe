/**
 * CANCELLATION in the inbox list (handoff 74 §4.1, §4.3, §13-2/3): the row with its label and no SLA
 * clock, the subtype filter (select, URL and the `subtype` param of the reads), and the resolve
 * transport that keeps only the fields of each action (mocked axios `http`).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { http } from '@/core/shared/api/http'
import { chatbotRequestApi } from '../../api/chatbot-request.api'
import RequestGroupRow from '../RequestGroupRow.vue'
import RequestsListFilters from '../RequestsListFilters.vue'
import { countsFixture, makeRow } from '../../interfaces/__tests__/chatbot-request.fixture'
import type { ChatbotRequestRow } from '../../interfaces/chatbot-request.types'
import { groupsFiltersOf, historyFiltersOf, parseListQuery } from '../../utils/list-query'
import { subtypeLabel } from '../../utils/requestLabels'

vi.mock('@/core/shared/api/http', () => ({ http: { get: vi.fn(), post: vi.fn() } }))
const get = vi.mocked(http.get)
const post = vi.mocked(http.post)
const KEY = '7c9e6679-7425-40de-944b-e07fc1f90ae7'
const headers = { headers: { 'Idempotency-Key': KEY } }

beforeEach(() => {
  get.mockReset()
  post.mockReset()
})

async function mountRow(row: Partial<ChatbotRequestRow>, layout: 'table' | 'cards' = 'table') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'chatbot-requests', component: { template: '<div />' } },
      { path: '/r/:id', name: 'chatbot-request-detail', component: { template: '<div />' } },
    ],
  })
  await router.push('/')
  await router.isReady()
  return mount(RequestGroupRow, {
    props: { row: makeRow(row), layout, tab: 'open', now: new Date('2026-11-11T17:05:00.000Z'), timeZone: 'America/Mexico_City' },
    global: { plugins: [router] },
  })
}

const CANCELLATION_ROW: Partial<ChatbotRequestRow> = {
  subtype: 'CANCELLATION',
  folio: 'S-000140',
  summary: 'Cancelación de A-2612-000031 · pagado $898.00',
  claimDeadlineAt: null,
  slaLevel: null,
}

describe('CANCELLATION row', () => {
  it('shows the summary and «Cancelación de pedido», with no SLA clock', async () => {
    const wrapper = await mountRow(CANCELLATION_ROW)
    const row = wrapper.get('[data-testid="request-row"]')
    expect(row.text()).toContain('Cancelación de A-2612-000031 · pagado $898.00')
    expect(row.get('.chatbot-row__secondary').text()).toContain('Cancelación de pedido')
    expect(row.find('[data-testid="sla-indicator"]').exists()).toBe(false)
    expect(row.get('[data-testid="no-clock"]').text()).toContain('Sin tiempo límite')
  })

  it('the card has no SLA clock either, even if the server sends a paused clock', async () => {
    const wrapper = await mountRow({ ...CANCELLATION_ROW, slaPaused: true }, 'cards')
    expect(wrapper.find('[data-testid="sla-indicator"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="no-clock"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Cancelación de pedido')
  })

  it('other subtypes keep their SLA clock', async () => {
    const wrapper = await mountRow({ subtype: 'RESTOCK' })
    expect(wrapper.find('[data-testid="sla-indicator"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="no-clock"]').exists()).toBe(false)
  })
})

describe('CANCELLATION subtype filter', () => {
  it('the select lists «Cancelación de pedido» and emits CANCELLATION', () => {
    const wrapper = mount(RequestsListFilters, {
      props: {
        tab: 'open',
        search: '',
        mine: false,
        unassigned: false,
        overdue: false,
        windowClosingSoon: false,
        subtype: null,
        counts: countsFixture,
      },
    })
    const select = wrapper.getComponent({ name: 'Select' })
    const items = select.props('items') as Array<{ label: string; value: string }>
    expect(items).toContainEqual({ label: 'Cancelación de pedido', value: 'CANCELLATION' })
    select.vm.$emit('update:modelValue', 'CANCELLATION')
    expect(wrapper.emitted('update:subtype')).toEqual([['CANCELLATION']])
  })

  it('the URL keeps it and the reads send `subtype=CANCELLATION`', async () => {
    const state = parseListQuery({ subtype: 'CANCELLATION' })
    expect(state.subtype).toBe('CANCELLATION')
    expect(groupsFiltersOf(state)).toMatchObject({ subtype: 'CANCELLATION' })
    expect(historyFiltersOf(state)).toEqual({ subtype: 'CANCELLATION' })

    get.mockResolvedValue({ data: { items: [], nextCursor: null } })
    await chatbotRequestApi.listGroups({ status: 'open', subtype: 'CANCELLATION' })
    expect(get).toHaveBeenCalledWith('/chatbot-requests/groups', {
      params: { status: 'open', subtype: 'CANCELLATION' },
      signal: undefined,
    })
  })

  it('reads as its label everywhere (notifications use the same map)', () => {
    expect(subtypeLabel('CANCELLATION')).toBe('Cancelación de pedido')
  })
})

describe('CANCELLATION resolve transport', () => {
  it('APPROVE_CANCELLATION sends expectedVersion, action, reason and deductions only', async () => {
    post.mockResolvedValue({ data: { request: {} } })
    await chatbotRequestApi.resolve(
      'req-1',
      {
        expectedVersion: 3,
        action: 'APPROVE_CANCELLATION',
        reason: 'Nota',
        deductions: [{ kind: 'MANUAL', amountCents: 2000, reason: 'Bolsa abierta' }],
        // @ts-expect-error not a field of this action
        customerReason: 'x',
      },
      KEY,
    )
    expect(post).toHaveBeenCalledWith(
      '/chatbot-requests/req-1/resolve',
      {
        expectedVersion: 3,
        action: 'APPROVE_CANCELLATION',
        reason: 'Nota',
        deductions: [{ kind: 'MANUAL', amountCents: 2000, reason: 'Bolsa abierta' }],
      },
      headers,
    )
  })

  it('an empty `deductions: []` is sent (it removes every deduction)', async () => {
    post.mockResolvedValue({ data: { request: {} } })
    await chatbotRequestApi.resolve('req-1', { expectedVersion: 3, action: 'APPROVE_CANCELLATION', deductions: [] }, KEY)
    expect(post.mock.calls[0]![1]).toEqual({ expectedVersion: 3, action: 'APPROVE_CANCELLATION', deductions: [] })
  })

  it('REJECT_CANCELLATION sends expectedVersion, action, reason and customerReason', async () => {
    post.mockResolvedValue({ data: { request: {} } })
    await chatbotRequestApi.resolve(
      'req-1',
      {
        expectedVersion: 3,
        action: 'REJECT_CANCELLATION',
        reason: 'Ya salió a ruta',
        customerReason: 'Tu pedido ya está en camino.',
        // @ts-expect-error not a field of this action
        deductions: [],
      },
      KEY,
    )
    expect(post.mock.calls[0]![1]).toEqual({
      expectedVersion: 3,
      action: 'REJECT_CANCELLATION',
      reason: 'Ya salió a ruta',
      customerReason: 'Tu pedido ya está en camino.',
    })
  })
})
