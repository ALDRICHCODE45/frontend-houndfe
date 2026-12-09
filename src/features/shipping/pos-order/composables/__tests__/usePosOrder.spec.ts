// «Pasar a pedido» controller (handoff 35 §1–§5, L8): order mode, method,
// quote → recommended preselected, selection and insurance without re-quoting,
// stale quote → re-quote, manager charge adjustment.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { posOrderApi } from '../../api/posOrder.api'
import { customerApi } from '@/features/POS/customers/api/customer.api'
import { usePosOrder } from '../usePosOrder'
import type { Sale } from '@/features/POS/sales/interfaces/sale.types'
import type {
  FulfillmentResponse,
  OrderShipping,
  QuoteOption,
  SaleOrderBlock,
  SelectionResponse,
  ShippingQuote,
} from '../../interfaces/pos-order.types'

vi.mock('../../api/posOrder.api', () => ({
  posOrderApi: { setFulfillment: vi.fn(), clearFulfillment: vi.fn(), quote: vi.fn(), select: vi.fn(), adjustCharge: vi.fn() },
}))
vi.mock('@/features/POS/customers/api/customer.api', () => ({
  customerApi: { updateAddress: vi.fn() },
}))

const api = vi.mocked(posOrderApi)

function draft(overrides: Partial<Sale> = {}): Sale {
  return {
    id: 's1',
    userId: 'u1',
    status: 'DRAFT',
    items: [
      { id: 'i1', productId: 'p1', variantId: null, productName: 'Alimento', variantName: null, quantity: 1, unitPriceCents: 120000, unitPriceCurrency: 'MXN' },
    ],
    customer: { id: 'c1', firstName: 'Mariana', lastName: 'López' },
    shippingAddress: null,
    createdAt: 'x',
    updatedAt: 'x',
    totalCents: 120000,
    ...overrides,
  }
}

function fulfillment(method: FulfillmentResponse['deliveryMethod'], extra: Partial<FulfillmentResponse> = {}): FulfillmentResponse {
  return {
    saleId: 's1',
    deliveryMethod: method,
    fulfillmentMode: method === 'STORE_PICKUP' ? 'PICKUP' : 'DELIVERY',
    pickupBy: null,
    shippingAddressId: method === 'STORE_PICKUP' ? null : 'a1',
    destination: method === 'STORE_PICKUP' ? null : { zipCode: '44630', state: 'Jalisco', municipality: 'Guadalajara', neighborhood: 'Providencia 1a Secc' },
    zoneStatus: method === 'STORE_PICKUP' ? null : 'SURCHARGE',
    allowedMethods: ['CARRIER', 'OWN_ROUTE', 'STORE_PICKUP'],
    shipping: null,
    ...extra,
  }
}

function option(id: string, extra: Partial<QuoteOption> = {}): QuoteOption {
  return {
    optionId: id,
    provider: 'ENVIOS_PERROS',
    carrier: 'Estafeta',
    service: 'Económica',
    etaDays: 5,
    costCents: 15000,
    insuranceCostCents: null,
    creditCents: 12000,
    customerChargeCents: 3000,
    pickup: { available: false, requiredAtPurchase: false },
    recommended: false,
    ...extra,
  }
}

function quote(id: string, extra: Partial<ShippingQuote> = {}): ShippingQuote {
  return {
    quoteId: id,
    expiresAt: 'x',
    zoneStatus: 'SURCHARGE',
    package: { source: 'BOX', boxId: 'b', boxName: 'Caja mediana', lengthCm: 40, widthCm: 30, heightCm: 30, weightGrams: 1200 },
    ownRoute: { costCents: 15000, creditCents: 12000, customerChargeCents: 3000 },
    options: [option('opt_1', { recommended: true }), option('opt_2', { provider: 'SKYDROPX', carrier: 'FedEx', service: 'Express', costCents: 30000, customerChargeCents: 6000 })],
    unavailableProviders: [],
    ...extra,
  }
}

function selection(extra: Partial<SelectionResponse> = {}): SelectionResponse {
  return {
    saleId: 's1',
    quoteId: 'shq_1',
    deliveryMethod: 'CARRIER',
    selectedOptionId: 'opt_1',
    insurance: null,
    merchandiseTotalCents: 120000,
    shippingChargeComputedCents: 3000,
    shippingChargeCents: 3000,
    totalCents: 123000,
    ...extra,
  }
}

async function flush() {
  for (let i = 0; i < 6; i++) {
    await nextTick()
    await Promise.resolve()
  }
}

function setup(initial: Sale = draft()) {
  const sale = ref<Sale | null>(initial)
  const onDraftChanged = vi.fn()
  const scope = effectScope()
  const order = scope.run(() => usePosOrder({ draft: sale, onDraftChanged, debounceMs: 800 }))!
  return { sale, order, onDraftChanged, scope }
}

async function enterCarrier(order: ReturnType<typeof setup>['order']) {
  api.setFulfillment.mockResolvedValueOnce(fulfillment('CARRIER'))
  order.enter()
  await order.setMethod('CARRIER')
  await flush()
  vi.advanceTimersByTime(800)
  await flush()
}

describe('usePosOrder', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    Object.values(api).forEach((fn) => fn.mockReset())
    vi.mocked(customerApi.updateAddress).mockReset()
  })
  afterEach(() => vi.useRealTimers())

  it('enters order mode without touching the server and leaves it without DELETE when no method was set', async () => {
    const { order } = setup()
    expect(order.active).toBe(false)
    order.enter()
    expect(order.active).toBe(true)
    expect(api.setFulfillment).not.toHaveBeenCalled()
    await order.exit()
    expect(order.active).toBe(false)
    expect(api.clearFulfillment).not.toHaveBeenCalled()
  })

  it('«Volver a venta» clears the fulfillment once a method was set', async () => {
    const { order, onDraftChanged } = setup()
    api.setFulfillment.mockResolvedValueOnce(fulfillment('STORE_PICKUP'))
    order.enter()
    await order.setMethod('STORE_PICKUP')
    api.clearFulfillment.mockResolvedValueOnce(undefined)
    await order.exit()
    expect(api.clearFulfillment).toHaveBeenCalledWith('s1')
    expect(order.active).toBe(false)
    expect(onDraftChanged).toHaveBeenCalled()
  })

  it('opens order mode on its own for a draft the server already holds as an order', () => {
    const { order } = setup(draft({ deliveryMethod: 'CARRIER' }))
    expect(order.active).toBe(true)
  })

  it('omits the address on the first method so the backend picks the default (draft, else oldest)', async () => {
    const { order } = setup()
    api.setFulfillment.mockResolvedValueOnce(fulfillment('CARRIER'))
    api.quote.mockResolvedValue(quote('shq_1'))
    api.select.mockResolvedValue(selection())
    order.enter()
    await order.setMethod('CARRIER')
    expect(api.setFulfillment).toHaveBeenCalledWith('s1', { method: 'CARRIER' })
    expect(order.fulfillment?.destination?.zipCode).toBe('44630')
  })

  it('quotes after choosing paquetería and preselects the recommended (cheapest) option', async () => {
    const { order } = setup()
    api.quote.mockResolvedValue(quote('shq_1'))
    api.select.mockResolvedValue(selection())
    await enterCarrier(order)
    expect(api.quote).toHaveBeenCalledTimes(1)
    expect(api.select).toHaveBeenCalledWith('s1', { quoteId: 'shq_1', optionId: 'opt_1', insurance: null })
    expect(order.selectedOptionId).toBe('opt_1')
    expect(order.totalCents).toBe(123000)
  })

  // L17/L18: EP «Económica con Recolección» (pickup required at purchase) cannot be bought from the
  // POS in v1, so it is never preselected nor selected, even when it is the recommended (cheapest).
  it('skips a pickup-required option when preselecting: the cheapest purchasable one is chosen', async () => {
    const { order } = setup()
    const pickupRequired = option('opt_1', { recommended: true, costCents: 9000, service: 'Económica con Recolección', carrier: 'PaqueteExpress', pickup: { available: true, requiredAtPurchase: true } })
    api.quote.mockResolvedValue(quote('shq_1', {
      options: [
        pickupRequired,
        option('opt_2', { provider: 'SKYDROPX', carrier: 'FedEx', service: 'Express', costCents: 30000 }),
        option('opt_3', { carrier: 'DHL', service: 'Terrestre', costCents: 16000 }),
      ],
    }))
    api.select.mockResolvedValue(selection({ selectedOptionId: 'opt_3' }))
    await enterCarrier(order)
    expect(api.select).toHaveBeenCalledTimes(1)
    expect(api.select).toHaveBeenCalledWith('s1', { quoteId: 'shq_1', optionId: 'opt_3', insurance: null })
  })

  it('preselects nothing when every option needs pickup at purchase, and refuses to select one', async () => {
    const { order } = setup()
    api.quote.mockResolvedValue(quote('shq_1', { options: [option('opt_1', { recommended: true, pickup: { available: true, requiredAtPurchase: true } })] }))
    await enterCarrier(order)
    expect(api.select).not.toHaveBeenCalled()
    await order.selectOption('opt_1')
    expect(api.select).not.toHaveBeenCalled()
  })

  it('choosing another option is a selection PUT, never a new quote', async () => {
    const { order } = setup()
    api.quote.mockResolvedValue(quote('shq_1'))
    api.select.mockResolvedValueOnce(selection()).mockResolvedValueOnce(selection({ selectedOptionId: 'opt_2', shippingChargeCents: 6000, totalCents: 126000 }))
    await enterCarrier(order)
    await order.selectOption('opt_2')
    vi.advanceTimersByTime(5000)
    await flush()
    expect(api.quote).toHaveBeenCalledTimes(1)
    expect(api.select).toHaveBeenLastCalledWith('s1', { quoteId: 'shq_1', optionId: 'opt_2', insurance: null })
    expect(order.selectedOptionId).toBe('opt_2')
    expect(order.totalCents).toBe(126000)
  })

  it('re-quotes when a line quantity changes (and only then)', async () => {
    const { order, sale } = setup()
    api.quote.mockResolvedValueOnce(quote('shq_1')).mockResolvedValueOnce(quote('shq_2'))
    api.select.mockResolvedValue(selection())
    await enterCarrier(order)
    sale.value = { ...sale.value!, updatedAt: 'y' }
    await flush()
    vi.advanceTimersByTime(800)
    await flush()
    expect(api.quote).toHaveBeenCalledTimes(1)
    sale.value = { ...sale.value!, items: [{ ...sale.value!.items[0]!, quantity: 2 }], totalCents: 240000 }
    await flush()
    vi.advanceTimersByTime(800)
    await flush()
    expect(api.quote).toHaveBeenCalledTimes(2)
  })

  it('a 409 SHIPPING_QUOTE_STALE on selection triggers a re-quote', async () => {
    const { order } = setup()
    api.quote.mockResolvedValueOnce(quote('shq_1')).mockResolvedValueOnce(quote('shq_2'))
    api.select
      .mockResolvedValueOnce(selection())
      .mockRejectedValueOnce({ response: { status: 409, data: { code: 'SHIPPING_QUOTE_STALE', details: { changed: ['LINES'] } } } })
      .mockResolvedValue(selection({ quoteId: 'shq_2' }))
    await enterCarrier(order)
    await order.selectOption('opt_2')
    await flush()
    expect(api.quote).toHaveBeenCalledTimes(2)
    expect(order.quote?.quoteId).toBe('shq_2')
  })

  it('turning insurance on asks a quote with the declared value; turning it off is a selection PUT only', async () => {
    const { order } = setup()
    const insured = quote('shq_2', { options: [option('opt_1', { recommended: true, insuranceCostCents: 2500 })] })
    api.quote.mockResolvedValueOnce(quote('shq_1')).mockResolvedValueOnce(insured)
    api.select.mockImplementation(async (_id, payload) =>
      selection({ quoteId: payload.quoteId, selectedOptionId: 'optionId' in payload ? payload.optionId : null }),
    )
    await enterCarrier(order)
    await order.setInsuranceEnabled(true)
    await flush()
    vi.advanceTimersByTime(800)
    await flush()
    expect(api.quote).toHaveBeenLastCalledWith('s1', { declaredValueCents: 120000 }, expect.any(AbortSignal))
    expect(api.select).toHaveBeenLastCalledWith('s1', {
      quoteId: 'shq_2',
      optionId: 'opt_1',
      insurance: { enabled: true, chargeToCustomer: true },
    })
    await order.setInsuranceEnabled(false)
    await flush()
    vi.advanceTimersByTime(2000)
    await flush()
    expect(api.quote).toHaveBeenCalledTimes(2)
    expect(api.select).toHaveBeenLastCalledWith('s1', {
      quoteId: 'shq_2',
      optionId: 'opt_1',
      insurance: { enabled: false, chargeToCustomer: true },
    })
  })

  it('rejects a declared value outside 20–300000 MXN without quoting', async () => {
    const { order } = setup()
    api.quote.mockResolvedValue(quote('shq_1'))
    api.select.mockResolvedValue(selection())
    await enterCarrier(order)
    expect(order.setDeclaredValue(1999)).toBe('El valor declarado va de $20.00 a $300,000.00.')
    expect(order.setDeclaredValue(30000001)).toBe('El valor declarado va de $20.00 a $300,000.00.')
    vi.advanceTimersByTime(2000)
    await flush()
    expect(api.quote).toHaveBeenCalledTimes(1)
  })

  it('reparto propio selects the own route block of the quote', async () => {
    const { order } = setup()
    api.setFulfillment.mockResolvedValueOnce(fulfillment('OWN_ROUTE'))
    api.quote.mockResolvedValue(quote('shq_1'))
    api.select.mockResolvedValue(selection({ deliveryMethod: 'OWN_ROUTE', selectedOptionId: null }))
    order.enter()
    await order.setMethod('OWN_ROUTE')
    await flush()
    vi.advanceTimersByTime(800)
    await flush()
    expect(api.select).toHaveBeenCalledWith('s1', { quoteId: 'shq_1', ownRoute: true })
  })

  it('DELIVERY_METHOD_NOT_ALLOWED blocks that method with a Spanish message', async () => {
    const { order } = setup()
    api.setFulfillment.mockRejectedValueOnce({
      response: { status: 422, data: { code: 'DELIVERY_METHOD_NOT_ALLOWED', details: { method: 'OWN_ROUTE', zoneStatus: 'DENIED' } } },
    })
    order.enter()
    await order.setMethod('OWN_ROUTE')
    expect(order.methodError).toContain('sin reparto propio')
    expect(order.isMethodAllowed('OWN_ROUTE')).toBe(false)
    expect(order.isMethodAllowed('CARRIER')).toBe(true)
  })

  it('store pickup sends the informative pickup date and never quotes', async () => {
    // Past pickup dates are rejected (audit ENVIOS-10): pin «today» so the fixed date stays future.
    vi.setSystemTime(new Date('2026-12-05T18:00:00Z'))
    const { order } = setup()
    api.setFulfillment.mockResolvedValue(fulfillment('STORE_PICKUP', { pickupBy: '2026-12-08' }))
    order.enter()
    await order.setMethod('STORE_PICKUP')
    await order.setPickupBy('2026-12-08')
    expect(api.setFulfillment).toHaveBeenLastCalledWith('s1', { method: 'STORE_PICKUP', pickupBy: '2026-12-08' })
    vi.advanceTimersByTime(3000)
    await flush()
    expect(api.quote).not.toHaveBeenCalled()
    expect(order.pending).toEqual([])
  })

  it('manager adjustment writes the new charge and keeps the quote', async () => {
    const { order } = setup()
    api.quote.mockResolvedValue(quote('shq_1'))
    api.select.mockResolvedValue(selection())
    api.adjustCharge.mockResolvedValueOnce(
      selection({ shippingChargeCents: 0, totalCents: 120000, adjustment: { previousCents: 3000, newCents: 0, computedCents: 3000, reason: 'Cliente frecuente', userId: 'm1' } }),
    )
    await enterCarrier(order)
    await expect(order.adjustCharge(0, 'Cliente frecuente')).resolves.toBe(true)
    expect(api.adjustCharge).toHaveBeenCalledWith('s1', { chargeCents: 0, reason: 'Cliente frecuente' })
    expect(order.selection?.shippingChargeCents).toBe(0)
    expect(order.isChargeAdjusted).toBe(true)
    expect(api.quote).toHaveBeenCalledTimes(1)
  })

  // Shipping support T3 (S7, handoff 41 §4): server-side presets, the backend's value is what shows.
  it('manager preset adjustment sends {preset, value, reason} and shows the charge the backend returned', async () => {
    const { order } = setup()
    api.quote.mockResolvedValue(quote('shq_1'))
    api.select.mockResolvedValue(selection())
    api.adjustCharge.mockResolvedValueOnce(
      selection({
        shippingChargeCents: 7400,
        totalCents: 127400,
        adjustment: { previousCents: 3000, newCents: 7400, computedCents: 3000, reason: 'Apoyo del 50 %', userId: 'm1', preset: 'PERCENT', value: 50 },
      }),
    )
    await enterCarrier(order)
    await expect(order.adjustCharge({ preset: 'PERCENT', value: 50 }, '  Apoyo del 50 %  ')).resolves.toBe(true)
    expect(api.adjustCharge).toHaveBeenCalledWith('s1', { preset: 'PERCENT', value: 50, reason: 'Apoyo del 50 %' })
    expect(order.selection?.shippingChargeCents).toBe(7400)
    expect(order.selection?.adjustment?.preset).toBe('PERCENT')
    expect(api.quote).toHaveBeenCalledTimes(1)

    api.adjustCharge.mockResolvedValueOnce(selection())
    await order.adjustCharge({ preset: 'DEFAULT' }, 'Volver al predeterminado')
    expect(api.adjustCharge).toHaveBeenLastCalledWith('s1', { preset: 'DEFAULT', reason: 'Volver al predeterminado' })
  })

  it('a rejected preset shows the Spanish reason and keeps the charge', async () => {
    const { order } = setup()
    api.quote.mockResolvedValue(quote('shq_1'))
    api.select.mockResolvedValue(selection())
    await enterCarrier(order)
    api.adjustCharge.mockRejectedValueOnce({
      response: { status: 400, data: { statusCode: 400, error: 'SHIPPING_CHARGE_PRESET_INVALID', code: 'SHIPPING_CHARGE_PRESET_INVALID', details: { field: 'value', rule: 'OUT_OF_RANGE' } } },
    })
    await expect(order.adjustCharge({ preset: 'PERCENT', value: 120 }, 'Prueba')).resolves.toBe(false)
    expect(order.chargeError).toContain('el porcentaje va de 1 a 100')
    expect(order.selection?.shippingChargeCents).toBe(3000)
    expect(api.quote).toHaveBeenCalledTimes(1)
  })

  // Live bug (ODD shipping-support-policy L18): the backend answers PUT shipping-charge through
  // `chargeView(sale, null, …)`, so the 200 has NO `quoteId` (and insurance `costCents: null`).
  // The adjustment never changes the quote or the option: the selection must stay on screen.
  function chargeResponse(extra: Partial<SelectionResponse> = {}): SelectionResponse {
    const { quoteId: _omitted, ...rest } = selection(extra)
    return rest as SelectionResponse
  }

  it('a preset adjustment answered without quoteId keeps the selected option and shows the backend charge', async () => {
    const { order } = setup()
    api.quote.mockResolvedValue(quote('shq_1'))
    api.select
      .mockResolvedValueOnce(selection())
      .mockResolvedValueOnce(selection({ selectedOptionId: 'opt_2', shippingChargeComputedCents: 6000, shippingChargeCents: 6000, totalCents: 126000 }))
    await enterCarrier(order)
    await order.selectOption('opt_2')
    api.adjustCharge.mockResolvedValueOnce(
      chargeResponse({
        selectedOptionId: 'opt_2',
        shippingChargeComputedCents: 6000,
        shippingChargeCents: 0,
        totalCents: 120000,
        adjustment: { previousCents: 6000, newCents: 0, computedCents: 6000, reason: 'Compensación', userId: 'm1', preset: 'FREE', value: null },
      }),
    )
    await expect(order.adjustCharge({ preset: 'FREE' }, 'Compensación')).resolves.toBe(true)
    await flush()
    expect(order.selectedOptionId).toBe('opt_2')
    expect(order.selectedOption?.carrier).toBe('FedEx')
    expect(order.selection?.shippingChargeCents).toBe(0)
    expect(order.selection?.adjustment?.preset).toBe('FREE')
    expect(order.isChargeAdjusted).toBe(true)
    expect(order.shippingChargeCents).toBe(0)
    expect(order.totalCents).toBe(120000)
    expect(order.pending).toEqual([])
    expect(order.canCharge).toBe(true)
    expect(api.quote).toHaveBeenCalledTimes(1)
  })

  it('an adjustment answered with insurance costCents null keeps the insurance cost already known', async () => {
    const { order } = setup()
    api.quote.mockResolvedValue(quote('shq_1'))
    api.select.mockResolvedValueOnce(
      selection({ insurance: { enabled: true, chargeToCustomer: true, costCents: 2500 }, shippingChargeComputedCents: 5500, shippingChargeCents: 5500, totalCents: 125500 }),
    )
    await enterCarrier(order)
    api.adjustCharge.mockResolvedValueOnce(
      chargeResponse({ insurance: { enabled: true, chargeToCustomer: true, costCents: null }, shippingChargeComputedCents: 5500, shippingChargeCents: 2500, totalCents: 122500 }),
    )
    await order.adjustCharge({ preset: 'FREE' }, 'Envío gratis')
    expect(order.selectedOptionId).toBe('opt_1')
    expect(order.selection?.insurance?.costCents).toBe(2500)
    expect(order.selection?.shippingChargeCents).toBe(2500)
  })

  it('a failed preset adjustment keeps the selected option and shows the error', async () => {
    const { order } = setup()
    api.quote.mockResolvedValue(quote('shq_1'))
    api.select.mockResolvedValue(selection())
    await enterCarrier(order)
    api.adjustCharge.mockRejectedValueOnce({
      response: { status: 400, data: { statusCode: 400, error: 'SHIPPING_CHARGE_PRESET_INVALID', code: 'SHIPPING_CHARGE_PRESET_INVALID', details: { field: 'value', rule: 'NOT_ALLOWED' } } },
    })
    await expect(order.adjustCharge({ preset: 'FREE' }, 'Compensación')).resolves.toBe(false)
    await flush()
    expect(order.chargeError).toBeTruthy()
    expect(order.selectedOptionId).toBe('opt_1')
    expect(order.selection?.shippingChargeCents).toBe(3000)
    expect(order.pending).toEqual([])
    expect(api.quote).toHaveBeenCalledTimes(1)
  })

  // ODD pos-sale-ux-redesign T4f / shipping-support-policy L19: handoff 41 §4 «No-op» —
  // `unchanged: true`, no `adjustment` key, nothing written. The manager's label stays.
  it('a no-op answer (`unchanged: true`) keeps the previous adjustment, says so and is not retried', async () => {
    const { order } = setup()
    api.quote.mockResolvedValue(quote('shq_1'))
    api.select.mockResolvedValue(selection())
    await enterCarrier(order)
    api.adjustCharge.mockResolvedValueOnce(
      chargeResponse({
        shippingChargeCents: 0,
        totalCents: 120000,
        adjustment: { previousCents: 3000, newCents: 0, computedCents: 3000, reason: 'Compensación', userId: 'm1', preset: 'FREE', value: null },
      }),
    )
    await order.adjustCharge({ preset: 'FREE' }, 'Compensación')
    api.adjustCharge.mockResolvedValueOnce({
      ...chargeResponse({ shippingChargeCents: 0, totalCents: 120000 }),
      unchanged: true,
    } as SelectionResponse)
    await expect(order.adjustCharge({ preset: 'FREE' }, 'Otra vez')).resolves.toBe(true)
    expect(api.adjustCharge).toHaveBeenCalledTimes(2)
    expect(order.selection?.adjustment?.preset).toBe('FREE')
    expect(order.selection?.adjustment?.reason).toBe('Compensación')
    expect(order.isChargeAdjusted).toBe(true)
    expect(order.chargeUnchangedNotice).toBe('El cobro ya era $0.00; sin cambios.')
    expect(order.selectedOptionId).toBe('opt_1')
    // The next real adjustment clears the notice.
    api.adjustCharge.mockResolvedValueOnce(selection())
    await order.adjustCharge({ preset: 'DEFAULT' }, 'Volver')
    expect(order.chargeUnchangedNotice).toBeNull()
  })

  it('a saved manual adjustment that lands on the computed charge still reads as adjusted; DEFAULT clears it', async () => {
    const { order } = setup()
    api.quote.mockResolvedValue(quote('shq_1'))
    api.select.mockResolvedValue(selection())
    await enterCarrier(order)
    api.adjustCharge.mockResolvedValueOnce(
      chargeResponse({ adjustment: { previousCents: 0, newCents: 3000, computedCents: 3000, reason: 'Corrección', userId: 'm1' } }),
    )
    await order.adjustCharge(3000, 'Corrección')
    expect(order.selection?.shippingChargeCents).toBe(3000)
    expect(order.isChargeAdjusted).toBe(true)
    // Handoff 41 §4: DEFAULT clears the adjustment; the answer carries no `adjustment`.
    api.adjustCharge.mockResolvedValueOnce(chargeResponse())
    await order.adjustCharge({ preset: 'DEFAULT' }, 'Volver')
    expect(order.selection?.adjustment).toBeUndefined()
    expect(order.isChargeAdjusted).toBe(false)
  })

  // T4f verify follow-up (a): DEFAULT always clears the local adjustment and its label, even when
  // the backend answers `unchanged: true` (same charge). Sent once, never retried.
  it('DEFAULT answered `unchanged: true` without `adjustment` still clears the local adjustment', async () => {
    const { order } = setup()
    api.quote.mockResolvedValue(quote('shq_1'))
    api.select.mockResolvedValue(selection())
    await enterCarrier(order)
    api.adjustCharge.mockResolvedValueOnce(
      chargeResponse({ adjustment: { previousCents: 0, newCents: 3000, computedCents: 3000, reason: 'Corrección', userId: 'm1' } }),
    )
    await order.adjustCharge(3000, 'Corrección')
    expect(order.isChargeAdjusted).toBe(true)
    api.adjustCharge.mockResolvedValueOnce({ ...chargeResponse(), unchanged: true } as SelectionResponse)
    await expect(order.adjustCharge({ preset: 'DEFAULT' }, 'Volver')).resolves.toBe(true)
    expect(api.adjustCharge).toHaveBeenCalledTimes(2)
    expect(order.selection?.adjustment).toBeUndefined()
    expect(order.isChargeAdjusted).toBe(false)
    expect(order.selectedOptionId).toBe('opt_1')
  })

  it('a package override re-quotes with the dimensions and the reason', async () => {
    const { order } = setup()
    api.quote.mockResolvedValue(quote('shq_1'))
    api.select.mockResolvedValue(selection())
    await enterCarrier(order)
    order.setPackageOverride({ lengthCm: 50, widthCm: 35, heightCm: 30, weightGrams: 22400 }, 'Medido en mostrador')
    await flush()
    vi.advanceTimersByTime(800)
    await flush()
    expect(api.quote).toHaveBeenLastCalledWith(
      's1',
      { packageOverride: { lengthCm: 50, widthCm: 35, heightCm: 30, weightGrams: 22400 }, packageOverrideReason: 'Medido en mostrador' },
      expect.any(AbortSignal),
    )
  })

  it('a colonia suggestion corrects the customer address and sets it again, which re-quotes', async () => {
    const { order } = setup()
    api.quote.mockResolvedValue(quote('shq_1'))
    api.select.mockResolvedValue(selection())
    await enterCarrier(order)
    vi.mocked(customerApi.updateAddress).mockResolvedValueOnce({} as never)
    api.setFulfillment.mockResolvedValueOnce(
      fulfillment('CARRIER', { destination: { zipCode: '44630', state: 'Jalisco', municipality: 'Guadalajara', neighborhood: 'Providencia 2a Secc' } }),
    )
    await order.correctNeighborhood('Providencia 2a Secc')
    expect(customerApi.updateAddress).toHaveBeenCalledWith('c1', 'a1', { neighborhood: 'Providencia 2a Secc' })
    expect(api.setFulfillment).toHaveBeenLastCalledWith('s1', { method: 'CARRIER', shippingAddressId: 'a1' })
    await flush()
    vi.advanceTimersByTime(800)
    await flush()
    expect(api.quote).toHaveBeenCalledTimes(2)
  })

  it('shows the three 403s distinctly where they happen', async () => {
    const { order } = setup()
    api.setFulfillment.mockRejectedValueOnce({ response: { status: 403, data: { code: 'SALE_UPDATE_FORBIDDEN', error: 'SALE_UPDATE_FORBIDDEN' } } })
    order.enter()
    await order.setMethod('CARRIER')
    expect(order.methodError).toBe('Esta venta es de otro cajero: solo quien la abrió o un gerente puede cambiar su entrega.')

    api.setFulfillment.mockResolvedValueOnce(fulfillment('CARRIER'))
    api.quote.mockResolvedValueOnce(quote('shq_1')).mockRejectedValueOnce({
      response: { status: 403, data: { code: 'FORBIDDEN', error: 'FORBIDDEN' } },
    })
    api.select.mockResolvedValue(selection())
    await order.setMethod('CARRIER')
    await flush()
    vi.advanceTimersByTime(800)
    await flush()
    order.setPackageOverride({ lengthCm: 1, widthCm: 1, heightCm: 1, weightGrams: 1 }, 'Prueba')
    await flush()
    vi.advanceTimersByTime(800)
    await flush()
    expect(order.quoteErrorMessage).toBe('Solo un gerente puede cambiar el paquete.')

    api.adjustCharge.mockRejectedValueOnce({ response: { status: 403, data: { statusCode: 403, error: 'INSUFFICIENT_PERMISSIONS' } } })
    await expect(order.adjustCharge(0, 'Cliente frecuente')).resolves.toBe(false)
    expect(order.chargeError).toBe('Necesitas el permiso de ajustar cobro de envío.')
  })

  it('a Skydropx option never sends insurance on; an Envíos Perros option keeps the cashier’s choice (L14)', async () => {
    const { order } = setup()
    api.quote.mockResolvedValue(quote('shq_1'))
    api.select.mockImplementation(async (_id, payload) =>
      selection({ quoteId: payload.quoteId, selectedOptionId: 'optionId' in payload ? payload.optionId : null }),
    )
    await enterCarrier(order)
    order.setDeclaredValue(120000)
    await flush()
    vi.advanceTimersByTime(800)
    await flush()
    await order.setInsuranceEnabled(true)
    await flush()
    expect(api.select).toHaveBeenLastCalledWith('s1', { quoteId: 'shq_1', optionId: 'opt_1', insurance: { enabled: true, chargeToCustomer: true } })
    await order.selectOption('opt_2')
    expect(api.select).toHaveBeenLastCalledWith('s1', { quoteId: 'shq_1', optionId: 'opt_2', insurance: { enabled: false, chargeToCustomer: true } })
    expect(order.insurance.enabled).toBe(true)
    await order.selectOption('opt_1')
    expect(api.select).toHaveBeenLastCalledWith('s1', { quoteId: 'shq_1', optionId: 'opt_1', insurance: { enabled: true, chargeToCustomer: true } })
  })

  it('INSURANCE_NOT_AVAILABLE keeps the cashier’s insurance choice and only flags that option', async () => {
    const { order } = setup()
    const options = [option('opt_1', { recommended: true }), option('opt_3', { carrier: 'DHL', service: 'Express' })]
    api.quote.mockResolvedValue(quote('shq_1', { options }))
    api.select.mockImplementation(async (_id, payload) => {
      if ('optionId' in payload && payload.optionId === 'opt_3' && payload.insurance?.enabled) {
        throw { response: { status: 422, data: { code: 'INSURANCE_NOT_AVAILABLE', details: { provider: 'ENVIOS_PERROS' } } } }
      }
      return selection({ quoteId: payload.quoteId, selectedOptionId: 'optionId' in payload ? payload.optionId : null })
    })
    await enterCarrier(order)
    order.setDeclaredValue(120000)
    await flush()
    vi.advanceTimersByTime(800)
    await flush()
    await order.setInsuranceEnabled(true)
    await order.selectOption('opt_3')
    expect(order.insurance.enabled).toBe(true)
    expect(order.insuranceError).toContain('no permite asegurar')
    await order.selectOption('opt_1')
    expect(api.select).toHaveBeenLastCalledWith('s1', { quoteId: 'shq_1', optionId: 'opt_1', insurance: { enabled: true, chargeToCustomer: true } })
    expect(order.insuranceError).toBeNull()
  })

  it('a backend answering STALE forever is re-quoted at most twice, then asks the cashier', async () => {
    const { order } = setup()
    let n = 0
    api.quote.mockImplementation(async () => quote(`shq_${++n}`))
    api.select.mockRejectedValue({ response: { status: 409, data: { code: 'SHIPPING_QUOTE_STALE', details: { changed: ['LINES'] } } } })
    await enterCarrier(order)
    for (let i = 0; i < 5; i++) {
      vi.advanceTimersByTime(800)
      await flush()
    }
    expect(api.quote).toHaveBeenCalledTimes(3)
    expect(order.requoteLimitMessage).toBe('La cotización cambió varias veces. Vuelve a cotizar.')
    // «Volver a cotizar» asks by hand and starts the count over: 1 manual + 2 automatic.
    order.requote()
    expect(order.requoteLimitMessage).toBeNull()
    for (let i = 0; i < 5; i++) {
      vi.advanceTimersByTime(800)
      await flush()
    }
    expect(api.quote).toHaveBeenCalledTimes(6)
    expect(order.requoteLimitMessage).toBe('La cotización cambió varias veces. Vuelve a cotizar.')
  })

  it('a draft refetch whose total changes (shipping added) but whose lines are equal does not re-quote', async () => {
    const { order, sale } = setup()
    api.quote.mockResolvedValue(quote('shq_1'))
    api.select.mockResolvedValue(selection())
    await enterCarrier(order)
    sale.value = { ...sale.value!, totalCents: 123000, updatedAt: 'y' }
    await flush()
    vi.advanceTimersByTime(800)
    await flush()
    expect(api.quote).toHaveBeenCalledTimes(1)
  })

  it('opening a draft the server holds as an order sends no PUT fulfillment and quotes from the server state', async () => {
    const { order } = setup(
      draft({
        deliveryMethod: 'CARRIER',
        shippingAddress: {
          id: 'a1', customerId: 'c1', street: 'Av', exteriorNumber: '1', interiorNumber: null, zipCode: '44630', neighborhood: 'Providencia 1a Secc',
          municipality: 'Guadalajara', city: 'Guadalajara', state: 'Jalisco', createdAt: 'x', updatedAt: 'x',
        } as unknown as Sale['shippingAddress'],
      }),
    )
    api.quote.mockResolvedValue(quote('shq_1'))
    api.select.mockResolvedValue(selection())
    await flush()
    vi.advanceTimersByTime(800)
    await flush()
    expect(order.active).toBe(true)
    expect(order.method).toBe('CARRIER')
    expect(api.setFulfillment).not.toHaveBeenCalled()
    expect(order.fulfillment?.destination?.zipCode).toBe('44630')
    expect(api.quote).toHaveBeenCalledTimes(1)
  })

  it('lists what is missing before the order could be charged', async () => {
    const { order } = setup()
    order.enter()
    expect(order.pending).toEqual(['Elige cómo se entrega el pedido.'])
  })
})

// ── Slice 3 (handoff 36 §1, §5, §6): reopen from the `order` block, charge readiness ──

const ADDRESS = {
  id: 'a1', customerId: 'c1', street: 'Av', exteriorNumber: '1', interiorNumber: null, zipCode: '44630', neighborhood: 'Providencia 1a Secc',
  municipality: 'Guadalajara', city: 'Guadalajara', state: 'Jalisco', createdAt: 'x', updatedAt: 'x',
} as unknown as Sale['shippingAddress']

function serverShipping(extra: Partial<OrderShipping> = {}): OrderShipping {
  return {
    quoteId: 'qrec_1',
    quoteExpiresAt: '2999-01-01T00:00:00.000Z',
    selectedOptionId: 'opt_2',
    provider: 'SKYDROPX',
    carrier: 'FedEx',
    service: 'Express',
    etaDays: 1,
    costCents: 30000,
    creditCents: 24000,
    insuranceCostCents: null,
    insuranceChargedToCustomer: null,
    computedChargeCents: 6000,
    chargeCents: 6000,
    adjustments: [],
    ...extra,
  }
}

function orderBlock(extra: Partial<SaleOrderBlock> = {}): SaleOrderBlock {
  return {
    deliveryMethod: 'CARRIER',
    pickupBy: null,
    shippingAddressId: 'a1',
    contact: { customerEmail: null, usesStoreEmail: true, storeEmailConfigured: false },
    pickupLocation: null,
    shipping: serverShipping(),
    shipments: [],
    actions: [],
    ...extra,
  }
}

/** A draft the server holds as an order: `totalCents` already includes the shipping charge. */
function serverOrder(order: SaleOrderBlock, shippingChargeCents = order.shipping?.chargeCents ?? 0): Sale {
  return draft({
    deliveryMethod: order.deliveryMethod,
    shippingAddress: order.deliveryMethod === 'STORE_PICKUP' ? null : ADDRESS,
    merchandiseTotalCents: 120000,
    shippingChargeCents,
    totalCents: 120000 + shippingChargeCents,
    order,
  })
}

async function settle() {
  await flush()
  vi.advanceTimersByTime(5000)
  await flush()
}

describe('usePosOrder — reopen from the server `order` block (slice 3)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    Object.values(api).forEach((fn) => fn.mockReset())
  })
  afterEach(() => vi.useRealTimers())

  it('restores method, selected rate and the manager adjustment without any PUT or quote', async () => {
    const shipping = serverShipping({
      chargeCents: 2000,
      adjustments: [{ kind: 'CHARGE', previousCents: 6000, newCents: 2000, reason: 'Cliente frecuente', userId: 'm1', userName: 'Gerente', createdAt: 'x' }],
    })
    const { order } = setup(serverOrder(orderBlock({ shipping })))
    await settle()
    expect(api.setFulfillment).not.toHaveBeenCalled()
    expect(api.quote).not.toHaveBeenCalled()
    expect(api.select).not.toHaveBeenCalled()
    expect(order.active).toBe(true)
    expect(order.method).toBe('CARRIER')
    expect(order.selectedOption).toMatchObject({ provider: 'SKYDROPX', carrier: 'FedEx', service: 'Express', costCents: 30000, creditCents: 24000, customerChargeCents: 6000 })
    expect(order.selection).toMatchObject({ shippingChargeCents: 2000, shippingChargeComputedCents: 6000 })
    expect(order.isChargeAdjusted).toBe(true)
    expect(order.merchandiseCents).toBe(120000)
    expect(order.shippingChargeCents).toBe(2000)
    expect(order.totalCents).toBe(122000)
    expect(order.pending).toEqual([])
    expect(order.canCharge).toBe(true)
  })

  // Shipping support T3 (handoff 41 §3): the selected option's support snapshot is restored too.
  it('restores the support snapshot of the server selection (lenient)', async () => {
    const support = {
      policyVersion: 2,
      breakdown: [{ type: 'PER_PIECE', amountCents: 24000, applies: true }, { type: 'FREE_FROM_TOTAL', amountCents: 0, applies: true }],
      winningRule: 'PER_PIECE',
      cappedBy: null,
      freeShippingRemainingCents: 47400,
    }
    const { order } = setup(serverOrder(orderBlock({ shipping: serverShipping({ support, freeShippingRemainingCents: 47400 }) })))
    await settle()
    expect(order.selectedOption?.support).toEqual(support)

    const own = serverShipping({
      selectedOptionId: 'own_route', provider: null, carrier: null, service: null, etaDays: null,
      costCents: 15000, creditCents: 0, computedChargeCents: 15000, chargeCents: 15000,
      support: { breakdown: 'x', winningRule: null } as never,
    })
    const second = setup(serverOrder(orderBlock({ deliveryMethod: 'OWN_ROUTE', shipping: own })))
    await settle()
    expect(second.order.ownRoute?.support).toEqual({
      policyVersion: null, breakdown: [], winningRule: null, cappedBy: null, freeShippingRemainingCents: null,
    })
  })

  it('a preset adjustment on a reopened order (answer without quoteId) keeps the rate and shows the new charge after the reread', async () => {
    const { order, sale, onDraftChanged } = setup(serverOrder(orderBlock()))
    await settle()
    const { quoteId: _omitted, ...answer } = selection({
      selectedOptionId: 'opt_2',
      shippingChargeComputedCents: 6000,
      shippingChargeCents: 0,
      totalCents: 120000,
      adjustment: { previousCents: 6000, newCents: 0, computedCents: 6000, reason: 'Compensación', userId: 'm1', preset: 'FREE', value: null },
    })
    api.adjustCharge.mockResolvedValueOnce(answer as SelectionResponse)
    await expect(order.adjustCharge({ preset: 'FREE' }, 'Compensación')).resolves.toBe(true)
    expect(onDraftChanged).toHaveBeenCalled()
    // The drafts are read again: the server now holds the adjusted charge.
    sale.value = serverOrder(orderBlock({
      shipping: serverShipping({
        chargeCents: 0,
        adjustments: [{ kind: 'CHARGE', previousCents: 6000, newCents: 0, reason: 'Compensación', userId: 'm1', userName: 'Gerente', createdAt: 'x', preset: 'FREE', value: null }],
      }),
    }))
    await settle()
    expect(api.quote).not.toHaveBeenCalled()
    expect(order.selectedOption?.carrier).toBe('FedEx')
    expect(order.selection?.shippingChargeCents).toBe(0)
    expect(order.isChargeAdjusted).toBe(true)
    expect(order.pending).toEqual([])
    expect(order.canCharge).toBe(true)
  })

  it('restores the insurance choice of the server selection', async () => {
    const shipping = serverShipping({
      provider: 'ENVIOS_PERROS', carrier: 'Estafeta', service: 'Económica', selectedOptionId: 'opt_1',
      insuranceCostCents: 2500, insuranceChargedToCustomer: false, computedChargeCents: 3000, chargeCents: 3000,
    })
    const { order } = setup(serverOrder(orderBlock({ shipping })))
    await settle()
    expect(order.insurance).toEqual({ enabled: true, chargeToCustomer: false })
    expect(order.selection?.insurance).toEqual({ enabled: true, chargeToCustomer: false, costCents: 2500 })
    expect(order.selectedOption?.customerChargeCents).toBe(3000)
  })

  it('restores the own route charge', async () => {
    const shipping = serverShipping({
      selectedOptionId: 'own_route', provider: null, carrier: null, service: null, etaDays: null,
      costCents: 15000, creditCents: 12000, computedChargeCents: 3000, chargeCents: 3000,
    })
    const { order } = setup(serverOrder(orderBlock({ deliveryMethod: 'OWN_ROUTE', shipping })))
    await settle()
    expect(api.quote).not.toHaveBeenCalled()
    expect(order.ownRoute).toEqual({ costCents: 15000, creditCents: 12000, customerChargeCents: 3000 })
    expect(order.totalCents).toBe(123000)
    expect(order.canCharge).toBe(true)
  })

  it('restores store pickup with its date, branch and contact, chargeable at once', async () => {
    const pickupLocation = {
      name: 'Sucursal Centro',
      address: { addressLine1: 'Av. Juárez 123', addressLine2: null, neighborhood: 'Centro', municipality: 'Cuauhtémoc', state: 'Ciudad de México', postalCode: '06000', formatted: 'Av. Juárez 123, Centro, Cuauhtémoc, Ciudad de México, C.P. 06000' },
      hours: { timeZone: 'America/Mexico_City', days: [], summary: 'Lunes a sábado: 09:00–18:00. Domingo: cerrado.' },
      location: null,
    }
    const { order } = setup(
      serverOrder(orderBlock({ deliveryMethod: 'STORE_PICKUP', pickupBy: '2026-12-10', shippingAddressId: null, shipping: null, pickupLocation }), 0),
    )
    await settle()
    expect(api.setFulfillment).not.toHaveBeenCalled()
    expect(order.method).toBe('STORE_PICKUP')
    expect(order.pickupBy).toBe('2026-12-10')
    expect(order.pickupLocation?.name).toBe('Sucursal Centro')
    expect(order.contact).toEqual({ customerEmail: null, usesStoreEmail: true, storeEmailConfigured: false })
    expect(order.totalCents).toBe(120000)
    expect(order.canCharge).toBe(true)
  })

  it('a line change after reopening quotes again and keeps the carrier the server had', async () => {
    const { sale } = setup(serverOrder(orderBlock()))
    await settle()
    api.quote.mockResolvedValue(quote('shq_9'))
    api.select.mockImplementation(async (_id, payload) =>
      selection({ quoteId: payload.quoteId, selectedOptionId: 'optionId' in payload ? payload.optionId : null }),
    )
    sale.value = { ...sale.value!, items: [{ ...sale.value!.items[0]!, quantity: 2 }] }
    await settle()
    expect(api.quote).toHaveBeenCalledTimes(1)
    expect(api.select).toHaveBeenCalledWith('s1', { quoteId: 'shq_9', optionId: 'opt_2', insurance: null })
  })

  it('«Volver a cotizar» on a reopened order quotes and selects again', async () => {
    const { order } = setup(serverOrder(orderBlock()))
    await settle()
    api.quote.mockResolvedValue(quote('shq_9'))
    api.select.mockImplementation(async (_id, payload) =>
      selection({ quoteId: payload.quoteId, selectedOptionId: 'optionId' in payload ? payload.optionId : null }),
    )
    order.requote()
    await settle()
    expect(api.quote).toHaveBeenCalledTimes(1)
    expect(api.select).toHaveBeenCalledWith('s1', { quoteId: 'shq_9', optionId: 'opt_2', insurance: null })
    expect(order.selectedOptionId).toBe('opt_2')
  })

  it('an expired server quote is quoted again at once', async () => {
    api.quote.mockResolvedValue(quote('shq_9'))
    api.select.mockResolvedValue(selection({ quoteId: 'shq_9' }))
    setup(serverOrder(orderBlock({ shipping: serverShipping({ quoteExpiresAt: '2000-01-01T00:00:00.000Z' }) })))
    await settle()
    expect(api.quote).toHaveBeenCalledTimes(1)
  })

  it('switching tabs and back restores the server selection again instead of re-quoting', async () => {
    const other = draft({ id: 's2' })
    const { order, sale } = setup(serverOrder(orderBlock()))
    await settle()
    const first = sale.value
    sale.value = other
    await settle()
    sale.value = first
    await settle()
    expect(api.quote).not.toHaveBeenCalled()
    expect(order.selectedOption?.carrier).toBe('FedEx')
  })

  it('uses merchandiseTotalCents for the products line and the default declared value', async () => {
    const { order } = setup(serverOrder(orderBlock()))
    await settle()
    api.quote.mockResolvedValue(quote('shq_9', { options: [option('opt_1', { recommended: true, insuranceCostCents: 2500 })] }))
    api.select.mockResolvedValue(selection({ quoteId: 'shq_9' }))
    await order.setInsuranceEnabled(true)
    await settle()
    expect(order.merchandiseCents).toBe(120000)
    expect(api.quote).toHaveBeenLastCalledWith('s1', { declaredValueCents: 120000 }, expect.any(AbortSignal))
  })
})

describe('usePosOrder — charge readiness and recovery (slice 3)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    Object.values(api).forEach((fn) => fn.mockReset())
    vi.mocked(customerApi.updateAddress).mockReset()
  })
  afterEach(() => vi.useRealTimers())

  it('can charge only with a current selection and nothing in flight', async () => {
    const { order } = setup()
    order.enter()
    expect(order.canCharge).toBe(false)
    api.quote.mockResolvedValue(quote('shq_1'))
    api.select.mockResolvedValue(selection())
    await enterCarrier(order)
    expect(order.canCharge).toBe(true)
  })

  it('cannot charge without a customer', async () => {
    const { order, sale } = setup()
    api.setFulfillment.mockResolvedValueOnce(fulfillment('STORE_PICKUP'))
    order.enter()
    await order.setMethod('STORE_PICKUP')
    expect(order.canCharge).toBe(true)
    sale.value = { ...sale.value!, customer: null }
    await flush()
    expect(order.canCharge).toBe(false)
    expect(order.pending).toContain('Asigna un cliente al pedido.')
  })

  it('after a colonia correction the old rate is dropped: re-quote, the recommended is preselected and charging waits', async () => {
    const { order } = setup()
    api.quote.mockResolvedValueOnce(quote('shq_1')).mockResolvedValueOnce(quote('shq_2'))
    api.select.mockImplementation(async (_id, payload) =>
      selection({ quoteId: payload.quoteId, selectedOptionId: 'optionId' in payload ? payload.optionId : null }),
    )
    await enterCarrier(order)
    await order.selectOption('opt_2')
    expect(order.canCharge).toBe(true)
    vi.mocked(customerApi.updateAddress).mockResolvedValueOnce({} as never)
    api.setFulfillment.mockResolvedValueOnce(
      fulfillment('CARRIER', { destination: { zipCode: '44630', state: 'Jalisco', municipality: 'Guadalajara', neighborhood: 'Providencia 2a Secc' } }),
    )
    await order.correctNeighborhood('Providencia 2a Secc')
    await flush()
    expect(order.canCharge).toBe(false)
    vi.advanceTimersByTime(800)
    await flush()
    expect(api.quote).toHaveBeenCalledTimes(2)
    expect(api.select).toHaveBeenLastCalledWith('s1', { quoteId: 'shq_2', optionId: 'opt_1', insurance: null })
    expect(order.canCharge).toBe(true)
  })

  it('a stale quote at the charge re-quotes, preselects the recommended and tells why', async () => {
    const { order } = setup()
    api.quote.mockResolvedValueOnce(quote('shq_1')).mockResolvedValueOnce(quote('shq_2'))
    api.select.mockImplementation(async (_id, payload) =>
      selection({ quoteId: payload.quoteId, selectedOptionId: 'optionId' in payload ? payload.optionId : null }),
    )
    await enterCarrier(order)
    await order.selectOption('opt_2')
    order.recoverFromCharge('SHIPPING_QUOTE_STALE', 'La cotización ya no coincide con el pedido. Volvimos a cotizar: elige la tarifa de nuevo.')
    expect(order.canCharge).toBe(false)
    expect(order.chargeNotice).toContain('elige la tarifa de nuevo')
    await settle()
    expect(api.quote).toHaveBeenCalledTimes(2)
    expect(api.select).toHaveBeenLastCalledWith('s1', { quoteId: 'shq_2', optionId: 'opt_1', insurance: null })
  })

  it('an expired quote at the charge re-quotes and keeps the chosen carrier', async () => {
    const { order } = setup()
    api.quote.mockResolvedValueOnce(quote('shq_1')).mockResolvedValueOnce(quote('shq_2'))
    api.select.mockImplementation(async (_id, payload) =>
      selection({ quoteId: payload.quoteId, selectedOptionId: 'optionId' in payload ? payload.optionId : null }),
    )
    await enterCarrier(order)
    await order.selectOption('opt_2')
    order.recoverFromCharge('SHIPPING_QUOTE_EXPIRED', 'La cotización venció.')
    await settle()
    expect(api.select).toHaveBeenLastCalledWith('s1', { quoteId: 'shq_2', optionId: 'opt_2', insurance: null })
  })

  it('forget() drops order mode for a charged draft', async () => {
    const { order } = setup(serverOrder(orderBlock()))
    await settle()
    order.forget('s1')
    expect(order.active).toBe(false)
  })

  // Audit ENVIOS-03 (Alto, money): the insurance used to be charged although nobody had the RFC the
  // policy needs; the label then failed with 422 INSURANCE_RFC_REQUIRED and the money was already taken.
  describe('insurance needs an RFC (ENVIOS-03)', () => {
    function setupWithRfc(status: 'origin' | 'customer' | 'none' | 'customer-unknown' | 'unknown') {
      const sale = ref<Sale | null>(draft())
      const checkInsuranceRfc = vi.fn(async () => status)
      const scope = effectScope()
      const order = scope.run(() => usePosOrder({ draft: sale, debounceMs: 800, checkInsuranceRfc }))!
      return { order, checkInsuranceRfc }
    }

    it('neither the store nor the customer has an RFC: insurance stays off, nothing is quoted, and it says why', async () => {
      const { order, checkInsuranceRfc } = setupWithRfc('none')
      api.quote.mockResolvedValue(quote('shq_1'))
      api.select.mockResolvedValue(selection())
      await enterCarrier(order)
      const quotes = api.quote.mock.calls.length
      await order.setInsuranceEnabled(true)
      await flush()
      vi.advanceTimersByTime(800)
      await flush()
      expect(checkInsuranceRfc).toHaveBeenCalledWith('c1')
      expect(order.insurance.enabled).toBe(false)
      expect(api.quote.mock.calls.length).toBe(quotes)
      expect(order.insuranceError).toContain('ninguno lo tiene')
    })

    it('the store has an RFC: insurance turns on as before, without a warning', async () => {
      const { order } = setupWithRfc('origin')
      api.quote.mockResolvedValue(quote('shq_1'))
      api.select.mockResolvedValue(selection())
      await enterCarrier(order)
      await order.setInsuranceEnabled(true)
      await flush()
      expect(order.insurance.enabled).toBe(true)
      expect(order.insuranceError).toBeNull()
    })

    it('only the customer has an RFC: insurance turns on without a warning', async () => {
      const { order } = setupWithRfc('customer')
      api.quote.mockResolvedValue(quote('shq_1'))
      api.select.mockResolvedValue(selection())
      await enterCarrier(order)
      await order.setInsuranceEnabled(true)
      await flush()
      expect(order.insurance.enabled).toBe(true)
      expect(order.insuranceError).toBeNull()
    })

    it('no store RFC and the customer could not be read: insurance turns on with a warning', async () => {
      const { order } = setupWithRfc('customer-unknown')
      api.quote.mockResolvedValue(quote('shq_1'))
      api.select.mockResolvedValue(selection())
      await enterCarrier(order)
      await order.setInsuranceEnabled(true)
      await flush()
      expect(order.insurance.enabled).toBe(true)
      expect(order.insuranceError).toContain('La tienda no tiene RFC')
    })

    it('turning insurance off never asks for the RFC', async () => {
      const { order, checkInsuranceRfc } = setupWithRfc('none')
      api.quote.mockResolvedValue(quote('shq_1'))
      api.select.mockResolvedValue(selection())
      await enterCarrier(order)
      await order.setInsuranceEnabled(false)
      await flush()
      expect(checkInsuranceRfc).not.toHaveBeenCalled()
    })
  })

  // Audit ENVIOS-02 (Alto): own route blocked by products without weight/dimensions. The pending list
  // used to say only «Resuelve el problema de la cotización»; it now names the products and the ways out.
  // Handoff 48 §6: the own route no longer waits for packages; the 422 stays for carrier-only zones.
  it('a quote blocked by missing packaging says which products and how to unblock it (ENVIOS-02)', async () => {
    const { order } = setup()
    api.setFulfillment.mockResolvedValueOnce(fulfillment('CARRIER', { zoneStatus: 'CARRIER_ONLY' }))
    api.quote.mockRejectedValue({
      response: {
        status: 422,
        data: {
          statusCode: 422,
          code: 'PACKAGING_DATA_MISSING',
          details: { items: [{ productId: 'p1', variantId: null, name: 'Alimento Premium 15 kg', missing: ['weightGrams', 'lengthCm'] }] },
        },
      },
    })
    order.enter()
    await order.setMethod('CARRIER')
    await flush()
    vi.advanceTimersByTime(800)
    await flush()
    const line = order.pending.find((item) => item.includes('Alimento Premium 15 kg'))
    expect(line).toBeDefined()
    expect(line).toContain('Productos')
    expect(line).toContain('Cambiar paquete')
    expect(order.canCharge).toBe(false)
  })

  // Audit ENVIOS-10: «Recoger antes de» saved years like 0002 while typing and accepted past dates.
  describe('pickup date (ENVIOS-10)', () => {
    async function pickupOrder() {
      vi.setSystemTime(new Date('2026-12-05T18:00:00Z'))
      const { order } = setup()
      api.setFulfillment.mockResolvedValue(fulfillment('STORE_PICKUP'))
      order.enter()
      await order.setMethod('STORE_PICKUP')
      api.setFulfillment.mockClear()
      return order
    }

    it('a past date is not saved and says why', async () => {
      const order = await pickupOrder()
      await order.setPickupBy('2026-12-01')
      expect(api.setFulfillment).not.toHaveBeenCalled()
      expect(order.pickupBy).toBeNull()
      expect(order.methodError).toContain('ya pasó')
    })

    it('an incomplete or absurd year (0002-12-01) is never sent', async () => {
      const order = await pickupOrder()
      await order.setPickupBy('0002-12-01')
      await order.setPickupBy('2026-1')
      expect(api.setFulfillment).not.toHaveBeenCalled()
    })

    it('today and future dates are saved; clearing the date is saved too', async () => {
      const order = await pickupOrder()
      await order.setPickupBy('2026-12-05')
      expect(api.setFulfillment).toHaveBeenLastCalledWith('s1', { method: 'STORE_PICKUP', pickupBy: '2026-12-05' })
      await order.setPickupBy(null)
      expect(api.setFulfillment).toHaveBeenLastCalledWith('s1', { method: 'STORE_PICKUP' })
    })
  })

  // Handoff 48 §6 (ENVIOS-02 / ENVIOS-18): «Reparto propio» quotes with `ownRouteOnly` (no packaging,
  // no carriers); a carrier quote may come back with `carrierBlocked` instead of failing.
  describe('own route without package data (handoff 48 §6)', () => {
    const blocked = {
      code: 'PACKAGING_DATA_MISSING' as const,
      details: { items: [{ productId: 'p1', variantId: null, name: 'Alimento Premium 15 kg', missing: ['weight', 'length'] }] },
    }

    it('«Reparto propio» asks for the own route only; paquetería does not', async () => {
      const { order } = setup()
      api.setFulfillment.mockResolvedValueOnce(fulfillment('OWN_ROUTE', { zoneStatus: 'FREE' }))
      api.quote.mockResolvedValue(quote('shq_1', { options: [] }))
      api.select.mockResolvedValue(selection({ deliveryMethod: 'OWN_ROUTE', selectedOptionId: null }))
      order.enter()
      await order.setMethod('OWN_ROUTE')
      await flush()
      vi.advanceTimersByTime(800)
      await flush()
      expect(api.quote).toHaveBeenLastCalledWith('s1', { ownRouteOnly: true }, expect.any(AbortSignal))

      api.setFulfillment.mockResolvedValueOnce(fulfillment('CARRIER'))
      await order.setMethod('CARRIER')
      await flush()
      vi.advanceTimersByTime(800)
      await flush()
      expect(api.quote).toHaveBeenCalledTimes(2)
      expect(api.quote).toHaveBeenLastCalledWith('s1', {}, expect.any(AbortSignal))
    })

    it('a carrier quote with carrierBlocked names the products instead of «Elige una tarifa»', async () => {
      const { order } = setup()
      api.quote.mockResolvedValue(quote('shq_1', { options: [], carrierBlocked: blocked, package: { source: 'NONE', boxId: null, boxName: null, lengthCm: 0, widthCm: 0, heightCm: 0, weightGrams: 0 } }))
      await enterCarrier(order)
      expect(order.carrierBlockedMessage).toContain('Alimento Premium 15 kg')
      expect(order.carrierBlockedMessage).toContain('Reparto propio')
      expect(order.pending.some((line) => line.includes('Alimento Premium 15 kg'))).toBe(true)
      expect(order.pending).not.toContain('Elige una tarifa de envío.')
      expect(order.canCharge).toBe(false)
    })

    it('the own route stays chargeable when carriers are blocked: no package blocker for «Reparto propio»', async () => {
      const { order } = setup()
      api.setFulfillment.mockResolvedValueOnce(fulfillment('OWN_ROUTE', { zoneStatus: 'FREE' }))
      api.quote.mockResolvedValue(quote('shq_1', { options: [], carrierBlocked: blocked }))
      api.select.mockResolvedValue(selection({ deliveryMethod: 'OWN_ROUTE', selectedOptionId: null }))
      order.enter()
      await order.setMethod('OWN_ROUTE')
      await flush()
      vi.advanceTimersByTime(800)
      await flush()
      expect(order.carrierBlockedMessage).toBeNull()
      expect(order.pending.some((line) => line.includes('Alimento Premium'))).toBe(false)
    })
  })
})
