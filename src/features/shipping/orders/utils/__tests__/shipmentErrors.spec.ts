// T5 (S4, S10): reading and wording the label errors (handoff 37 §7). Raw codes never reach the screen.
import { AxiosError, AxiosHeaders } from 'axios'
import { describe, expect, it } from 'vitest'
import {
  labelErrorMessage,
  purchaseErrorMessage,
  purchaseRetryOffer,
  readShipmentError,
  reconcileErrorMessage,
  reselectErrorMessage,
  trackingRefreshErrorMessage,
} from '../shipmentErrors'

function httpError(status: number | null, data?: unknown): AxiosError {
  const error = new AxiosError('fail', status === null ? 'ERR_NETWORK' : 'ERR_BAD_RESPONSE')
  if (status !== null) error.response = { status, data, statusText: '', headers: {}, config: { headers: new AxiosHeaders() } }
  return error
}

describe('readShipmentError', () => {
  it('no response is an uncertain NETWORK result', () => {
    expect(readShipmentError(httpError(null))).toEqual({ status: null, code: 'NETWORK', details: null, uncertain: true })
  })

  it('a 5xx without a definite provider code is uncertain for the key', () => {
    expect(readShipmentError(httpError(500, 'oops'))).toMatchObject({ code: 'SERVER_ERROR', uncertain: true })
    expect(readShipmentError(httpError(504, { statusCode: 504, code: 'GATEWAY_TIMEOUT' }))).toMatchObject({ code: 'GATEWAY_TIMEOUT', uncertain: true })
    expect(readShipmentError(httpError(503))).toMatchObject({ code: 'SERVER_ERROR', uncertain: true })
  })

  // L18: provider rejections are definite (nothing bought); doubtful outcomes always come as 202.
  it.each([
    [502, 'PROVIDER_ERROR'],
    [503, 'PROVIDER_NOT_CONNECTED'],
    [503, 'PROVIDER_AUTH_FAILED'],
    [422, 'PROVIDER_VALIDATION'],
    [422, 'PROVIDER_INSUFFICIENT_BALANCE'],
  ])('%i %s is definite (not uncertain)', (status, code) => {
    expect(readShipmentError(httpError(status, { statusCode: status, code, details: { provider: 'SKYDROPX' } }))).toMatchObject({ status, code, uncertain: false })
  })

  it('IDEMPOTENCY_KEY_IN_FLIGHT is uncertain; a definite 4xx is not', () => {
    expect(readShipmentError(httpError(409, { code: 'IDEMPOTENCY_KEY_IN_FLIGHT' })).uncertain).toBe(true)
    const changed = readShipmentError(httpError(409, { code: 'SHIPPING_COST_CHANGED', details: { quotedCostCents: 17680, currentCostCents: 19130 } }))
    expect(changed).toEqual({ status: 409, code: 'SHIPPING_COST_CHANGED', details: { quotedCostCents: 17680, currentCostCents: 19130 }, uncertain: false })
  })

  it('the permission guard (error only) reads as INSUFFICIENT_PERMISSIONS', () => {
    expect(readShipmentError(httpError(403, { statusCode: 403, error: 'INSUFFICIENT_PERMISSIONS', message: 'x' })).code).toBe('INSUFFICIENT_PERMISSIONS')
  })
})

describe('purchaseErrorMessage', () => {
  const cases: Array<[string, Record<string, unknown> | null, string]> = [
    ['PRODUCTION_PURCHASE_BLOCKED', { provider: 'SKYDROPX', environment: 'production' }, 'Este ambiente no puede comprar guías reales'],
    ['SHIPMENT_ALREADY_ACTIVE', { shipmentId: 's', status: 'PURCHASE_UNKNOWN' }, 'ya tiene una guía'],
    ['ORDER_BALANCE_DUE', { openDebtCents: 5680 }, '$56.80'],
    ['CARTA_PORTE_REQUIRED', { missing: ['satProductCode', 'packageType'] }, 'clave de producto SAT, tipo de empaque'],
    ['INSURANCE_DETAILS_REQUIRED', { missing: ['commodityId', 'beneficiary'] }, 'tipo de mercancía, beneficiario'],
    ['INSURANCE_RFC_REQUIRED', { beneficiary: 'recipient' }, 'RFC del cliente'],
    ['INSURANCE_RFC_REQUIRED', { beneficiary: 'sender' }, 'RFC de la tienda'],
    ['CONTACT_EMAIL_REQUIRED', { party: 'sender' }, 'Envíos → Origen'],
    ['PICKUP_REQUIRED_AT_PURCHASE', null, 'Económica con Recolección'],
    ['SHIPPING_ADDRESS_INCOMPLETE', { missing: ['street', 'neighborhood'] }, 'calle, colonia'],
    ['PROVIDER_INSUFFICIENT_BALANCE', { provider: 'ENVIOS_PERROS', message: 'Saldo insuficiente' }, 'saldo de Envíos Perros'],
    ['PROVIDER_VALIDATION', { provider: 'ENVIOS_PERROS', message: 'El nombre es muy largo', fields: {} }, 'El nombre es muy largo'],
    ['PROVIDER_ERROR', { provider: 'SKYDROPX' }, 'No se compró la guía'],
    ['PROVIDER_NOT_CONNECTED', { provider: 'SKYDROPX' }, 'Skydropx no está conectado'],
    ['PROVIDER_AUTH_FAILED', { provider: 'SKYDROPX' }, 'credenciales'],
    ['SHIPPING_OPTION_UNAVAILABLE', null, 'Cambiar tarifa'],
    ['SHIPPING_SELECTION_CHANGED', null, 'cambió mientras'],
    ['SHIPPING_SELECTION_REQUIRED', null, 'no tiene tarifa'],
    ['SHIPPING_ORIGIN_NOT_CONFIGURED', null, 'Envíos → Origen'],
    ['ORDER_NOT_CARRIER', null, 'paquetería'],
    ['SALE_NOT_CONFIRMED', null, 'cobrado'],
    ['SALE_NOT_FOUND', null, 'No encontramos'],
    ['LABEL_FORMAT_NOT_SUPPORTED', { provider: 'SKYDROPX', supported: ['letter'] }, 'Carta'],
    ['INSURANCE_NOT_AVAILABLE', { provider: 'SKYDROPX' }, 'seguro'],
    ['IDEMPOTENCY_KEY_IN_FLIGHT', null, 'procesando'],
    ['IDEMPOTENCY_KEY_CONFLICT', null, 'otros datos'],
    ['IDEMPOTENCY_KEY_REQUIRED', null, 'Intenta de nuevo'],
    ['INSUFFICIENT_PERMISSIONS', null, 'Tu rol no puede generar guías'],
    ['NETWORK', null, 'No supimos si se compró'],
    ['SERVER_ERROR', null, 'No supimos si se compró'],
  ]
  it.each(cases)('%s → Spanish', (code, details, expected) => {
    const message = purchaseErrorMessage(code, details)
    expect(message).toContain(expected)
    expect(message).not.toContain(code)
  })

  it('an unknown code reads as a generic Spanish failure', () => {
    expect(purchaseErrorMessage('SOMETHING_NEW', null)).toBe('No se pudo generar la guía. Intenta de nuevo.')
  })
})

describe('purchase retry rule (L18)', () => {
  it.each(['PROVIDER_ERROR', 'PROVIDER_VALIDATION', 'PROVIDER_INSUFFICIENT_BALANCE'])('%s offers «Reintentar» (a new attempt)', (code) => {
    expect(purchaseRetryOffer(code)).toBe('retry')
  })
  it.each(['PROVIDER_NOT_CONNECTED', 'PROVIDER_AUTH_FAILED', 'PRODUCTION_PURCHASE_BLOCKED'])('%s stops: no retry, no buy button', (code) => {
    expect(purchaseRetryOffer(code)).toBe('stop')
  })
  it.each(['CARTA_PORTE_REQUIRED', 'NETWORK', 'SHIPPING_COST_CHANGED'])('%s keeps the default buttons', (code) => {
    expect(purchaseRetryOffer(code)).toBeNull()
  })
  it('503 messages are Spanish and do not invite a retry', () => {
    for (const code of ['PROVIDER_NOT_CONNECTED', 'PROVIDER_AUTH_FAILED']) {
      expect(purchaseErrorMessage(code, { provider: 'ENVIOS_PERROS' })).toMatch(/Envíos Perros/)
      expect(purchaseErrorMessage(code, { provider: 'ENVIOS_PERROS' })).not.toContain('Reintentar')
    }
  })
})

describe('labelErrorMessage', () => {
  it('names the supported format of a Skydropx reprint', () => {
    expect(labelErrorMessage('LABEL_FORMAT_NOT_SUPPORTED', { provider: 'SKYDROPX', supported: ['thermal_4x6'] })).toContain('Térmica 4 × 6')
  })
  it.each([
    ['LABEL_NOT_AVAILABLE', 'todavía no está disponible'],
    ['POLICY_NOT_AVAILABLE', 'póliza'],
    ['PROVIDER_ERROR', 'Intenta de nuevo'],
    ['SHIPMENT_NOT_FOUND', 'No encontramos'],
    ['NETWORK', 'conexión'],
  ])('%s → Spanish', (code, expected) => {
    expect(labelErrorMessage(code, null)).toContain(expected)
  })
})

describe('reconcileErrorMessage', () => {
  it.each([
    ['SHIPMENT_NOT_UNKNOWN', 'ya no está'],
    ['RECONCILE_REASON_REQUIRED', '3 a 200'],
    ['TRACKING_NUMBER_REQUIRED', 'número de guía'],
    ['INSUFFICIENT_PERMISSIONS', 'gerente'],
  ])('%s → Spanish', (code, expected) => {
    expect(reconcileErrorMessage(code, null)).toContain(expected)
  })
})

describe('reselectErrorMessage', () => {
  it.each([
    ['DELIVERY_METHOD_LOCKED', 'solo paquetería'],
    ['INSURANCE_CHARGE_LOCKED', 'seguro'],
    ['SHIPMENT_ALREADY_ACTIVE', 'ya tiene una guía'],
    ['ADJUSTMENT_REASON_REQUIRED', '3 a 200'],
    ['INSUFFICIENT_PERMISSIONS', 'generar guías'],
    ['SHIPPING_OPTION_NOT_FOUND', 'Elige otra'],
  ])('%s → Spanish', (code, expected) => {
    expect(reselectErrorMessage({ status: 422, code, details: null })).toContain(expected)
  })
})

// T6 (S4): «Actualizar rastreo» errors (handoff 38 §2).
describe('trackingRefreshErrorMessage', () => {
  it('409 SHIPMENT_NOT_TRACKABLE explains why there is nothing to track', () => {
    expect(trackingRefreshErrorMessage('SHIPMENT_NOT_TRACKABLE', { status: 'DELIVERED' })).toBe(
      'Esta guía ya terminó su recorrido: no hay más rastreo que consultar. Actualizamos el pedido.',
    )
    expect(trackingRefreshErrorMessage('SHIPMENT_NOT_TRACKABLE', { status: 'PURCHASE_UNKNOWN' })).toBe(
      'Esta guía todavía no está comprada: no hay rastreo que consultar. Actualizamos el pedido.',
    )
    expect(trackingRefreshErrorMessage('SHIPMENT_NOT_TRACKABLE', null)).toBe('Esta guía no se puede rastrear ahora. Actualizamos el pedido.')
  })

  it('503 TRACKING_UNAVAILABLE names the reason, never the raw code', () => {
    const blocked = trackingRefreshErrorMessage('TRACKING_UNAVAILABLE', { provider: 'SKYDROPX', reason: 'PRODUCTION_BLOCKED_IN_NON_PRODUCTION' })
    expect(blocked).toBe('El rastreo de Skydropx no está disponible en este ambiente de pruebas: apunta a la cuenta real de la paquetería.')
    expect(trackingRefreshErrorMessage('TRACKING_UNAVAILABLE', { provider: 'ENVIOS_PERROS', reason: 'OTHER' })).toBe(
      'El rastreo de Envíos Perros no está disponible por ahora. Intenta más tarde.',
    )
    expect(blocked).not.toContain('PRODUCTION_BLOCKED')
  })

  it('provider, permission and network errors', () => {
    expect(trackingRefreshErrorMessage('PROVIDER_ERROR', { provider: 'ENVIOS_PERROS' })).toBe('Envíos Perros no respondió. Intenta de nuevo en un minuto.')
    expect(trackingRefreshErrorMessage('PROVIDER_NOT_CONNECTED', { provider: 'SKYDROPX' })).toBe('Skydropx no está conectado. Revisa Envíos → Proveedores.')
    expect(trackingRefreshErrorMessage('SHIPMENT_NOT_FOUND', null)).toBe('No encontramos esta guía. Actualizamos el pedido.')
    expect(trackingRefreshErrorMessage('INSUFFICIENT_PERMISSIONS', null)).toBe('Tu rol no puede consultar el rastreo.')
    expect(trackingRefreshErrorMessage('NETWORK', null)).toBe('No se pudo actualizar el rastreo. Revisa tu conexión e intenta de nuevo.')
    expect(trackingRefreshErrorMessage('WHATEVER', null)).toBe('No se pudo actualizar el rastreo. Intenta de nuevo.')
  })
})
