/**
 * driver-cash.utils.ts — pure rules of the driver cash custody UI (handoff 63,
 * ODD owner-decisions-permissions T4). No Vue, no axios: the specs drive them directly.
 */
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { newIdempotencyKey } from '@/features/POS/sales/utils/idempotency.utils'
import { DELIVERY_ROUTE_COPY } from '../copy'
import type { DeliveryRouteStatus } from '../interfaces/delivery-route.types'
import type { DriverCashHandover } from '../interfaces/driver-cash.types'

/**
 * One `Idempotency-Key` per attempt (same discipline as the stop collection sheet): a NEW key for
 * every attempt; the SAME key only to resend the same body after an unanswered request (network),
 * so a retry can never record twice. Any HTTP answer ends the attempt.
 */
export function createAttemptKeys(generate: () => string = newIdempotencyKey) {
  let key: string | null = null
  let body: string | null = null
  let uncertain = false
  return {
    keyFor(payload: unknown): string {
      const next = JSON.stringify(payload)
      if (!(uncertain && key && body === next)) {
        key = generate()
        body = next
      }
      return key
    },
    succeeded(): void {
      key = null
      body = null
      uncertain = false
    },
    /** Returns true when the request went unanswered (the next same-body try reuses the key). */
    failed(error: unknown): boolean {
      const answered = !!(error as { response?: unknown } | null)?.response
      uncertain = !answered
      if (answered) {
        key = null
        body = null
      }
      return uncertain
    },
  }
}

/** §3.5: notes are required on ANY difference — against the declaration OR the expected amount. */
export function receiptNeedsNotes(
  handover: Pick<DriverCashHandover, 'declaredCents' | 'expectedCents'>,
  receivedCents: number,
): boolean {
  return receivedCents !== handover.declaredCents || receivedCents !== handover.expectedCents
}

/**
 * Owner L3 / §5: a completed route with cash still in the driver's hands warns «Todavía tienes $X
 * por entregar». It never blocks anything; `null` when there is nothing to say.
 */
export function routeCashPendingWarning(route: {
  status: DeliveryRouteStatus
  pendingCashCents?: number | null
}): string | null {
  const pending = route.pendingCashCents
  if (route.status !== 'COMPLETED' || typeof pending !== 'number' || pending <= 0) return null
  return DELIVERY_ROUTE_COPY.driverCash.routePending.replace('{amount}', formatCentsMXN(pending))
}

const ERROR_COPY: Record<string, string> = {
  INVALID_IDEMPOTENCY_KEY: 'No se pudo enviar. Intenta de nuevo.',
  IDEMPOTENCY_KEY_CONFLICT: 'Los datos cambiaron mientras se enviaban. Revisa e intenta de nuevo.',
  DRIVER_CASH_HANDOVER_NOT_FOUND: 'Esta entrega ya no existe. Actualiza la lista.',
  DRIVER_CASH_HANDOVER_ALREADY_RECEIVED: 'Otra persona ya recibió esta entrega.',
  DRIVER_CASH_NOTHING_TO_HAND_OVER: 'No tienes efectivo por entregar fuera de otra entrega.',
  DRIVER_CASH_SELF_RECEIPT: 'No puedes recibir tu propia entrega. La recibe otro cajero.',
  DRIVER_CASH_RECEIPT_NOTES_REQUIRED: 'Escribe una nota que explique la diferencia.',
  CASH_SESSION_NOT_FOUND: 'Necesitas tu propia caja abierta para recibir el efectivo.',
  CASH_SESSION_NOT_OWNED: 'Necesitas tu propia caja abierta para recibir el efectivo.',
  CASH_SESSION_NOT_WRITABLE: 'Tu caja ya no está abierta. Abre tu caja para recibir el efectivo.',
}

/** §4 — the Spanish reason of a failed driver cash command; never the raw server text. */
export function driverCashErrorMessage(error: unknown, fallback: string): string {
  const response = (error as { response?: { status?: number; data?: { error?: unknown; code?: unknown } } } | null)
    ?.response
  const code = response?.data?.error ?? response?.data?.code
  if (typeof code === 'string' && ERROR_COPY[code]) return ERROR_COPY[code]
  if (response?.status === 403) return 'No tienes permiso para esta acción. Pídelo a un administrador.'
  return fallback
}
