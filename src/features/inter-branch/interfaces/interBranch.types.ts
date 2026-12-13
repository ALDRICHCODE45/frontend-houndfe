/**
 * Handoff 76 §9.8 (linked-customers T3a): the accounts between branches that come from store credit used
 * across branches. Direction (§9 correction note): the store credit of a branch is THAT branch's debt
 * with the customer, so when Norte spends Centro's balance, Centro owes Norte. Debtor = the branch the
 * store credit came from; creditor = the branch that sold.
 */

export interface InterBranchRef {
  tenantId: string
  name: string
}

/** One pair that owes something (`netCents > 0`); pairs at 0 never come. Largest debt first. */
export interface InterBranchBalance {
  debtor: InterBranchRef
  creditor: InterBranchRef
  netCents: number
}

/**
 * `USE`: the creditor sold with the debtor's store credit. `REVERSAL`: a cancellation (same direction as
 * its USE). `SETTLEMENT`: the debtor paid the creditor (recorded, no money moved). A kind added later still
 * lists in neutral words.
 */
export type InterBranchMovementKind = 'USE' | 'REVERSAL' | 'SETTLEMENT' | (string & {})

export interface InterBranchMovement {
  id: string
  kind: InterBranchMovementKind
  amountCents: number
  debtor: InterBranchRef
  creditor: InterBranchRef
  /** The creditor's (selling branch) sale; `null` on SETTLEMENT. */
  sale: { id: string; folio: string | null } | null
  customer: { name: string } | null
  note: string | null
  by: { id: string; name: string } | null
  at: string
}

export interface InterBranchMovementsPage {
  items: InterBranchMovement[]
  nextCursor: string | null
}

export interface InterBranchSettlementPayload {
  debtorTenantId: string
  creditorTenantId: string
  amountCents: number
  note?: string
}

export interface InterBranchSettlementResult {
  movement: InterBranchMovement | null
  /** What the debtor still owes after it. */
  netCents: number
}
