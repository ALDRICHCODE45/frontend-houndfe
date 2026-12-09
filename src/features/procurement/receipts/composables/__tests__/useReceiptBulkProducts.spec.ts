import { mount } from '@vue/test-utils'
import { defineComponent, h, shallowRef } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { purchaseOrderProductsApi } from '@/features/procurement/purchase-orders/api/purchase-order-products.api'
import type { PurchaseOrder } from '@/features/procurement/purchase-orders/interfaces/purchase-order.types'
import { useReceiptBulkProducts } from '../useReceiptBulkProducts'

vi.mock('@/features/procurement/purchase-orders/api/purchase-order-products.api', () => ({ purchaseOrderProductsApi: { bulkScale: vi.fn() } }))
beforeEach(() => vi.resetAllMocks())

const order = {
  lines: [
    { lineId: 'a', productId: 'p-unit' }, { lineId: 'b', productId: 'p-kg' }, { lineId: 'c', productId: 'p-l' }, { lineId: 'd', productId: 'p-g' }, { lineId: 'e', productId: null },
  ],
  lineDisplaySnapshots: [
    { lineId: 'a', unit: 'UNIDAD' }, { lineId: 'b', unit: 'KILOGRAMO' }, { lineId: 'c', unit: 'LITRO' }, { lineId: 'd', unit: 'GRAMO' }, { lineId: 'e', unit: 'KILOGRAMO' },
  ],
} as unknown as PurchaseOrder
function host(current: PurchaseOrder | null, canRead = true) {
  let api!: ReturnType<typeof useReceiptBulkProducts>
  const source = shallowRef(current)
  const permission = shallowRef(canRead)
  mount(defineComponent({ setup() { api = useReceiptBulkProducts(source, () => permission.value); return () => h('div') } }))
  return Object.assign(api, { source, permission })
}
const flush = () => new Promise(resolve => setTimeout(resolve))

describe('useReceiptBulkProducts (handoff 73 §10.1)', () => {
  it('reads only the products whose unit can be bulk and waits for them', async () => {
    vi.mocked(purchaseOrderProductsApi.bulkScale).mockImplementation(async id => id === 'p-kg' ? { scale: 1000, unit: 'kg' } : null)
    const api = host(order)
    expect(api.settled.value).toBe(false)
    await flush()
    expect(vi.mocked(purchaseOrderProductsApi.bulkScale).mock.calls.map(([id]) => id).sort()).toEqual(['p-kg', 'p-l'])
    expect(api.settled.value).toBe(true)
    expect(api.bulkProducts.value).toEqual({ 'p-kg': { scale: 1000, unit: 'kg' }, 'p-l': null })
  })
  it('leaves a product in whole units when its read fails', async () => {
    vi.mocked(purchaseOrderProductsApi.bulkScale).mockRejectedValue(new Error('403'))
    const api = host(order)
    await flush()
    expect(api.settled.value).toBe(true)
    expect(api.bulkProducts.value).toEqual({ 'p-kg': null, 'p-l': null })
  })
  it('asks nothing for a direct purchase or without permission to read products', () => {
    expect(host(null).settled.value).toBe(true)
    expect(host(order, false).settled.value).toBe(true)
    expect(purchaseOrderProductsApi.bulkScale).not.toHaveBeenCalled()
  })
  // Verify finding 3: a later change of the order lines or of the permission never reopens the lookup (the form
  // would remount and lose what was typed).
  it('resolves once per open form and ignores later changes of the lines or the permission', async () => {
    vi.mocked(purchaseOrderProductsApi.bulkScale).mockResolvedValue({ scale: 1000, unit: 'kg' })
    const api = host(null)
    api.source.value = order
    await flush()
    expect(api.settled.value).toBe(true)
    const calls = vi.mocked(purchaseOrderProductsApi.bulkScale).mock.calls.length
    const before = api.bulkProducts.value
    api.source.value = { ...order, lines: [...order.lines, { lineId: 'f', productId: 'p-new' }], lineDisplaySnapshots: [...order.lineDisplaySnapshots, { lineId: 'f', unit: 'KILOGRAMO' }] } as unknown as PurchaseOrder
    api.permission.value = false
    await flush()
    expect(api.settled.value).toBe(true)
    expect(vi.mocked(purchaseOrderProductsApi.bulkScale).mock.calls.length).toBe(calls)
    expect(api.bulkProducts.value).toBe(before)
  })
  // Contract update (doc 69 §2, §9.13): order lines carry soldInBulk, so the lookup is only a fallback for lines without it.
  it('never reads a product whose order line already says whether it is bulk', async () => {
    vi.mocked(purchaseOrderProductsApi.bulkScale).mockResolvedValue(null)
    const tagged = { ...order, lines: order.lines.map(line => ({ ...line, soldInBulk: false, quantityScale: 1, displayUnit: null })) } as unknown as PurchaseOrder
    const api = host(tagged)
    expect(api.settled.value).toBe(true)
    await flush()
    expect(purchaseOrderProductsApi.bulkScale).not.toHaveBeenCalled()
  })
})
