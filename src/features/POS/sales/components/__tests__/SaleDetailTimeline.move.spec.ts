// ODD move-sale T4 Part B item 3 (doc 79 §7, §7.2): the server's history events SALE_MOVED_OUT / SALE_MOVED_IN
// (who in `by`, not `actor`), in words, ordered by time with the rest; a sale moved twice (chain) shows both,
// the arrival before the departure in time. Every other event renders as before.
import { describe, expect, it } from 'vitest'
import { mountWithUApp } from '@/test/mountWithUApp'
import SaleDetailTimeline from '../SaleDetailTimeline.vue'

const REGISTERED = { type: 'SALE_REGISTERED', at: '2026-12-14T22:27:13.016Z', actor: { id: 'u', name: 'Manager Centro' }, register: 'Principal' }
const IN = {
  type: 'SALE_MOVED_IN',
  at: '2026-12-14T22:27:13.016Z',
  by: { userId: 'u', name: 'Manager Centro' },
  reason: 'Prueba MV: se registró en Centro por error',
  from: { tenantId: 'centro', branchName: 'Sucursal Centro', folio: 'A-202612-000159', saleId: 's-159' },
}
const OUT = {
  type: 'SALE_MOVED_OUT',
  at: '2026-12-14T23:10:00.000Z',
  by: { userId: 'u2', name: null },
  reason: 'Prueba MV: de vuelta',
  to: { tenantId: 'centro', branchName: 'Sucursal Centro', folio: 'A-202612-000161', saleId: null },
}

const rows = (wrapper: ReturnType<typeof mountWithUApp>) => wrapper.findAll('[data-testid="timeline-event"]').map((row) => row.text().replace(/\s+/g, ' '))

describe('SaleDetailTimeline · moves (B3)', () => {
  it('SALE_MOVED_OUT: where it went, the new folio, by whom and why', () => {
    const wrapper = mountWithUApp(SaleDetailTimeline, { props: { timeline: [{ ...OUT, by: { userId: 'u', name: 'Laura Méndez' } }] as never } })
    const [row] = rows(wrapper)
    expect(row).toContain('Movió la venta a Sucursal Centro · ahora A-202612-000161')
    expect(row).toContain('por Laura Méndez')
    expect(row).toContain('Motivo: Prueba MV: de vuelta')
    // Neutral tile (a move is never a success or a warning).
    expect(wrapper.get('[data-testid="timeline-event-icon-SALE_MOVED_OUT"]').classes()).toEqual(
      expect.arrayContaining(['text-(--hf-muted)', 'bg-(--hf-surface-muted)']),
    )
  })

  it('SALE_MOVED_IN: where it came from and the old folio; a null name says nothing invented', () => {
    const wrapper = mountWithUApp(SaleDetailTimeline, { props: { timeline: [{ ...IN, by: { userId: 'u', name: null } }] as never } })
    const [row] = rows(wrapper)
    expect(row).toContain('Llegó movida desde Sucursal Centro · era A-202612-000159')
    expect(wrapper.find('[data-testid="timeline-actor"]').exists()).toBe(false)
    expect(row).not.toMatch(/NaN|undefined|null/)
  })

  it('a chain (arrived, then moved again) shows both in time order; an arrival at the registration time sits above it', () => {
    const wrapper = mountWithUApp(SaleDetailTimeline, { props: { timeline: [REGISTERED, IN, OUT] as never } })
    const list = rows(wrapper)
    // Newest first, like every history: the departure, then the arrival, then the registration it explains.
    expect(list[0]).toContain('Movió la venta a Sucursal Centro')
    expect(list[1]).toContain('Llegó movida desde Sucursal Centro')
    expect(list[2]).toContain('Venta registrada')
  })

  it('an unknown future event is never read as a payment', () => {
    const wrapper = mountWithUApp(SaleDetailTimeline, { props: { timeline: [{ type: 'SOMETHING_NEW', at: '2026-12-14T22:27:13.016Z' }] as never } })
    expect(wrapper.text()).not.toMatch(/Cobro de|NaN/)
  })
})
