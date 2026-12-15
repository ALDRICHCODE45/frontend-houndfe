/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck — mounted SFC spec (repo convention).
// ODD move-sale T4 Part B item 2 (doc 79 §7.1, §7.2): in the cash session detail, a correction row
// (`afterClose: true`) is marked «Corrección después del corte» and left out of the cash total; moved rows
// name the other branch and its folio; the session's `postCloseCorrections` show as their own section,
// never in the cashier's blind view. Every other row renders as before.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, RouterLinkStub } from '@vue/test-utils'
import { ref } from 'vue'
import { mountWithUApp } from '@/test/mountWithUApp'
import CashMovementsPanel from '../CashMovementsPanel.vue'

const isMobile = ref(false)
vi.mock('@vueuse/core', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, useBreakpoints: () => ({ smaller: () => isMobile }) }
})
enableAutoUnmount(afterEach)
beforeEach(() => {
  isMobile.value = false
})

const SESSION = { id: 's-1', tenantId: 't-1', registerId: 'r-1', status: 'CLOSED', cashierUserId: 'cashier-1', openingCents: 50000, frozenAt: '2026-12-13T21:00:00.000Z', drawerReleasedAt: null, blind: false }
const BASE = { id: 'm-1', kind: 'SALE_PAYMENT', deltaCents: 30000, method: 'CASH', channelKey: 'CASH', channelLabel: 'Efectivo', sourceType: 'PAYMENT', sourceId: 'p-1', actorUserId: 'u-1', reason: null, occurredAt: '2026-12-13T18:00:00.000Z', saleId: 'sale-c', saleFolio: 'A-202612-000161' }
const OUT = {
  ...BASE, id: 'm-out', kind: 'SALE_MOVED_OUT', sourceType: 'SALE_MOVE_OUT', deltaCents: -30000, reason: 'Prueba MV: error',
  occurredAt: '2026-12-14T20:05:00.000Z', afterClose: true, otherBranch: { tenantId: 'norte', name: 'Sucursal Norte' }, otherFolio: 'A-202612-000020',
}
const CORRECTION = {
  movementId: 'm-out', kind: 'SALE_MOVED_OUT', saleId: 'sale-c', saleFolio: 'A-202612-000161',
  target: { tenantId: 'norte', branchName: 'Sucursal Norte', saleFolio: 'A-202612-000020' },
  method: 'CASH', channelKey: 'CASH', channelLabel: 'Efectivo', amountCents: 30000, deltaCents: -30000,
  by: { userId: 'u-1', name: 'Manager Centro' }, at: '2026-12-14T20:05:00.000Z', reason: 'Prueba MV: error',
}

function mountPanel(detail) {
  return mountWithUApp(CashMovementsPanel, {
    props: { detail: { session: SESSION, register: { id: 'r-1', name: 'Caja', isActive: true }, movements: [], counts: [], handovers: [], closing: null, channelSnapshot: null, ...detail }, currentUserId: 'cashier-1', canOpenSales: true },
    global: { stubs: { RouterLink: RouterLinkStub } },
  })
}

describe('CashMovementsPanel · corrections after the cut (B2)', () => {
  it('a correction row is marked, names the other branch and its folio, and stays out of the cash total', () => {
    const wrapper = mountPanel({ movements: [BASE, OUT], postCloseCorrections: [CORRECTION] })
    expect(wrapper.get('[data-testid="cash-movement-m-out"]').text()).toBe('Venta movida a Sucursal Norte')
    expect(wrapper.get('[data-testid="cash-movement-after-close-m-out"]').text()).toContain('Corrección después del corte')
    expect(wrapper.get('[data-testid="cash-movement-other-m-out"]').text()).toBe('Folio en Norte: A-202612-000020')
    expect(wrapper.find('[data-testid="cash-movement-after-close-m-1"]').exists()).toBe(false)
    const text = wrapper.text().replace(/\s+/g, ' ')
    expect(text).toContain('Efectivo: $300.00')
    expect(text).toContain('El total no incluye las correcciones después del corte.')
  })

  it('the session corrections show as their own section', () => {
    const wrapper = mountPanel({ movements: [BASE, OUT], postCloseCorrections: [CORRECTION] })
    const section = wrapper.get('[data-testid="cash-post-close-corrections"]')
    expect(section.text()).toContain('Correcciones después del corte')
    expect(section.text()).toContain('Venta movida a Sucursal Norte · A-202612-000161')
  })

  it('the blind view of the cashier never shows them', () => {
    const wrapper = mountPanel({ session: { ...SESSION, status: 'COUNTING', blind: true }, movements: [OUT], postCloseCorrections: [CORRECTION] })
    expect(wrapper.find('[data-testid="cash-post-close-corrections"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Corrección después del corte')
  })

  it('a moved row of an open till (no afterClose) has no marker; a destination row names where it came from', () => {
    const inRow = { ...BASE, id: 'm-in', kind: 'SALE_MOVED_IN', sourceType: 'SALE_MOVE_IN', otherBranch: { tenantId: 'c', name: 'Sucursal Centro' }, otherFolio: 'A-202612-000161', saleFolio: 'A-202612-000020' }
    const wrapper = mountPanel({ session: { ...SESSION, status: 'OPEN' }, movements: [inRow], postCloseCorrections: [] })
    expect(wrapper.get('[data-testid="cash-movement-m-in"]').text()).toBe('Venta movida desde Sucursal Centro')
    expect(wrapper.get('[data-testid="cash-movement-other-m-in"]').text()).toBe('Folio en Centro: A-202612-000161')
    expect(wrapper.find('[data-testid="cash-movement-after-close-m-in"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="cash-post-close-corrections"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('El total no incluye')
  })
})
