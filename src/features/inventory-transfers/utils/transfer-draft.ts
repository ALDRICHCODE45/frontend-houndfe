import { bulkScaleOf, parseBulkQuantity, quantityText, scaledQuantityText, type BulkScale } from '@/features/POS/products/utils/bulk'
import type { BulkDisplayUnit } from '@/features/POS/products/interfaces/bulk.types'
import type { AvailableAtSource, BranchTransfer, DraftInput, TransferScaleMismatch } from '../interfaces/transfer.types'

// Handoff 71 §3.1 draft as typed on screen. Quantities stay text so a decimal still reaches validation. A bulk line
// (handoff 73 §10.2) is typed and sent in kg / l with up to 3 decimals; the answer keeps grams with its texts.
export interface DraftRow {
  key: string
  /** The transfer line it came from (to mark TRANSFER_INSUFFICIENT_STOCK); null for a line added on screen. */
  lineId: string | null
  productId: string
  variantId: string | null
  name: string
  variantName: string | null
  sku: string | null
  /** null = unknown (a saved line keeps the variant it has). */
  hasVariants: boolean | null
  quantity: string
  /**
   * §3.1 hand-picked lots of a saved draft (base units, with the line-scale text when the backend sends it), sent back
   * unchanged on PUT (verify LOW); null = FEFO.
   */
  lots: { lotId: string; quantity: number; quantityDisplay?: string }[] | null
  /** Read gap §4.2: live availability, only for the source on a DRAFT. Not part of the body. */
  available: AvailableAtSource | null
  /** Handoff 73 §10.2: a bulk product, typed in kg / l; null = whole units. */
  bulk: BulkScale | null
}
export interface DraftBuffer { destTenantId: string | null; notes: string; lines: DraftRow[] }
export interface DraftIssue { path: string; message: string }

let sequence = 0
const nextKey = () => `draft-${++sequence}`

export function draftFromTransfer(transfer: BranchTransfer | null): DraftBuffer {
  if (!transfer) return { destTenantId: null, notes: '', lines: [] }
  return {
    destTenantId: transfer.destination.tenantId,
    notes: transfer.notes ?? '',
    lines: [...transfer.lines].sort((a, b) => a.position - b.position).map(line => {
      // Without the line's scale snapshot (older answer), the product's live scale of availableAtSource decides.
      const bulk = bulkScaleOf({ quantityScale: line.quantityScale ?? line.availableAtSource?.quantityScale, displayUnit: line.displayUnit ?? (line.availableAtSource?.displayUnit as BulkDisplayUnit | null | undefined), unit: line.unit })
      return {
        key: nextKey(), lineId: line.id, productId: line.sourceProductId, variantId: line.sourceVariantId, name: line.productName,
        variantName: line.variantName, sku: line.sku, hasVariants: line.sourceVariantId ? true : null,
        // A bulk line reads the server text («0.500»); grams are never divided here.
        quantity: bulk ? line.quantityDisplay ?? scaledQuantityText(line.quantity, bulk.scale, null) : String(line.quantity),
        lots: line.requestedLots?.length ? line.requestedLots.map(lot => ({ lotId: lot.lotId, quantity: lot.quantity, ...(lot.quantityDisplay ? { quantityDisplay: lot.quantityDisplay } : {}) })) : null,
        available: line.availableAtSource ?? null, bulk,
      }
    }),
  }
}

/**
 * A product picked from the branch catalog, starting at 1; its availability is seeded from the search (audit M3).
 * A bulk product starts empty, so the kg are typed (never a silent 1 kg).
 */
export function withProduct(product: { id: string; name: string; hasVariants: boolean; sku?: string | null; available?: number | null; availableDisplay?: string | null; bulk?: BulkScale | null }): DraftRow {
  const bulk = product.bulk ?? null
  const available = typeof product.available === 'number' && !product.hasVariants
    ? bulk
      ? { quantity: product.available, quantityScale: bulk.scale, displayUnit: bulk.unit, quantityDisplay: product.availableDisplay ?? scaledQuantityText(product.available, bulk.scale, null) }
      : { quantity: product.available, quantityScale: 1, displayUnit: null, quantityDisplay: String(product.available) }
    : null
  return { key: nextKey(), lineId: null, productId: product.id, variantId: null, name: product.name, variantName: null, sku: product.sku ?? null, hasVariants: product.hasVariants, quantity: bulk ? '' : '1', lots: null, available, bulk }
}

export const integerOf = (text: string): number | null => /^\s*\d+\s*$/.test(text) ? Number(text) : null
/** The typed quantity in base units: pieces, or grams on a bulk line (kg with up to 3 decimals). Null when not valid. */
export function rowQuantity(row: Pick<DraftRow, 'quantity' | 'bulk'>): number | null {
  if (!row.bulk) return integerOf(row.quantity)
  const parsed = parseBulkQuantity(row.quantity, { unit: row.bulk.unit })
  return parsed.ok ? parsed.base : null
}
/** «0.500 kg» for base units of a bulk row (the shared helper), the integer otherwise. */
export const rowAmountText = (row: Pick<DraftRow, 'bulk'>, value: number) => row.bulk ? quantityText({ value, scale: row.bulk.scale, unit: row.bulk.unit }) : String(value)
/** kg on the wire for a bulk row (never grams), the integer otherwise. */
const wireOf = (row: Pick<DraftRow, 'bulk'>, base: number) => row.bulk ? Number(scaledQuantityText(base, row.bulk.scale, null)) : base
export const lotsTotal = (row: Pick<DraftRow, 'lots'>) => (row.lots ?? []).reduce((sum, lot) => sum + lot.quantity, 0)
/** Read gap §11: the quantity is more than what the source has available now (in base units). */
export function exceedsAvailable(row: DraftRow): boolean {
  if (row.bulk) {
    const quantity = rowQuantity(row)
    return Boolean(row.available && quantity !== null && quantity > row.available.quantity)
  }
  const quantity = integerOf(row.quantity)
  return Boolean(row.available && quantity !== null && quantity * (row.available.quantityScale || 1) > row.available.quantity)
}
const rowName = (row: DraftRow) => [row.name || 'El producto', row.variantName].filter(Boolean).join(' · ')

/**
 * `mismatches`: lines the last send refused with TRANSFER_SCALE_MISMATCH (the source product changed scale since the
 * draft, doc 71 §3.2 / §9); each one is marked on its quantity until it is removed and added again.
 */
export function draftIssues(buffer: DraftBuffer, mismatches: readonly TransferScaleMismatch[] = []): DraftIssue[] {
  const issues: DraftIssue[] = []
  if (!buffer.destTenantId) issues.push({ path: '/destTenantId', message: 'Elige la sucursal a la que envías.' })
  if (!buffer.lines.length) issues.push({ path: '/lines', message: 'Agrega al menos un producto.' })
  if (buffer.lines.length > 200) issues.push({ path: '/lines', message: 'Un traspaso lleva hasta 200 productos. Divide el envío en dos traspasos.' })
  if ([...buffer.notes].length > 2000) issues.push({ path: '/notes', message: 'La nota lleva hasta 2000 caracteres.' })
  const seen = new Set<string>()
  buffer.lines.forEach((row, index) => {
    const identity = `${row.productId}:${row.variantId ?? ''}`
    if (seen.has(identity) && (row.variantId || !row.hasVariants)) issues.push({ path: `/lines/${index}`, message: `${rowName(row)} ya está en el traspaso. Suma la cantidad en un solo renglón.` })
    seen.add(identity)
    if (row.hasVariants && !row.variantId) issues.push({ path: `/lines/${index}/variantId`, message: `Elige la variante de ${row.name}.` })
    const mismatch = row.lineId ? mismatches.find(item => item.lineId === row.lineId) : undefined
    if (mismatch) {
      issues.push({ path: `/lines/${index}/quantity`, message: `Este producto cambió de unidad desde que se armó el borrador (ahora se vende ${mismatch.productQuantityScale > 1 ? 'a granel' : 'por pieza'}). Quítalo y vuelve a agregarlo.` })
      return
    }
    if (row.bulk) {
      const parsed = parseBulkQuantity(row.quantity, { unit: row.bulk.unit })
      if (!parsed.ok) issues.push({ path: `/lines/${index}/quantity`, message: parsed.error })
      else if (row.lots && parsed.base !== lotsTotal(row)) issues.push({ path: `/lines/${index}/quantity`, message: `Los lotes elegidos suman ${rowAmountText(row, lotsTotal(row))}. Envía ${rowAmountText(row, lotsTotal(row))} o arma de nuevo el renglón para que salga por caducidad.` })
      return
    }
    const text = row.quantity.trim()
    if (/^\d*[.,]\d+$/.test(text)) issues.push({ path: `/lines/${index}/quantity`, message: 'Por ahora solo se envían cantidades enteras.' })
    else if (integerOf(text) === null || integerOf(text)! <= 0) issues.push({ path: `/lines/${index}/quantity`, message: 'Escribe una cantidad mayor que cero.' })
    else if (row.lots && integerOf(text) !== lotsTotal(row)) issues.push({ path: `/lines/${index}/quantity`, message: `Los lotes elegidos suman ${lotsTotal(row)}. Envía ${lotsTotal(row)} o arma de nuevo el renglón para que salga por caducidad.` })
  })
  return issues
}

export function serializeDraft(buffer: DraftBuffer): DraftInput {
  const notes = buffer.notes.trim()
  return {
    destTenantId: buffer.destTenantId ?? '',
    ...(notes ? { notes } : {}),
    lines: buffer.lines.map(row => ({
      productId: row.productId, variantId: row.variantId, quantity: wireOf(row, rowQuantity(row) ?? 0),
      // A bulk lot goes back in kg: the server text when present (doc 71 §4.2), else the shared helper.
      ...(row.lots ? { lots: row.lots.map(lot => ({ lotId: lot.lotId, quantity: row.bulk && lot.quantityDisplay ? Number(lot.quantityDisplay) : wireOf(row, lot.quantity) })) } : {}),
    })),
  }
}

/** Pieces that leave; a bulk line counts as 1 (handoff 73 §12.15, as the server's totalQuantity). */
export const totalPieces = (buffer: DraftBuffer) => buffer.lines.reduce((sum, row) => sum + (row.bulk ? ((rowQuantity(row) ?? 0) > 0 ? 1 : 0) : integerOf(row.quantity) ?? 0), 0)
