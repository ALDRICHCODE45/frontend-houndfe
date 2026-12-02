import { computed, ref } from 'vue'
import { newIdempotencyKey } from '@/features/POS/sales/utils/idempotency.utils'
import { readShipmentError, type ShipmentApiError } from '../utils/shipmentErrors'

export interface HeldAttempt<P> {
  key: string
  /** Identifies the attempt: target + body. */
  body: string
  target: string
  payload: P
}

export type AttemptOutcome<R> =
  | { kind: 'ok'; value: R }
  | { kind: 'error'; error: ShipmentApiError; raw: unknown }
  /** Nothing was sent: a request is in flight, or a held attempt locks the body. */
  | { kind: 'pending' }

/**
 * The money-moving key rule shared by «Cancelar guía» and «Pedir recolección» (handoff 39 §1.2, same
 * discipline as the label purchase, handoff 37 §2.4):
 *
 * - one `Idempotency-Key` per attempt, and an attempt is one target + one body;
 * - the key is kept ONLY after an uncertain result (no response, a 5xx without a definite provider
 *   code, `IDEMPOTENCY_KEY_IN_FLIGHT`): the same attempt may then be resent with the same key
 *   (`retry()`, or `run()` with the identical body) and the backend replays its stored result;
 * - while an attempt is held, a different body or target is refused locally (nothing sent): the
 *   UI locks the form;
 * - any definite answer drops the attempt: the next one gets a fresh key;
 * - one request at a time.
 *
 * Nothing is ever retried automatically. The held attempt lives as long as the owning component
 * (closing and reopening a dialog keeps it).
 */
export function useHeldAttempt<P>() {
  const pending = ref(false)
  const held = ref<HeldAttempt<P> | null>(null)

  async function send<R>(attempt: HeldAttempt<P>, call: (payload: P, key: string) => Promise<R>): Promise<AttemptOutcome<R>> {
    pending.value = true
    held.value = null
    try {
      return { kind: 'ok', value: await call(attempt.payload, attempt.key) }
    } catch (raw) {
      const error = readShipmentError(raw)
      if (error.uncertain) held.value = attempt
      return { kind: 'error', error, raw }
    } finally {
      pending.value = false
    }
  }

  function run<R>(target: string, payload: P, call: (payload: P, key: string) => Promise<R>): Promise<AttemptOutcome<R>> {
    if (pending.value) return Promise.resolve({ kind: 'pending' })
    const body = JSON.stringify(payload)
    const current = held.value as HeldAttempt<P> | null
    if (current && (current.target !== target || current.body !== body)) return Promise.resolve({ kind: 'pending' })
    return send(current ?? { key: newIdempotencyKey(), body, target, payload }, call)
  }

  function retry<R>(call: (payload: P, key: string) => Promise<R>): Promise<AttemptOutcome<R>> {
    const current = held.value as HeldAttempt<P> | null
    if (pending.value || !current) return Promise.resolve({ kind: 'pending' })
    return send(current, call)
  }

  return {
    run,
    retry,
    isPending: computed(() => pending.value),
    /** The last result was uncertain: only the same attempt may be sent again. */
    uncertain: computed(() => held.value !== null),
    held: computed(() => held.value as HeldAttempt<P> | null),
  }
}
