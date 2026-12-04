import { beforeEach, describe, expect, it } from 'vitest'
import { nextTick, ref } from 'vue'
import type { Sale } from '../../interfaces/sale.types'
import {
  SALE_TAB_NUMBERS_STORAGE_KEY,
  assignSaleNumbers,
  useSaleTabLabels,
} from '../useSaleTabLabels'

/**
 * T4a (audit #2): sale tab names were positional, so after a reload the backend
 * order swapped «Venta 1» and «Venta 2» and the cashier emptied the wrong sale.
 * A sale is now named after its customer, otherwise «Venta N» where N is given
 * once (first by creation order) and stored, so it never changes on reload or
 * when another sale closes.
 */

function draft(id: string, createdAt: string, extra: Partial<Sale> = {}): Sale {
  return { id, userId: 'u', status: 'DRAFT', items: [], createdAt, updatedAt: createdAt, ...extra }
}

const A = draft('sale-a', '2026-12-03T10:00:00Z')
const B = draft('sale-b', '2026-12-03T11:00:00Z')
const C = draft('sale-c', '2026-12-03T12:00:00Z')

beforeEach(() => localStorage.clear())

describe('assignSaleNumbers', () => {
  it('numbers new sales by creation order, not by list order', () => {
    expect(assignSaleNumbers([C, A, B], {})).toEqual({ 'sale-a': 1, 'sale-b': 2, 'sale-c': 3 })
  })

  it('keeps stored numbers and gives a new sale the next number', () => {
    expect(assignSaleNumbers([B, C], { 'sale-b': 2 })).toEqual({ 'sale-b': 2, 'sale-c': 3 })
  })

  it('never renumbers the remaining sales when one closes', () => {
    const first = assignSaleNumbers([A, B, C], {})
    expect(assignSaleNumbers([A, C], first)).toEqual({ 'sale-a': 1, 'sale-c': 3 })
  })
})

describe('useSaleTabLabels', () => {
  it('keeps the same names after a reload that returns the drafts in another order', async () => {
    const drafts = ref<Sale[]>([A, B])
    const first = useSaleTabLabels(drafts, () => 'tenant-1')
    await nextTick()
    expect(first.value).toEqual({ 'sale-a': 'Venta 1', 'sale-b': 'Venta 2' })

    // «Reload»: a fresh composable, the backend now lists B first.
    const reloaded = useSaleTabLabels(ref([B, A]), () => 'tenant-1')
    await nextTick()
    expect(reloaded.value).toEqual({ 'sale-a': 'Venta 1', 'sale-b': 'Venta 2' })
    expect(localStorage.getItem(`${SALE_TAB_NUMBERS_STORAGE_KEY}:tenant-1`)).not.toBeNull()
  })

  it('uses the customer name when the sale has one, and tells two sales of the same customer apart', async () => {
    const customer = { id: 'c1', firstName: 'Bruno', lastName: 'Hernández' }
    const labels = useSaleTabLabels(
      ref([draft('sale-a', A.createdAt, { customer }), draft('sale-b', B.createdAt, { customer }), C]),
      () => 'tenant-1',
    )
    await nextTick()
    expect(labels.value).toEqual({
      'sale-a': 'Bruno Hernández · 1',
      'sale-b': 'Bruno Hernández · 2',
      'sale-c': 'Venta 3',
    })
  })

  it('keeps each branch numbering apart', async () => {
    useSaleTabLabels(ref([A, B]), () => 'tenant-1')
    await nextTick()
    const other = useSaleTabLabels(ref([C]), () => 'tenant-2')
    await nextTick()
    expect(other.value).toEqual({ 'sale-c': 'Venta 1' })
  })
})
