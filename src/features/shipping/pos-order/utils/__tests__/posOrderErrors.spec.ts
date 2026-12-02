import { describe, expect, it } from 'vitest'
import { orderErrorMessage, readOrderError, unavailableProviderText } from '../posOrderErrors'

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
