/**
 * customer-credit T1 (handoff 52 §2, 70 §8.2, 72 §5.2): one charge may need more than one manager
 * approval — the $0.00 total (`reason` + `approval`), stock held by deferred sales
 * (`reservedStockApproval`) and the customer's credit (`creditApproval`). The server answers one
 * refusal at a time, so the approvals already granted for the charge are kept here while the next
 * one is asked, and every later re-send of that charge carries all of them.
 *
 * Security (risk item 2): the PINs live ONLY in this plain, non-reactive map — never in reactive
 * state, props, a query/mutation cache, a URL, a toast or a log. Each body gets fresh copies (the
 * caller blanks them once the request ends). Dropped on success, on any non-approval outcome, when
 * the cashier cancels the approval step, and when the POS view goes away.
 */
import { onScopeDispose } from 'vue'
import type { ManagerApproval } from '../interfaces/approval.types'

export interface ChargeApprovalFields {
  reason?: string
  approval?: ManagerApproval
  reservedStockApproval?: ManagerApproval
  creditApproval?: ManagerApproval
}

const APPROVAL_KEYS = ['approval', 'reservedStockApproval', 'creditApproval'] as const

const copy = (approval: ManagerApproval): ManagerApproval => ({
  approverUserId: approval.approverUserId,
  pin: approval.pin,
})

/** The charge body without any approval or PIN (what an approval dialog may hold as its `body`). */
export function withoutChargeApprovals<T extends object>(
  body: T,
): Omit<T, 'reason' | 'approval' | 'reservedStockApproval' | 'creditApproval' | 'unpricedLineApprovals'> {
  const {
    reason: _reason,
    approval: _approval,
    reservedStockApproval: _reserved,
    creditApproval: _credit,
    unpricedLineApprovals: _lines,
    ...rest
  } = body as T & ChargeApprovalFields & { unpricedLineApprovals?: unknown }
  return rest
}

export function useChargeApprovalChain() {
  const held = new Map<string, ChargeApprovalFields>()

  /** Keep every approval a sent body carried. Call it BEFORE the body's PINs are blanked. */
  function keep(saleId: string, sent: ChargeApprovalFields) {
    const current = held.get(saleId) ?? {}
    for (const key of APPROVAL_KEYS) {
      const approval = sent[key]
      if (approval?.pin) current[key] = copy(approval)
    }
    if (sent.approval?.pin && typeof sent.reason === 'string') current.reason = sent.reason
    held.set(saleId, current)
  }

  /** A fresh body: the held approvals (fresh copies) plus the given body, whose own fields win. */
  function attach<T extends object>(saleId: string, body: T): T & ChargeApprovalFields {
    const current = held.get(saleId)
    if (!current) return { ...body }
    const extra: ChargeApprovalFields = {}
    for (const key of APPROVAL_KEYS) {
      const approval = current[key]
      if (approval) extra[key] = copy(approval)
    }
    if (current.reason !== undefined && extra.approval) extra.reason = current.reason
    return { ...extra, ...body }
  }

  function has(saleId: string): boolean {
    return held.has(saleId)
  }

  function holds(saleId: string, key: (typeof APPROVAL_KEYS)[number]): boolean {
    return !!held.get(saleId)?.[key]
  }

  /** Handoff 72 §14: drop only the approval a PIN failure named (`approval` takes its `reason`). */
  function forget(saleId: string, key: (typeof APPROVAL_KEYS)[number]) {
    const current = held.get(saleId)
    const approval = current?.[key]
    if (!current || !approval) return
    approval.pin = ''
    delete current[key]
    if (key === 'approval') delete current.reason
    if (!APPROVAL_KEYS.some((name) => current[name])) held.delete(saleId)
  }

  function drop(saleId: string) {
    const current = held.get(saleId)
    if (!current) return
    for (const key of APPROVAL_KEYS) {
      const approval = current[key]
      if (approval) approval.pin = ''
    }
    held.delete(saleId)
  }

  function dropAll() {
    for (const saleId of [...held.keys()]) drop(saleId)
  }

  onScopeDispose(dropAll)

  return { keep, attach, has, holds, forget, drop, dropAll }
}
