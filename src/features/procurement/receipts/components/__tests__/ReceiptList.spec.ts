import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { mountWithUApp } from '@/test/mountWithUApp'
import ReceiptList from '../ReceiptList.vue'
import type { GoodsReceiptSummary } from '../../interfaces/goods-receipt.types'

// Integration smoke M1 (odd/audit/integration-smoke/report.md): at 1440 the «Pago» badge of a reversed, paid receipt
// was cut to «Revertida · pagada (reclam…», hiding the action. The badge wraps inside its column and keeps a title.
const refund = { id: 'r-6', folio: 'C6', status: 'REVERSED', version: 2, orderId: null, supplierId: 's', supplierDisplaySnapshot: 'Proveedor', receivedAt: '2026-12-09T16:00:00.000Z',
  totals: { subtotalCents: 7200, taxCents: 1152, totalCents: 8352 }, payment: { status: 'PAID', dueDate: null, amountCents: 8352 }, refundDue: true } as GoodsReceiptSummary

describe('ReceiptList «Pago» badge', () => {
  it('shows the whole refund state: a wrapping badge with the full label as its title', async () => {
    const wrapper = mountWithUApp(ReceiptList, { props: { items: [refund] }, attachTo: document.body })
    await flushPromises()
    const badge = wrapper.get('table [data-testid="receipt-payment"]')
    expect(badge.text()).toBe('Revertida · pagada (reclamar reembolso)')
    expect(badge.attributes('data-wrap')).toBe('true')
    expect(badge.attributes('title')).toBe('Revertida · pagada (reclamar reembolso)')
  })
})
