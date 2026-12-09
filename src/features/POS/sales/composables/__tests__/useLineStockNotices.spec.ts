// Live audit M5 (handoff 70 §8.1): the add-time stock warning stays on its cart line (not only a toast)
// until that line is touched again without a warning, disappears or the sale ends.
import { describe, expect, it } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import type { Sale } from '../../interfaces/sale.types'
import { lineStockWarningText, useLineStockNotices } from '../useLineStockNotices'

const item = (id: string, stockWarning?: unknown) => ({
  id, productId: 'p', variantId: null, productName: 'Cama', variantName: null, quantity: 2, unitPriceCents: 100,
  unitPriceCurrency: 'MXN', ...(stockWarning ? { stockWarning } : {}),
}) as Sale['items'][number]
const sale = (items: Sale['items']): Sale => ({ id: 'sale-1', userId: 'u', status: 'DRAFT', items, createdAt: '', updatedAt: '' })

function setup() {
  const drafts = ref<Sale[]>([sale([item('a'), item('b')])])
  const scope = effectScope()
  const notices = scope.run(() => useLineStockNotices(drafts))!
  return { drafts, notices }
}

describe('useLineStockNotices', () => {
  it('keeps the deferred-sale warning on its line: «1 disponible · 1 apartado para ventas por entregar»', () => {
    const { notices } = setup()
    notices.record(sale([item('a', { code: 'STOCK_RESERVED_FOR_DEFERRED_SALE', available: 1, reservedForDeferredSales: 1 }), item('b')]))
    expect(notices.noticeOf('sale-1', 'a')).toBe('1 disponible · 1 apartado para ventas por entregar')
    expect(notices.noticeOf('sale-1', 'b')).toBeNull()
  })

  it('names the backorder reservation too', () => {
    const { notices } = setup()
    notices.record(sale([item('a', { code: 'STOCK_RESERVED_FOR_BACKORDER', available: 0, reserved: 3 })]))
    expect(notices.noticeOf('sale-1', 'a')).toBe('0 disponibles · 3 apartados para pedidos por reposición')
  })

  it('clears it when the same line comes back without a warning, or when the line goes', async () => {
    const { drafts, notices } = setup()
    notices.record(sale([item('a', { code: 'STOCK_RESERVED_FOR_DEFERRED_SALE', available: 1, reservedForDeferredSales: 1 })]))
    notices.record(sale([item('a'), item('b')]), 'a')
    expect(notices.noticeOf('sale-1', 'a')).toBeNull()
    notices.record(sale([item('b', { code: 'STOCK_RESERVED_FOR_DEFERRED_SALE', available: 0, reservedForDeferredSales: 2 })]))
    drafts.value = [sale([item('a')])]
    await nextTick()
    expect(notices.noticeOf('sale-1', 'b')).toBeNull()
  })

  it('forgets a sale', () => {
    const { notices } = setup()
    notices.record(sale([item('a', { code: 'STOCK_RESERVED_FOR_DEFERRED_SALE', available: 1, reservedForDeferredSales: 1 })]))
    notices.forgetSale('sale-1')
    expect(notices.noticeOf('sale-1', 'a')).toBeNull()
  })
})

// Merge feat/customer-credit × bulk-selling: the warning of a bulk line is in base units (grams; packs ×
// base on a presentation line); the line notice reads kg, never «400 disponibles».
describe('lineStockWarningText — bulk lines', () => {
  const weight = { quantity: 400, quantityScale: 1000, displayUnit: 'kg' as const, presentation: null }

  it('a weight line reads kg for the deferred-sale warning', () => {
    expect(
      lineStockWarningText({ code: 'STOCK_RESERVED_FOR_DEFERRED_SALE', available: 1200, reservedForDeferredSales: 400 }, weight),
    ).toBe('1.200 kg disponibles · 0.400 kg apartados para ventas por entregar')
  })

  it('a presentation line reads kg with its presentation unit for the backorder warning', () => {
    const line = {
      quantity: 2, quantityScale: 1, displayUnit: null,
      presentation: { id: 'p', name: 'Bolsa', baseQuantity: 400, baseQuantityDisplay: '0.400', displayUnit: 'kg' as const },
    }
    expect(lineStockWarningText({ code: 'STOCK_RESERVED_FOR_BACKORDER', available: 800, reserved: 200 }, line)).toBe(
      '0.800 kg disponibles · 0.200 kg apartados para pedidos por reposición',
    )
  })

  it('a unit line reads as before', () => {
    expect(lineStockWarningText({ code: 'STOCK_RESERVED_FOR_DEFERRED_SALE', available: 1, reservedForDeferredSales: 1 })).toBe(
      '1 disponible · 1 apartado para ventas por entregar',
    )
  })
})
