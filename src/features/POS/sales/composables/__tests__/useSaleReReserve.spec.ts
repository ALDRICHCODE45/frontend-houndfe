// reserved-stock T2 (handoff 70 §8.5): «Volver a apartar».
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mount } from '@vue/test-utils'
import { computed, defineComponent, h } from 'vue'
import { saleApi } from '../../api/sale.api'
import { useSaleReReserve } from '../useSaleReReserve'

vi.mock('../../api/sale.api', () => ({ saleApi: { reReserveStock: vi.fn() } }))
vi.mock('@/features/auth/composables/useSafeTenantId', () => ({ useSafeTenantId: () => computed(() => 'tenant-1') }))
const toastAdd = vi.fn()
vi.mock('@nuxt/ui/composables/useToast', () => ({ useToast: () => ({ add: toastAdd }) }))

const httpError = (status: number, data: unknown) => Object.assign(new Error('x'), { response: { status, data } })

function mountComposable(items = [{ productName: 'Croquetas 20 kg', variantName: null, stockShortageQuantity: 2 }]) {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  const invalidateQueries = vi.spyOn(queryClient, 'invalidateQueries')
  let result: ReturnType<typeof useSaleReReserve> | undefined
  mount(defineComponent({ setup() { result = useSaleReReserve(() => 'sale-1', () => items); return () => h('div') } }), {
    global: { plugins: [[VueQueryPlugin, { queryClient }]] },
  })
  return { composable: result!, keys: () => invalidateQueries.mock.calls.map(([o]) => (o as { queryKey: unknown[] }).queryKey) }
}

beforeEach(() => vi.clearAllMocks())

describe('useSaleReReserve', () => {
  it('re-reserves, says so and reloads the sale, the lists and every stock reading', async () => {
    vi.mocked(saleApi.reReserveStock).mockResolvedValue({ saleId: 'sale-1', hasStockShortage: false, reReserved: [{ productId: 'p1', variantId: null, quantity: 2 }] })
    const { composable, keys } = mountComposable()
    await expect(composable.reReserve()).resolves.toBe(true)
    expect(saleApi.reReserveStock).toHaveBeenCalledWith('sale-1')
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ title: 'Stock apartado de nuevo', color: 'success' }))
    expect(keys()).toEqual(expect.arrayContaining([
      ['sales', 'tenant-1', 'detail', 'sale-1'],
      ['products', 'tenant-1'],
      ['inventory-stock'],
    ]))
    expect(composable.errorMessage.value).toBeNull()
  })

  it('on 409 SALE_STOCK_SHORTAGE explains what is missing and changes nothing', async () => {
    vi.mocked(saleApi.reReserveStock).mockRejectedValue(httpError(409, {
      statusCode: 409, error: 'SALE_STOCK_SHORTAGE', code: 'SALE_STOCK_SHORTAGE',
      details: [{ productId: 'p1', variantId: null, missing: 2, available: 0 }],
    }))
    const { composable } = mountComposable()
    await expect(composable.reReserve()).resolves.toBe(false)
    expect(composable.errorMessage.value).toBe('No se pudo volver a apartar: faltan 2 de Croquetas 20 kg (disponibles: 0).')
  })

  it('on 404 says the sale is gone, on anything else a generic sentence', async () => {
    vi.mocked(saleApi.reReserveStock).mockRejectedValueOnce(httpError(404, { error: 'SALE_NOT_FOUND' }))
    const { composable } = mountComposable()
    await composable.reReserve()
    expect(composable.errorMessage.value).toBe('No encontramos esta venta en la sucursal.')
    vi.mocked(saleApi.reReserveStock).mockRejectedValueOnce(new Error('Network Error'))
    await composable.reReserve()
    expect(composable.errorMessage.value).toBe('No se pudo volver a apartar. Revisa tu conexión e intenta de nuevo.')
  })

  // ODD move-sale T3 (doc 79 §11).
  it('on 422 SALE_MOVED says the sale moved and reloads it', async () => {
    vi.mocked(saleApi.reReserveStock).mockRejectedValueOnce(httpError(422, { error: 'SALE_MOVED' }))
    const { composable, keys } = mountComposable()
    await expect(composable.reReserve()).resolves.toBe(false)
    expect(composable.errorMessage.value).toBe('Esta venta se movió a otra sucursal. Quedó solo para consulta: ya no se puede cambiar aquí. No se cambió nada.')
    expect(keys()).toContainEqual(['sales', 'tenant-1', 'detail', 'sale-1'])
  })
})
