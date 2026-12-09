/**
 * zero-price-lines T2 (handoff 67 S3, S6): manager approvals of lines without price, held for the charge.
 *
 * «Pedir autorización» on a line collects the approver and PIN; nothing is sent then. The next
 * `POST /sales/drafts/:id/charge` carries `unpricedLineApprovals: [{ itemId, approval, reason? }]`, and
 * the backend validates each PIN at that moment. The cashier can withdraw an approval before charging.
 *
 * Security (risk item 2): the PIN lives ONLY in a plain, non-reactive map owned by this composable —
 * never in reactive state, props, a query/mutation cache, a URL, a toast or a log. Each charge body
 * gets fresh copies (blanked by the caller once the request ends). Held approvals are dropped when the
 * sale is charged or discarded, when their line disappears or gets a price, after a PIN error, and when
 * the POS view goes away.
 *
 * Browser recheck N8: so a reload never drops an approval silently, a PIN-free marker (sale id → line
 * ids, nothing else) is kept in sessionStorage while an approval is held. A new POS instance that
 * finds markers it has no PIN for reports those lines as `approvalLost` until they are asked again,
 * get a price, or leave the sale.
 */
import { onScopeDispose, ref, watch, type Ref } from 'vue'
import type { ManagerApproval } from '../interfaces/approval.types'
import type { Sale, SaleItem, UnpricedLineApprovalEntry } from '../interfaces/sale.types'
import {
  approvalErrorMessage,
  normalizeReason,
  readApprovalError,
  readApprovalTarget,
} from '../components/approval/managerApproval'
import { saleLineLabel, zeroPriceLineState, type ZeroPriceLineState } from '../utils/zeroPrice.utils'
import {
  linePriceMissingMessage,
  readLinePriceMissing,
  readUnpricedApprovalNotApplicable,
  unpricedNotApplicableMessage,
} from '../utils/zeroPriceChargeErrors.utils'

interface HeldApproval {
  approverUserId: string
  pin: string
  reason?: string
}

export interface ZeroPriceChargeOutcome {
  title: string
  description: string
  /** Only when the draft the cashier sees is known to be stale (never for LINE_PRICE_MISSING). */
  reloadDrafts: boolean
}

/** Approval codes that can come from a line approval at the charge (the others never do). */
const LINE_APPROVAL_CODES = new Set(['APPROVAL_NOT_ALLOWED', 'APPROVAL_PIN_NOT_SET', 'APPROVAL_PIN_INVALID', 'APPROVAL_PIN_LOCKED'])

/** sessionStorage key of the PIN-free markers: `{ [saleId]: itemId[] }`. */
export const HELD_APPROVALS_STORAGE_KEY = 'hf-pos-held-line-approvals'

type LineMarkers = Record<string, string[]>

function readMarkers(): LineMarkers {
  try {
    const raw = globalThis.sessionStorage?.getItem(HELD_APPROVALS_STORAGE_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : {}
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const markers: LineMarkers = {}
    for (const [saleId, ids] of Object.entries(parsed as Record<string, unknown>)) {
      const valid = Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []
      if (valid.length > 0) markers[saleId] = valid
    }
    return markers
  } catch {
    return {}
  }
}

function writeMarkers(markers: LineMarkers) {
  try {
    globalThis.sessionStorage?.setItem(HELD_APPROVALS_STORAGE_KEY, JSON.stringify(markers))
  } catch {
    // Storage full or blocked: the approval still works, only the reload notice is lost.
  }
}

const APPROVED_KINDS: ReadonlySet<ZeroPriceLineState['kind']> = new Set(['gift', 'unpriced-held', 'unpriced-approved'])

export function useUnpricedLineApprovals(drafts: Readonly<Ref<Sale[]>>) {
  const secrets = new Map<string, Map<string, HeldApproval>>()
  /** saleId → itemId → who approved (display only). */
  const approverNames = ref<Record<string, Record<string, string>>>({})
  /**
   * saleId → line id → the unit price the line showed when the last charge reported it in
   * LINE_PRICE_MISSING. The flag lasts only while the draft shows that same price: a reprice (or a
   * catalog price on a $0.00 line) clears it, so no stale «Pedir autorización» / NOT_APPLICABLE cycle.
   */
  const missingIds = ref<Record<string, Record<string, number>>>({})
  /** Lines held by an earlier POS instance (a reload): their PIN is gone, so they ask again. */
  const lost = ref<LineMarkers>(readMarkers())
  writeMarkers({})

  function syncMarkers() {
    const markers: LineMarkers = {}
    for (const [saleId, held] of secrets) if (held.size > 0) markers[saleId] = [...held.keys()]
    writeMarkers(markers)
  }

  function clearLost(saleId: string, itemIds: readonly string[]) {
    const current = lost.value[saleId]
    if (!current) return
    const kept = current.filter((id) => !itemIds.includes(id))
    const next = { ...lost.value }
    if (kept.length === 0) delete next[saleId]
    else next[saleId] = kept
    lost.value = next
  }

  function approvalLost(saleId: string, itemId: string): boolean {
    return lost.value[saleId]?.includes(itemId) ?? false
  }

  function draftOf(saleId: string): Sale | undefined {
    return drafts.value.find((draft) => draft.id === saleId)
  }

  function blank(entry: HeldApproval | undefined) {
    if (entry) entry.pin = ''
  }

  function drop(saleId: string, itemIds: readonly string[]) {
    const held = secrets.get(saleId)
    const names = { ...(approverNames.value[saleId] ?? {}) }
    for (const itemId of itemIds) {
      blank(held?.get(itemId))
      held?.delete(itemId)
      delete names[itemId]
    }
    if (held && held.size === 0) secrets.delete(saleId)
    const next = { ...approverNames.value }
    if (Object.keys(names).length === 0) delete next[saleId]
    else next[saleId] = names
    approverNames.value = next
    syncMarkers()
  }

  function heldItemIds(saleId: string): string[] {
    return [...(secrets.get(saleId)?.keys() ?? [])]
  }

  function hold(saleId: string, itemId: string, approval: ManagerApproval, approverName: string, reason?: string) {
    const trimmed = reason === undefined ? '' : normalizeReason(reason)
    const entry: HeldApproval = { approverUserId: approval.approverUserId, pin: approval.pin }
    if (trimmed) entry.reason = trimmed
    const held = secrets.get(saleId) ?? new Map<string, HeldApproval>()
    blank(held.get(itemId))
    held.set(itemId, entry)
    secrets.set(saleId, held)
    approverNames.value = {
      ...approverNames.value,
      [saleId]: { ...(approverNames.value[saleId] ?? {}), [itemId]: approverName },
    }
    clearLost(saleId, [itemId])
    syncMarkers()
  }

  function withdraw(saleId: string, itemId: string) {
    drop(saleId, [itemId])
  }

  /** Every approval held for the sale goes (asked again from the cart); reported lines stay flagged. */
  function withdrawAll(saleId: string) {
    drop(saleId, heldItemIds(saleId))
  }

  /** The sale was charged or discarded: nothing of it is kept. */
  function forgetSale(saleId: string) {
    drop(saleId, heldItemIds(saleId))
    if (missingIds.value[saleId]) {
      const next = { ...missingIds.value }
      delete next[saleId]
      missingIds.value = next
    }
  }

  function isMissing(saleId: string, itemId: string): boolean {
    return missingIds.value[saleId]?.[itemId] !== undefined
  }

  function lineState(saleId: string, item: SaleItem): ZeroPriceLineState {
    return zeroPriceLineState(item, {
      missing: isMissing(saleId, item.id),
      heldApproverName: approverNames.value[saleId]?.[item.id] ?? null,
    })
  }

  /** Some line of the sale still needs an approval or a price (the server stays the authority). */
  function hasUnapproved(saleId: string): boolean {
    return draftOf(saleId)?.items.some((item) => lineState(saleId, item).kind === 'unpriced') ?? false
  }

  /**
   * Every line is a gift or a line without price approved (held for this charge or saved): a $0.00
   * total then needs no total approval (handoff 67 S5, owner decision 2026-12-09). The server stays
   * the authority: ZERO_TOTAL_APPROVAL_REQUIRED still opens the PIN.
   */
  function allLinesApproved(saleId: string): boolean {
    const items = draftOf(saleId)?.items ?? []
    return items.length > 0 && items.every((item) => APPROVED_KINDS.has(lineState(saleId, item).kind))
  }

  /** The charge body plus fresh copies of the held approvals; unchanged when there are none. */
  function withLineApprovals<T extends object>(
    saleId: string,
    payload: T,
  ): T & { unpricedLineApprovals?: UnpricedLineApprovalEntry[] } {
    const held = secrets.get(saleId)
    if (!held || held.size === 0) return { ...payload }
    const unpricedLineApprovals = [...held.entries()].map(([itemId, entry]) => ({
      itemId,
      approval: { approverUserId: entry.approverUserId, pin: entry.pin },
      ...(entry.reason ? { reason: entry.reason } : {}),
    }))
    return { ...payload, unpricedLineApprovals }
  }

  /**
   * The zero-price charge errors (handoff 67); null for any other error. Updates the held state:
   * LINE_PRICE_MISSING marks the reported lines, NOT_APPLICABLE drops those approvals. A PIN error with
   * `approvalTarget: LINE` (handoff 72 §14) drops only the reported lines (`lineIds`) and names their
   * approver and products; a PIN error of another approval is not a line error (`null`); without
   * `approvalTarget` (older backend) a PIN error of a sent line approval drops them all.
   */
  function handleChargeError(saleId: string, error: unknown, sentBody?: object): ZeroPriceChargeOutcome | null {
    const missing = readLinePriceMissing(error)
    if (missing) {
      const items = draftOf(saleId)?.items ?? []
      const snapshot: Record<string, number> = {}
      for (const entry of missing) {
        snapshot[entry.itemId] = items.find((item) => item.id === entry.itemId)?.unitPriceCents ?? 0
      }
      missingIds.value = { ...missingIds.value, [saleId]: snapshot }
      return { title: 'Cobro no completado', description: linePriceMissingMessage(missing), reloadDrafts: false }
    }

    const notApplicable = readUnpricedApprovalNotApplicable(error)
    if (notApplicable) {
      const description = unpricedNotApplicableMessage(notApplicable, draftOf(saleId)?.items ?? [])
      drop(saleId, notApplicable.map((entry) => entry.itemId))
      return { title: 'Cobro no completado', description, reloadDrafts: true }
    }

    const sentLines = (sentBody as { unpricedLineApprovals?: unknown[] } | undefined)?.unpricedLineApprovals ?? []
    const approvalError = readApprovalError(error)
    if (approvalError && sentLines.length > 0 && LINE_APPROVAL_CODES.has(approvalError.code)) {
      const target = readApprovalTarget(error)
      if (target && target.target !== 'LINE') return null
      if (target) {
        const ids = target.lineIds.filter((id) => heldItemIds(saleId).includes(id))
        const lineNames = [...new Set(ids.map((id) => approverNames.value[saleId]?.[id]).filter((name): name is string => !!name))]
        const items = draftOf(saleId)?.items ?? []
        const labels = ids
          .map((id) => items.find((item) => item.id === id))
          .filter((item): item is SaleItem => !!item)
          .map((item) => `«${saleLineLabel(item)}»`)
        const message = approvalErrorMessage(approvalError, lineNames.length === 1 ? { approverName: lineNames[0] } : {})
        drop(saleId, ids)
        const what = labels.length > 0 ? `de ${labels.join(', ')}` : 'de los productos sin precio'
        return {
          title: 'Autorización no válida',
          description: `${message} Pide de nuevo la autorización ${what} y vuelve a cobrar.`,
          reloadDrafts: false,
        }
      }
      const names = [...new Set(Object.values(approverNames.value[saleId] ?? {}))]
      const message = approvalErrorMessage(approvalError, names.length === 1 ? { approverName: names[0] } : {})
      drop(saleId, heldItemIds(saleId))
      return {
        title: 'Autorización no válida',
        description: `${message} Pide de nuevo la autorización de los productos sin precio.`,
        reloadDrafts: false,
      }
    }
    return null
  }

  // A held approval or a reported line only lives while its line still needs it.
  watch(drafts, (current) => {
    const byId = new Map(current.map((draft) => [draft.id, draft]))
    // A lost marker goes once its line no longer needs an approval (the list must be loaded to know).
    if (current.length > 0) {
      for (const [saleId, itemIds] of Object.entries(lost.value)) {
        const draft = byId.get(saleId)
        const resolved = itemIds.filter((itemId) => {
          const item = draft?.items.find((candidate) => candidate.id === itemId)
          return !item || zeroPriceLineState(item).kind !== 'unpriced'
        })
        if (resolved.length > 0) clearLost(saleId, resolved)
      }
    }
    for (const saleId of new Set([...secrets.keys(), ...Object.keys(missingIds.value)])) {
      const draft = byId.get(saleId)
      if (!draft) {
        forgetSale(saleId)
        continue
      }
      const items = new Map(draft.items.map((item) => [item.id, item]))
      const reported = missingIds.value[saleId]
      if (reported) {
        const kept = Object.fromEntries(
          Object.entries(reported).filter(([id, priceWhenReported]) => {
            const item = items.get(id)
            return (
              !!item &&
              item.priceSource !== 'custom' &&
              !item.zeroPriceApproval &&
              item.unitPriceCents === priceWhenReported
            )
          }),
        )
        if (Object.keys(kept).length !== Object.keys(reported).length) {
          missingIds.value = { ...missingIds.value, [saleId]: kept }
        }
      }
      const stale = heldItemIds(saleId).filter((itemId) => {
        const item = items.get(itemId)
        return !item || zeroPriceLineState(item, { missing: isMissing(saleId, itemId) }).kind !== 'unpriced'
      })
      if (stale.length > 0) drop(saleId, stale)
    }
  })

  onScopeDispose(() => {
    for (const held of secrets.values()) held.forEach(blank)
    secrets.clear()
  })

  return {
    hold,
    withdraw,
    withdrawAll,
    forgetSale,
    lineState,
    hasUnapproved,
    allLinesApproved,
    withLineApprovals,
    handleChargeError,
    approvalLost,
  }
}
