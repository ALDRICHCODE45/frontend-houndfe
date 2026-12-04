/**
 * T4i (pos-sale-ux-redesign S11, handoff 44 §6) — removing a promotion from a draft.
 *
 * T4g (L20, handoff 43 §method, 44 §6.2): the draft says how each applied promotion got there
 * (`method` on `appliedOrderPromotion` / `items[].appliedPromotion`):
 *   MANUAL    → the cashier opted it in: ✕ always, no permission, no reason, empty-body DELETE.
 *   AUTOMATIC → exclusion: ✕ only with `delete:SalePromotion`, and a reason (3–200).
 *   null      → not a promotion (cashier discount / deleted promotion): no promotion ✕.
 * A draft from before the field (`undefined`) keeps the automatic rule.
 */
import { REASON_MAX, REASON_MIN } from '../approval/managerApproval'
import type { PromotionMethod } from '../../interfaces/sale.types'

export const PROMOTION_REMOVAL_REASONS = ['Cliente no aplica', 'Error de captura', 'Autorizado por gerente'] as const

export const PROMOTION_REASON_MIN = REASON_MIN
export const PROMOTION_REASON_MAX = REASON_MAX

export interface PromotionRemovalGate {
  /** The user holds `delete:SalePromotion`. */
  canRemoveAutomatic: boolean
}

/** The safe default for components mounted without the real gate: no automatic removal. */
export const NO_PROMOTION_REMOVAL: Readonly<PromotionRemovalGate> = Object.freeze({ canRemoveAutomatic: false })

/** Whether the ✕ of `promotionId` is offered, given its `method` (`undefined` = old draft). */
export function canRemovePromotion(
  promotionId: string | null | undefined,
  method: PromotionMethod | undefined,
  gate: PromotionRemovalGate,
): boolean {
  if (!promotionId || method === null) return false
  if (method === 'MANUAL') return true
  return gate.canRemoveAutomatic
}

/** MANUAL = plain opt-out (confirm, empty body); anything else = exclusion (reason dialog). */
export function promotionRemovalFlow(method: PromotionMethod | undefined): 'opt-out' | 'exclusion' {
  return method === 'MANUAL' ? 'opt-out' : 'exclusion'
}

function responseOf(error: unknown): { status: number; code: string } | null {
  if (!error || typeof error !== 'object') return null
  const response = (error as { response?: { status?: unknown; data?: unknown } }).response
  if (!response || typeof response.status !== 'number') return null
  const data = response.data && typeof response.data === 'object' ? (response.data as Record<string, unknown>) : {}
  return { status: response.status, code: typeof data.error === 'string' ? data.error : '' }
}

const REASON_REQUIRED = `Escribe el motivo para quitar la promoción (de ${REASON_MIN} a ${REASON_MAX} caracteres).`

/** Spanish copy for a rejected removal (§6.2 «Errors»). */
export function promotionRemovalErrorMessage(error: unknown): string {
  const response = responseOf(error)
  if (response?.code === 'INSUFFICIENT_PERMISSIONS' || response?.status === 403) {
    return 'No tienes permiso para quitar promociones automáticas. Pide a un gerente que la quite.'
  }
  if (response?.code === 'PROMOTION_EXCLUSION_REASON_REQUIRED' || response?.status === 400) return REASON_REQUIRED
  if (response?.code === 'PROMOTION_NOT_FOUND') return 'Esta promoción ya no existe. Actualiza la venta.'
  return 'No se pudo quitar la promoción. Revisa tu conexión e intenta de nuevo.'
}

/** Spanish copy for a rejected «Volver a aplicar» (§6.3). */
export function promotionRestoreErrorMessage(error: unknown): string {
  if (responseOf(error)?.status === 403) return 'No tienes permiso para volver a aplicar promociones.'
  return 'No se pudo volver a aplicar la promoción. Revisa tu conexión e intenta de nuevo.'
}
