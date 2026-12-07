// ODD owner-decisions-permissions T4 — handoff 63 §3.6 and owner L3: the manager always sees who
// holds route cash and how much (read:DriverCashCustody).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { mount } from '@vue/test-utils'

const custody = {
  allowed: ref(true),
  data: ref<Record<string, unknown> | null>(null),
  isLoading: ref(false),
  isError: ref(false),
  refetch: vi.fn(),
}
vi.mock('../../composables/useDriverCash', () => ({ useDriverCashCustody: () => custody }))

import DriverCashCustodyPanel from '../DriverCashCustodyPanel.vue'

const UButton = defineComponent({
  name: 'UButton', inheritAttrs: false, props: { label: String }, emits: ['click'],
  setup(props, { attrs, emit, slots }) { return () => h('button', { ...attrs, type: 'button', onClick: () => emit('click') }, props.label ?? slots.default?.()) },
})
const mountPanel = () => mount(DriverCashCustodyPanel, { global: { stubs: { UButton, UIcon: { template: '<i />' } } } })

const DATA = {
  totalPendingCents: 41000,
  items: [
    { driver: { id: 'd1', name: 'Rafa Repartidor' }, pendingCents: 36000, inPendingHandoverCents: 0, entryCount: 3, since: '2026-12-06T15:02:11.000Z', flaggedEntries: 2, routes: [] },
    { driver: { id: 'd2', name: 'Lupe' }, pendingCents: 5000, inPendingHandoverCents: 5000, entryCount: 1, since: '2026-12-06T16:40:00.000Z', flaggedEntries: 0, routes: [] },
  ],
}

beforeEach(() => {
  custody.allowed.value = true
  custody.data.value = { ...DATA }
  custody.isError.value = false
  custody.isLoading.value = false
  custody.refetch.mockReset()
})

describe('DriverCashCustodyPanel', () => {
  it('without read:DriverCashCustody renders nothing', () => {
    custody.allowed.value = false
    expect(mountPanel().find('[data-testid="driver-cash-custody"]').exists()).toBe(false)
  })

  it('lists who holds cash and how much, largest first, with the total', () => {
    const w = mountPanel()
    expect(w.get('[data-testid="driver-cash-custody"]').text()).toContain('Efectivo en manos de repartidores')
    expect(w.get('[data-testid="driver-cash-custody-total"]').text()).toContain('$410.00')
    const rows = w.findAll('[data-testid="driver-cash-custody-row"]')
    expect(rows.map((row) => row.find('[data-testid="driver-cash-custody-name"]').text())).toEqual(['Rafa Repartidor', 'Lupe'])
    expect(rows[0]!.text()).toContain('$360.00')
    expect(rows[0]!.text()).toContain('2 cobros por revisar')
    expect(rows[1]!.text()).toContain('$50.00 esperando a un cajero')
  })

  it('says nobody holds cash when the list is empty', () => {
    custody.data.value = { totalPendingCents: 0, items: [] }
    expect(mountPanel().get('[data-testid="driver-cash-custody-empty"]').text()).toContain('Ningún repartidor')
  })

  it('a failed read offers a retry', async () => {
    custody.isError.value = true
    custody.data.value = null
    const w = mountPanel()
    await w.get('[data-testid="driver-cash-custody-retry"]').trigger('click')
    expect(custody.refetch).toHaveBeenCalled()
  })
})
