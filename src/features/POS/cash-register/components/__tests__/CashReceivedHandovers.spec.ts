/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck — mounted SFC spec (repo convention).
/**
 * CashReceivedHandovers (CAJA-14) — «Recibidas» in Recepciones de caja: the
 * handovers the logged-in user already received (GET /cash-handovers/received),
 * newest first, paginated, filtered by kind and dates; names, never ids.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref, toValue } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { mountWithUApp } from '@/test/mountWithUApp'

let paramsSource
const received = {
  allowed: ref(true),
  items: ref([]),
  total: ref(0),
  isLoading: ref(false),
  isError: ref(false),
  error: ref(null),
  refetch: vi.fn(),
}
vi.mock('../../composables/useCashReceivedHandovers', () => ({
  useCashReceivedHandovers: (params) => {
    paramsSource = params
    return received
  },
}))

import CashReceivedHandovers from '../CashReceivedHandovers.vue'

const WITHDRAWAL = {
  id: 'h-1',
  sessionId: 's-1',
  kind: 'WITHDRAWAL',
  declaredCents: 66350,
  receivedCents: 66000,
  differenceCents: -350,
  senderUserId: 'u-1',
  senderDisplayName: 'Audit Cajero',
  sourceRegisterId: 'r-1',
  sourceRegisterName: 'Audit Caja A',
  declaredAt: '2026-12-05T20:00:00.000Z',
  receivedAt: '2026-12-05T20:05:00.000Z',
  notes: 'Retiro de media tarde',
  receiptNotes: 'Faltaban 3.50',
}
const FLOAT = {
  ...WITHDRAWAL,
  id: 'h-2',
  kind: 'FLOAT',
  declaredCents: 100000,
  receivedCents: 100000,
  differenceCents: 0,
  senderDisplayName: null,
  sourceRegisterName: null,
  notes: null,
  receiptNotes: null,
}

const selectStub = {
  name: 'USelect',
  props: ['modelValue', 'items'],
  emits: ['update:modelValue'],
  template: `<select :value="modelValue" @change="$emit('update:modelValue', $event.target.value)">
    <option v-for="item in items" :key="item.value" :value="item.value">{{ item.label }}</option>
  </select>`,
}
const inputDateStub = {
  name: 'UInputDate',
  props: ['modelValue', 'minValue', 'maxValue'],
  emits: ['update:modelValue'],
  template: `<input :value="modelValue ? modelValue.toString() : ''" @change="onChange($event.target.value)" />`,
  methods: {
    onChange(text) {
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
      this.$emit('update:modelValue', match ? { year: +match[1], month: +match[2], day: +match[3] } : null)
    },
  },
}

function mountReceived(props = {}) {
  return mountWithUApp(CashReceivedHandovers, {
    global: {
      stubs: { USelect: selectStub, Select: selectStub, UInputDate: inputDateStub, InputDate: inputDateStub },
    },
    props: { pageSize: 10, ...props },
  })
}

const params = () => toValue(paramsSource)

beforeEach(() => {
  received.allowed.value = true
  received.items.value = [WITHDRAWAL, FLOAT]
  received.total.value = 2
  received.isLoading.value = false
  received.isError.value = false
  received.error.value = null
  received.refetch.mockReset()
})

describe('CashReceivedHandovers', () => {
  it('starts on page 1 with the page size and no filters', () => {
    mountReceived()
    expect(params()).toEqual({ page: 1, limit: 10 })
  })

  it('shows each receipt with kind, sender, register, amounts, difference, time and notes', () => {
    const rows = mountReceived().findAll('[data-testid="cash-received-row"]')
    expect(rows).toHaveLength(2)
    expect(rows[0].text()).toMatch(
      /Retiro[\s\S]*Audit Cajero[\s\S]*Audit Caja A[\s\S]*\$663\.50[\s\S]*\$660\.00[\s\S]*-\$3\.50 · faltante/,
    )
    expect(rows[0].text()).toMatch(/5 dic/)
    expect(rows[0].text()).toContain('Retiro de media tarde')
    expect(rows[0].text()).toContain('Faltaban 3.50')
    expect(rows[1].text()).toMatch(/Fondo para el siguiente turno[\s\S]*\$1,000\.00[\s\S]*cuadra/)
    // Missing names never become ids.
    expect(rows[1].text()).not.toContain('u-1')
    expect(rows[1].text()).not.toContain('r-1')
  })

  it('pages forward and back, with the total', async () => {
    received.total.value = 25
    const wrapper = mountReceived()
    expect(wrapper.get('[data-testid="cash-received-page"]').text()).toMatch(/Página 1 de 3 · 25 recepciones/)
    await wrapper.get('[data-testid="cash-received-next"]').trigger('click')
    expect(params().page).toBe(2)
    await wrapper.get('[data-testid="cash-received-prev"]').trigger('click')
    expect(params().page).toBe(1)
  })

  it('filters by kind and dates (explicit-offset ISO range), resetting to page 1', async () => {
    received.total.value = 25
    const wrapper = mountReceived()
    await wrapper.get('[data-testid="cash-received-next"]').trigger('click')

    await wrapper.get('[data-testid="cash-received-kind"]').setValue('FLOAT')
    await flushPromises()
    expect(params()).toEqual({ page: 1, limit: 10, kind: 'FLOAT' })

    await wrapper.get('[data-testid="cash-received-from"]').setValue('2026-12-01')
    await wrapper.get('[data-testid="cash-received-to"]').setValue('2026-12-05')
    await flushPromises()
    const range = params()
    expect(range.from).toBe(new Date(2026, 11, 1).toISOString())
    expect(range.to).toBe(new Date(2026, 11, 6).toISOString())

    await wrapper.get('[data-testid="cash-received-kind"]').setValue('all')
    await flushPromises()
    expect(params().kind).toBeUndefined()
  })

  it('shows the empty state, and a no-match state with filters', async () => {
    received.items.value = []
    received.total.value = 0
    const wrapper = mountReceived()
    expect(wrapper.text()).toContain('Todavía no has recibido efectivo')

    await wrapper.get('[data-testid="cash-received-kind"]').setValue('WITHDRAWAL')
    await flushPromises()
    expect(wrapper.text()).toContain('Ninguna recepción coincide')
  })

  it('shows the error state with retry', async () => {
    received.items.value = []
    received.isError.value = true
    const wrapper = mountReceived()
    expect(wrapper.text()).toContain('No se pudieron cargar las recepciones')
    await wrapper.get('[data-testid="empty-state-action"]').trigger('click')
    expect(received.refetch).toHaveBeenCalled()
  })

  it('renders nothing without read:CashHandover', () => {
    received.allowed.value = false
    const wrapper = mountReceived()
    expect(wrapper.find('[data-testid="cash-received"]').exists()).toBe(false)
  })
})
