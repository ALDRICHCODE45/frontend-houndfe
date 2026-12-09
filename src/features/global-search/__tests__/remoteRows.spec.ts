import { describe, expect, it, vi } from 'vitest'
import { buildRemoteEntry, type RemoteRowDeps } from '../sources/remoteRows'
import type { RemoteSearchItem } from '../remote/remote.types'

/**
 * ODD global-search T3b: GET /search items (handoff 47 §3) → palette rows.
 * Row anatomy (BRIEF S2 (5)) and the primary action per screen (S2 (1), L6):
 * on the sale screen products «Agregar a la venta» / customers «Asignar a esta
 * venta» through the screen's own handlers; outside it «Vender ahora» / «Ver
 * producto» and «Abrir ficha». Enter opens the record; only the exact match
 * confirms the primary action on Enter (L7), and nothing is ever added by itself.
 */

const NOW = new Date('2026-12-04T18:00:00.000Z')

function deps(overrides: Partial<RemoteRowDeps> = {}): RemoteRowDeps {
  return { navigate: vi.fn(), sale: null, sellNow: null, now: NOW, ...overrides }
}

function saleHandlers() {
  return { addProduct: vi.fn(), addPresentation: vi.fn(), pickVariant: vi.fn(), assignCustomer: vi.fn() }
}

function product(meta: Record<string, unknown> = {}, extra: Partial<RemoteSearchItem> = {}): RemoteSearchItem {
  return {
    id: 'p1',
    title: 'Croquetas Premium Adulto',
    subtitle: 'Marca · CRQ-001',
    meta: {
      productId: 'p1',
      variantId: null,
      sellInPos: true,
      stock: 5,
      addable: true,
      priceCents: 25000,
      sku: 'CRQ-001',
      barcode: '0012345678905',
      brand: 'Marca',
      isService: false,
      hasVariants: false,
      ...meta,
    },
    ...extra,
  }
}

const CUSTOMER: RemoteSearchItem = {
  id: 'c1',
  title: 'José Pérez',
  subtitle: 'jose@example.com',
  match: { field: 'pet', value: 'Firulais' },
  meta: {
    customerId: 'c1',
    phone: '55 **** 5678',
    petNames: ['Firulais'],
    purchasesCount: 2,
    lastPurchaseAt: '2026-12-03T18:00:00.000Z',
  },
}

const SALE: RemoteSearchItem = {
  id: 's46',
  title: 'A-202612-000046',
  subtitle: 'José Pérez',
  meta: {
    saleId: 's46',
    folio: 'A-202612-000046',
    status: 'CONFIRMED',
    totalCents: 31000,
    createdAt: '2026-12-03T17:00:00.000Z',
    customerName: 'José Pérez',
  },
}

describe('products', () => {
  it('reads brand · SKU, the PUBLICO price and the stock words', () => {
    const entry = buildRemoteEntry('products', product(), 'remote:products', deps())
    expect(entry.title).toBe('Croquetas Premium Adulto')
    expect(entry.context).toBe('Marca · SKU CRQ-001')
    expect(entry.icon).toBe('i-lucide-package')
    expect(entry.meta).toEqual({ value: '$250.00', status: '5 disponibles' })
  })

  it('says why it matched when the hit is the barcode', () => {
    const item = product({}, { match: { field: 'barcode', value: '0012345678905' } })
    expect(buildRemoteEntry('products', item, 'remote:products', deps()).context).toBe('Marca · Código 0012345678905')
  })

  it('«Sin precio» for priceCents null or 0; no stock word for services; «Sin existencias» at 0', () => {
    expect(buildRemoteEntry('products', product({ priceCents: 0 }), 'remote:products', deps()).meta?.value).toBe('Sin precio')
    const service = buildRemoteEntry('products', product({ priceCents: null, stock: null, isService: true }), 'remote:products', deps())
    expect(service.meta).toEqual({ value: 'Sin precio', status: 'Servicio' })
    const out = buildRemoteEntry('products', product({ stock: 0, addable: false }), 'remote:products', deps())
    expect(out.meta).toEqual({ value: '$250.00', status: 'Sin existencias', tone: 'danger' })
    expect(buildRemoteEntry('products', product({ stock: 1 }), 'remote:products', deps()).meta?.status).toBe('1 disponible')
  })

  it('on the sale screen: Ctrl ↵ «Agregar a la venta» through the screen handler; Enter opens the product', () => {
    const sale = saleHandlers()
    const d = deps({ sale })
    const entry = buildRemoteEntry('products', product(), 'remote:products', d)
    expect(entry.primary?.label).toBe('Agregar a la venta')
    expect(entry.primary?.ariaLabel).toBe('Agregar Croquetas Premium Adulto a la venta')
    void entry.primary!.run()
    expect(sale.addProduct).toHaveBeenCalledWith('p1', null)
    void entry.run()
    expect(d.navigate).toHaveBeenCalledWith('/pos/products/p1')
    expect(sale.addProduct).toHaveBeenCalledTimes(1)
  })

  it('adds a variant row with its variant id', () => {
    const sale = saleHandlers()
    const item = product({ variantId: 'v5' }, { id: 'v5', title: 'Arena Sanitaria — 5kg' })
    void buildRemoteEntry('products', item, 'remote:products', deps({ sale })).primary!.run()
    expect(sale.addProduct).toHaveBeenCalledWith('p1', 'v5')
  })

  it('a parent with variants opens the variant picker on the sale screen instead of adding', () => {
    const sale = saleHandlers()
    const item = product({ hasVariants: true, addable: false, stock: 12 })
    const entry = buildRemoteEntry('products', item, 'remote:products', deps({ sale }))
    expect(entry.primary?.label).toBe('Elegir variante')
    void entry.primary!.run()
    expect(sale.pickVariant).toHaveBeenCalledWith('p1')
    expect(sale.addProduct).not.toHaveBeenCalled()
  })

  it('a parent with variants outside the sale is only «Ver producto»', () => {
    const sellNow = vi.fn()
    const entry = buildRemoteEntry('products', product({ hasVariants: true, addable: false }), 'remote:products', deps({ sellNow }))
    expect(entry.primary).toBeUndefined()
    expect(entry.enterLabel).toBe('ver producto')
  })

  it('offers no add when the server says it is not addable', () => {
    const entry = buildRemoteEntry('products', product({ stock: 0, addable: false }), 'remote:products', deps({ sale: saleHandlers() }))
    expect(entry.primary).toBeUndefined()
  })

  it('outside the sale: Ctrl ↵ «Vender ahora», Enter «Ver producto»', () => {
    const sellNow = vi.fn()
    const d = deps({ sellNow })
    const entry = buildRemoteEntry('products', product({ variantId: 'v5' }), 'remote:products', d)
    expect(entry.primary?.label).toBe('Vender ahora')
    void entry.primary!.run()
    expect(sellNow).toHaveBeenCalledWith('p1', 'v5')
    void entry.run()
    expect(d.navigate).toHaveBeenCalledWith('/pos/products/p1')
    // Without the permission to sell, the action is not built.
    expect(buildRemoteEntry('products', product(), 'remote:products', deps()).primary).toBeUndefined()
  })

  it('exact match on the sale screen: Enter confirms the primary action (scanner, L7)', () => {
    const sale = saleHandlers()
    const d = deps({ sale })
    const entry = buildRemoteEntry('products', product(), 'exact', d)
    expect(entry.enterLabel).toBe('agregar a la venta')
    void entry.run()
    expect(sale.addProduct).toHaveBeenCalledWith('p1', null)
    expect(d.navigate).not.toHaveBeenCalled()
  })

  it('exact match outside the sale: Enter opens the product (never sells by itself)', () => {
    const sellNow = vi.fn()
    const d = deps({ sellNow })
    void buildRemoteEntry('products', product(), 'exact', d).run()
    expect(d.navigate).toHaveBeenCalledWith('/pos/products/p1')
    expect(sellNow).not.toHaveBeenCalled()
  })

  it('records the search item id (product or variant) as the recent', () => {
    const item = product({ variantId: 'v5' }, { id: 'v5', title: 'Arena — 5kg' })
    expect(buildRemoteEntry('products', item, 'remote:products', deps()).recent).toEqual({
      kind: 'product',
      refId: 'v5',
      label: 'Arena — 5kg',
    })
  })
})

// Live bulk audit A4 (handoff 73 §5.2): a bulk product reads «$100.00 / kg · 5.250 kg disponibles»,
// never grams; a PRESENTATION hit is a pack, and adding it adds that pack, never the bare product.
describe('products sold in bulk', () => {
  const bulk = (meta: Record<string, unknown> = {}) =>
    product({
      kind: 'PRODUCT',
      priceCents: 10000,
      stock: 5250,
      stockDisplay: '5.250',
      soldInBulk: true,
      quantityScale: 1000,
      displayUnit: 'kg',
      presentationId: null,
      presentation: null,
      ...meta,
    })
  const pack = (meta: Record<string, unknown> = {}) =>
    product(
      {
        kind: 'PRESENTATION',
        productId: 'g1',
        presentationId: 'pr-1',
        priceCents: 4000,
        stock: 5250,
        stockDisplay: '5.250',
        sku: 'CROQ-400',
        brand: null,
        soldInBulk: true,
        quantityScale: 1000,
        displayUnit: 'kg',
        presentation: {
          id: 'pr-1',
          name: 'Bolsa 400 g',
          baseQuantity: 400,
          baseQuantityDisplay: '0.400',
          displayUnit: 'kg',
          priceCents: 4000,
          priceSource: 'FIXED',
        },
        ...meta,
      },
      { id: 'pr-1', title: 'Croqueta granel — Bolsa 400 g', subtitle: 'CROQ-400' },
    )

  it('reads the price per kg and the stock in kg', () => {
    const entry = buildRemoteEntry('products', bulk(), 'remote:products', deps())
    expect(entry.meta).toEqual({ value: '$100.00 / kg', status: '5.250 kg disponibles' })
  })

  it('scales the stock itself when the server sends no stockDisplay, and says «Sin existencias» at 0', () => {
    expect(buildRemoteEntry('products', bulk({ stockDisplay: null }), 'remote:products', deps()).meta?.status).toBe(
      '5.250 kg disponibles',
    )
    const out = buildRemoteEntry('products', bulk({ stock: 0, stockDisplay: '0.000', addable: false }), 'remote:products', deps())
    expect(out.meta).toEqual({ value: '$100.00 / kg', status: 'Sin existencias', tone: 'danger' })
  })

  it('a unit product keeps «$250.00 · 5 disponibles»', () => {
    const entry = buildRemoteEntry('products', product({ kind: 'PRODUCT', soldInBulk: false, displayUnit: null, stockDisplay: '5' }), 'remote:products', deps())
    expect(entry.meta).toEqual({ value: '$250.00', status: '5 disponibles' })
  })

  it('a PRESENTATION hit reads as a pack: its size, the price per pack and the stock in kg', () => {
    const entry = buildRemoteEntry('products', pack(), 'remote:products', deps())
    expect(entry.context).toBe('Paquete de 0.400 kg · SKU CROQ-400')
    expect(entry.meta).toEqual({ value: '$40.00 / paquete', status: '5.250 kg disponibles' })
  })

  it('a pack that does not fit in stock says so', () => {
    const entry = buildRemoteEntry('products', pack({ stock: 300, stockDisplay: '0.300', addable: false }), 'remote:products', deps())
    expect(entry.meta).toEqual({ value: '$40.00 / paquete', status: 'No alcanza para un paquete', tone: 'danger' })
  })

  it('«Agregar a la venta» on a PRESENTATION hit adds one pack, never the bare product', () => {
    const sale = saleHandlers()
    const entry = buildRemoteEntry('products', pack(), 'remote:products', deps({ sale }))
    expect(entry.primary?.label).toBe('Agregar a la venta')
    expect(entry.primary?.ariaLabel).toBe('Agregar 1 Bolsa 400 g de Croqueta granel — Bolsa 400 g a la venta')
    void entry.primary!.run()
    expect(sale.addPresentation).toHaveBeenCalledWith('g1', null, 'pr-1')
    expect(sale.addProduct).not.toHaveBeenCalled()
  })

  it('an exact PRESENTATION match on the sale screen: Enter adds the pack', () => {
    const sale = saleHandlers()
    void buildRemoteEntry('products', pack({ variantId: 'v2' }), 'exact', deps({ sale })).run()
    expect(sale.addPresentation).toHaveBeenCalledWith('g1', 'v2', 'pr-1')
    expect(sale.addProduct).not.toHaveBeenCalled()
  })

  it('a PRESENTATION hit offers no add when the screen cannot add a pack or the pack does not fit', () => {
    const { addPresentation: _ignored, ...withoutPack } = saleHandlers()
    expect(buildRemoteEntry('products', pack(), 'remote:products', deps({ sale: withoutPack })).primary).toBeUndefined()
    const sale = saleHandlers()
    expect(buildRemoteEntry('products', pack({ addable: false }), 'remote:products', deps({ sale })).primary).toBeUndefined()
  })

  it('«Vender ahora» on a PRESENTATION hit passes the pack along', () => {
    const sellNow = vi.fn()
    void buildRemoteEntry('products', pack(), 'remote:products', deps({ sellNow })).primary!.run()
    expect(sellNow).toHaveBeenCalledWith('g1', null, 'pr-1')
  })

  it('Enter on a PRESENTATION hit opens its product', () => {
    const d = deps()
    void buildRemoteEntry('products', pack(), 'remote:products', d).run()
    expect(d.navigate).toHaveBeenCalledWith('/pos/products/g1')
  })
})

describe('customers', () => {
  it('shows the phone exactly as the server sends it (masked or not), pets and purchases', () => {
    const entry = buildRemoteEntry('customers', CUSTOMER, 'remote:customers', deps())
    expect(entry.initials).toBe('JP')
    expect(entry.context).toBe('55 **** 5678 · Firulais · 2 compras')
    const full = { ...CUSTOMER, meta: { ...CUSTOMER.meta, phone: '+525512345678', petNames: ['Max', 'Lola', 'Kira'], purchasesCount: 1 } }
    expect(buildRemoteEntry('customers', full, 'remote:customers', deps()).context).toBe(
      '+525512345678 · Max, Lola y 1 más · 1 compra',
    )
  })

  it('names the email or business name when that is what matched', () => {
    const byEmail = { ...CUSTOMER, match: { field: 'email', value: 'jose@example.com' } }
    expect(buildRemoteEntry('customers', byEmail, 'remote:customers', deps()).context).toBe(
      'jose@example.com · 55 **** 5678 · Firulais · 2 compras',
    )
  })

  it('on the sale screen: Ctrl ↵ «Asignar a esta venta»; Enter «Abrir ficha»', () => {
    const sale = saleHandlers()
    const d = deps({ sale })
    const entry = buildRemoteEntry('customers', CUSTOMER, 'remote:customers', d)
    expect(entry.primary?.label).toBe('Asignar a esta venta')
    void entry.primary!.run()
    expect(sale.assignCustomer).toHaveBeenCalledWith('c1')
    expect(entry.enterLabel).toBe('abrir ficha')
    void entry.run()
    expect(d.navigate).toHaveBeenCalledWith('/pos/customers/c1')
    expect(entry.recent).toEqual({ kind: 'customer', refId: 'c1', label: 'José Pérez' })
  })

  it('outside the sale: only «Abrir ficha»', () => {
    expect(buildRemoteEntry('customers', CUSTOMER, 'remote:customers', deps({ sellNow: vi.fn() })).primary).toBeUndefined()
  })
})

describe('sales, orders, quotations, shipments', () => {
  it('a sale: folio, customer and date, total and status; Enter opens it', () => {
    const d = deps()
    const entry = buildRemoteEntry('sales', SALE, 'remote:sales', d)
    expect(entry.title).toBe('A-202612-000046')
    expect(entry.context).toBe('José Pérez · 3 dic, 11:00')
    expect(entry.meta).toEqual({ value: '$310.00', status: 'Confirmada' })
    void entry.run()
    expect(d.navigate).toHaveBeenCalledWith('/pos/ventas/s46')
    expect(entry.recent).toEqual({ kind: 'sale', refId: 's46', label: 'A-202612-000046' })
  })

  it('today reads «hoy»', () => {
    const today = { ...SALE, meta: { ...SALE.meta, createdAt: '2026-12-04T17:42:00.000Z' } }
    expect(buildRemoteEntry('sales', today, 'remote:sales', deps()).context).toBe('José Pérez · hoy 11:42')
  })

  it('an order adds the delivery method, carrier, tracking and the shipment status', () => {
    const order = {
      ...SALE,
      meta: { ...SALE.meta, deliveryMethod: 'CARRIER', carrier: 'DHL', trackingNumber: 'TRK123456789MX', shipmentStatus: 'IN_TRANSIT' },
    }
    const entry = buildRemoteEntry('orders', order, 'remote:orders', deps())
    expect(entry.context).toBe('José Pérez · 3 dic, 11:00 · Paquetería · DHL · TRK123456789MX')
    expect(entry.meta).toEqual({ value: '$310.00', status: 'En tránsito' })
    expect(entry.recent).toEqual({ kind: 'sale', refId: 's46', label: 'A-202612-000046' })
  })

  it('a quotation opens the quotation and records it', () => {
    const d = deps()
    const quotation: RemoteSearchItem = {
      id: 'q77',
      title: 'C-202612-000077',
      subtitle: 'José Pérez',
      meta: { quotationId: 'q77', folio: 'C-202612-000077', status: 'DRAFT', totalCents: 9900, createdAt: '2026-12-03T17:00:00.000Z', expiresAt: '2026-12-10T17:00:00.000Z', customerName: 'José Pérez' },
    }
    const entry = buildRemoteEntry('quotations', quotation, 'remote:quotations', d)
    expect(entry.context).toBe('José Pérez · 3 dic, 11:00 · vence 10 dic')
    expect(entry.meta).toEqual({ value: '$99.00', status: 'Borrador' })
    void entry.run()
    expect(d.navigate).toHaveBeenCalledWith('/pos/cotizaciones/q77')
    expect(entry.recent).toEqual({ kind: 'quotation', refId: 'q77', label: 'C-202612-000077' })
  })

  it('a shipment opens its order and is recorded as the sale', () => {
    const d = deps()
    const shipment: RemoteSearchItem = {
      id: 'sh1',
      title: 'TRK123456789MX',
      subtitle: 'DHL · A-202612-000046',
      meta: { saleId: 's46', shipmentId: 'sh1', carrier: 'DHL', trackingNumber: 'TRK123456789MX', status: 'IN_TRANSIT' },
    }
    const entry = buildRemoteEntry('shipments', shipment, 'remote:shipments', d)
    expect(entry.context).toBe('DHL · A-202612-000046')
    expect(entry.meta).toEqual({ status: 'En tránsito' })
    void entry.run()
    expect(d.navigate).toHaveBeenCalledWith('/pos/ventas/s46')
    expect(entry.recent).toEqual({ kind: 'sale', refId: 's46', label: 'TRK123456789MX' })
  })
})

// bulk-selling T5 (S7, handoff 73 §4.2, §9.3): GET /search prices a pack in PUBLICO. On the sale
// screen with another list, a computed pack is charged at that list, so its PUBLICO figure is not
// shown as the price; a fixed pack costs the same on every list. Outside the sale, PUBLICO stays.
describe('pack price and the sale price list', () => {
  const computedPack = (meta: Record<string, unknown> = {}) =>
    product(
      {
        kind: 'PRESENTATION',
        productId: 'g1',
        presentationId: 'pr-1',
        priceCents: 4000,
        stock: 5250,
        stockDisplay: '5.250',
        sku: 'CROQ-400',
        brand: null,
        soldInBulk: true,
        quantityScale: 1000,
        displayUnit: 'kg',
        presentation: {
          id: 'pr-1',
          name: 'Bolsa 400 g',
          baseQuantity: 400,
          baseQuantityDisplay: '0.400',
          displayUnit: 'kg',
          priceCents: 4000,
          priceSource: 'COMPUTED',
        },
        ...meta,
      },
      { id: 'pr-1', title: 'Croqueta granel — Bolsa 400 g', subtitle: 'CROQ-400' },
    )

  it('a computed pack on a sale with MAYOREO reads «Precio de MAYOREO», not the PUBLICO figure', () => {
    const sale = { ...saleHandlers(), packPriceListName: () => 'MAYOREO' }
    const entry = buildRemoteEntry('products', computedPack(), 'remote:products', deps({ sale }))
    expect(entry.meta?.value).toBe('Precio de MAYOREO')
  })

  it('a fixed pack keeps its price on any list', () => {
    const sale = { ...saleHandlers(), packPriceListName: () => 'MAYOREO' }
    const fixed = computedPack({
      presentation: { id: 'pr-1', name: 'Bolsa 400 g', baseQuantity: 400, baseQuantityDisplay: '0.400', displayUnit: 'kg', priceCents: 4500, priceSource: 'FIXED' },
      priceCents: 4500,
    })
    expect(buildRemoteEntry('products', fixed, 'remote:products', deps({ sale })).meta?.value).toBe('$45.00 / paquete')
  })

  it('PUBLICO on the sale, or outside it, keeps the price per pack', () => {
    const sale = { ...saleHandlers(), packPriceListName: () => null }
    expect(buildRemoteEntry('products', computedPack(), 'remote:products', deps({ sale })).meta?.value).toBe('$40.00 / paquete')
    expect(buildRemoteEntry('products', computedPack(), 'remote:products', deps()).meta?.value).toBe('$40.00 / paquete')
  })
})
