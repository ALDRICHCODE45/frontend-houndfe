/**
 * interBranchCopy.ts — every sentence of «Cuentas entre sucursales» (handoff 76 §9.8, linked-customers T3a).
 *
 * DIRECTION (§9 correction note, Risk item 1): debtor = the branch whose store credit was used (it owed
 * that money to the customer), creditor = the branch that sold. «Centro le debe $200.00 a Norte» when
 * Norte spent $200.00 of Centro's balance. Every sentence takes the names from `debtor` / `creditor` of
 * the server row, never from the session branch, so the words cannot invert.
 */
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import type { InterBranchBalance, InterBranchMovement, InterBranchRef } from '../interfaces/interBranch.types'

export const SETTLEMENT_PERMISSION_LABEL = 'Registrar liquidaciones entre sucursales'
export const BALANCES_PERMISSION_LABEL = 'Ver lo que se deben las sucursales'
export const SETTLEMENT_NOTE_MAX = 500

type Pair = Pick<InterBranchBalance, 'debtor' | 'creditor'>

/** «Sucursal Centro le debe $200.00 a Sucursal Norte». */
export function balanceSentence(row: InterBranchBalance): string {
  return `${row.debtor.name} le debe ${formatCentsMXN(row.netCents)} a ${row.creditor.name}`
}

/** The headline of a movement, in the direction of its row. */
export function movementSentence(row: InterBranchMovement): string {
  const amount = formatCentsMXN(row.amountCents)
  switch (row.kind) {
    case 'USE':
      return `${row.creditor.name} usó ${amount} del saldo a favor de ${row.debtor.name}`
    case 'REVERSAL':
      return `Se canceló un uso de ${amount} del saldo a favor de ${row.debtor.name} en ${row.creditor.name}`
    case 'SETTLEMENT':
      return `${row.debtor.name} le pagó ${amount} a ${row.creditor.name}`
    default:
      return `Movimiento de ${amount} entre ${row.debtor.name} y ${row.creditor.name}`
  }
}

/** The consequence line under the headline. */
export function movementDetail(row: InterBranchMovement): string | null {
  switch (row.kind) {
    case 'USE':
      return `Ahora ${row.debtor.name} le debe esto a ${row.creditor.name}.`
    case 'REVERSAL':
      return `${row.debtor.name} ya no le debe esto a ${row.creditor.name}.`
    case 'SETTLEMENT':
      return row.note ? `Liquidación registrada: ${row.note}` : 'Liquidación registrada.'
    default:
      return null
  }
}

/** The signed figure of the movement, seen from the debt: USE adds, REVERSAL and SETTLEMENT take off. */
export function movementFigure(row: InterBranchMovement): string {
  const amount = formatCentsMXN(row.amountCents)
  return row.kind === 'REVERSAL' || row.kind === 'SETTLEMENT' ? `−${amount}` : amount
}

export function movementKindLabel(kind: InterBranchMovement['kind']): string {
  if (kind === 'USE') return 'Uso de saldo'
  if (kind === 'REVERSAL') return 'Cancelación'
  if (kind === 'SETTLEMENT') return 'Liquidación'
  return 'Movimiento'
}

export const pairKey = (pair: Pair) => `${pair.debtor.tenantId}→${pair.creditor.tenantId}`

/** True when the movement belongs to the pair of branches, in either direction. */
export function movementInPair(row: InterBranchMovement, a: InterBranchRef, b: InterBranchRef): boolean {
  const ids = [row.debtor.tenantId, row.creditor.tenantId]
  return ids.includes(a.tenantId) && ids.includes(b.tenantId)
}

export function settlementDialogCopy(row: InterBranchBalance) {
  return {
    title: 'Registrar liquidación',
    question: `¿${row.debtor.name} ya le pagó a ${row.creditor.name}?`,
    owes: `Hoy ${balanceSentence(row)}.`,
    recordOnly:
      'Esto solo deja registrado el pago entre sucursales: no mueve dinero de ninguna caja ni saldo a favor de clientes.',
  }
}

/**
 * The line after a settlement. L13-F3: a missing net (`null`) is unknown — said neutrally, never as
 * «Ya no le debe nada».
 */
export function settledSentence(row: Pair, amountCents: number, netCents: number | null): string {
  const head = `Se registró: ${row.debtor.name} le pagó ${formatCentsMXN(amountCents)} a ${row.creditor.name}.`
  if (netCents === null) return `${head} Revisa arriba lo que queda pendiente.`
  return `${head} ${netCents > 0 ? `Todavía le debe ${formatCentsMXN(netCents)}.` : 'Ya no le debe nada.'}`
}

export function settlementAmountError(amountCents: number | null, row: InterBranchBalance): string | null {
  if (amountCents === null || amountCents <= 0) return 'Escribe un monto mayor a $0.00.'
  if (amountCents > row.netCents) {
    return `No puede pasar de ${formatCentsMXN(row.netCents)}, lo que ${row.debtor.name} le debe hoy a ${row.creditor.name}.`
  }
  return null
}

interface ApiErrorShape {
  response?: { status?: number; data?: Record<string, unknown> }
}

function netCentsOf(data: Record<string, unknown>): number | null {
  const details = data.details && typeof data.details === 'object' ? (data.details as Record<string, unknown>) : {}
  const raw = details.netCents ?? data.netCents
  return typeof raw === 'number' && Number.isSafeInteger(raw) && raw >= 0 ? raw : null
}

/** The current net of a 422 SETTLEMENT_EXCEEDS_BALANCE (to refresh the dialog), `null` otherwise. */
export function settlementExceededNet(error: unknown): number | null {
  const data = (error as ApiErrorShape | null)?.response?.data
  if (!data || data.error !== 'SETTLEMENT_EXCEEDS_BALANCE') return null
  return netCentsOf(data) ?? 0
}

export function settlementErrorMessage(error: unknown, row: Pair): string {
  const response = (error as ApiErrorShape | null)?.response
  const data = response?.data ?? {}
  if (data.error === 'SETTLEMENT_EXCEEDS_BALANCE') {
    const net = netCentsOf(data) ?? 0
    return net > 0
      ? `No se registró: hoy ${row.debtor.name} le debe ${formatCentsMXN(net)} a ${row.creditor.name} y el monto pasa de eso. Revisa el monto.`
      : `No se registró: hoy ${row.debtor.name} no le debe nada a ${row.creditor.name}.`
  }
  if (response?.status === 403) {
    return `No se registró: necesitas el permiso «${SETTLEMENT_PERMISSION_LABEL}» en ${row.debtor.name} o en ${row.creditor.name}.`
  }
  if (response?.status === 400) return 'No se registró: revisa el monto y la nota (hasta 500 caracteres).'
  return 'No se pudo registrar la liquidación. Revisa tu conexión e intenta de nuevo.'
}
