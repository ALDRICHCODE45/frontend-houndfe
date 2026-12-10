/**
 * useIdempotentAttempt — one `Idempotency-Key` per logical attempt (handoff 74 §8.2: «Replay con la
 * misma clave y cuerpo → la misma respuesta; otro cuerpo → 409 IDEMPOTENCY_KEY_CONFLICT»).
 *
 * The key is minted when the form opens and again whenever the body changes, so a retry after a
 * lost answer reuses it (the server replays) while an edited body never does. `renew()` covers the
 * cases where the same body must go as a new request (after a 409 conflict, or a 422 refusal the
 * user fixes outside the form).
 */
import { shallowRef, watch } from 'vue'
import { newIdempotencyKey } from '@/features/POS/sales/utils/idempotency.utils'

export function useIdempotentAttempt(body: () => unknown) {
  const key = shallowRef(newIdempotencyKey())
  const renew = () => {
    key.value = newIdempotencyKey()
  }
  watch(() => JSON.stringify(body()), renew)
  return { key, renew }
}
