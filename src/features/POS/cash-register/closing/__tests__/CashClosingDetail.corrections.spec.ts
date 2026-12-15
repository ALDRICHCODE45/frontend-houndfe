/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck — mounted SFC spec (repo convention).
/**
 * ODD move-sale T4 Part B item 2 (doc 79 §6, §7.1; board 06 «Corte de Caja 1 de Centro: foto original +
 * correcciones»): a closed cut keeps its snapshot exactly and adds «Correcciones después del corte» (sale
 * folio, destination branch, amount by method, who/when/why) plus the informative «Diferencia con
 * correcciones» beside the official difference, which never changes. A cut without corrections renders
 * exactly as before.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { RouterLinkStub } from '@vue/test-utils'
import { mountWithUApp } from '@/test/mountWithUApp'
import { CLOSING } from './closingFixtures'

const state = { closing: ref(CLOSING), isLoading: ref(false), isError: ref(false), error: ref(null), refetch: vi.fn() }
vi.mock('../useCashClosing', () => ({ useCashClosingDetail: () => state }))
const access = { canReadSessions: ref(true), canReadSales: ref(true) }
vi.mock('../../composables/useCashAccess', () => ({ useCashAccess: () => access }))
vi.mock('../../composables/useCashSessions', () => ({ useCashSessionDetail: () => ({ detail: ref(null) }) }))
vi.mock('../../api/cash.api', () => ({ cashApi: { getClosingPdf: vi.fn() } }))

import CashClosingDetail from '../CashClosingDetail.vue'

const CORRECTIONS = [
  {
    movementId: 'mv-1', kind: 'SALE_MOVED_OUT', saleId: 'sale-c', saleFolio: 'A-202612-000161',
    target: { tenantId: 'norte', branchName: 'Sucursal Norte', saleFolio: 'A-202612-000020' },
    method: 'CASH', channelKey: 'CASH', channelLabel: 'Efectivo', amountCents: 30000, deltaCents: -30000,
    by: { userId: 'u-1', name: 'Manager Centro' }, at: '2026-12-14T20:05:00.000Z', reason: 'Prueba MV: se registró en Centro por error',
  },
  {
    movementId: 'mv-2', kind: 'SALE_MOVED_OUT', saleId: 'sale-c', saleFolio: 'A-202612-000161',
    target: { tenantId: 'norte', branchName: 'Sucursal Norte', saleFolio: 'A-202612-000020' },
    method: 'CARD_DEBIT', channelKey: 'CARD', channelLabel: 'Tarjeta', amountCents: 18900, deltaCents: -18900,
    by: { userId: 'u-1', name: 'Manager Centro' }, at: '2026-12-14T20:05:00.000Z', reason: 'Prueba MV: se registró en Centro por error',
  },
]
const DIFFERENCE = {
  informative: true,
  expectedCashCents: 39000,
  correctionsCashCents: -30000,
  expectedCashWithCorrectionsCents: 9000,
  differenceCents: -30000,
  differenceWithCorrectionsCents: 0,
  channels: [
    { channelKey: 'CASH', channelLabel: 'Efectivo', method: 'CASH', differenceCents: -30000, correctionsCents: -30000, differenceWithCorrectionsCents: 0 },
    { channelKey: 'CARD', channelLabel: 'Tarjeta', method: 'CARD_DEBIT', differenceCents: 0, correctionsCents: -18900, differenceWithCorrectionsCents: 18900 },
  ],
}

function mountDetail() {
  return mountWithUApp(CashClosingDetail, { props: { closingId: CLOSING.id }, global: { stubs: { RouterLink: RouterLinkStub } } })
}

beforeEach(() => {
  state.closing.value = CLOSING
  access.canReadSales.value = true
})
afterEach(() => vi.restoreAllMocks())

describe('CashClosingDetail · corrections after the cut (B2)', () => {
  it('lists each moved sale once with the branch, the new folio, who, when, why and the amount by method', () => {
    state.closing.value = { ...CLOSING, postCloseCorrections: CORRECTIONS, differenceWithCorrections: DIFFERENCE }
    const wrapper = mountDetail()
    const section = wrapper.get('[data-testid="cash-post-close-corrections"]')
    expect(section.get('h4').text()).toBe('Correcciones después del corte')
    const rows = section.findAll('[data-testid="cash-post-close-correction"]')
    expect(rows).toHaveLength(1)
    const row = rows[0].text().replace(/\s+/g, ' ')
    expect(row).toContain('Venta movida a Sucursal Norte · A-202612-000161')
    expect(row).toContain('Ahora A-202612-000020 en Sucursal Norte · por Manager Centro · 14 dic, 14:05')
    expect(row).toContain('Motivo: «Prueba MV: se registró en Centro por error»')
    expect(row).toContain('−$300.00 Efectivo')
    expect(row).toContain('−$189.00 Tarjeta')
    // The sale folio links to this branch's sale (now MOVED) with read:Sale.
    expect(rows[0].findComponent(RouterLinkStub).props('to')).toEqual({ name: 'pos-sale-detail', params: { id: 'sale-c' } })
    expect(section.text()).toContain('El corte no se reabrió ni cambió: estas salidas se registraron después de cerrarlo.')
  })

  it('«Diferencia con correcciones» sits beside the official difference, labelled informative; the official one is unchanged', () => {
    state.closing.value = { ...CLOSING, postCloseCorrections: CORRECTIONS, differenceWithCorrections: DIFFERENCE }
    const wrapper = mountDetail()
    const totals = wrapper.get('[data-testid="cash-closing-totals"]').text().replace(/\s+/g, ' ')
    // The official difference still reads from the snapshot.
    expect(totals).toContain('Declarado vs esperado')
    const informative = wrapper.get('[data-testid="cash-closing-difference-with-corrections"]').text().replace(/\s+/g, ' ')
    expect(informative).toContain('Diferencia con correcciones (informativa)')
    expect(informative).toContain('$0.00')
    const table = wrapper.get('[data-testid="cash-post-close-difference"]').text().replace(/\s+/g, ' ')
    expect(table).toContain('Informativa: la diferencia oficial del corte no cambia.')
    expect(table).toContain('Efectivo')
    // Amounts taken off use the typographic minus.
    expect(table).toContain('−$300.00')
    expect(table).not.toContain('-$300.00')
    expect(table).toContain('Tarjeta')
  })

  it('without read:Sale the folio is plain text', () => {
    access.canReadSales.value = false
    state.closing.value = { ...CLOSING, postCloseCorrections: CORRECTIONS, differenceWithCorrections: DIFFERENCE }
    const wrapper = mountDetail()
    expect(wrapper.get('[data-testid="cash-post-close-corrections"]').findComponent(RouterLinkStub).exists()).toBe(false)
  })

  it('regression: a cut without corrections ([] / null / absent) renders exactly as before', () => {
    const before = mountDetail().html()
    state.closing.value = { ...CLOSING, postCloseCorrections: [], differenceWithCorrections: null }
    const empty = mountDetail()
    expect(empty.find('[data-testid="cash-post-close-corrections"]').exists()).toBe(false)
    expect(empty.find('[data-testid="cash-closing-difference-with-corrections"]').exists()).toBe(false)
    expect(empty.html()).toBe(before)
  })

  it('a moved sale line is a neutral note, never the danger «Cancelada» look', () => {
    state.closing.value = { ...CLOSING, snapshot: { ...CLOSING.snapshot, sales: [{ saleId: 's', saleFolio: 'A-1', paymentsCents: 1, changeCents: 0, refundsCents: 0, cashNetCents: 1, firstOccurredAt: '2026-11-05T14:51:00.000Z', saleStatus: 'MOVED', movedOutCents: 1 }] } }
    const badge = mountDetail().get('[data-testid="cash-closing-sale-moved"]')
    expect(badge.attributes('data-tone')).toBe('neutral')
  })
})
