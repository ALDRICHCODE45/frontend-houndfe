import { describe, expect, it } from 'vitest'
import {
  balanceErrorText,
  capabilityLabels,
  environmentLabel,
  providerName,
  providerWarning,
  locationsErrorStatus,
} from '../providerStatus'

describe('providerStatus — Spanish copy for the Proveedores tab (S5)', () => {
  it('names the providers and falls back to the raw code for an unknown one', () => {
    expect(providerName('SKYDROPX')).toBe('Skydropx')
    expect(providerName('ENVIOS_PERROS')).toBe('Envíos Perros')
    expect(providerName('NUEVO')).toBe('NUEVO')
  })

  it('reads the environment', () => {
    expect(environmentLabel('staging')).toBe('Pruebas (staging)')
    expect(environmentLabel('production')).toBe('Producción')
    expect(environmentLabel('custom')).toBe('Personalizado')
    expect(environmentLabel(null)).toBe('—')
  })

  it('renders the warnings in Spanish, never the raw code', () => {
    expect(providerWarning('ORIGIN_CONTACT_EMAIL_MISSING')).toEqual({
      code: 'ORIGIN_CONTACT_EMAIL_MISSING',
      title: 'Falta el correo de contacto del origen',
      detail: 'Sin él no se pueden comprar guías para clientes sin correo.',
    })
    expect(providerWarning('PRODUCTION_PROVIDER_IN_NON_PRODUCTION').title)
      .toBe('Proveedor en producción bloqueado en ambiente de pruebas')
    const unknown = providerWarning('SOMETHING_NEW')
    expect(unknown.title).toBe('Revisa la configuración de envíos')
    expect(`${unknown.title} ${unknown.detail}`).not.toContain('SOMETHING_NEW')
  })

  it('renders the balance errors in Spanish', () => {
    expect(balanceErrorText('PROVIDER_AUTH_FAILED')).toBe('Las credenciales fueron rechazadas.')
    expect(balanceErrorText('PROVIDER_TIMEOUT')).toBe('El proveedor no respondió a tiempo.')
    expect(balanceErrorText('PROVIDER_ERROR')).toBe('El proveedor respondió con un error.')
    expect(balanceErrorText('PRODUCTION_BLOCKED_IN_NON_PRODUCTION')).toBe('No se consulta: cuenta de producción en ambiente de pruebas.')
    expect(balanceErrorText('WHATEVER')).toBe('No se pudo consultar el saldo.')
  })

  it('lists the enabled capabilities in a fixed order', () => {
    expect(capabilityLabels({ quote: true, label: true, track: false, cancel: true, pickup: false, insurance: true, webhooks: false }))
      .toEqual(['Cotizar', 'Guías', 'Cancelar', 'Seguro'])
  })

  it('classifies a /shipping/locations failure', () => {
    expect(locationsErrorStatus({ response: { status: 503, data: { code: 'LOCATIONS_UNAVAILABLE' } } })).toBe('unavailable')
    expect(locationsErrorStatus({ response: { status: 503, data: {} } })).toBe('unavailable')
    expect(locationsErrorStatus({ response: { status: 400, data: { code: 'ZIP_CODE_INVALID' } } })).toBe('invalid')
    expect(locationsErrorStatus({ response: { status: 403, data: {} } })).toBe('error')
    expect(locationsErrorStatus(new Error('network'))).toBe('error')
  })
})
