import type { SaleItem } from '../interfaces/sale.types'

/**
 * D9 + handoff 67 (zero-price-lines S3, S4, S6): a line priced $0.00 by the catalog — neither the
 * variant nor its parent product has a price — cannot be charged as is (`422 LINE_PRICE_MISSING`).
 * The cart offers two ways out per line: a manager approval held for the charge (S3) or «Cambiar
 * precio». Legitimate $0.00 lines are never announced: a manual price (handoff 44), the free unit of a
 * promotion (`rewardKind`), a line with a manual 100 % discount (it has a price before the discount),
 * and a line the backend already approved at $0.00 (`zeroPriceApproval`: gift or unpriced_approved).
 */

/** «Producto · Variante», or the product alone. */
export function saleLineLabel(item: Pick<SaleItem, 'productName' | 'variantName'>): string {
  return item.variantName ? `${item.productName} · ${item.variantName}` : item.productName
}

export type ZeroPriceLineState =
  | { kind: 'priced' }
  /** Needs «Pedir autorización» or «Cambiar precio» before the charge. */
  | { kind: 'unpriced' }
  /** A manager approved it in this POS; the approval goes with the next charge (can be withdrawn). */
  | { kind: 'unpriced-held'; approverName: string }
  /** The backend flag `unpriced_approved`. */
  | { kind: 'unpriced-approved'; approverName: string }
  /** The backend flag `gift` (S4). */
  | { kind: 'gift'; approverName: string }

export interface ZeroPriceLineContext {
  /** The charge reported the line in `LINE_PRICE_MISSING` (it may still show an old price). */
  missing?: boolean
  /** Who approved the line in this POS, when an approval is held for the charge. */
  heldApproverName?: string | null
}

function isCatalogZeroLine(item: SaleItem): boolean {
  return (
    item.unitPriceCents === 0 &&
    item.priceSource !== 'custom' &&
    !item.rewardKind &&
    !((item.prePriceCentsBeforeDiscount ?? 0) > 0)
  )
}

export function zeroPriceLineState(item: SaleItem, context: ZeroPriceLineContext = {}): ZeroPriceLineState {
  const flag = item.zeroPriceApproval
  if (flag?.kind === 'gift') return { kind: 'gift', approverName: flag.approverName }
  if (flag?.kind === 'unpriced_approved') return { kind: 'unpriced-approved', approverName: flag.approverName }
  if (!context.missing && !isCatalogZeroLine(item)) return { kind: 'priced' }
  if (context.heldApproverName) return { kind: 'unpriced-held', approverName: context.heldApproverName }
  return { kind: 'unpriced' }
}

/** The lines without price and without any approval (no context: by the draft alone). */
export function zeroPriceItems(items: readonly SaleItem[]): SaleItem[] {
  return items.filter((item) => zeroPriceLineState(item).kind === 'unpriced')
}

/**
 * The cart notice over the lines that still need an action; null when none does. UX audit 3.9
 * (system «Issue checklist»): a short pending item («1 producto sin precio») — the line itself says
 * «Sin precio en catálogo» and offers «Pedir autorización» and «Cambiar precio» (S6).
 * `needsAction` lets the POS count its held approvals and the lines the charge reported.
 */
export function zeroPriceBlockMessage(
  allItems: readonly SaleItem[],
  needsAction: (item: SaleItem) => boolean = (item) => zeroPriceLineState(item).kind === 'unpriced',
): string | null {
  const count = allItems.filter(needsAction).length
  if (count === 0) return null
  return `${count} ${count === 1 ? 'producto' : 'productos'} sin precio`
}

/** S8: the confirmed sale detail note of a line approved at $0.00. */
export interface ZeroPriceApprovalNote {
  /** Recheck N14: the kind picks the icon (gift or shield). */
  kind: 'gift' | 'unpriced_approved'
  /** «Regalo · Autorizó: <nombre>» or «Sin precio · Autorizó: <nombre>». */
  title: string
  /** «Motivo: <motivo>», or null when the manager wrote none. */
  reason: string | null
}

const APPROVAL_KIND_LABEL: Record<string, string> = { gift: 'Regalo', unpriced_approved: 'Sin precio' }

/**
 * S8: the note under a confirmed sale line, from `items[].zeroPriceApproval` of `GET /sales/:id`.
 * Lenient: absent, null or malformed (unknown kind, no name) reads null, so the line renders as usual.
 */
export function zeroPriceApprovalNote(flag: unknown): ZeroPriceApprovalNote | null {
  if (typeof flag !== 'object' || flag === null) return null
  const { kind, approverName, reason } = flag as Record<string, unknown>
  const label = typeof kind === 'string' ? APPROVAL_KIND_LABEL[kind] : undefined
  if (!label || typeof approverName !== 'string' || approverName.trim() === '') return null
  return {
    kind: kind as 'gift' | 'unpriced_approved',
    title: `${label} · Autorizó: ${approverName}`,
    reason: typeof reason === 'string' && reason.trim() !== '' ? `Motivo: ${reason}` : null,
  }
}

/** UX audit 4.3: one history entry per line a manager authorized at $0.00. */
export interface SaleApprovalEvent {
  id: string
  /** ODD move-sale T3: `move` is a «Movida a / Movida desde» entry (doc 79 §7), not an approval. */
  kind: 'gift' | 'unpriced_approved' | 'move'
  /** The sale's confirmation time: line approvals are sent with the charge. */
  at: string
  /** «Autorizó regalo · Arnés · Chico» or «Autorizó vender sin precio · Collar». */
  label: string
  actor: string
  reason: string | null
}

const APPROVAL_EVENT_VERB: Record<string, string> = {
  gift: 'Autorizó regalo',
  unpriced_approved: 'Autorizó vender sin precio',
}

/** The history entries of the approved lines of a confirmed sale (lenient like the line note). */
export function saleApprovalEvents(
  items: readonly { productName: string; variantName?: string | null; zeroPriceApproval?: unknown }[],
  at: string | null | undefined,
): SaleApprovalEvent[] {
  if (!at) return []
  return items.flatMap((item, index) => {
    const note = zeroPriceApprovalNote(item.zeroPriceApproval)
    if (!note) return []
    const flag = item.zeroPriceApproval as { kind: string; approverName: string }
    return [
      {
        id: `approval-${index}`,
        kind: note.kind,
        at,
        label: `${APPROVAL_EVENT_VERB[flag.kind]} · ${saleLineLabel({ productName: item.productName, variantName: item.variantName ?? null })}`,
        actor: flag.approverName,
        reason: note.reason,
      },
    ]
  })
}
