/**
 * bulk-selling T1 (S2, S3, handoff 73): the pure rules of bulk («granel») products.
 *
 * - Gating: «Vender a granel» only for KILOGRAMO / LITRO non-service products (§3, §11).
 * - Readings: always `quantityDisplay` + `displayUnit`; the integer in grams is never divided here
 *   (the only division in the app is the kardex delta, §3.2, in the inventory feature).
 * - Errors: BULK_CONVERSION_BLOCKED → one text per blocker kind (§3.4); the presentation codes
 *   of §4.3 with BARCODE_IN_USE naming its owner.
 */
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { PERMISSION_DENIED_MESSAGE } from '@/core/shared/utils/error.utils'
import type {
  BarcodeOwner,
  BulkBlocker,
  BulkConversionDetail,
  BulkDisplayUnit,
} from '../interfaces/bulk.types'

/** §1, §12.7: only these units can be sold in bulk; GRAMO stays scale 1. */
export const BULK_UNITS = ['KILOGRAMO', 'LITRO'] as const

export function canOfferBulk(product: { unit?: string | null; type?: string | null }): boolean {
  return (BULK_UNITS as readonly string[]).includes(product.unit ?? '') && product.type !== 'SERVICE'
}

/** The display unit a product of this unit gets once it is bulk (`kg` / `l`), or null. */
export function bulkUnitOf(unit: string | null | undefined): BulkDisplayUnit | null {
  if (unit === 'KILOGRAMO') return 'kg'
  if (unit === 'LITRO') return 'l'
  return null
}

/**
 * Live bulk audit B6 / M11: how the product form names its unit next to cost, price and stock
 * («$ por kg», «Existencias · Kilogramos»). Units without a measure keep «por Unidad» / «Unidades».
 */
const UNIT_WORDS: Record<string, { per: string; plural: string }> = {
  KILOGRAMO: { per: 'por kg', plural: 'Kilogramos' },
  LITRO: { per: 'por l', plural: 'Litros' },
  GRAMO: { per: 'por g', plural: 'Gramos' },
  MILILITRO: { per: 'por ml', plural: 'Mililitros' },
}
export function productUnitWords(unit: string | null | undefined): { per: string; plural: string } {
  return UNIT_WORDS[unit ?? ''] ?? { per: 'por Unidad', plural: 'Unidades' }
}

// ── Readings ─────────────────────────────────────────────────────────────────

export interface QuantityReading {
  quantity: number
  quantityDisplay?: string | null
  displayUnit?: BulkDisplayUnit | null
}

/**
 * «12.400 kg» for a bulk quantity, «7» for a normal one. Without the display text (an older
 * response) the integer is shown as it came: it is never divided by 1000 on the client.
 */
export function formatBulkQuantity(reading: QuantityReading): string {
  const text = reading.quantityDisplay ?? String(reading.quantity)
  return reading.displayUnit && reading.quantityDisplay ? `${text} ${reading.displayUnit}` : text
}

/**
 * THE single exception to «never divide a bulk quantity on the client» (handoff 73 §1, §3.2, §11).
 *
 * Use it ONLY for a figure the server sends without its `*Display` text (kardex balances on an older
 * backend, reserved / shortage quantities, sums of variant stock, balances after an adjustment). The
 * figure is scaled by its OWN `quantityScale` (the movement's, the line's or the product's) and written
 * in the server's display format: 3 decimals, no thousands grouping («1234.500 kg»). Scale 1 (or no
 * scale) returns the integer untouched. Everything else reads the server text through `quantityText`.
 */
export function scaledQuantityText(
  value: number,
  scale: number | null | undefined,
  unit: BulkDisplayUnit | null | undefined,
): string {
  if (!scale || scale <= 1) return String(value)
  const text = (value / scale).toFixed(3)
  return unit ? `${text} ${unit}` : text
}

/** A quantity reading: the server display text when present, else the shared scale helper. */
export function quantityText(reading: {
  value: number
  display?: string | null
  scale?: number | null
  unit?: BulkDisplayUnit | null
}): string {
  if (reading.display != null && reading.display !== '') {
    return reading.unit ? `${reading.display} ${reading.unit}` : reading.display
  }
  return scaledQuantityText(reading.value, reading.scale, reading.unit)
}

/**
 * Handoff 73 §9.5 / §9.5.1 (owner, 2026-12-09): «Lleva X paga Y» on a bulk product needs one of its
 * packs; weight and amount lines never count. The server answers `PROMOTION_BULK_NOT_SUPPORTED` in
 * the promotions form (POST / PATCH /promotions) when a bulk product goes without `presentationId`.
 */
export const PROMOTION_BULK_NOT_SUPPORTED_MESSAGE =
  'Un producto a granel entra en «Lleva X paga Y» solo por paquete: elige un paquete (por ejemplo, «Bolsa 400 g»). Lo vendido por peso o por monto no cuenta.'

/** The same code on a sale line: the promotion counts packs, never a weight or amount line. */
export const PROMOTION_BULK_LINE_MESSAGE =
  '«Lleva X paga Y» solo aplica a paquetes de un producto a granel, no a lo vendido por peso o por monto.'

/** «$80.00 / kg» for a bulk product (every price means «per 1 kg / l», §2); «$80.00» otherwise. */
export function formatPricePerUnit(cents: number, displayUnit: BulkDisplayUnit | null | undefined): string {
  const price = formatCentsMXN(cents)
  return displayUnit ? `${price} / ${displayUnit}` : price
}

// ── kg input ────────────────────────────────────────────────────────────────

export type KgInputResult = { ok: true; value: string } | { ok: false; error: string }

export const KG_INPUT_ERROR = 'Escribe una cantidad mayor que 0 con hasta 3 decimales.'

/**
 * A kg / l amount typed by a person: `0.4`, `0,4`, `.5`, `1.250`. Up to 3 decimals and above 0.
 * Returned as the decimal text the contract takes (`quantityKg`, `baseQuantityKg`), never as a
 * float, so nothing is rounded on the way.
 */
export function parseKgInput(input: string): KgInputResult {
  const text = input.trim().replace(',', '.')
  if (!/^\d*(\.\d{1,3})?$/.test(text) || text === '' || text === '.') return { ok: false, error: KG_INPUT_ERROR }
  const value = text.startsWith('.') ? `0${text}` : text
  if (!/[1-9]/.test(value)) return { ok: false, error: KG_INPUT_ERROR }
  return { ok: true, value }
}

/**
 * kg / l text («0,4», «12», «.5», «0») → whole base units (400, 12000, 500, 0), read digit by digit
 * so no float rounding can creep in. Null for anything that is not a kg amount with up to 3 decimals.
 */
export function kgTextToBaseUnits(input: string): number | null {
  const text = input.trim().replace(',', '.')
  const match = /^(\d*)(?:\.(\d{1,3}))?$/.exec(text)
  if (!match || text === '' || text === '.' || (match[1] === '' && match[2] === undefined)) return null
  const whole = Number(match[1] || '0')
  const fraction = Number((match[2] ?? '').padEnd(3, '0'))
  const units = whole * 1000 + fraction
  return Number.isSafeInteger(units) ? units : null
}

// ── Receiving and transfers (T3, §10) ─────────────────────────────────────────

/** The bulk reading of a product or a line: its base-unit scale (1000) and display unit. */
export interface BulkScale {
  scale: number
  unit: BulkDisplayUnit
}

/**
 * A product or a line in bulk: `soldInBulk: true` (product reads) or a scale above 1 (line snapshots). Null for every
 * other product, whose quantities stay whole units.
 */
export function bulkScaleOf(reading: {
  soldInBulk?: boolean | null
  quantityScale?: number | null
  displayUnit?: BulkDisplayUnit | null
  unit?: string | null
}): BulkScale | null {
  const scale = reading.quantityScale ?? null
  if (reading.soldInBulk !== true && !(scale !== null && scale > 1)) return null
  return { scale: scale !== null && scale > 1 ? scale : 1000, unit: reading.displayUnit ?? bulkUnitOf(reading.unit) ?? 'kg' }
}

export type BulkQuantityResult = { ok: true; base: number; text: string } | { ok: false; error: string }

/** 999999.999 kg at most (base units stay well under a 32-bit integer); a longer figure is a scanned barcode. */
const BULK_MAX_WHOLE_DIGITS = 6

/**
 * A kg / l amount typed on a receipt or a transfer line (§10: these routes take kg / l, up to 3 decimals). Returns the
 * base units (grams) for comparisons and the canonical kg text («1.250») that goes on the wire, read digit by digit so
 * nothing is rounded. Never negative; 0 only when `allowZero` (a transfer line that did not arrive).
 */
export function parseBulkQuantity(
  input: string,
  options: { allowZero?: boolean; unit?: BulkDisplayUnit | null } = {},
): BulkQuantityResult {
  const unit = options.unit ?? 'kg'
  const invalid = { ok: false as const, error: `Escribe la cantidad en ${unit}, mayor que 0 y con hasta 3 decimales (por ejemplo 1.250).` }
  const text = input.trim().replace(',', '.')
  const match = /^(\d*)(?:\.(\d+))?$/.exec(text)
  if (!match || text === '' || text === '.' || (match[1] === '' && match[2] === undefined)) return invalid
  if (match[1]!.replace(/^0+(?=\d)/, '').length > BULK_MAX_WHOLE_DIGITS) {
    return { ok: false, error: 'Esa cantidad es demasiado grande. Revisa que no se haya escaneado un código de barras en este campo.' }
  }
  if ((match[2] ?? '').length > 3) return invalid
  const base = kgTextToBaseUnits(text)
  if (base === null || (base === 0 && !options.allowZero)) return invalid
  return { ok: true, base, text: scaledQuantityText(base, 1000, null) }
}

// ── Conversion preview (§11) ────────────────────────────────────────────────

export interface ConversionPreviewInput {
  toBulk: boolean
  unit: string
  useStock: boolean
  /** The product's `quantityDisplay` (or its integer as text on an older response). */
  quantityDisplay: string
  displayUnit?: BulkDisplayUnit | null
  activePresentations?: number
}

export interface ConversionPreview {
  headline: string
  notes: string[]
  /** Audit M12: what blocks the primary, shown apart (issue checklist); empty when it can go. */
  issues: string[]
  /** False when the preview already knows the server will refuse (a fraction going back). */
  canConvert: boolean
}

export function conversionPreview(input: ConversionPreviewInput): ConversionPreview {
  const unit = input.displayUnit ?? bulkUnitOf(input.unit) ?? 'kg'
  if (input.toBulk) {
    // The integer of a unit product is a whole number: «12» is shown as «12.000» once in grams.
    const headline = input.useStock
      ? `${input.quantityDisplay} ${unit} pasan a ${input.quantityDisplay}.000 ${unit}; el precio queda por ${unit}.`
      : `El precio queda por ${unit} y se vende en fracciones (0.400 ${unit}).`
    return {
      headline,
      notes: [
        'El mínimo, los lotes, las variantes y los escalonados también se convierten.',
        `Los precios no cambian: ahora significan «por 1 ${unit}».`,
        'Las ventas en borrador, cotizaciones abiertas y pedidos pendientes con este producto impiden el cambio.',
      ],
      issues: [],
      canConvert: true,
    }
  }

  const display = input.quantityDisplay
  const whole = /^\d+\.000$/.test(display) ? display.slice(0, -4) : /^\d+$/.test(display) ? display : null
  // Audit B4: only the product's own unit; audit M12: the server may still find open documents.
  const notes = [
    'El mínimo, los lotes, las variantes y los escalonados también regresan a unidades.',
    `Solo se puede si todo es un número entero de ${unit}.`,
    'Puede haber documentos abiertos con este producto (ventas, cotizaciones, pedidos): se revisa al confirmar.',
  ]
  const issues: string[] = []
  const presentations = input.activePresentations ?? 0
  if (presentations > 0) {
    issues.push(
      presentations === 1
        ? 'Archiva el paquete activo antes de regresar a unidades.'
        : `Archiva los ${presentations} paquetes activos antes de regresar a unidades.`,
    )
  }
  const fraction = input.useStock && whole === null
  if (fraction) {
    issues.push(`${display} ${unit} no es un número entero de ${unit}: ajusta el inventario antes de regresar a unidades.`)
  }
  const headline = fraction
    ? `Para regresar a unidades, todo debe ser un número entero de ${unit}.`
    : input.useStock
      ? `${display} ${unit} pasan a ${whole} ${whole === '1' ? 'unidad' : 'unidades'}; el precio queda por unidad.`
      : 'El precio queda por unidad y se vende en piezas enteras.'
  return { headline, notes, issues, canConvert: issues.length === 0 }
}

// ── Errors ────────────────────────────────────────────────────────────────────

interface ApiErrorBody {
  code?: unknown
  error?: unknown
  message?: unknown
  blockers?: unknown
  details?: unknown
  owner?: unknown
  reason?: unknown
  currentVersion?: unknown
  amountCents?: unknown
  pricePerKgCents?: unknown
}

export function readApiError(error: unknown): { status: number | null; code: string | null; body: ApiErrorBody } {
  const response = (error as { response?: { status?: number; data?: unknown } } | null)?.response
  const body = (response?.data && typeof response.data === 'object' ? response.data : {}) as ApiErrorBody
  const code = typeof body.code === 'string' ? body.code : typeof body.error === 'string' ? body.error : null
  return { status: typeof response?.status === 'number' ? response.status : null, code, body }
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

const BLOCKER_TEXT: Record<string, (count: number) => { title: string; action: string }> = {
  DRAFT_SALES: (n) => ({
    title: `${plural(n, 'venta', 'ventas')} en borrador con este producto`,
    action: n === 1 ? 'Cóbrala o elimínala.' : 'Cóbralas o elimínalas.',
  }),
  OPEN_QUOTATIONS: (n) => ({
    title: `${plural(n, 'cotización abierta', 'cotizaciones abiertas')} con este producto`,
    action: n === 1 ? 'Conviértela en venta o cancélala.' : 'Conviértelas en venta o cancélalas.',
  }),
  ACTIVE_BACKORDERS: (n) => ({
    title: `${plural(n, 'pedido', 'pedidos')} por reposición en espera o ${n === 1 ? 'apartado' : 'apartados'}`,
    action: n === 1 ? 'Confírmalo o cancélalo.' : 'Confírmalos o cancélalos.',
  }),
  DEFERRED_SALE_HOLDS: (n) => ({
    title: `${plural(n, 'venta', 'ventas')} con producto apartado sin entregar`,
    action: n === 1 ? 'Entrégala o cancélala.' : 'Entrégalas o cancélalas.',
  }),
  SALE_STOCK_SHORTAGES: (n) => ({
    title: `${plural(n, 'venta', 'ventas')} con stock faltante sin resolver`,
    action: 'Resuelve el faltante.',
  }),
  TRANSFERS_IN_PROGRESS: (n) => ({
    title: `${plural(n, 'traspaso', 'traspasos')} sin cerrar con este producto`,
    action: 'Envíalos, recíbelos, cancélalos o resuelve el faltante.',
  }),
  PENDING_PURCHASE_ORDERS: (n) => ({
    title: `${plural(n, 'orden', 'órdenes')} de compra con pendiente de recibir`,
    action: 'Recibe o cierra las líneas pendientes.',
  }),
  ACTIVE_PRESENTATIONS: (n) => ({
    title: `${plural(n, 'paquete activo', 'paquetes activos')}`,
    action: n === 1 ? 'Archívala antes de regresar a unidades.' : 'Archívalas antes de regresar a unidades.',
  }),
}

export function bulkBlockerText(blocker: BulkBlocker): { title: string; action: string } {
  const text = BLOCKER_TEXT[blocker.kind]
  if (text) return text(blocker.count)
  return {
    title: `${plural(blocker.count, 'documento abierto', 'documentos abiertos')} con este producto`,
    action: 'Termínalo o cancélalo antes de cambiar la forma de venta.',
  }
}

const DETAIL_LABEL: Record<string, string> = {
  PRODUCT_UNTRACKED: 'Existencias sin lote',
  LOT: 'Un lote',
  VARIANT: 'Una variante',
  PRODUCT_MIN_QUANTITY: 'Mínimo del producto',
  VARIANT_MIN_QUANTITY: 'Mínimo de una variante',
  PRODUCT_ONLINE_CUSTOM_QUANTITY: 'Cantidad del catálogo en línea',
  VARIANT_ONLINE_CUSTOM_QUANTITY: 'Cantidad del catálogo en línea de una variante',
  TIER_MIN_QUANTITY: 'Un precio escalonado',
  VARIANT_TIER_MIN_QUANTITY: 'Un precio escalonado de una variante',
}

/** «Un lote: 6.600 kg» — from the server's display text, never from the gram integer. */
export function conversionDetailText(detail: BulkConversionDetail, displayUnit: BulkDisplayUnit | null = null): string {
  const label = DETAIL_LABEL[detail.kind] ?? 'Una cantidad'
  const amount = detail.quantityDisplay ?? String(detail.quantity)
  return `${label}: ${displayUnit ? `${amount} ${displayUnit}` : amount}`
}

export type BulkConversionError =
  | { type: 'blocked'; items: { kind: string; title: string; action: string }[] }
  | { type: 'not-whole'; items: string[] }
  | { type: 'out-of-range'; items: string[] }
  | { type: 'version-conflict'; message: string }
  | { type: 'message'; message: string }

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : []
}

export function readBulkConversionError(
  error: unknown,
  displayUnit: BulkDisplayUnit | null = null,
): BulkConversionError {
  const { status, code, body } = readApiError(error)
  switch (code) {
    case 'BULK_CONVERSION_BLOCKED':
      return {
        type: 'blocked',
        items: asArray<BulkBlocker>(body.blockers).map((blocker) => ({ kind: blocker.kind, ...bulkBlockerText(blocker) })),
      }
    case 'BULK_CONVERSION_NOT_WHOLE':
      return {
        type: 'not-whole',
        items: asArray<BulkConversionDetail>(body.details).map((d) => conversionDetailText(d, displayUnit)),
      }
    case 'BULK_CONVERSION_OUT_OF_RANGE':
      return {
        type: 'out-of-range',
        items: asArray<BulkConversionDetail>(body.details).map((d) => conversionDetailText(d, null)),
      }
    case 'BULK_VERSION_CONFLICT':
      return {
        type: 'version-conflict',
        message: 'El inventario de este producto cambió mientras lo veías. Revisa las existencias y vuelve a intentarlo.',
      }
    case 'BULK_UNIT_NOT_ALLOWED':
      return { type: 'message', message: 'Solo los productos en kilogramos o litros se pueden vender a granel.' }
    case 'BULK_NOT_ALLOWED_FOR_SERVICE':
      return { type: 'message', message: 'Un servicio no se puede vender a granel.' }
    case 'PRODUCT_NOT_FOUND':
      return { type: 'message', message: 'Este producto ya no existe en la sucursal.' }
  }
  if (status === 403) return { type: 'message', message: PERMISSION_DENIED_MESSAGE }
  return { type: 'message', message: 'No se pudo cambiar la forma de venta. Intenta de nuevo.' }
}

const PRESENTATION_MESSAGES: Record<string, string> = {
  PRODUCT_NOT_BULK: 'Solo un producto a granel puede tener paquetes.',
  PRODUCT_NOT_FOUND: 'Este producto ya no existe en la sucursal.',
  PRESENTATION_NOT_FOUND: 'Ese paquete ya no existe.',
  VARIANT_NOT_FOUND: 'Esa variante ya no existe.',
  PRESENTATION_VARIANT_REQUIRED: 'Elige la variante de la que se descuenta este paquete.',
  PRESENTATION_VARIANT_NOT_ALLOWED: 'Este producto no tiene variantes: el paquete es del producto.',
  PRESENTATION_QUANTITY_REQUIRED: 'Escribe la cantidad en kg, mayor que 0 y con hasta 3 decimales.',
  PRESENTATION_QUANTITY_AMBIGUOUS: 'Escribe la cantidad en kg, mayor que 0 y con hasta 3 decimales.',
  PRESENTATION_QUANTITY_INVALID: 'Escribe la cantidad en kg, mayor que 0 y con hasta 3 decimales.',
  SKU_IN_USE: 'Ese SKU ya lo tiene otro producto, variante o paquete.',
  BARCODE_INVALID: 'El código de barras no es válido. Revisa que se haya leído bien.',
}

function ownerName(owner: unknown): string | null {
  if (!owner || typeof owner !== 'object') return null
  const { name, variantName } = owner as Partial<BarcodeOwner>
  const parts = [name, variantName].filter((part): part is string => typeof part === 'string' && part.trim() !== '')
  return parts.length ? parts.map((p) => p.trim()).join(' ') : null
}

export function presentationErrorMessage(error: unknown): string {
  const { status, code, body } = readApiError(error)
  if (code === 'BARCODE_IN_USE') {
    const name = ownerName(body.owner)
    if (!name) return 'Ese código ya lo tiene otro producto.'
    const isPresentation = typeof (body.owner as Partial<BarcodeOwner>).presentationId === 'string'
    return isPresentation ? `Ese código ya es de un paquete de «${name}».` : `Ese código ya es de «${name}».`
  }
  if (code && PRESENTATION_MESSAGES[code]) return PRESENTATION_MESSAGES[code]
  if (status === 403) return PERMISSION_DENIED_MESSAGE
  if (status === 400) return 'Revisa los datos: nombre de 1 a 60 caracteres, cantidad con hasta 3 decimales y precio mayor que 0.'
  return 'No se pudo guardar el paquete. Intenta de nuevo.'
}
