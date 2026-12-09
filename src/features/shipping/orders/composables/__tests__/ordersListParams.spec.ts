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

  it('«Sin guía» sends shipmentStatus=NONE', () => {
    expect(buildOrdersListParams(table, {}, 'sin-guia')).toMatchObject({ deliveryMethod: 'ANY', shipmentStatus: 'NONE' })
  })

  // T5 (S11, handoff 37 §6): shipment status views and filter.
  it('«En camino» sends carrier orders in SHIPPED and «Por conciliar» the uncertain purchases', () => {
    // Backend L20: the sale is SHIPPED only while its current label is IN_TRANSIT, OUT_FOR_DELIVERY or EXCEPTION.
    const enCamino = buildOrdersListParams(table, { deliveryMethod: ['OWN_ROUTE'], deliveryStatus: ['PENDING'] }, 'en-camino')
    expect(enCamino).toMatchObject({ deliveryMethod: 'CARRIER', deliveryStatus: 'SHIPPED' })
    expect(enCamino).not.toHaveProperty('shipmentStatus')
    expect(buildOrdersListParams(table, {}, 'por-conciliar')).toMatchObject({ shipmentStatus: 'PURCHASE_UNKNOWN,PURCHASING' })
  })

  it('the «Guía» filter sends its statuses as CSV; a view with its own status wins', () => {
    expect(buildOrdersListParams(table, { shipmentStatus: ['NONE', 'DELIVERED'] }, 'todos')).toMatchObject({ shipmentStatus: 'NONE,DELIVERED' })
    expect(buildOrdersListParams(table, { shipmentStatus: 'DELIVERED' }, 'por-conciliar')).toMatchObject({ shipmentStatus: 'PURCHASE_UNKNOWN,PURCHASING' })
    expect(buildOrdersListParams(table, {}, 'todos')).not.toHaveProperty('shipmentStatus')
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
  it('offers the views of design 04 in order', () => {
    expect(ORDERS_VIEWS.map((view) => view.name)).toEqual(['Todos', 'Sin guía', 'En camino', 'Por conciliar', 'Recoger vencidos', 'Por cobrar'])
  })

  it('sanitizes a stored view query', () => {
    expect(sanitizeOrdersViewQuery({ view: 'sin-guia' })).toEqual({ view: 'sin-guia' })
    expect(sanitizeOrdersViewQuery({ view: 'por-conciliar' })).toEqual({ view: 'por-conciliar' })
    expect(sanitizeOrdersViewQuery({ view: 'no-existe' })).toBeUndefined()
    expect(sanitizeOrdersViewQuery(null)).toBeUndefined()
  })
})

// reserved-stock T2 (handoff 70 §8.3): «Con faltante de stock».
describe('buildOrdersListParams — stock shortage', () => {
  it('sends hasStockShortage=true only when the filter is on', () => {
    expect(buildOrdersListParams(table, { hasStockShortage: ['true'] }, 'todos')).toMatchObject({ hasStockShortage: true })
    expect(buildOrdersListParams(table, {}, 'todos')).not.toHaveProperty('hasStockShortage')
  })
})
