/**
 * ODD move-user-customer T4 (doc 80 §4.3; board 03 «Reintentar», board 08): the move itself, one
 * request per click (same rules as move-sale, useSaleMoveCommit).
 *
 * - A click while a request (or the check after it) runs does nothing: one click = one POST.
 * - Nothing is resent by itself. The Idempotency-Key follows the body without the token; a refusal
 *   gets a new key, CONCURRENT_UPDATE_CONFLICT keeps it (doc 80 §3.3: retry with the same key).
 * - No answer, a 5xx or an unreadable 201: the customer is read (`GET /customers/:id`) before
 *   saying anything. `movedTo` → success; otherwise only «Comprobar si se movió» (a read).
 */
import { ref, type Ref } from 'vue'
import { customerApi } from '../api/customer.api'
import { customerMoveApi } from '../api/customer-move.api'
import type { CustomerMoveRequest } from '../interfaces/customer-move.types'
import {
  customerMoveFailureOf,
  customerMoveFingerprint,
  needsCustomerCheck,
  newCustomerMoveKey,
  notSeenYetFailure,
  unknownMoveFailure,
  type CustomerMoveContext,
  type CustomerMoveFailure,
} from '../utils/customerMove.utils'

export type CustomerMovePhase = 'idle' | 'moving' | 'checking' | 'unknown' | 'done'

export interface CustomerMoveOutcome {
  toCustomerId: string | null
  quotationsMoved: number
  quotationsKept: number
  /** The answer was lost and the customer itself said it moved. */
  confirmedByRead: boolean
}

export function useCustomerMoveCommit(customerId: Ref<string>) {
  const phase = ref<CustomerMovePhase>('idle')
  const failure = ref<CustomerMoveFailure | null>(null)
  const outcome = ref<CustomerMoveOutcome | null>(null)
  let attempt: { key: string; fingerprint: string; refused: boolean } | null = null
  let busy = false

  function keyFor(body: CustomerMoveRequest): string {
    const fingerprint = customerMoveFingerprint(body)
    if (!attempt || attempt.refused || attempt.fingerprint !== fingerprint) attempt = { key: newCustomerMoveKey(), fingerprint, refused: false }
    return attempt.key
  }

  async function checkCustomer(ctx: CustomerMoveContext) {
    phase.value = 'checking'
    try {
      const customer = await customerApi.getById(customerId.value)
      if (customer.movedTo) {
        outcome.value = { toCustomerId: customer.movedTo.customerId, quotationsMoved: 0, quotationsKept: 0, confirmedByRead: true }
        failure.value = null
        phase.value = 'done'
        return
      }
      failure.value = notSeenYetFailure(ctx)
    } catch {
      failure.value = unknownMoveFailure()
    }
    phase.value = 'unknown'
  }

  async function submit(body: CustomerMoveRequest, ctx: CustomerMoveContext): Promise<void> {
    if (busy || phase.value === 'done' || phase.value === 'unknown') return
    busy = true
    const key = keyFor(body)
    phase.value = 'moving'
    failure.value = null
    try {
      const result = await customerMoveApi.move(customerId.value, body, key)
      outcome.value = {
        toCustomerId: result.toCustomerId,
        quotationsMoved: result.quotationsMoved.length,
        quotationsKept: result.quotationsKept,
        confirmedByRead: false,
      }
      phase.value = 'done'
    } catch (error) {
      if (needsCustomerCheck(error)) await checkCustomer(ctx)
      else {
        const refusal = customerMoveFailureOf(error, ctx)
        if (attempt && refusal.refused) attempt.refused = true
        failure.value = refusal
        phase.value = 'idle'
      }
    } finally {
      busy = false
    }
  }

  /** «Comprobar si se movió»: only a read. */
  async function confirm(ctx: CustomerMoveContext): Promise<void> {
    if (busy || phase.value !== 'unknown') return
    busy = true
    try {
      await checkCustomer(ctx)
    } finally {
      busy = false
    }
  }

  function clearFailure() {
    if (phase.value !== 'unknown') failure.value = null
  }

  /** A closed panel starts over (never while a request runs). */
  function reset() {
    if (busy) return
    phase.value = 'idle'
    failure.value = null
    outcome.value = null
    attempt = null
  }

  return { phase, failure, outcome, submit, confirm, clearFailure, reset }
}
