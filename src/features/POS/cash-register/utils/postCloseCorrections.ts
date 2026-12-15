/**
 * ODD move-sale T4 Part B item 2 (doc 79 §6, §7.1, §7.2): the corrections after a cut and the moved
 * cash rows, in words.
 *
 * - `postCloseCorrections` of `GET /cash-closings/:id` and `GET /cash-sessions/:id`: one row per moved
 *   payment, oldest first. Read defensively: a row without id or amount is dropped; any other unknown
 *   value stays null and is never invented. Shown grouped per moved sale with the amount by method.
 * - `differenceWithCorrections` (closing only): INFORMATIVE; the official difference of the cut never
 *   changes. `null` without corrections.
 * - `SALE_MOVED_OUT` / `SALE_MOVED_IN` rows carry `otherBranch` + `otherFolio` (phase 4): the title names
 *   the other branch and a detail line says its folio (system.md «Kardex or cash row from another branch»).
 */
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'

type Raw = Record<string, unknown>
const isRecord = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' ? value : null)
const cents = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null)

export interface PostCloseCorrection {
  movementId: string
  kind: string
  saleId: string | null
  saleFolio: string | null
  target: { tenantId: string | null; branchName: string | null; saleFolio: string | null } | null
  method: string | null
  channelKey: string | null
  channelLabel: string | null
  /** Positive: what left the till (cash already net of the change). */
  amountCents: number
  by: { userId: string | null; name: string | null } | null
  at: string | null
  reason: string | null
}

export interface DifferenceWithCorrections {
  /** Declared − expected cash as the cut closed (the official one). */
  differenceCents: number
  correctionsCashCents: number
  differenceWithCorrectionsCents: number
  channels: Array<{
    channelKey: string
    channelLabel: string
    differenceCents: number
    correctionsCents: number
    differenceWithCorrectionsCents: number
  }>
}

function parseCorrection(raw: unknown): PostCloseCorrection | null {
  if (!isRecord(raw)) return null
  const movementId = text(raw.movementId)
  const amount = cents(raw.amountCents)
  if (!movementId || amount === null) return null
  const target = isRecord(raw.target)
    ? { tenantId: text(raw.target.tenantId), branchName: text(raw.target.branchName), saleFolio: text(raw.target.saleFolio) }
    : null
  const by = isRecord(raw.by) ? { userId: text(raw.by.userId), name: text(raw.by.name) } : null
  return {
    movementId,
    kind: text(raw.kind) ?? 'SALE_MOVED_OUT',
    saleId: text(raw.saleId),
    saleFolio: text(raw.saleFolio),
    target,
    method: text(raw.method),
    channelKey: text(raw.channelKey),
    channelLabel: text(raw.channelLabel),
    amountCents: Math.abs(amount),
    by,
    at: text(raw.at),
    reason: text(raw.reason),
  }
}

export function parsePostCloseCorrections(raw: unknown): PostCloseCorrection[] {
  if (!Array.isArray(raw)) return []
  return raw.map(parseCorrection).filter((row): row is PostCloseCorrection => row !== null)
}

export function parseDifferenceWithCorrections(raw: unknown): DifferenceWithCorrections | null {
  if (!isRecord(raw)) return null
  const differenceCents = cents(raw.differenceCents)
  const correctionsCashCents = cents(raw.correctionsCashCents)
  const differenceWithCorrectionsCents = cents(raw.differenceWithCorrectionsCents)
  if (differenceCents === null || correctionsCashCents === null || differenceWithCorrectionsCents === null) return null
  const channels = (Array.isArray(raw.channels) ? raw.channels : []).flatMap((channel) => {
    if (!isRecord(channel)) return []
    const key = text(channel.channelKey)
    const difference = cents(channel.differenceCents)
    const corrections = cents(channel.correctionsCents)
    const withCorrections = cents(channel.differenceWithCorrectionsCents)
    if (!key || difference === null || corrections === null || withCorrections === null) return []
    return [
      {
        channelKey: key,
        channelLabel: text(channel.channelLabel) ?? key,
        differenceCents: difference,
        correctionsCents: corrections,
        differenceWithCorrectionsCents: withCorrections,
      },
    ]
  })
  return { differenceCents, correctionsCashCents, differenceWithCorrectionsCents, channels }
}

export interface PostCloseCorrectionGroup {
  key: string
  saleId: string | null
  saleFolio: string | null
  title: string
  detail: string
  reason: string | null
  amounts: Array<{ label: string; text: string }>
}

const MINUS = '−'
const branchShort = (name: string) => name.trim().replace(/^sucursal\s+/i, '') || name

/** One entry per moved sale (its payments together, in the server order). */
export function groupPostCloseCorrections(rows: readonly PostCloseCorrection[]): PostCloseCorrectionGroup[] {
  const groups = new Map<string, { first: PostCloseCorrection; rows: PostCloseCorrection[] }>()
  for (const row of rows) {
    const key = row.saleId ?? row.saleFolio ?? row.movementId
    const group = groups.get(key)
    if (group) group.rows.push(row)
    else groups.set(key, { first: row, rows: [row] })
  }
  return [...groups].map(([key, { first, rows: list }]) => {
    const branch = first.target?.branchName ?? null
    const detail = [
      first.target?.saleFolio ? `Ahora ${first.target.saleFolio}${branch ? ` en ${branch}` : ''}` : null,
      first.by?.name ? `por ${first.by.name}` : null,
      first.at ? formatShortDateTime(first.at) : null,
    ]
      .filter(Boolean)
      .join(' · ')
    return {
      key,
      saleId: first.saleId,
      saleFolio: first.saleFolio,
      title: `Venta movida a ${branch ?? 'otra sucursal'} · ${first.saleFolio ?? 'Venta sin folio'}`,
      detail,
      reason: first.reason ? `Motivo: «${first.reason}»` : null,
      amounts: list.map((row) => ({
        label: row.channelLabel ?? row.method ?? 'Pago',
        text: `${MINUS}${formatCentsMXN(row.amountCents)}`,
      })),
    }
  })
}

// ── Moved cash rows (doc 79 §7.2) ───────────────────────────────────────────────────────────────

const MOVEMENT_LABELS: Record<string, string> = {
  CASH_IN: 'Entrada manual',
  CASH_OUT: 'Salida manual',
  SALE_PAYMENT: 'Cobro de venta',
  SALE_CHANGE: 'Cambio de venta',
  REFUND_SETTLEMENT: 'Liquidación de reembolso',
  DRIVER_HANDOVER: 'Efectivo de repartidor',
  SALE_MOVED_OUT: 'Venta movida a otra sucursal',
  SALE_MOVED_IN: 'Venta movida desde otra sucursal',
}

interface MovedRowLike {
  kind: string
  otherBranch?: { tenantId?: string | null; name?: string | null } | null
  otherFolio?: string | null
}

/** «Venta movida a Sucursal Norte» when the row names the other branch; the old label otherwise. */
export function movementTitle(movement: MovedRowLike): string {
  const name = text(movement.otherBranch?.name)
  if (name && movement.kind === 'SALE_MOVED_OUT') return `Venta movida a ${name}`
  if (name && movement.kind === 'SALE_MOVED_IN') return `Venta movida desde ${name}`
  return MOVEMENT_LABELS[movement.kind] ?? 'Movimiento'
}

/** «Folio en Norte: A-…» on a moved row with the other folio; null on every other row. */
export function movementOtherBranchLine(movement: MovedRowLike): string | null {
  if (movement.kind !== 'SALE_MOVED_OUT' && movement.kind !== 'SALE_MOVED_IN') return null
  const folio = text(movement.otherFolio)
  if (!folio) return null
  const name = text(movement.otherBranch?.name)
  return `Folio en ${name ? branchShort(name) : 'la otra sucursal'}: ${folio}`
}
