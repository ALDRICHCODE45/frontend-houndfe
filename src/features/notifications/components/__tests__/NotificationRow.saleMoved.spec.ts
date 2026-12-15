// ODD move-sale T4 Part B item 6 (doc 79 §7.2): SALE_MOVED in the bell list. The server sentence keeps its
// words; the till owner's extra line (money left your till / post-close correction) goes on its own line,
// the correction one in the warning ink; the row opens the sale only when the person can read sales.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import NotificationRow from '../NotificationRow.vue'
import { makeNotice } from '../../composables/__tests__/support'
import { notificationTargetPath, saleMovedNoticeParts } from '../../utils/notification-format'

const can = vi.hoisted(() => ({ readSale: true }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ userCan: (action: string, subject: string) => action === 'read' && subject === 'Sale' && can.readSale }),
}))

const NOW = new Date(2026, 11, 14, 17, 0, 0)
const BASE = 'Venta A-202612-000161 movida de Sucursal Centro a Sucursal Norte (folio nuevo A-202612-000020) por Manager Centro · Motivo: Prueba MV: error'
const POST_CLOSE = 'El dinero salió de tu caja ya cortada: corrección posterior al corte (el corte no cambia).'
const OPEN_TILL = 'El dinero salió de tu caja.'

function mountRow(body: string, saleId: string | null = 'sale-c') {
  return mount(NotificationRow, {
    props: { item: makeNotice('n1', { type: 'SALE_MOVED', title: 'Venta movida a otra sucursal', body, saleId, requestId: null, folio: 'A-202612-000161', createdAt: NOW.toISOString() }), now: NOW },
  })
}

afterEach(() => {
  can.readSale = true
})

describe('SALE_MOVED in the bell (B6)', () => {
  it('splits the post-close line off the sentence; the rest stays the server words', () => {
    expect(saleMovedNoticeParts({ type: 'SALE_MOVED', body: `${BASE} · ${POST_CLOSE}` })).toEqual({ body: BASE, extra: POST_CLOSE, tone: 'warning' })
    expect(saleMovedNoticeParts({ type: 'SALE_MOVED', body: `${BASE} · ${OPEN_TILL}` })).toEqual({ body: BASE, extra: OPEN_TILL, tone: 'neutral' })
    expect(saleMovedNoticeParts({ type: 'SALE_MOVED', body: BASE })).toEqual({ body: BASE, extra: null, tone: 'neutral' })
    // Any other notice is untouched.
    expect(saleMovedNoticeParts({ type: 'TRANSFER_SENT', body: `x · ${POST_CLOSE}` })).toEqual({ body: `x · ${POST_CLOSE}`, extra: null, tone: 'neutral' })
  })

  it('renders the sentence, then the post-close line on its own line in the warning ink', () => {
    const wrapper = mountRow(`${BASE} · ${POST_CLOSE}`)
    expect(wrapper.get('.nt-body').text()).toBe(BASE)
    const extra = wrapper.get('[data-testid="notification-sale-moved-extra"]')
    expect(extra.text()).toBe(POST_CLOSE)
    expect(extra.attributes('data-tone')).toBe('warning')
    expect(wrapper.get('[data-testid="notification-type"]').text()).toBe('Venta movida')
  })

  it('links to the sale when readable; a button without read:Sale or without saleId', () => {
    expect(mountRow(BASE).get('a').attributes('href')).toBe('/pos/ventas/sale-c')
    can.readSale = false
    expect(mountRow(BASE).find('a').exists()).toBe(false)
    expect(notificationTargetPath({ type: 'SALE_MOVED', requestId: null, saleId: 'sale-c' }, { canReadSales: false })).toBeNull()
    can.readSale = true
    expect(mountRow(BASE, null).find('a').exists()).toBe(false)
  })

  it('regression: other sale notices keep their link without the gate', () => {
    expect(notificationTargetPath({ type: 'SALE_HOLD_REVIEW', requestId: null, saleId: 's-1' }, { canReadSales: false })).toBe('/pos/ventas/s-1')
  })
})
