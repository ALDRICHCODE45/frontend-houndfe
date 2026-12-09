/**
 * Live audit M5 (handoff 70 §8.1): the add/PATCH response flags the touched line with a non-blocking
 * `stockWarning` that is never stored by the server. The cart keeps it on that line — «1 disponible ·
 * 1 apartado para ventas por entregar» — until the line comes back without a warning, disappears, or
 * the sale is charged or discarded. Plain text, no secret.
 */
import { ref, watch, type Ref } from 'vue'
import type { Sale, SaleItemStockWarning } from '../interfaces/sale.types'

const units = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

export function lineStockWarningText(warning: SaleItemStockWarning): string {
  const available = units(warning.available, 'disponible', 'disponibles')
  if (warning.code === 'STOCK_RESERVED_FOR_DEFERRED_SALE') {
    return `${available} · ${units(warning.reservedForDeferredSales, 'apartado', 'apartados')} para ventas por entregar`
  }
  return `${available} · ${units(warning.reserved, 'apartado', 'apartados')} para pedidos por reposición`
}

export function useLineStockNotices(drafts: Readonly<Ref<Sale[]>>) {
  const notices = ref<Record<string, Record<string, string>>>({})

  function setLine(saleId: string, itemId: string, text: string | null) {
    const sale = { ...(notices.value[saleId] ?? {}) }
    if (text) sale[itemId] = text
    else delete sale[itemId]
    const next = { ...notices.value }
    if (Object.keys(sale).length === 0) delete next[saleId]
    else next[saleId] = sale
    notices.value = next
  }

  /** A response of add-item / PATCH quantity; `touchedItemId` clears that line when it has no warning. */
  function record(sale: Sale | undefined, touchedItemId?: string) {
    if (!sale) return
    for (const item of sale.items) {
      if (item.stockWarning) setLine(sale.id, item.id, lineStockWarningText(item.stockWarning))
      else if (item.id === touchedItemId) setLine(sale.id, item.id, null)
    }
  }

  function noticeOf(saleId: string, itemId: string): string | null {
    return notices.value[saleId]?.[itemId] ?? null
  }

  function forgetSale(saleId: string) {
    if (!notices.value[saleId]) return
    const next = { ...notices.value }
    delete next[saleId]
    notices.value = next
  }

  watch(drafts, (current) => {
    const byId = new Map(current.map((draft) => [draft.id, new Set(draft.items.map((item) => item.id))]))
    for (const [saleId, lines] of Object.entries(notices.value)) {
      const present = byId.get(saleId)
      if (!present) {
        forgetSale(saleId)
        continue
      }
      for (const itemId of Object.keys(lines)) if (!present.has(itemId)) setLine(saleId, itemId, null)
    }
  })

  return { record, noticeOf, forgetSale }
}
