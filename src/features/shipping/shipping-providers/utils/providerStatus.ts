/**
 * Spanish copy for the «Proveedores» tab and the colonia lookup (ODD
 * pos-orders-shipping S5, S10; backend handoff 34 §1–§2). Raw codes never
 * reach the screen.
 */
import { readApiErrorEnvelope } from '@/core/shared/utils/api-error-envelope'
import type { ColoniaPickerStatus } from '@/core/shared/components/ColoniaPicker.vue'
import type {
  ShippingProviderCapabilities,
  ShippingProviderEnvironment,
} from '../interfaces/shipping-providers.types'

const PROVIDER_NAMES: Record<string, string> = {
  SKYDROPX: 'Skydropx',
  ENVIOS_PERROS: 'Envíos Perros',
}

export function providerName(code: string): string {
  return PROVIDER_NAMES[code] ?? code
}

const ENVIRONMENT_LABELS: Record<ShippingProviderEnvironment, string> = {
  staging: 'Pruebas (staging)',
  production: 'Producción',
  custom: 'Personalizado',
}

export function environmentLabel(environment: ShippingProviderEnvironment | null): string {
  return environment ? ENVIRONMENT_LABELS[environment] ?? '—' : '—'
}

export interface ProviderWarningCopy {
  code: string
  title: string
  detail: string
}

const WARNINGS: Record<string, Omit<ProviderWarningCopy, 'code'>> = {
  ORIGIN_CONTACT_EMAIL_MISSING: {
    title: 'Falta el correo de contacto del origen',
    detail: 'Sin él no se pueden comprar guías para clientes sin correo.',
  },
  PRODUCTION_PROVIDER_IN_NON_PRODUCTION: {
    title: 'Proveedor en producción bloqueado en ambiente de pruebas',
    detail: 'Este servidor no es de producción: no se consulta su saldo ni se cotiza con esa cuenta.',
  },
}

export function providerWarning(code: string): ProviderWarningCopy {
  return {
    code,
    ...(WARNINGS[code] ?? {
      title: 'Revisa la configuración de envíos',
      detail: 'El servidor reportó un aviso sobre los proveedores.',
    }),
  }
}

const BALANCE_ERRORS: Record<string, string> = {
  PROVIDER_TIMEOUT: 'El proveedor no respondió a tiempo.',
  PROVIDER_AUTH_FAILED: 'Las credenciales fueron rechazadas.',
  PROVIDER_ERROR: 'El proveedor respondió con un error.',
  PRODUCTION_BLOCKED_IN_NON_PRODUCTION: 'No se consulta: cuenta de producción en ambiente de pruebas.',
}

export function balanceErrorText(code: string): string {
  return BALANCE_ERRORS[code] ?? 'No se pudo consultar el saldo.'
}

const CAPABILITIES: ReadonlyArray<[keyof ShippingProviderCapabilities, string]> = [
  ['quote', 'Cotizar'],
  ['label', 'Guías'],
  ['track', 'Rastreo'],
  ['cancel', 'Cancelar'],
  ['pickup', 'Recolección'],
  ['insurance', 'Seguro'],
  ['webhooks', 'Webhooks'],
]

export function capabilityLabels(capabilities: ShippingProviderCapabilities | null | undefined): string[] {
  if (!capabilities) return []
  return CAPABILITIES.filter(([key]) => capabilities[key]).map(([, label]) => label)
}

/** A failed GET /shipping/locations as a picker status: 503 → unavailable, 400 → invalid, else error. */
export function locationsErrorStatus(err: unknown): Extract<ColoniaPickerStatus, 'unavailable' | 'invalid' | 'error'> {
  const envelope = readApiErrorEnvelope(err)
  if (envelope.status === 503 || envelope.code === 'LOCATIONS_UNAVAILABLE') return 'unavailable'
  if (envelope.status === 400 || envelope.code === 'ZIP_CODE_INVALID') return 'invalid'
  return 'error'
}
