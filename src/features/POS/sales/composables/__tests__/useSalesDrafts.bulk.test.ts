/**
 * bulk-selling T2 (handoff 73 §9.1): add-item and quantity-change bodies for each mode, and a normal
 * unit product that still adds and changes quantity exactly as before.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { saleApi } from '../../api/sale.api'
import { saleQueryKeys } from '@/core/shared/constants/query-keys'
import { useSalesDrafts } from '../useSalesDrafts'
import type { Sale } from '../../interfaces/sale.types'

vi.mock('../../api/sale.api', () => ({
  saleApi: { listDrafts: vi.fn(), addItem: vi.fn(), updateItemQty: vi.fn() },
}))
vi.mock('@/features/auth/composables/useSafeTenantId', () => ({
  useSafeTenantId: () => ({ value: 'tenant-1' }),
}))

const draft: Sale = {
  id: 'sale-1',
  userId: 'user-1',
  status: 'DRAFT',
  items: [],
  createdAt: '2026-12-09T10:00:00Z',
  updatedAt: '2026-12-09T10:00:00Z',
}

async function setup() {
  vi.mocked(saleApi.listDrafts).mockResolvedValue([draft])
  vi.mocked(saleApi.addItem).mockResolvedValue(draft)
  vi.mocked(saleApi.updateItemQty).mockResolvedValue(draft)
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  })
  let result!: ReturnType<typeof useSalesDrafts>
  mount(
    defineComponent({
      setup() {
        result = useSalesDrafts()
        return () => h('div')
      },
    }),
    { global: { plugins: [[VueQueryPlugin, { queryClient }]] } },
  )
  await vi.waitFor(() => expect(queryClient.getQueryData(saleQueryKeys.drafts('tenant-1'))).toEqual([draft]))
  result.activeTabId.value = 'sale-1'
  return result
}

describe('useSalesDrafts — bulk add-item bodies (§9.1)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('by weight: { productId, variantId, quantityKg } and no quantity', async () => {
    const result = await setup()
    await result.addBulkItem('prod-1', null, { mode: 'weight', quantityKg: '0.4' })
    expect(saleApi.addItem).toHaveBeenCalledWith('sale-1', { productId: 'prod-1', variantId: null, quantityKg: '0.4' })
  })

  it('by amount: { amountCents }', async () => {
    const result = await setup()
    await result.addBulkItem('prod-1', 'var-1', { mode: 'amount', amountCents: 2000 })
    expect(saleApi.addItem).toHaveBeenCalledWith('sale-1', { productId: 'prod-1', variantId: 'var-1', amountCents: 2000 })
  })

  it('by presentation: { presentationId, quantity: packages }', async () => {
    const result = await setup()
    await result.addBulkItem('prod-1', null, { mode: 'presentation', presentationId: 'pr-1', packages: 2 })
    expect(saleApi.addItem).toHaveBeenCalledWith('sale-1', {
      productId: 'prod-1',
      variantId: null,
      presentationId: 'pr-1',
      quantity: 2,
    })
  })
})

describe('useSalesDrafts — bulk quantity-change bodies (§9.1)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('a weight line changes with quantityKg; by amount with amountCents', async () => {
    const result = await setup()
    await result.updateQty('item-1', { quantityKg: '1.25' })
    expect(saleApi.updateItemQty).toHaveBeenLastCalledWith('sale-1', 'item-1', { quantityKg: '1.25' })
    await result.updateQty('item-1', { amountCents: 5000 })
    expect(saleApi.updateItemQty).toHaveBeenLastCalledWith('sale-1', 'item-1', { amountCents: 5000 })
  })

  it('the manager approval re-sends the same bulk body plus reason + approval', async () => {
    const result = await setup()
    await result.updateQty('item-1', { quantityKg: '0.5' }, { reason: 'Cliente frecuente', approval: { pin: '1234' } } as never)
    expect(saleApi.updateItemQty).toHaveBeenCalledWith('sale-1', 'item-1', {
      quantityKg: '0.5',
      reason: 'Cliente frecuente',
      approval: { pin: '1234' },
    })
  })
})

describe('useSalesDrafts — a normal unit product is unchanged', () => {
  beforeEach(() => vi.clearAllMocks())

  it('adds { productId, variantId, quantity: 1 } and changes with { quantity }', async () => {
    const result = await setup()
    await result.addItem('prod-9', null, 1)
    expect(saleApi.addItem).toHaveBeenCalledWith('sale-1', { productId: 'prod-9', variantId: null, quantity: 1 })
    await result.updateQty('item-9', 3)
    expect(saleApi.updateItemQty).toHaveBeenCalledWith('sale-1', 'item-9', { quantity: 3 })
  })
})
