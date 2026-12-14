import type { AdjustmentReason, MovementType, RemovalCause, StockMovement } from '../interfaces/inventory.types'
import { ADJUSTMENT_REASONS } from './adjustment'
import { scaledQuantityText } from '@/features/POS/products/utils/bulk'

const TYPE_LABELS: Record<MovementType, string> = {
  OPENING: 'Apertura',
  INITIAL: 'Inicial',
  ADJUSTMENT: 'Ajuste',
  SALE: 'Venta',
  SALE_CANCELLATION: 'Cancelación de venta',
  REMOVAL: 'Baja',
  PURCHASE_RECEIPT: 'Entrada por compra',
  PURCHASE_RECEIPT_REVERSAL: 'Reversa de compra',
  // Handoff 71 §8: the backend does not translate movement types.
  TRANSFER_OUT: 'Salida por traspaso',
  TRANSFER_IN: 'Entrada por traspaso',
  TRANSFER_OUT_REVERSAL: 'Reversa de traspaso',
  TRANSFER_SHORTAGE_RETURN: 'Devolución de faltante',
  SALE_RESERVE: 'Apartado por venta',
  SALE_RELEASE: 'Liberación de apartado',
  UNIT_CONVERSION: 'Cambio de unidad',
  // ODD move-sale T3 (doc 79 §5): without `move` the other branch is not named.
  SALE_MOVE_RETURN: 'Venta movida a otra sucursal',
  SALE_MOVE_SALE: 'Venta movida desde otra sucursal',
}
const REMOVAL_LABELS: Record<RemovalCause, string> = {
  PRODUCT_DELETED: 'Producto eliminado',
  VARIANT_DELETED: 'Variante eliminada',
  FIRST_VARIANT_ZEROING: 'Se creó la primera variante: el stock pasó a 0',
}
const reasonLabel = (reason: AdjustmentReason) => ADJUSTMENT_REASONS.find(item => item.value === reason)?.label ?? ''

export const movementTypeLabel = (type: MovementType) => TYPE_LABELS[type] ?? type

const shortBranch = (name: string | null | undefined) => (name ?? '').trim().replace(/^sucursal\s+/i, '') || 'la otra sucursal'

/**
 * ODD move-sale T3 (doc 79 §5, §11; board 06): a moved sale's row names the other branch, and its
 * detail the folio in the other one («Folio en Norte: A-31»); this branch's folio is the row's
 * «Venta A-157» link, so it is not repeated.
 */
function moveRowText(movement: StockMovement): { label: string; detail: string } | null {
  const move = movement.move
  if (!move || (movement.type !== 'SALE_MOVE_RETURN' && movement.type !== 'SALE_MOVE_SALE')) return null
  const out = movement.type === 'SALE_MOVE_RETURN'
  const otherName = out ? move.targetBranchName : move.originBranchName
  const there = out ? move.targetFolio : move.originFolio
  const label = out ? `Venta movida a ${otherName ?? 'otra sucursal'}` : `Venta movida desde ${otherName ?? 'otra sucursal'}`
  const detail = there ? `Folio en ${shortBranch(otherName)}: ${there}` : ''
  return { label, detail }
}

/**
 * Handoff 73 §3.2 — a kardex figure without a server text (the delta always; balances on an older
 * backend) goes through the shared scale helper with the movement's OWN scale. L7: every kardex
 * figure is written in the server's display format (no thousands grouping), texts or not.
 */
export function kardexFigure(value: number, scale: number | undefined): string {
  return scaledQuantityText(value, scale, null)
}
export function kardexSigned(value: number, scale: number | undefined): string {
  return `${value > 0 ? '+' : value < 0 ? '−' : ''}${kardexFigure(Math.abs(value), scale)}`
}
// `untracked` names the product-level bucket: «Sin lote» next to lots, «Existencias» for a plain product.
export function movementLocation(movement: StockMovement, untracked = 'Sin lote') {
  if (movement.bucket === 'LOT') return movement.labels.lot ? `Lote ${movement.labels.lot}` : 'Lote'
  if (movement.bucket === 'VARIANT') return movement.labels.variant ?? 'Variante'
  return untracked
}
export function movementDetail(movement: StockMovement) {
  if (movement.removalCause) return REMOVAL_LABELS[movement.removalCause]
  return [movement.reason && reasonLabel(movement.reason), movement.note].filter(Boolean).join(' · ')
}
// The opening balance is written by the migration, not by a person.
const actorOf = (movement: StockMovement) =>
  movement.actor?.displayName || (movement.type === 'OPENING' ? 'Sistema' : '—')

export interface KardexRow {
  key: string
  kind: 'single' | 'group' | 'child'
  typeLabel: string
  createdAt: string
  location: string
  detail: string
  delta: number
  // A group spans several buckets, so it has no single bucket balance.
  balanceAfter: number | null
  productBalanceAfter: number
  actor: string
  parts: number
  /** PRODUCTOS-10: the sale behind a sale or cancellation row (never printed; it feeds the link). */
  saleId: string | null
  /** Its full folio, the link text; null when the server has none. */
  saleFolio: string | null
  /** Handoff 69 §5: the goods receipt behind a purchase row (its group id); null otherwise. */
  receiptId: string | null
  /** Handoff 71 §8: the branch transfer behind a transfer row (its group id); null otherwise. */
  transferId: string | null
  /** Its folio (the row note), the text of the single «Ver T4» link (audit B12); null otherwise. */
  transferFolio: string | null
  /** Handoff 73 §3.2: the movement's own scale (1 or 1000). */
  scale: number
  /** UNIT_CONVERSION: show the new balance, not the delta (it is not a physical in or out). */
  unitConversion: boolean
  /** Ready texts: «−0.400» / «+3»; «—» for a unit change. */
  deltaText: string
  /** `balanceAfterDisplay` (else scaled); null on a group row. */
  balanceText: string | null
  productBalanceText: string
}

/** Audit M7: a scale-1000 movement's figures carry the product unit («5.250 kg»); scale 1 stays bare. */
function withUnit(text: string, movement: StockMovement, unit: string | null | undefined): string {
  return unit && (movement.quantityScale ?? 1) > 1 && text !== '—' ? `${text} ${unit}` : text
}

function rowOf(
  movement: StockMovement,
  kind: KardexRow['kind'],
  key: string,
  untracked?: string,
  unit?: string | null,
): KardexRow {
  const moved = moveRowText(movement)
  return {
    key, kind, typeLabel: moved?.label ?? movementTypeLabel(movement.type), createdAt: movement.createdAt,
    // A transfer row's note is its folio, already in its «Ver T4» link.
    location: movementLocation(movement, untracked),
    detail: moved && kind !== 'child' ? moved.detail : movement.group?.type === 'TRANSFER' && kind !== 'child' ? '' : movementDetail(movement),
    delta: movement.delta,
    balanceAfter: movement.balanceAfter, productBalanceAfter: movement.productBalanceAfter,
    actor: actorOf(movement), parts: 1,
    // Handoff 50 §10: the server says which sale (and folio) a movement belongs to; split rows sit under the operation.
    saleId: kind === 'child' ? null : movement.saleId ?? null,
    saleFolio: kind === 'child' ? null : movement.saleFolio ?? null,
    receiptId: kind !== 'child' && movement.group?.type === 'PURCHASE_RECEIPT' ? movement.group.id : null,
    transferId: kind !== 'child' && movement.group?.type === 'TRANSFER' ? movement.group.id : null,
    transferFolio: kind !== 'child' && movement.group?.type === 'TRANSFER' ? movement.note || null : null,
    scale: movement.quantityScale ?? 1,
    unitConversion: movement.type === 'UNIT_CONVERSION',
    deltaText: withUnit(
      movement.type === 'UNIT_CONVERSION' ? '—' : kardexSigned(movement.delta, movement.quantityScale),
      movement,
      unit,
    ),
    balanceText: withUnit(movement.balanceAfterDisplay ?? kardexFigure(movement.balanceAfter, movement.quantityScale), movement, unit),
    productBalanceText: withUnit(
      movement.productBalanceAfterDisplay ?? kardexFigure(movement.productBalanceAfter, movement.quantityScale),
      movement,
      unit,
    ),
  }
}
// A sale writes a row per bucket it consumed; a receipt one per lot it filled. Both fold under their group.
// A transfer writes one row per bucket too (handoff 71 §8).
const FOLDED_GROUPS = new Set(['SALE', 'PURCHASE_RECEIPT', 'TRANSFER'])
const sameOperation = (a: StockMovement, b: StockMovement) =>
  Boolean(a.group && b.group && FOLDED_GROUPS.has(a.group.type)) && a.group!.type === b.group!.type && a.group!.id === b.group!.id && a.type === b.type

// One sale writes a row per bucket it consumed (FEFO), all under one group id:
// consecutive rows of the same operation fold into a single expandable row.
export function buildKardexRows(
  movements: readonly StockMovement[],
  expanded: ReadonlySet<string>,
  untracked?: string,
  /** Audit M7: the product's display unit («kg» / «l»), added to its scale-1000 movements. */
  unit?: string | null,
): KardexRow[] {
  const rows: KardexRow[] = []
  for (let index = 0; index < movements.length;) {
    let end = index + 1
    while (end < movements.length && sameOperation(movements[index]!, movements[end]!)) end++
    const parts = movements.slice(index, end)
    const first = parts[0]!
    if (parts.length === 1) {
      rows.push(rowOf(first, 'single', first.id, untracked, unit))
    } else {
      const key = `group:${first.id}`
      const delta = parts.reduce((sum, part) => sum + part.delta, 0)
      rows.push({
        ...rowOf(first, 'group', key, untracked, unit), delta, deltaText: withUnit(kardexSigned(delta, first.quantityScale), first, unit),
        balanceAfter: null, balanceText: null, location: `${parts.length} ubicaciones`, parts: parts.length,
      })
      if (expanded.has(key)) parts.forEach(part => rows.push(rowOf(part, 'child', `child:${part.id}`, untracked, unit)))
    }
    index = end
  }
  return rows
}
