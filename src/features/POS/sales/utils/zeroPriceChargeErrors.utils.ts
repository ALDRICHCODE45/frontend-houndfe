/**
 * Handoff 67 (zero-price-lines T2, S3/S6): the charge errors of a line without price.
 *
 * Charge check order (backend): 409 PRICE_OUT_OF_DATE → 422 UNPRICED_LINE_APPROVAL_NOT_APPLICABLE →
 * 422 LINE_PRICE_MISSING → approval PIN errors → 422 ZERO_TOTAL_APPROVAL_REQUIRED. Reloading the
 * draft never fixes LINE_PRICE_MISSING, so it is never mapped to a reload (S6: no loop).
 *
 * Security (risk item 2): `scrubUnpricedLineApprovals` blanks every PIN of a sent charge body and
 * drops the serialized request an axios error keeps in `config.data`.
 */
import type { SaleItem, UnpricedLineApprovalEntry } from '../interfaces/sale.types'
import { saleLineLabel } from './zeroPrice.utils'

export interface LinePriceMissingItem {
  itemId: string
  productName: string
  variantName: string | null
}

export type UnpricedApprovalCause = 'LINE_HAS_PRICE' | 'ITEM_NOT_FOUND'

export interface UnpricedApprovalNotApplicableItem {
  itemId: string
  cause: UnpricedApprovalCause
}

type Envelope = Record<string, unknown>

function envelopeOf(error: unknown, code: string): Envelope | null {
  const data = (error as { response?: { data?: unknown } } | null)?.response?.data
  if (!data || typeof data !== 'object') return null
  return (data as Envelope).error === code ? (data as Envelope) : null
}

const asRows = (value: unknown): Envelope[] =>
  Array.isArray(value) ? value.filter((row): row is Envelope => !!row && typeof row === 'object') : []

/** `items` of a `422 LINE_PRICE_MISSING`, in draft order; null for any other error. */
export function readLinePriceMissing(error: unknown): LinePriceMissingItem[] | null {
  const data = envelopeOf(error, 'LINE_PRICE_MISSING')
  if (!data) return null
  return asRows(data.items).flatMap((row) =>
    typeof row.itemId === 'string' && typeof row.productName === 'string'
      ? [{ itemId: row.itemId, productName: row.productName, variantName: typeof row.variantName === 'string' ? row.variantName : null }]
      : [],
  )
}

/** Every invalid entry of a `422 UNPRICED_LINE_APPROVAL_NOT_APPLICABLE`; null for any other error. */
export function readUnpricedApprovalNotApplicable(error: unknown): UnpricedApprovalNotApplicableItem[] | null {
  const data = envelopeOf(error, 'UNPRICED_LINE_APPROVAL_NOT_APPLICABLE')
  if (!data) return null
  return asRows(data.items).flatMap((row) =>
    typeof row.itemId === 'string' && (row.cause === 'LINE_HAS_PRICE' || row.cause === 'ITEM_NOT_FOUND')
      ? [{ itemId: row.itemId, cause: row.cause as UnpricedApprovalCause }]
      : [],
  )
}

/** «A», «B» y «C». */
function quotedList(names: string[]): string {
  const quoted = names.map((name) => `«${name}»`)
  if (quoted.length <= 1) return quoted.join('')
  return `${quoted.slice(0, -1).join(', ')} y ${quoted[quoted.length - 1]}`
}

const WAY_OUT = 'Pide autorización o cambia su precio.'

/** S6: names the product(s) and the way out; never «Los precios cambiaron». */
export function linePriceMissingMessage(items: readonly LinePriceMissingItem[]): string {
  if (items.length === 0) return `Hay productos sin precio. ${WAY_OUT}`
  const names = quotedList(items.map(saleLineLabel))
  return items.length === 1 ? `${names} no tiene precio. ${WAY_OUT}` : `${names} no tienen precio. ${WAY_OUT}`
}

export function unpricedNotApplicableMessage(
  entries: readonly UnpricedApprovalNotApplicableItem[],
  items: readonly SaleItem[],
): string {
  const parts = entries.map((entry) => {
    const item = items.find((candidate) => candidate.id === entry.itemId)
    if (entry.cause === 'LINE_HAS_PRICE' && item) return `«${saleLineLabel(item)}» ya tiene precio; quitamos su autorización.`
    if (entry.cause === 'LINE_HAS_PRICE') return 'Un producto autorizado ya tiene precio; quitamos su autorización.'
    return 'Un producto autorizado ya no está en la venta; quitamos su autorización.'
  })
  return [...parts, 'Revisa la venta y cobra de nuevo.'].join(' ')
}

/**
 * Handoff 67 gives approval errors no owner (no approverUserId / itemId). When a $0.00-total charge
 * also carries line approvals from other credentials, the failing PIN cannot be named: neutral copy.
 */
export function ambiguousApprovalMessage(code: string): string {
  switch (code) {
    case 'APPROVAL_PIN_LOCKED':
      return 'El PIN de una de las personas que autorizaron está bloqueado por intentos fallidos. Intenta más tarde o pide la autorización a otra persona.'
    case 'APPROVAL_PIN_NOT_SET':
      return 'Una de las personas que autorizaron todavía no tiene PIN. Revisa quién autorizó e intenta de nuevo.'
    case 'APPROVAL_NOT_ALLOWED':
      return 'Una de las personas que autorizaron no puede autorizar precios en esta sucursal. Revisa quién autorizó e intenta de nuevo.'
    default:
      return 'Uno de los PIN no es correcto. Revísalo e intenta de nuevo.'
  }
}

/** The dialog action that drops the held line approvals when the failing PIN cannot be named. */
export const ASK_LINE_APPROVALS_AGAIN = 'Pedir de nuevo las autorizaciones de los productos sin precio'

/** Same approver + PIN on the total and the lines: the PIN error proves the held line PIN wrong. */
export function sharedPinDroppedMessage(baseMessage: string): string {
  return `${baseMessage} Quitamos la autorización de los productos sin precio porque usaba el mismo PIN; pídela de nuevo y vuelve a cobrar.`
}

/** Blank every line PIN of a sent charge body and drop the serialized request of an axios error. */
export function scrubUnpricedLineApprovals(
  body: { unpricedLineApprovals?: UnpricedLineApprovalEntry[] } | null | undefined,
  error?: unknown,
): void {
  for (const entry of body?.unpricedLineApprovals ?? []) entry.approval.pin = ''
  if (error && typeof error === 'object') {
    const config = (error as { config?: { data?: unknown } }).config
    if (config && 'data' in config) config.data = undefined
  }
}
