/**
 * T4c (pos-sale-ux-redesign S6/S12) — where each peso of the discount comes from.
 *
 * Lenient, pure readers for the handoff 43 fields on a POS DRAFT
 * (houndfe-backend docs/frontend-handoff/43-pos-sale-pricing-transparency.md):
 *   sale: `appliedOrderPromotion`, `unattributedDiscountCents`
 *   item: `appliedPromotion`, `priceFallback`
 * The shared sale types do not declare them all yet, so everything here reads
 * `unknown` defensively: an older draft (fields absent) or junk never throws and
 * never yields an empty badge or row.
 *
 *   discountCents = Σ items[].appliedPromotion.discountCents
 *                 + appliedOrderPromotion.discountAmountCents
 *                 + unattributedDiscountCents
 */
import { lineGrossCents, type BulkLineFields } from '../../utils/bulkLine.utils'
import { formatCentsMXN } from '../../utils/currency.utils'
import type { PromotionMethod } from '../../interfaces/sale.types'

export const UNTITLED_PROMOTION = 'Promoción sin nombre'
export const MANUAL_DISCOUNT = 'Descuento manual'
export const OTHER_DISCOUNTS = 'Otros descuentos'

type Dict = Record<string, unknown>

function asDict(value: unknown): Dict | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Dict) : null
}

function asCents(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 0
}

function asText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * T4g (handoff 43 §method): AUTOMATIC | MANUAL | null; `undefined` when the draft predates the
 * field or sends something else, so callers keep the old rule.
 */
function asMethod(record: Dict): PromotionMethod | undefined {
  if (!('method' in record)) return undefined
  const value = record.method
  if (value === null || value === 'AUTOMATIC' || value === 'MANUAL') return value
  return undefined
}

function money(cents: number): string {
  return formatCentsMXN(cents)
}

// ── Line discount ─────────────────────────────────────────────────────────────

/** promotion = a per-unit promotion; reward = «compra X lleva Y»; manual = the cashier's discount. */
export type LineDiscountKind = 'promotion' | 'reward' | 'manual'

export interface LineDiscount {
  kind: LineDiscountKind
  /** Promotion title, cashier label, or a fallback; never empty. */
  title: string
  /** Whole-line saving in cents (> 0). */
  cents: number
  promotionId: string | null
  /** «Recompensa de «3 × 2 en latas»: −$46.00» — tooltip and accessible wording. */
  description: string
  /** How the promotion got onto the draft; `undefined` on drafts from before the field. */
  method: PromotionMethod | undefined
}

/**
 * `undefined` = the draft predates the field (render the old chips);
 * `null` = the line has no discount; otherwise the line's discount.
 */
export function readLineDiscount(item: unknown): LineDiscount | null | undefined {
  const line = asDict(item)
  if (!line || !('appliedPromotion' in line)) return undefined
  const applied = asDict(line.appliedPromotion)
  if (!applied) return null
  const cents = asCents(applied.discountCents)
  if (cents <= 0) return null

  const promotionId = asText(applied.promotionId) || null
  const label = asText(applied.title)
  const method = asMethod(applied)
  const amount = `−${money(cents)}`

  if (promotionId === null) {
    const title = label || MANUAL_DISCOUNT
    return {
      kind: 'manual',
      title,
      cents,
      promotionId,
      description: label ? `${MANUAL_DISCOUNT} «${label}»: ${amount}` : `${MANUAL_DISCOUNT}: ${amount}`,
      method,
    }
  }

  const title = label || UNTITLED_PROMOTION
  const isReward = line.rewardKind != null && line.rewardKind !== ''
  return {
    kind: isReward ? 'reward' : 'promotion',
    title,
    cents,
    promotionId,
    description: isReward ? `Recompensa de «${title}»: ${amount}` : `Promoción «${title}»: ${amount}`,
    method,
  }
}

/**
 * The line totals for the cart line: the net total and, when the line is
 * discounted, the total before the discount (struck through).
 * `discountCents` is already the whole line (handoff 43 §1), so gross = net + saving.
 */
export function lineTotalsWithDiscount(
  discount: LineDiscount,
  item: BulkLineFields & { subtotalCents?: number | null },
): { netLine: number; grossLine: number } {
  // Handoff 73 §2: a weight line is per kg rounded half up, never price × grams.
  const listed = lineGrossCents(item.unitPriceCents, item)
  // A reward keeps the full unit price; the saving rides apart.
  const netLine = item.subtotalCents ?? (discount.kind === 'reward' ? listed - discount.cents : listed)
  return { netLine, grossLine: netLine + discount.cents }
}

// ── Price fallback (handoff 43 §4) ────────────────────────────────────────────

/** «Sin precio en Mayoreo: se usa PUBLICO», or null when the line is priced normally. */
export function priceFallbackNote(item: unknown): string | null {
  const fallback = asDict(asDict(item)?.priceFallback)
  if (!fallback) return null
  const requested = asText(fallback.requestedPriceListName)
  const used = asText(fallback.usedPriceListName)
  if (!requested || !used) return null
  return `Sin precio en ${requested}: se usa ${used}`
}

// ── Order promotion ───────────────────────────────────────────────────────────

export interface OrderPromotionInfo {
  promotionId: string | null
  title: string
  /** «5 %» or «$150.00»; '' when the backend sends no usable value. */
  valueLabel: string
  amountCents: number
  /** How the promotion got onto the draft; `undefined` on drafts from before the field. */
  method: PromotionMethod | undefined
}

export function readOrderPromotion(sale: unknown): OrderPromotionInfo | null {
  const promo = asDict(asDict(sale)?.appliedOrderPromotion)
  if (!promo) return null
  const type = asText(promo.discountType).toLowerCase()
  const value = typeof promo.discountValue === 'number' && Number.isFinite(promo.discountValue) ? promo.discountValue : null
  let valueLabel = ''
  if (value !== null && value > 0) {
    if (type === 'percentage') valueLabel = `${value} %`
    // Contract: 'amount' (value in cents); the earlier draft said 'fixed'.
    else if (type === 'amount' || type === 'fixed') valueLabel = money(value)
  }
  return {
    promotionId: asText(promo.promotionId) || null,
    title: asText(promo.discountTitle) || UNTITLED_PROMOTION,
    valueLabel,
    amountCents: Math.max(0, asCents(promo.discountAmountCents)),
    method: asMethod(promo),
  }
}

/**
 * The `method` of an applied promotion (order or line) on the draft; `undefined` when the draft
 * predates the field or the promotion is not there (callers keep the automatic rule).
 */
export function promotionMethodOf(sale: unknown, promotionId: string): PromotionMethod | undefined {
  const source = asDict(sale)
  if (!source) return undefined
  const order = asDict(source.appliedOrderPromotion)
  if (order && asText(order.promotionId) === promotionId) return asMethod(order)
  const items = Array.isArray(source.items) ? (source.items as unknown[]) : []
  for (const raw of items) {
    const applied = asDict(asDict(raw)?.appliedPromotion)
    if (applied && asText(applied.promotionId) === promotionId) return asMethod(applied)
  }
  return undefined
}

/** «Regalo de bienvenida · 5 %» (title alone without a value). */
export function orderPromotionLabel(promo: OrderPromotionInfo): string {
  return promo.valueLabel ? `${promo.title} · ${promo.valueLabel}` : promo.title
}

// ── «Descuentos» breakdown ────────────────────────────────────────────────────

export type DiscountRowKind = LineDiscountKind | 'order' | 'other'

export interface DiscountBreakdownRow {
  key: string
  kind: DiscountRowKind
  title: string
  /** Second line: what it is and where it applies. */
  detail: string
  cents: number
  /** Order promotion only: the id the ✕ (veto) sends; null when it cannot be removed. */
  promotionId: string | null
  /** Order promotion only: its `method` (decides the ✕); `undefined` otherwise or on old drafts. */
  method?: PromotionMethod
}

export interface DiscountBreakdown {
  /** `sale.discountCents` verbatim (the totals contract). */
  totalCents: number
  rows: DiscountBreakdownRow[]
  /** «Descuentos · 2 promociones», «Descuentos · Premios y otros»… */
  summary: string
}

const LINE_DETAIL: Record<LineDiscountKind, string> = {
  promotion: 'Promoción de producto',
  reward: 'Recompensa',
  manual: MANUAL_DISCOUNT,
}

const OTHER_DETAIL = 'No está ligado a una promoción de producto ni de la venta. Si no lo esperabas, avísale a tu gerente.'
const LEGACY_OTHER_DETAIL = 'Esta venta no trae el detalle de este descuento.'

function summaryOf(rows: DiscountBreakdownRow[]): string {
  if (rows.length === 0) return 'Descuentos'
  const named = rows.filter((row) => row.kind !== 'other')
  const hasOther = named.length < rows.length
  const shortTitle = (row: DiscountBreakdownRow) => (row.kind === 'order' ? row.title.split(' · ')[0]! : row.title)
  if (named.length === 0) return 'Descuentos'
  if (named.length === 1) return `Descuentos · ${shortTitle(named[0]!)}${hasOther ? ' y otros' : ''}`
  const allPromotions = rows.every((row) => row.kind !== 'manual' && row.kind !== 'other')
  return `Descuentos · ${rows.length} ${allPromotions ? 'promociones' : 'conceptos'}`
}

export function buildDiscountBreakdown(sale: unknown): DiscountBreakdown {
  const source = asDict(sale)
  const totalCents = Math.max(0, asCents(source?.discountCents))
  const items = Array.isArray(source?.items) ? (source.items as unknown[]) : []

  // Line discounts grouped by kind + title (one row per promotion, summed).
  const groups = new Map<string, { kind: LineDiscountKind; title: string; cents: number; products: string[] }>()
  for (const item of items) {
    const discount = readLineDiscount(item)
    if (!discount) continue
    const key = `${discount.kind === 'manual' ? 'manual' : 'promo'}:${discount.title}`
    const group = groups.get(key) ?? { kind: discount.kind, title: discount.title, cents: 0, products: [] }
    group.cents += discount.cents
    const name = asText(asDict(item)?.productName)
    if (name && !group.products.includes(name)) group.products.push(name)
    groups.set(key, group)
  }

  const rows: DiscountBreakdownRow[] = [...groups.entries()].map(([key, group]) => ({
    key,
    kind: group.kind,
    title: group.title,
    detail: group.products.length ? `${LINE_DETAIL[group.kind]} · ${group.products.join(', ')}` : LINE_DETAIL[group.kind],
    cents: group.cents,
    promotionId: null,
  }))

  const order = readOrderPromotion(source)
  if (order && order.amountCents > 0) {
    rows.push({
      key: 'order',
      kind: 'order',
      title: orderPromotionLabel(order),
      detail: 'Promoción de la venta',
      cents: order.amountCents,
      promotionId: order.promotionId,
      method: order.method,
    })
  }

  // «Otros descuentos»: the backend's unattributed amount (> 0 only). A draft
  // from before handoff 43 has no field: whatever the rows do not explain.
  const hasField = source !== null && typeof source.unattributedDiscountCents === 'number'
  const explained = rows.reduce((sum, row) => sum + row.cents, 0)
  const other = hasField ? asCents(source.unattributedDiscountCents) : totalCents - explained
  if (other > 0) {
    rows.push({
      key: 'other',
      kind: 'other',
      title: OTHER_DISCOUNTS,
      detail: hasField ? OTHER_DETAIL : LEGACY_OTHER_DETAIL,
      cents: other,
      promotionId: null,
    })
  }

  return { totalCents, rows: totalCents > 0 ? rows : [], summary: summaryOf(totalCents > 0 ? rows : []) }
}

// ── Customer change notice ────────────────────────────────────────────────────

export type CustomerChangeCause = 'assign' | 'remove'

export interface DiscountChangeNotice {
  title: string
  description: string
}

function quoted(promo: OrderPromotionInfo): string {
  return promo.valueLabel ? `"${promo.title}" (${promo.valueLabel})` : `"${promo.title}"`
}

function samePromotion(a: OrderPromotionInfo, b: OrderPromotionInfo): boolean {
  return a.promotionId === b.promotionId && a.title === b.title
}

/**
 * Compares the order promotion before and after the server answered a
 * customer assignment or removal. Null when it did not change (a different
 * amount of the same promotion is not news: the total already shows it).
 */
export function describeOrderPromotionChange(
  before: OrderPromotionInfo | null,
  after: OrderPromotionInfo | null,
  cause: CustomerChangeCause,
): DiscountChangeNotice | null {
  if (!before && !after) return null
  if (before && after && samePromotion(before, after)) return null

  const removedBy = cause === 'remove' ? 'al quitar el cliente' : 'al cambiar el cliente'
  const addedBy = cause === 'remove' ? 'al quitar el cliente' : 'por el cliente'

  if (before && after) {
    return {
      title: 'Cambió la promoción de la venta',
      description: `Ya no aplica ${quoted(before)}; se aplicó ${quoted(after)} ${addedBy}: −${money(after.amountCents)}.`,
    }
  }
  if (after) {
    return {
      title: 'Se aplicó una promoción',
      description: `Se aplicó ${quoted(after)} ${addedBy}: −${money(after.amountCents)}.`,
    }
  }
  return {
    title: 'Se quitó una promoción',
    description: `Se quitó ${quoted(before!)} ${removedBy}.`,
  }
}

// ── Removed promotions (handoff 44 §6.4, T4i) ─────────────────────────────────

export type ExcludedPromotionScope = 'ORDER' | 'LINE'

/** One entry of the draft's `excludedPromotions`, flattened for the totals. */
export interface ExcludedPromotionInfo {
  promotionId: string
  /** The promotion's current title, or a fallback; never empty. */
  title: string
  scope: ExcludedPromotionScope | null
  /** `excludedBy.name`; null for system/inherited exclusions. */
  excludedByName: string | null
  reason: string | null
}

/**
 * The draft's `excludedPromotions` (oldest first, as sent). A draft from before
 * the field, a non-array or entries without `promotionId` yield nothing.
 */
export function readExcludedPromotions(sale: unknown): ExcludedPromotionInfo[] {
  const list = asDict(sale)?.excludedPromotions
  if (!Array.isArray(list)) return []
  const result: ExcludedPromotionInfo[] = []
  for (const raw of list) {
    const entry = asDict(raw)
    const promotionId = asText(entry?.promotionId)
    if (!entry || !promotionId) continue
    const scope = entry.scope === 'ORDER' || entry.scope === 'LINE' ? entry.scope : null
    result.push({
      promotionId,
      title: asText(entry.title) || UNTITLED_PROMOTION,
      scope,
      excludedByName: asText(asDict(entry.excludedBy)?.name) || null,
      reason: asText(entry.reason) || null,
    })
  }
  return result
}

/** «Quitada: {title} · por {name}: "{reason}"», or «Quitada antes: {title}» without actor. */
export function excludedPromotionLabel(entry: ExcludedPromotionInfo): string {
  if (!entry.excludedByName || !entry.reason) return `Quitada antes: ${entry.title}`
  return `Quitada: ${entry.title} · por ${entry.excludedByName}: "${entry.reason}"`
}

// ── Capacity notices (D18, handoff 56 §12.2) ──────────────────────────────────

/** One `promotionNotices` entry of the draft, in the cashier's words. */
export interface PromotionNoticeInfo {
  /** Stable list identity: `<code>-<promotionId>`. */
  id: string
  promotionId: string
  message: string
}

function unitsText(units: number): string {
  return units === 1 ? '1 unidad' : `${units} unidades`
}

function positiveInteger(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null
}

/**
 * D18 (owner: «Descuento parcial hasta el cupo, con aviso.»): the draft's `promotionNotices`.
 * PARTIAL → «La promoción «X» solo alcanzó para N unidades»; INSUFFICIENT → not applied at all.
 * An older draft, a non-array or entries without code / id yield nothing.
 */
export function readPromotionNotices(sale: unknown): PromotionNoticeInfo[] {
  const list = asDict(sale)?.promotionNotices
  if (!Array.isArray(list)) return []
  const result: PromotionNoticeInfo[] = []
  for (const raw of list) {
    const entry = asDict(raw)
    const promotionId = asText(entry?.promotionId)
    const code = entry?.code
    if (!entry || !promotionId) continue
    const name = `«${asText(entry.title) || UNTITLED_PROMOTION}»`
    let message: string
    if (code === 'PROMOTION_CAPACITY_PARTIAL') {
      const units = positiveInteger(entry.appliedUnits) ?? positiveInteger(entry.remainingUnits)
      message = units
        ? `La promoción ${name} solo alcanzó para ${unitsText(units)}`
        : `La promoción ${name} solo alcanzó para una parte de las unidades`
    } else if (code === 'PROMOTION_CAPACITY_INSUFFICIENT') {
      message = `La promoción ${name} ya no tiene cupo; no se aplicó`
    } else {
      continue
    }
    result.push({ id: `${code}-${promotionId}`, promotionId, message })
  }
  return result
}

/** Whether `promotionId` is applied on the order or on any line of the draft (restore outcome, §6.3). */
export function isPromotionApplied(sale: unknown, promotionId: string): boolean {
  const source = asDict(sale)
  if (!source) return false
  if (asText(asDict(source.appliedOrderPromotion)?.promotionId) === promotionId) return true
  const items = Array.isArray(source.items) ? (source.items as unknown[]) : []
  return items.some((raw) => {
    const item = asDict(raw)
    if (!item) return false
    return asText(asDict(item.appliedPromotion)?.promotionId) === promotionId || asText(item.promotionId) === promotionId
  })
}
