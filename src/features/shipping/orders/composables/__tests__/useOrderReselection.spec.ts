// T5 (S4, S10; handoff 37 §2.6, owner L17/L18): choose another rate on a charged CARRIER order
// without an active label — same quote / selection routes, mandatory reason, charge unchanged.
import { AxiosError, AxiosHeaders } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mount } from '@vue/test-utils'
import { computed, defineComponent, h } from 'vue'
import { useOrderReselection } from '../useOrderReselection'

const api = vi.hoisted(() => ({ quote: vi.fn(), select: vi.fn() }))
vi.mock('@/features/shipping/pos-order/api/posOrder.api', () => ({ posOrderApi: api }))
vi.mock('@/features/auth/composables/useSafeTenantId', () => ({
  useSafeTenantId: () => computed(() => 'tenant-1'),
}))

function httpError(status: number, data?: unknown): AxiosError {
  const error = new AxiosError('fail', 'ERR_BAD_RESPONSE')
  error.response = { status, data, statusText: '', headers: {}, config: { headers: new AxiosHeaders() } }
  return error
}

function setup() {
  const queryClient = new QueryClient()
  const invalidateQueries = vi.spyOn(queryClient, 'invalidateQueries')
  let result: ReturnType<typeof useOrderReselection> | undefined
  mount(defineComponent({ setup() { result = useOrderReselection(() => 'sale-1'); return () => h('div') } }), {
    global: { plugins: [[VueQueryPlugin, { queryClient }]] },
  })
  return { composable: result!, invalidateQueries }
}

const quote = { quoteId: 'shq_1', options: [], ownRoute: null, unavailableProviders: [] }

beforeEach(() => vi.clearAllMocks())

describe('useOrderReselection', () => {
  // T7 (handoff 39 §4, L18): the backend reuses the original declared value on {}; the POS never sends one.
  it('re-quotes the charged order with {} always', async () => {
    api.quote.mockResolvedValue(quote)
    const { composable } = setup()
    expect(await composable.requote()).toEqual({ ok: true, quote })
    expect(api.quote).toHaveBeenCalledWith('sale-1', {})
    expect(api.quote).toHaveBeenCalledTimes(1)
  })

  it('selects the option with the mandatory reason and refreshes the sale', async () => {
    api.select.mockResolvedValue({ saleId: 'sale-1', shippingChargeCents: 5680 })
    const { composable, invalidateQueries } = setup()
    const payload = { quoteId: 'shq_1', optionId: 'opt_2', insurance: null, reason: 'La tarifa ya no se ofrece' }

    const result = await composable.select(payload)

    expect(api.select).toHaveBeenCalledWith('sale-1', payload)
    expect(result.ok).toBe(true)
    expect(invalidateQueries).toHaveBeenCalled()
  })

  it.each([
    ['DELIVERY_METHOD_LOCKED', 'solo paquetería', false],
    ['INSURANCE_CHARGE_LOCKED', 'seguro', false],
    ['SHIPMENT_ALREADY_ACTIVE', 'ya tiene una guía', false],
    ['SHIPPING_QUOTE_EXPIRED', 'cotiza', true],
  ])('%s → Spanish (re-quote: %s)', async (code, text, requote) => {
    api.select.mockRejectedValue(httpError(code === 'SHIPMENT_ALREADY_ACTIVE' || code === 'SHIPPING_QUOTE_EXPIRED' ? 409 : 422, { code }))
    const { composable } = setup()
    const result = await composable.select({ quoteId: 'q', optionId: 'o', reason: 'Motivo' })
    expect(result).toMatchObject({ ok: false, code, requote })
    expect((result as { message: string }).message).toContain(text)
  })

  it('403 without create:Shipment reads as a permission message', async () => {
    api.quote.mockRejectedValue(httpError(403, { error: 'INSUFFICIENT_PERMISSIONS' }))
    const { composable } = setup()
    const result = await composable.requote()
    expect(result).toMatchObject({ ok: false })
    expect((result as { message: string }).message).toContain('generar guías')
  })
})
