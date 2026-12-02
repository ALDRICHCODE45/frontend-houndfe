// T4b (S11): GET /sales params of the «Pedidos» list (handoff 36 §4). Every view lists orders only
// (deliveryMethod=ANY unless a method filter narrows it) and adds its own backend filter.
import { describe, expect, it } from 'vitest'
import { buildOrdersListParams, sanitizeOrdersViewQuery, ORDERS_VIEWS } from '../useOrdersViews'

const table = { pageIndex: 0, pageSize: 20, sorting: [{ id: 'confirmedAt', desc: true }], globalFilter: 'ana' }

describe('buildOrdersListParams', () => {
  it('lists every order by default (deliveryMethod=ANY) with page, sort and search', () => {
    expect(buildOrdersListParams(table, {}, 'todos')).toEqual({
      page: 1,
      limit: 20,
      sortBy: 'confirmedAt',
      sortOrder: 'desc',
      q: 'ana',
      deliveryMethod: 'ANY',
    })
  })

  it('narrows to the chosen methods and delivery statuses from the filters', () => {
    const params = buildOrdersListParams(table, { deliveryMethod: 'CARRIER,OWN_ROUTE', deliveryStatus: 'PENDING' }, 'todos')
    expect(params.deliveryMethod).toBe('CARRIER,OWN_ROUTE')
    expect(params.deliveryStatus).toBe('PENDING')
  })

  it('«Sin guía» sends shipmentStatus=NONE (the only value slice 3 accepts)', () => {
    expect(buildOrdersListParams(table, {}, 'sin-guia')).toMatchObject({ deliveryMethod: 'ANY', shipmentStatus: 'NONE' })
  })

  it('«Recoger vencidos» sends pickupOverdue=true', () => {
    expect(buildOrdersListParams(table, {}, 'recoger-vencidos')).toMatchObject({ deliveryMethod: 'ANY', pickupOverdue: true })
  })

  it('«Por cobrar» sends confirmed orders with an open debt (existing payment filter)', () => {
    expect(buildOrdersListParams(table, {}, 'por-cobrar')).toMatchObject({
      deliveryMethod: 'ANY',
      status: 'CONFIRMED',
      paymentStatus: 'PARTIAL,CREDIT',
    })
  })

  it('falls back to confirmedAt for a sort the backend does not accept, and drops an empty search', () => {
    const params = buildOrdersListParams({ ...table, sorting: [{ id: 'method', desc: false }], globalFilter: '  ' }, {}, 'todos')
    expect(params.sortBy).toBe('confirmedAt')
    expect(params).not.toHaveProperty('q')
  })
})

describe('ORDERS_VIEWS', () => {
  it('offers only the views the backend supports now, in design order', () => {
    expect(ORDERS_VIEWS.map((view) => view.name)).toEqual(['Todos', 'Sin guía', 'Recoger vencidos', 'Por cobrar'])
  })

  it('sanitizes a stored view query', () => {
    expect(sanitizeOrdersViewQuery({ view: 'sin-guia' })).toEqual({ view: 'sin-guia' })
    expect(sanitizeOrdersViewQuery({ view: 'en-camino' })).toBeUndefined()
    expect(sanitizeOrdersViewQuery(null)).toBeUndefined()
  })
})
