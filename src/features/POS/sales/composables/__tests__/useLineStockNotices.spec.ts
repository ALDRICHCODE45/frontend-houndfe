// Live audit M5 (handoff 70 §8.1): the add-time stock warning stays on its cart line (not only a toast)
// until that line is touched again without a warning, disappears or the sale ends.
import { describe, expect, it } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import type { Sale } from '../../interfaces/sale.types'
import { useLineStockNotices } from '../useLineStockNotices'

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
