import { describe, expect, it } from 'vitest'
import {
  noRatesRejections,
  ORDER_CHARGE_REQUOTE_CODES,
  orderChargeErrorMessage,
  orderErrorMessage,
  readOrderError,
  unavailableProviderMessage,
  unavailableProviderText,
  unavailableProviderTitle,
} from '../posOrderErrors'

function axiosError(status: number, data: Record<string, unknown>) {
  return { isAxiosError: true, response: { status, data } }
}

describe('readOrderError', () => {
  it('reads code (or error) and details', () => {
    const err = readOrderError(
      axiosError(422, { error: 'DELIVERY_METHOD_NOT_ALLOWED', code: 'DELIVERY_METHOD_NOT_ALLOWED', details: { method: 'OWN_ROUTE', zoneStatus: 'CARRIER_ONLY' } }),
    )
    expect(err).toMatchObject({ status: 422, code: 'DELIVERY_METHOD_NOT_ALLOWED', details: { method: 'OWN_ROUTE' } })
  })

  it('tells the three 403s apart (guard, draft owner, package override)', () => {
    expect(readOrderError(axiosError(403, { statusCode: 403, error: 'INSUFFICIENT_PERMISSIONS', message: 'x' })).code).toBe(
      'INSUFFICIENT_PERMISSIONS',
    )
    expect(readOrderError(axiosError(403, { error: 'SALE_UPDATE_FORBIDDEN', code: 'SALE_UPDATE_FORBIDDEN' })).code).toBe(
      'SALE_UPDATE_FORBIDDEN',
    )
    expect(readOrderError(axiosError(403, { error: 'FORBIDDEN', code: 'FORBIDDEN' })).code).toBe('FORBIDDEN')
  })

  it('marks an aborted request', () => {
    expect(readOrderError({ name: 'CanceledError', code: 'ERR_CANCELED' }).aborted).toBe(true)
    expect(readOrderError(axiosError(500, {})).aborted).toBe(false)
  })
})

describe('orderErrorMessage (Spanish, tú)', () => {
  const msg = (status: number, data: Record<string, unknown>, context?: Parameters<typeof orderErrorMessage>[1]) =>
    orderErrorMessage(readOrderError(axiosError(status, data)), context)

  it('has a distinct message for each 403', () => {
    const guard = msg(403, { error: 'INSUFFICIENT_PERMISSIONS' }, 'fulfillment')
    const guardCharge = msg(403, { error: 'INSUFFICIENT_PERMISSIONS' }, 'charge')
    const owner = msg(403, { code: 'SALE_UPDATE_FORBIDDEN', error: 'SALE_UPDATE_FORBIDDEN' })
    const override = msg(403, { code: 'FORBIDDEN', error: 'FORBIDDEN' }, 'quote')
    expect(guard).toBe('No tienes permiso para editar ventas.')
    expect(guardCharge).toBe('Necesitas el permiso de ajustar cobro de envío.')
    expect(owner).toBe('Esta venta es de otro cajero: solo quien la abrió o un gerente puede cambiar su entrega.')
    expect(override).toBe('Solo un gerente puede cambiar el paquete.')
    expect(new Set([guard, guardCharge, owner, override]).size).toBe(4)
  })

  it('explains a method the zone does not allow', () => {
    expect(msg(422, { code: 'DELIVERY_METHOD_NOT_ALLOWED', details: { method: 'OWN_ROUTE', zoneStatus: 'CARRIER_ONLY' } })).toBe(
      'La dirección está en una zona sin reparto propio (solo paquetería). Elige paquetería o recoger en tienda.',
    )
  })

  it('lists products and missing fields for PACKAGING_DATA_MISSING', () => {
    const text = msg(422, {
      code: 'PACKAGING_DATA_MISSING',
      details: { items: [{ productId: 'p', variantId: null, name: 'Arena 10 kg', missing: ['weight', 'height'] }] },
    })
    expect(text).toBe('Faltan datos de empaque: «Arena 10 kg» (peso, alto).')
  })

  it('maps the insurance and selection errors', () => {
    expect(msg(422, { code: 'DECLARED_VALUE_REQUIRED' })).toBe('Escribe el valor declarado para poder asegurar el envío.')
    expect(msg(422, { code: 'INSURANCE_NOT_AVAILABLE', details: { provider: 'SKYDROPX' } })).toBe(
      'Skydropx no permite asegurar esta tarifa desde el punto de venta.',
    )
    expect(msg(422, { code: 'SALE_HAS_NO_ITEMS' })).toBe('Agrega productos a la venta para cotizar el envío.')
    expect(msg(422, { code: 'SHIPPING_ADDRESS_INCOMPLETE', details: { missing: ['zipCode', 'neighborhood'] } })).toBe(
      'A la dirección le falta: código postal, colonia.',
    )
  })

  // Shipping support T3 (S7, handoff 41 §4.1): preset errors of PUT /sales/:id/shipping-charge.
  it.each([
    ['body', 'EXCLUSIVE', 'Usa un atajo o un monto a cobrar, no los dos.'],
    ['body', 'REQUIRED', 'Elige un atajo o escribe el monto a cobrar.'],
    ['preset', 'REQUIRED', 'Ese atajo no existe. Elige otro.'],
    ['preset', 'OUT_OF_RANGE', 'Ese atajo no existe. Elige otro.'],
    ['value', 'REQUIRED', 'Escribe el valor del atajo.'],
    ['value', 'NEGATIVE', 'El valor no puede ser negativo.'],
    ['value', 'OUT_OF_RANGE', 'El valor está fuera de rango: el porcentaje va de 1 a 100 y el monto de apoyo, de $0.00 a $1,000,000.00.'],
    ['value', 'NOT_ALLOWED', '«Envío gratis» y «Volver al predeterminado» no llevan valor.'],
  ])('SHIPPING_CHARGE_PRESET_INVALID %s/%s in Spanish', (field, rule, text) => {
    expect(msg(400, { code: 'SHIPPING_CHARGE_PRESET_INVALID', details: { field, rule } }, 'charge')).toBe(text)
  })

  it('an unknown preset rule still reads as an invalid adjustment, and a non-draft charge says why', () => {
    expect(msg(400, { code: 'SHIPPING_CHARGE_PRESET_INVALID', details: { field: 'x', rule: 'NEW' } }, 'charge')).toBe(
      'Revisa el ajuste: el atajo o su valor no son válidos.',
    )
    expect(msg(409, { code: 'SALE_NOT_DRAFT', details: { status: 'CONFIRMED' } }, 'charge')).toBe(
      'Esta venta ya se cobró: el cobro de envío solo se ajusta en un borrador.',
    )
  })

  it('never shows a raw code for an unknown error', () => {
    expect(msg(500, { code: 'SOMETHING_NEW' })).toBe('No pudimos completar la operación. Intenta de nuevo.')
  })
})

describe('unavailableProviderText', () => {
  it.each([
    ['PROVIDER_NOT_CONNECTED', 'No está conectado. Revisa Envíos → Proveedores.'],
    ['PROVIDER_TIMEOUT', 'No respondió a tiempo.'],
    ['PROVIDER_ERROR', 'Respondió con un error.'],
    ['PRODUCTION_BLOCKED_IN_NON_PRODUCTION', 'Usa la cuenta de producción y este servidor es de pruebas: no se cotiza con ella.'],
    ['SOMETHING_NEW', 'No está disponible por ahora.'],
  ])('%s', (reason, text) => {
    expect(unavailableProviderText({ provider: 'SKYDROPX', reason })).toBe(text)
  })

  it('names the colonia it does not recognize', () => {
    expect(
      unavailableProviderText({ provider: 'ENVIOS_PERROS', reason: 'NEIGHBORHOOD_NOT_RECOGNIZED', neighborhood: 'Axotla', suggestions: ['Axotla Pueblo'] }),
    ).toBe('No reconoce la colonia «Axotla».')
  })
})

describe('NO_RATES (the provider answered but returned no rates)', () => {
  const unverified = 'Tu cuenta no está verificada, verifica tu identidad para seguir enviando.'

  it('titles the provider by name: «Envíos Perros no devolvió tarifas»', () => {
    expect(unavailableProviderTitle({ provider: 'ENVIOS_PERROS', reason: 'NO_RATES', details: { rejections: [] } })).toBe(
      'Envíos Perros no devolvió tarifas',
    )
    expect(unavailableProviderTitle({ provider: 'SKYDROPX', reason: 'PROVIDER_TIMEOUT' })).toBe('Skydropx no disponible')
  })

  it('lists each rejection as «{service}: {message}» with the provider text verbatim', () => {
    expect(
      noRatesRejections({
        provider: 'ENVIOS_PERROS',
        reason: 'NO_RATES',
        details: { rejections: [{ service: 'Estafeta Terrestre', message: unverified }, { service: 'DHL Express', message: 'Sin cobertura en el CP.' }] },
      }),
    ).toEqual([`Estafeta Terrestre: ${unverified}`, 'DHL Express: Sin cobertura en el CP.'])
  })

  it('dedupes identical messages (services joined) and caps the list at 5', () => {
    const rejections = [
      { service: 'Estafeta', message: unverified },
      { service: 'DHL', message: unverified },
      ...['A', 'B', 'C', 'D', 'E', 'F'].map((s) => ({ service: s, message: `Mensaje ${s}` })),
    ]
    const lines = noRatesRejections({ provider: 'ENVIOS_PERROS', reason: 'NO_RATES', details: { rejections } })
    expect(lines).toHaveLength(5)
    expect(lines[0]).toBe(`Estafeta, DHL: ${unverified}`)
    expect(lines.filter((l) => l.includes(unverified))).toHaveLength(1)
    expect(lines[4]).toBe('D: Mensaje D')
  })

  it('tolerates a missing or malformed details payload', () => {
    expect(noRatesRejections({ provider: 'ENVIOS_PERROS', reason: 'NO_RATES' })).toEqual([])
    expect(
      noRatesRejections({
        provider: 'ENVIOS_PERROS',
        reason: 'NO_RATES',
        details: { rejections: [{ service: '', message: 'Solo mensaje' }, { service: 'X', message: '' }] } as never,
      }),
    ).toEqual(['Solo mensaje'])
    expect(noRatesRejections({ provider: 'SKYDROPX', reason: 'PROVIDER_ERROR' })).toEqual([])
  })

  it('has a Spanish fallback sentence and never shows the raw code', () => {
    const text = unavailableProviderText({ provider: 'ENVIOS_PERROS', reason: 'NO_RATES' })
    expect(text).not.toContain('NO_RATES')
    expect(text).toBe('No ofreció tarifas para este envío.')
  })
})

// Slice 3 (handoff 36 §1, §8): the order charge errors, checked in this order by the backend.
describe('orderChargeErrorMessage (POST /sales/drafts/:id/charge on an order)', () => {
  const read = (status: number, code: string, details?: Record<string, unknown>) =>
    readOrderError(axiosError(status, { statusCode: status, error: code, code, message: 'x', ...(details ? { details } : {}) }))

  it('maps every order charge code to Spanish, never the raw code', () => {
    const cases: Array<[number, string, Record<string, unknown> | undefined, string]> = [
      [422, 'DELIVERY_FLAG_CONFLICT', undefined, 'Un pedido no se marca como «Entrega a domicilio»: quita esa opción y cobra de nuevo.'],
      [422, 'CUSTOMER_REQUIRED_FOR_ORDER', undefined, 'El pedido necesita un cliente. Asigna uno y cobra de nuevo.'],
      [422, 'SHIPPING_SELECTION_REQUIRED', undefined, 'Falta elegir la tarifa de envío. Volvimos a cotizar: revisa la tarifa y cobra de nuevo.'],
      [409, 'SHIPPING_QUOTE_EXPIRED', { expiredAt: '2026-12-01T19:30:00.000Z' }, 'La cotización venció. Volvimos a cotizar: revisa la tarifa y cobra de nuevo.'],
      [422, 'TOTAL_OUT_OF_RANGE', undefined, 'El total del pedido (productos + envío) pasa del máximo permitido. Revisa las cantidades o el cobro de envío.'],
    ]
    for (const [status, code, details, text] of cases) {
      expect(orderChargeErrorMessage(read(status, code, details))).toBe(text)
    }
  })

  it('SHIPPING_QUOTE_STALE says what changed and asks to choose the rate again', () => {
    expect(orderChargeErrorMessage(read(409, 'SHIPPING_QUOTE_STALE', { changed: ['LINES', 'DESTINATION'] }))).toBe(
      'La cotización ya no coincide con el pedido (cambiaron los productos y la dirección). Volvimos a cotizar: elige la tarifa de nuevo.',
    )
    expect(orderChargeErrorMessage(read(409, 'SHIPPING_QUOTE_STALE', { changed: ['PACKAGE'] }))).toBe(
      'La cotización ya no coincide con el pedido (cambió el paquete). Volvimos a cotizar: elige la tarifa de nuevo.',
    )
    expect(orderChargeErrorMessage(read(409, 'SHIPPING_QUOTE_STALE'))).toBe(
      'La cotización ya no coincide con el pedido. Volvimos a cotizar: elige la tarifa de nuevo.',
    )
  })

  it('is null for a counter/payment code and for the removed ORDER_CHARGE_NOT_AVAILABLE', () => {
    expect(orderChargeErrorMessage(read(422, 'PAYMENT_AMOUNT_INVALID'))).toBeNull()
    expect(orderChargeErrorMessage(read(422, 'ORDER_CHARGE_NOT_AVAILABLE', { deliveryMethod: 'CARRIER' }))).toBeNull()
  })

  it('re-quotes after a missing, expired or stale selection only', () => {
    expect([...ORDER_CHARGE_REQUOTE_CODES].sort()).toEqual(['SHIPPING_QUOTE_EXPIRED', 'SHIPPING_QUOTE_STALE', 'SHIPPING_SELECTION_REQUIRED'])
  })
})

describe('NO_RATES with the slice-3 backend shape (contract §2: details.rejections [{service, message}])', () => {
  it('renders the unavailable provider exactly as the backend sends it', () => {
    const entry = {
      provider: 'ENVIOS_PERROS',
      reason: 'NO_RATES',
      details: {
        rejections: [
          { service: 'Estafeta Terrestre', message: 'Tu cuenta no está verificada.' },
          { service: 'Estafeta Express', message: 'peso declarado excede' },
        ],
      },
    }
    expect(unavailableProviderTitle(entry)).toBe('Envíos Perros no devolvió tarifas')
    expect(noRatesRejections(entry)).toEqual(['Estafeta Terrestre: Tu cuenta no está verificada.', 'Estafeta Express: peso declarado excede'])
  })
})

// T8 (EP audit, handoff 35 §3): PROVIDER_ERROR entries may carry `details: { status, message }`.
describe('unavailableProviderMessage', () => {
  it('returns the provider text verbatim (trimmed, at most 300) when present', () => {
    expect(
      unavailableProviderMessage({ provider: 'ENVIOS_PERROS', reason: 'PROVIDER_ERROR', details: { status: 422, message: ' El campo peso del paquete debe ser de al menos 1. ' } }),
    ).toBe('El campo peso del paquete debe ser de al menos 1.')
    expect(unavailableProviderMessage({ provider: 'ENVIOS_PERROS', reason: 'PROVIDER_ERROR', details: { status: 500, message: 'y'.repeat(320) } })).toHaveLength(300)
  })

  it('null without a message, and never for NO_RATES (its rejections are listed instead)', () => {
    expect(unavailableProviderMessage({ provider: 'SKYDROPX', reason: 'PROVIDER_ERROR' })).toBeNull()
    expect(unavailableProviderMessage({ provider: 'SKYDROPX', reason: 'PROVIDER_ERROR', details: { status: 502, message: null } })).toBeNull()
    expect(unavailableProviderMessage({ provider: 'ENVIOS_PERROS', reason: 'NO_RATES', details: { rejections: [], message: 'x' } as never })).toBeNull()
  })
})
