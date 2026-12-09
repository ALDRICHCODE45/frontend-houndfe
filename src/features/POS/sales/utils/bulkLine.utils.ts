/**
 * bulk-selling T2 (S2, S3, handoff 73 §9) — lines of bulk («granel») products in the POS and in
 * quotations.
 *
 * - Bodies: exactly one quantity field (§9.1): `quantityKg` (text, kg with up to 3 decimals),
 *   `amountCents`, or `presentationId` + `quantity` (packages).
 * - Readings: always the line's `quantityDisplay` + `displayUnit` («0.400 kg»); the gram integer is
 *   never divided here. A weight line's unit price is per kg / l, a presentation line's per package.
 * - Money: the line total comes from the server (`subtotalCents`). The only figure the client
 *   derives is the struck gross of a discounted weight line, rounded half up per kg like §2.
 */
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import type { BulkDisplayUnit } from '@/features/POS/products/interfaces/bulk.types'
import {
  PROMOTION_BULK_LINE_MESSAGE,
  kgTextToBaseUnits,
  quantityText,
  readApiError,
  scaledQuantityText,
} from '@/features/POS/products/utils/bulk'

/** What the cashier chose in the Peso / Monto / Presentación control. */
export type BulkQuantityChoice =
  | { mode: 'weight'; quantityKg: string }
  | { mode: 'amount'; amountCents: number }
  | { mode: 'presentation'; presentationId: string; packages: number }

/** §9.1: the quantity of a line — exactly one field. */
export type LineQuantityBody = { quantity: number } | { quantityKg: string } | { amountCents: number }

export type AddItemQuantityBody = { quantityKg: string } | { amountCents: number } | { presentationId: string; quantity: number }

/** §9.2: the snapshot of a presentation stored on its line. */
export interface SaleLinePresentation {
  id: string
  name: string
  baseQuantity: number
  baseQuantityDisplay: string
  displayUnit: BulkDisplayUnit | null
}

/** §9.2: the bulk fields every line (draft, detail, quotation) may carry. Absent on older payloads. */
export interface BulkLineFields {
  quantity: number
  unitPriceCents: number
  quantityScale?: number
  displayUnit?: BulkDisplayUnit | null
  quantityDisplay?: string
  requestedAmountCents?: number | null
  presentation?: SaleLinePresentation | null
  stockQuantity?: number
  stockQuantityDisplay?: string
  /** Handoff 73 §9.2 (backend adding): texts of the base-unit reserved / shortage quantities. */
  reservedQuantityDisplay?: string
  stockShortageQuantityDisplay?: string
}

/**
 * The scale and unit of a line's STOCK figures (base unit): a weight line uses its own; a presentation
 * line holds grams / ml of its product (packages × base), so scale 1000 with the presentation's unit.
 * Null for a normal line.
 */
export function lineStockUnit(
  line: Pick<BulkLineFields, 'quantityScale' | 'displayUnit' | 'presentation'>,
): { scale: number; unit: BulkDisplayUnit } | null {
  if (line.displayUnit && line.quantityScale && line.quantityScale > 1) return { scale: line.quantityScale, unit: line.displayUnit }
  if (line.presentation?.displayUnit) return { scale: 1000, unit: line.presentation.displayUnit }
  return null
}

/** A base-unit stock figure of a line: server text first, else the shared scale helper. */
export function lineStockFigure(
  line: Pick<BulkLineFields, 'quantityScale' | 'displayUnit' | 'presentation'>,
  value: number,
  display?: string | null,
): string | null {
  const unit = lineStockUnit(line)
  return unit ? quantityText({ value, display, scale: unit.scale, unit: unit.unit }) : null
}

export function addItemQuantityBody(choice: BulkQuantityChoice): AddItemQuantityBody {
  if (choice.mode === 'weight') return { quantityKg: choice.quantityKg }
  if (choice.mode === 'amount') return { amountCents: choice.amountCents }
  return { presentationId: choice.presentationId, quantity: choice.packages }
}

/** PATCH bodies take no presentationId: a package line changes its package count. */
export function changeQuantityBody(choice: BulkQuantityChoice): LineQuantityBody {
  if (choice.mode === 'weight') return { quantityKg: choice.quantityKg }
  if (choice.mode === 'amount') return { amountCents: choice.amountCents }
  return { quantity: choice.packages }
}

/** A line sold by weight (grams / ml, price per kg / l); a presentation line is not one. */
export function isWeightLine(line: Pick<BulkLineFields, 'quantity' | 'displayUnit' | 'presentation'>): boolean {
  return !!line.displayUnit && !line.presentation
}

/** «0.400 kg» for a weight line; the package or unit count otherwise. */
export function lineQuantityText(line: BulkLineFields): string {
  if (isWeightLine(line) && line.quantityDisplay) return `${line.quantityDisplay} ${line.displayUnit}`
  return line.quantityDisplay && !line.displayUnit ? line.quantityDisplay : String(line.quantity)
}

/**
 * «0.400 kg × $100.00 / kg» for a weight line, «2 × $40.00» otherwise. Audit B8: the screen uses one
 * price spacing, «$100.00 / kg», like every price label.
 */
export function lineFormula(line: BulkLineFields, unitPriceCents: number = line.unitPriceCents): string {
  if (isWeightLine(line)) return `${lineQuantityText(line)} × ${formatCentsMXN(unitPriceCents)} / ${line.displayUnit}`
  return `${lineQuantityText(line)} × ${formatCentsMXN(unitPriceCents)}`
}

/**
 * §9.7: the wording the backend PRINTS on tickets and A4 («0.400 kg × $100.00/kg», «2 × Bolsa 400 g
 * $40.00»). It mirrors the server PDF, so it keeps the PDF's spacing; the screen uses `lineFormula`.
 */
export function ticketLineText(line: BulkLineFields): string {
  if (line.presentation) return `${lineQuantityText(line)} × ${line.presentation.name} ${formatCentsMXN(line.unitPriceCents)}`
  if (isWeightLine(line)) return `${lineQuantityText(line)} × ${formatCentsMXN(line.unitPriceCents)}/${line.displayUnit}`
  return lineFormula(line)
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

/**
 * Audit M4: «3 productos · 5 unidades» added grams, packs and units together. Lines of unit products
 * count their units as before; a weight line counts «por peso» and a presentation line its «paquetes».
 * Only unit products: exactly the old wording.
 */
export function lineCountText(lines: readonly Pick<BulkLineFields, 'quantity' | 'displayUnit' | 'presentation'>[]): string {
  const products = plural(lines.length, 'producto', 'productos')
  let units = 0
  let weights = 0
  let packs = 0
  for (const line of lines) {
    if (line.presentation) packs += line.quantity
    else if (isWeightLine(line)) weights += 1
    else units += line.quantity
  }
  if (!weights && !packs) return `${products} · ${plural(units, 'unidad', 'unidades')}`
  const parts = [
    units ? plural(units, 'unidad', 'unidades') : null,
    weights ? `${weights} por peso` : null,
    packs ? plural(packs, 'paquete', 'paquetes') : null,
  ].filter(Boolean)
  return [products, ...parts].join(' · ')
}

/**
 * Audit M5: what the Peso / Monto / Paquete choice comes to, before confirming. A PREVIEW only, with
 * the server's own rules (§2: grams = floor(cents × 1000 ÷ price per kg); line = price × grams ÷ 1000
 * rounded half up); the server stays authoritative. Null without a price.
 */
export function bulkChoicePreview(
  choice: BulkQuantityChoice,
  pricePerUnitCents: number | null,
  unit: BulkDisplayUnit,
  packPriceCents: number | null = null,
): string | null {
  if (choice.mode === 'presentation') {
    if (packPriceCents == null) return null
    return `${choice.packages} × ${formatCentsMXN(packPriceCents)} = ${formatCentsMXN(packPriceCents * choice.packages)}`
  }
  if (!pricePerUnitCents || pricePerUnitCents <= 0) return null
  if (choice.mode === 'amount') {
    const grams = Math.floor((choice.amountCents * 1000) / pricePerUnitCents)
    if (grams < 1) return `${formatCentsMXN(choice.amountCents)} no alcanza ni 1 ${unit === 'l' ? 'ml' : 'g'}`
    const cost = Math.round((pricePerUnitCents * grams) / 1000)
    return `${formatCentsMXN(choice.amountCents)} → ${scaledQuantityText(grams, 1000, unit)} · ${formatCentsMXN(cost)}`
  }
  const grams = kgTextToBaseUnits(choice.quantityKg)
  if (grams === null || grams < 1) return null
  return `${scaledQuantityText(grams, 1000, unit)} · ${formatCentsMXN(Math.round((pricePerUnitCents * grams) / 1000))}`
}

/**
 * Audit A3: «Available: 5000, Requested: 10750» (base units) for a bulk product reads «Solo hay
 * 5.000 kg disponibles; esta venta pediría 10.750 kg.» (the shared helper, until the server sends an
 * `availableDisplay`). A unit product keeps «Stock insuficiente. Disponible: 5».
 */
export function stockRefusalText(message: string, bulk: { scale: number; unit: BulkDisplayUnit } | null): string {
  const available = message.match(/Available:\s*(\d+)/)
  if (!available) return message
  if (!bulk) return `Stock insuficiente. Disponible: ${available[1]}`
  const kg = (value: string) => scaledQuantityText(Number(value), bulk.scale, bulk.unit)
  const requested = message.match(/Requested:\s*(\d+)/)
  const asked = requested ? `; esta venta pediría ${kg(requested[1]!)}` : ''
  return `Solo hay ${kg(available[1]!)} disponibles${asked}.`
}

/** «Pidió $20.00» on a line sold by amount; null otherwise. */
export function requestedAmountText(line: Pick<BulkLineFields, 'requestedAmountCents'>): string | null {
  return typeof line.requestedAmountCents === 'number' ? `Pidió ${formatCentsMXN(line.requestedAmountCents)}` : null
}

/** Pieces of a line for counters («3 productos»): a weight line counts as 1 (§9.5, §10.6). */
export function lineUnitCount(line: Pick<BulkLineFields, 'quantity' | 'displayUnit' | 'presentation'>): number {
  return isWeightLine(line) ? 1 : line.quantity
}

/** Gross amount at a given unit price: per kg rounded half up for a weight line, × quantity otherwise. */
export function lineGrossCents(unitPriceCents: number, line: BulkLineFields): number {
  if (isWeightLine(line)) {
    const scale = line.quantityScale && line.quantityScale > 1 ? line.quantityScale : 1000
    return Math.round((unitPriceCents * line.quantity) / scale)
  }
  return unitPriceCents * line.quantity
}

const LINE_MESSAGES: Record<string, string> = {
  PRODUCT_NOT_BULK: 'Este producto ya no se vende a granel. Agrégalo por unidades.',
  PROMOTION_BULK_NOT_SUPPORTED: PROMOTION_BULK_LINE_MESSAGE,
  PRESENTATION_ARCHIVED: 'Ese paquete está archivado. Elige otro.',
  PRESENTATION_NOT_FOUND: 'Ese paquete ya no existe. Elige otro.',
  PRESENTATION_QUANTITY_INVALID: 'Un paquete se vende por piezas enteras.',
  PRESENTATION_PRICE_LIST_NOT_SUPPORTED:
    'Un paquete sigue la lista de precios de la venta; no se le puede poner otra lista. Si necesitas otro precio, cámbialo por paquete.',
  QUANTITY_INVALID: 'La cantidad debe ser un número entero mayor que 0.',
  QUANTITY_REQUIRED: 'Escribe la cantidad.',
  QUANTITY_AMBIGUOUS: 'Elige solo una forma: peso, monto o paquete.',
}

/**
 * The bulk codes of §9.4 / §9.5 in clear Spanish, or null when the error is not one of them (the
 * caller keeps its existing mapping: stock, archived product, approvals, …).
 */
export function bulkLineErrorMessage(error: unknown, displayUnit: BulkDisplayUnit | null = 'kg'): string | null {
  const { code, body } = readApiError(error)
  if (!code) return null
  const unit = displayUnit ?? 'kg'
  if (code === 'BULK_AMOUNT_TOO_SMALL') {
    const price = typeof body.pricePerKgCents === 'number' ? ` al precio de ${formatCentsMXN(body.pricePerKgCents)} / ${unit}` : ''
    return `El monto no alcanza ni 1 ${unit === 'l' ? 'ml' : 'g'}${price}. Escribe un monto mayor.`
  }
  if (code === 'BULK_AMOUNT_UNPRICED') return `Este producto no tiene precio por ${unit}: véndelo por peso.`
  if (code === 'BULK_QUANTITY_INVALID') return 'Escribe un peso mayor que 0 con hasta 3 decimales.'
  return LINE_MESSAGES[code] ?? null
}
