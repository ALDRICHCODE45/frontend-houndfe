/**
 * sharedCustomerMoney.ts — the words of the shared credit (handoff 76 §9.6) and the per-branch store
 * credit (§9.7) on the customer page (linked-customers T3a). Pure. Both blocks exist only with their
 * business switch on and a real link group; without them the callers render exactly as before.
 *
 * Shared credit: the debt that counts is the customer's in every linked branch, against THIS branch's
 * limit, days and policy («Límite de esta sucursal»). Payments stay per branch.
 */
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import type { CustomerCreditBlock, LinkedStoreCredit } from '../interfaces/customer.types'
import type { StoreCreditMovement } from '../interfaces/customer-store-credit.types'
import { daysLabel, NO_CREDIT_TEXT, NO_LIMIT_TEXT } from './customerCredit'

export const SHARED_CREDIT_TITLE = 'Deuda en todas las sucursales vinculadas'
export const SHARED_CREDIT_LIMIT_NOTE = 'Límite de esta sucursal'

export interface SharedCreditRow {
  key: string
  name: string
  here: boolean
  debt: string
  overdue: string | null
}

export interface SharedCreditView {
  title: string
  debt: string
  overdue: string | null
  available: string
  limitNote: string | null
  term: string
  overLimit: string | null
  rows: SharedCreditRow[]
}

const overdueText = (cents: number) => (cents > 0 ? `Vencido: ${formatCentsMXN(cents)}` : null)

/** `null` without `credit.shared`: the card then keeps its per-branch reading. */
export function sharedCreditView(credit: CustomerCreditBlock, hereName: string): SharedCreditView | null {
  const shared = credit.shared
  if (!shared) return null
  const limit = credit.enabled ? credit.limitCents : null
  // L13-F4: the available is the server's (this limit − the group debt, computed there), never
  // recomputed here; unknown (`null`) reads «—», never $0.00. A negative one is the excess.
  const serverAvailable = shared.availableCents
  let available = NO_CREDIT_TEXT
  if (credit.enabled) {
    const amount = serverAvailable === null ? '—' : formatCentsMXN(Math.max(0, serverAvailable))
    available = limit === null ? NO_LIMIT_TEXT : `Disponible: ${amount} de ${formatCentsMXN(limit)}`
  }
  const over = limit === null || serverAvailable === null ? 0 : -serverAvailable
  return {
    title: SHARED_CREDIT_TITLE,
    debt: formatCentsMXN(shared.openDebtCents),
    overdue: overdueText(shared.overdueDebtCents),
    available,
    limitNote: limit === null ? null : SHARED_CREDIT_LIMIT_NOTE,
    term: `Plazo: ${daysLabel(credit.days)}`,
    overLimit: over > 0 ? `La deuda total pasa el límite de esta sucursal por ${formatCentsMXN(over)}` : null,
    rows: [
      { key: 'here', name: hereName, here: true, debt: formatCentsMXN(credit.openDebtCents), overdue: overdueText(credit.overdueDebtCents) },
      ...shared.branches.map((branch) => ({
        key: branch.tenantId ?? 'others',
        name: branch.name,
        here: false,
        debt: formatCentsMXN(branch.openDebtCents),
        overdue: overdueText(branch.overdueDebtCents),
      })),
    ],
  }
}

export interface LinkedStoreCreditRow {
  tenantId: string
  name: string
  amount: string
  here: boolean
}

/** The usable total and one row per branch, the current branch first («Aquí»). */
export function linkedStoreCreditView(linked: LinkedStoreCredit): { total: string; rows: LinkedStoreCreditRow[] } {
  const rows = linked.branches.map((branch) => ({
    tenantId: branch.tenantId,
    name: branch.name,
    amount: formatCentsMXN(branch.balanceCents),
    here: branch.current,
  }))
  rows.sort((a, b) => Number(b.here) - Number(a.here))
  return { total: formatCentsMXN(linked.totalAvailableCents), rows }
}

/** «Venta N-12 de Sucursal Norte» for a ledger row whose sale is another branch's; `null` otherwise. */
export function otherBranchSaleText(sale: StoreCreditMovement['sale']): string | null {
  if (!sale?.branch) return null
  return `Venta ${sale.folio} de ${sale.branch.name}`
}
