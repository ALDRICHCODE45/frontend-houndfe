/**
 * storeCreditForm.ts — the customer page's «Saldo a favor» forms and texts (handoff 74 §8.1–§8.3,
 * §11; bot-cancellations-refunds T6). Pure: the dialogs hold the state, this builds the bodies,
 * the field errors and the server messages.
 */
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { readCustomerMoved } from '@/features/POS/sales/utils/customerMovedError'
import { clabeDigits, validateClabe } from '@/core/shared/payments/clabe'
import {
  readStoreCreditError,
  storeCreditAvailableMessage,
  storeCreditErrorMessage,
} from '@/core/shared/payments/storeCredit'
import type {
  StoreCreditAdjustmentPayload,
  StoreCreditMovement,
  StoreCreditPayoutPayload,
} from '../interfaces/customer-store-credit.types'

export const STORE_CREDIT_REASON_MAX = 500
export const STORE_CREDIT_HOLDER_MIN = 2
export const STORE_CREDIT_HOLDER_MAX = 120

export type AdjustmentDirection = 'add' | 'subtract'

/** §8.2: «Agregar» / «Restar», a segmented control (no checkboxes). */
export const ADJUSTMENT_DIRECTION_ITEMS = [
  { label: 'Agregar', value: 'add' },
  { label: 'Restar', value: 'subtract' },
] as const

export interface AdjustmentForm {
  direction: AdjustmentDirection
  amountCents: number | null
  reason: string
}

export interface PayoutForm {
  amountCents: number | null
  clabe: string
  holderName: string
  reason: string
}

function reasonError(reason: string): string | null {
  const trimmed = reason.trim()
  if (!trimmed) return 'Escribe el motivo.'
  if (trimmed.length > STORE_CREDIT_REASON_MAX) return `El motivo va hasta ${STORE_CREDIT_REASON_MAX} caracteres.`
  return null
}

function amountError(amountCents: number | null, maxCents: number | null): string | null {
  if (amountCents === null || amountCents <= 0) return 'Escribe un monto mayor a $0.00.'
  if (maxCents !== null && amountCents > maxCents) return storeCreditAvailableMessage(maxCents)
  return null
}

export function adjustmentErrors(form: AdjustmentForm, balanceCents: number) {
  return {
    amount: amountError(form.amountCents, form.direction === 'subtract' ? balanceCents : null),
    reason: reasonError(form.reason),
  }
}

/** §8.2: the signed amount and the trimmed reason. Call only when `adjustmentErrors` is clean. */
export function adjustmentPayload(form: AdjustmentForm): StoreCreditAdjustmentPayload {
  const cents = form.amountCents ?? 0
  return { amountCents: form.direction === 'subtract' ? -cents : cents, reason: form.reason.trim() }
}

function holderError(holder: string): string | null {
  const trimmed = holder.trim()
  if (trimmed.length < STORE_CREDIT_HOLDER_MIN) return 'Escribe el nombre del titular de la cuenta.'
  if (trimmed.length > STORE_CREDIT_HOLDER_MAX) return `El titular va hasta ${STORE_CREDIT_HOLDER_MAX} caracteres.`
  return null
}

export function payoutErrors(form: PayoutForm, balanceCents: number) {
  return {
    amount: amountError(form.amountCents, balanceCents),
    clabe: validateClabe(form.clabe),
    holder: holderError(form.holderName),
    reason: reasonError(form.reason),
  }
}

/** §8.3: the CLABE as 18 digits, the trimmed holder and reason. */
export function payoutPayload(form: PayoutForm): StoreCreditPayoutPayload {
  return {
    amountCents: form.amountCents ?? 0,
    reason: form.reason.trim(),
    destination: { type: 'BANK_TRANSFER', clabe: clabeDigits(form.clabe), holderName: form.holderName.trim() },
  }
}

interface ApiErrorShape {
  response?: { status?: number; data?: { error?: unknown } }
}

const codeOf = (error: unknown) => (error as ApiErrorShape | null)?.response?.data?.error
const statusOf = (error: unknown) => (error as ApiErrorShape | null)?.response?.status

/** True when the server refused the key for another body: the next try needs a NEW key. */
export function isIdempotencyConflict(error: unknown): boolean {
  return codeOf(error) === 'IDEMPOTENCY_KEY_CONFLICT'
}

/** True when the request never got an answer: the retry keeps the SAME key (§8.2 replay). */
export function isUnanswered(error: unknown): boolean {
  return statusOf(error) === undefined
}

/** The message under a store-credit write, for §11's codes plus the generic cases. */
export function storeCreditWriteErrorMessage(error: unknown, action: 'adjust' | 'payout'): string {
  const storeCredit = readStoreCreditError(error)
  if (storeCredit) return storeCreditErrorMessage(storeCredit)
  // ODD move-user-customer T4 (backend 95b46574): the customer moved; its balance is worked there.
  const moved = readCustomerMoved(error)
  if (moved) return `Este cliente se movió a ${moved.branchName ?? 'otra sucursal'}: su saldo a favor ya no se cambia aquí. Trabaja con su ficha de allá.`
  const code = codeOf(error)
  if (code === 'CLABE_INVALID') return 'La CLABE no es válida; revisa los 18 dígitos.'
  if (code === 'IDEMPOTENCY_KEY_CONFLICT') return 'Cambiaste los datos de un intento anterior. Revisa y vuelve a intentar.'
  // Doc 74 «Diferencias (T4)» 2–3.
  if (code === 'CUSTOMER_NOT_FOUND') return 'El cliente ya no existe en esta sucursal.'
  const message = (error as { response?: { data?: { message?: unknown } } } | null)?.response?.data?.message
  if (code === 'IDEMPOTENCY_KEY_REQUIRED' || message === 'IDEMPOTENCY_KEY_REQUIRED') {
    return 'No se pudo enviar el cambio. Vuelve a intentarlo.'
  }
  const status = statusOf(error)
  if (status === 403) return 'No tienes permiso para cambiar el saldo a favor. Pide a quien administra tu cuenta el permiso «Ajustar el saldo a favor».'
  if (status === 400) return 'Revisa los datos: monto, motivo y, si aplica, la cuenta.'
  return action === 'adjust'
    ? 'No se pudo ajustar el saldo. Revisa tu conexión e intenta de nuevo.'
    : 'No se pudo pasar el saldo a transferencia. Revisa tu conexión e intenta de nuevo.'
}

// ── Movements (§8.1) ──────────────────────────────────────────────────────────

const MOVEMENT_LABELS: Record<string, string> = {
  REFUND_CREDIT: 'Reembolso a saldo',
  SALE_PAYMENT_RETURN: 'Devolución de un pago con saldo',
  SALE_PAYMENT: 'Pago con saldo',
  MANUAL_ADD: 'Ajuste: agregar',
  MANUAL_SUBTRACT: 'Ajuste: restar',
  PAYOUT: 'Pasado a transferencia',
}

export function movementLabel(kind: StoreCreditMovement['kind']): string {
  return MOVEMENT_LABELS[kind] ?? 'Movimiento'
}

/** «+$799.00» / «−$50.00» (typographic minus, as every amount taken off). */
export function signedAmount(cents: number): string {
  return `${cents < 0 ? '−' : '+'}${formatCentsMXN(Math.abs(cents))}`
}

export function movementActor(movement: StoreCreditMovement): string {
  return movement.byUser?.name ?? 'Automático'
}

export function refundLink(refundId: string): string {
  return `/pos/reembolsos?reembolso=${encodeURIComponent(refundId)}`
}
