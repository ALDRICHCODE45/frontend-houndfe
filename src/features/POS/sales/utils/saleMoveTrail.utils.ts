/**
 * ODD move-sale T3 (S4, S7; doc 79 §7, §11; board 06): the trail of a moved sale in words — the
 * result right after moving, the «Movida a / Movida desde» banners, the history entries and the
 * refusal of any action on a MOVED sale (422 SALE_MOVED). Copy is neutral Mexican Spanish with «tú».
 */
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import type { SaleMoveLink, SaleMoveWarning } from '../interfaces/sale-move.types'
import { branchShortName } from './saleMove.utils'
import type { SaleApprovalEvent } from './zeroPrice.utils'

// ── 422 SALE_MOVED from any action (doc 79 §11) ────────────────────────────────────────────────

export const SALE_MOVED_TITLE = 'Esta venta se movió a otra sucursal'
export const SALE_MOVED_TEXT = 'Quedó solo para consulta: ya no se puede cambiar aquí. No se cambió nada.'

/** The server refused because the sale is MOVED (`error`/`code` SALE_MOVED, or a typed error with that code). */
export function isSaleMovedError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  if ((error as { code?: unknown }).code === 'SALE_MOVED') return true
  const data = (error as { response?: { data?: { error?: unknown; code?: unknown } } }).response?.data
  return data?.error === 'SALE_MOVED' || data?.code === 'SALE_MOVED'
}

// ── Right after moving (board 06 «Venta movida a Sucursal Norte») ──────────────────────────────

/** What the origin page keeps from a move it just did (also across a reload of this tab). */
export interface SaleMoveDoneRecord {
  targetTenantId: string
  targetName: string | null
  targetSaleId: string | null
  targetFolio: string | null
  warnings: SaleMoveWarning[]
  confirmedByRead: boolean
}

export interface MoveDoneCopy {
  title: string
  lines: string[]
}

export function moveDoneCopy(done: SaleMoveDoneRecord): MoveDoneCopy {
  const full = done.targetName ?? 'la otra sucursal'
  const short = branchShortName(done.targetName)
  const lines: string[] = []
  if (done.targetFolio) lines.push(`Ahora es ${done.targetFolio} en ${short}.`)
  else lines.push(`Ya quedó en ${short} con un folio nuevo; búscala en sus ventas.`)
  if (done.warnings.includes('NEGATIVE_STOCK')) lines.push(`Aviso: un producto quedó con stock negativo en ${short}; queda anotado en su kardex.`)
  if (done.warnings.includes('IMAGES_NOT_COPIED')) lines.push(`Los productos copiados llegaron a ${short} sin imágenes: puedes subirlas allá.`)
  return { title: `Venta movida a ${full}`, lines }
}

const DONE_KEY = (tenantId: string, saleId: string) => `hf-sale-move-done:${tenantId}:${saleId}`

/** Kept in this tab only (sessionStorage), so a reload of the origin still offers «Ver venta en …». */
export function rememberMoveDone(tenantId: string, saleId: string, done: SaleMoveDoneRecord): void {
  try {
    globalThis.sessionStorage?.setItem(DONE_KEY(tenantId, saleId), JSON.stringify(done))
  } catch {
    // Storage full or blocked: the banner still shows what the sale itself says.
  }
}

export function readMoveDone(tenantId: string, saleId: string): SaleMoveDoneRecord | null {
  try {
    const raw = globalThis.sessionStorage?.getItem(DONE_KEY(tenantId, saleId))
    if (!raw) return null
    const value = JSON.parse(raw) as Partial<SaleMoveDoneRecord>
    if (typeof value.targetTenantId !== 'string') return null
    return {
      targetTenantId: value.targetTenantId,
      targetName: typeof value.targetName === 'string' ? value.targetName : null,
      targetSaleId: typeof value.targetSaleId === 'string' ? value.targetSaleId : null,
      targetFolio: typeof value.targetFolio === 'string' ? value.targetFolio : null,
      warnings: Array.isArray(value.warnings) ? value.warnings.filter((item): item is SaleMoveWarning => item === 'NEGATIVE_STOCK' || item === 'IMAGES_NOT_COPIED') : [],
      confirmedByRead: value.confirmedByRead === true,
    }
  } catch {
    return null
  }
}

// ── Banners (board 06) ─────────────────────────────────────────────────────────────────────────

export interface MoveBannerCopy {
  title: string
  lines: string[]
  /** Where «Ver en …» leads; null when the other sale cannot be read (no saleId) or is unknown. */
  open: { tenantId: string; saleId: string; label: string } | null
}

function byLine(link: SaleMoveLink | null): string | null {
  if (!link) return null
  const who = link.by?.name ? `La movió ${link.by.name}` : null
  const when = link.at ? `el ${formatShortDateTime(link.at)}` : null
  const parts = [who, when].filter(Boolean).join(' ')
  const reason = link.reason ? `Motivo: «${link.reason}».` : null
  return [parts ? `${parts}.` : null, reason].filter(Boolean).join(' ') || null
}

/**
 * The origin (status MOVED): «Esta venta se movió a Sucursal Norte», the new folio, who, when, why,
 * and that it is read-only. Uses `movedTo` (phase 4) or, before it, what this tab just moved.
 */
export function movedToBanner(
  movedTo: SaleMoveLink | null,
  done: SaleMoveDoneRecord | null,
  hereName: string | null,
): MoveBannerCopy {
  const branch = movedTo?.branchName ?? done?.targetName ?? null
  const short = branch ? branchShortName(branch) : null
  const folio = movedTo?.folio ?? done?.targetFolio ?? null
  const here = branchShortName(hereName)
  const lines: string[] = []
  if (folio && short) lines.push(`Ahora es ${folio} en ${short}.`)
  const by = byLine(movedTo)
  if (by) lines.push(by)
  lines.push(`Sus productos volvieron al stock de ${here} y ya no cuenta en sus reportes. Se conserva para consulta: no se puede cobrar, comentar, cancelar, reasignar ni volver a mover desde aquí.`)
  const tenantId = movedTo?.tenantId ?? done?.targetTenantId ?? null
  const saleId = movedTo ? movedTo.saleId : (done?.targetSaleId ?? null)
  return {
    title: branch ? `Esta venta se movió a ${branch}` : 'Esta venta se movió a otra sucursal',
    lines,
    open: tenantId && saleId ? { tenantId, saleId, label: `Ver en ${short ?? 'la otra sucursal'}` } : null,
  }
}

/** The destination (`movedFrom`, phase 4): «Viene de Sucursal Centro, donde era A-…». */
export function movedFromBanner(movedFrom: SaleMoveLink): MoveBannerCopy {
  const branch = movedFrom.branchName ?? 'otra sucursal'
  const short = branchShortName(movedFrom.branchName)
  const lines: string[] = []
  lines.push(movedFrom.folio ? `Viene de ${branch}, donde era ${movedFrom.folio}.` : `Viene de ${branch}.`)
  const by = byLine(movedFrom)
  if (by) lines.push(by)
  return {
    title: `Movida desde ${branch}`,
    lines,
    open: movedFrom.tenantId && movedFrom.saleId ? { tenantId: movedFrom.tenantId, saleId: movedFrom.saleId, label: `Ver en ${short}` } : null,
  }
}

/** Header badge: «Movida a Norte» (neutral, with words). */
export function movedBadgeLabel(movedTo: SaleMoveLink | null, done: SaleMoveDoneRecord | null): string {
  const branch = movedTo?.branchName ?? done?.targetName ?? null
  return branch ? `Movida a ${branchShortName(branch)}` : 'Movida a otra sucursal'
}

// ── History (doc 79 §7 «evento en las dos ventas») ─────────────────────────────────────────────

/** One history entry per side of the move the sale knows (`movedTo` / `movedFrom`). */
export function moveHistoryEvents(movedTo: SaleMoveLink | null, movedFrom: SaleMoveLink | null): SaleApprovalEvent[] {
  const events: SaleApprovalEvent[] = []
  if (movedFrom?.at) {
    events.push({
      id: 'move-from',
      kind: 'move',
      at: movedFrom.at,
      label: `Llegó movida desde ${movedFrom.branchName ?? 'otra sucursal'}${movedFrom.folio ? ` · era ${movedFrom.folio}` : ''}`,
      actor: movedFrom.by?.name ?? '',
      reason: movedFrom.reason ? `Motivo: ${movedFrom.reason}` : null,
    })
  }
  if (movedTo?.at) {
    events.push({
      id: 'move-to',
      kind: 'move',
      at: movedTo.at,
      label: `Movió la venta a ${movedTo.branchName ?? 'otra sucursal'}${movedTo.folio ? ` · ahora ${movedTo.folio}` : ''}`,
      actor: movedTo.by?.name ?? '',
      reason: movedTo.reason ? `Motivo: ${movedTo.reason}` : null,
    })
  }
  return events
}
