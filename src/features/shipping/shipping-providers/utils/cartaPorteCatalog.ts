/**
 * Carta Porte catalogs (handoff 37 §10; ODD pos-orders-shipping T9, S9): how a failed read is
 * classified, what the free-text fallback says, and the static lists the POS can rely on.
 * The cashier never has to know a SAT code: the pickers show `description` / `name` and send `code`.
 */
import type { CartaPorteProductCode, CartaPorteUnitCode } from '../interfaces/shipping-providers.types'

export type CartaPorteKind = 'product' | 'packaging' | 'unit'

/** `unavailable` = 503 CARTA_PORTE_CATALOG_UNAVAILABLE (with its reason); `error` = anything else. */
export interface CartaPorteCatalogFailure {
  kind: 'unavailable' | 'error'
  reason: string | null
}

/** Searches start at 2 characters: a shorter `q` would be 400 QUERY_TOO_SHORT, so it is never sent. */
export const CARTA_PORTE_MIN_QUERY = 2

export function isProductCodeQuery(q: string): boolean {
  return q.trim().length >= CARTA_PORTE_MIN_QUERY
}

/** An exact 8-digit lookup names a stored code (`?q=10121800`). */
export const SAT_PRODUCT_CODE = /^\d{8}$/

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

export function cartaPorteCatalogFailure(error: unknown): CartaPorteCatalogFailure {
  const response = asRecord(asRecord(error)?.response)
  const data = asRecord(response?.data)
  const code = data?.code ?? data?.error
  if (response?.status === 503 || code === 'CARTA_PORTE_CATALOG_UNAVAILABLE') {
    const reason = asRecord(data?.details)?.reason
    return { kind: 'unavailable', reason: typeof reason === 'string' ? reason : null }
  }
  return { kind: 'error', reason: null }
}

const TYPE_HINT: Record<CartaPorteKind, string> = {
  product: 'Escribe la clave de 8 dígitos.',
  packaging: 'Escribe la clave de empaque (por ejemplo 4G).',
  unit: 'Escribe la clave de unidad (por ejemplo H87).',
}

const UNAVAILABLE_REASON: Record<string, string> = {
  PROVIDER_NOT_CONNECTED: 'Catálogo de claves no disponible: Skydropx no está conectado.',
  PRODUCTION_BLOCKED_IN_NON_PRODUCTION: 'Catálogo de claves no disponible en este ambiente de pruebas.',
  PROVIDER_TIMEOUT: 'El catálogo de Skydropx no respondió.',
  PROVIDER_AUTH_FAILED: 'Skydropx rechazó las credenciales del servidor: catálogo de claves no disponible.',
}

/** The one-line notice under the free-text fallback: why there is no list, and what to type. */
export function cartaPorteNotice(kind: CartaPorteKind, failure: CartaPorteCatalogFailure): string {
  const why =
    failure.kind === 'unavailable'
      ? (failure.reason && UNAVAILABLE_REASON[failure.reason]) || 'El catálogo de claves de Skydropx no está disponible por ahora.'
      : 'No se pudo cargar el catálogo de claves.'
  return `${why} ${TYPE_HINT[kind]}`
}

/** Handoff 37 §10: the SAT unit codes (the endpoint answers this same static list). */
export const CARTA_PORTE_UNIT_CODES: readonly CartaPorteUnitCode[] = [
  { code: 'H87', name: 'Pieza' },
  { code: 'XBX', name: 'Caja' },
  { code: 'XPK', name: 'Paquete' },
  { code: 'XBG', name: 'Bolsa' },
  { code: 'XSA', name: 'Saco' },
  { code: 'XUN', name: 'Unidad' },
  { code: 'SET', name: 'Conjunto' },
  { code: 'KT', name: 'Kit' },
  { code: 'PR', name: 'Par' },
  { code: 'KGM', name: 'Kilogramo' },
  { code: 'GRM', name: 'Gramo' },
  { code: 'LTR', name: 'Litro' },
]

/**
 * Handoff 37 §10 / L34: suggested product codes for a pet store, verified by the backend in
 * sandbox. Offered before any search; the owner confirms by picking one.
 */
export const CARTA_PORTE_PRODUCT_PRESETS: readonly CartaPorteProductCode[] = [
  { code: '10121800', description: 'Alimento para perros y gatos' },
  { code: '10121801', description: 'Comida seca para perros' },
]

/** «10121800 · Alimento para perros y gatos». */
export function cartaPorteItemLabel(code: string, text: string | null | undefined): string {
  return text?.trim() ? `${code} · ${text.trim()}` : code
}
