/**
 * ODD move-user-customer T3 (doc 80 §3.3; backend decision 2026-12-15): the move itself, one
 * request per click.
 *
 * - A click while a request is running does nothing: one click = one POST.
 * - A refusal is said in words and never resent; the next attempt is a click (a new key when the
 *   server said no, the same key while the decisions are the same).
 * - No answer (network, timeout) or a 5xx: the server may have moved the person. The identical
 *   request (same Idempotency-Key, same body) is replayed ONCE by itself — the server answers the
 *   same 201 if it already moved. If that is lost too, the panel says so and «Reintentar» sends the
 *   identical request again; never a new key, never another body.
 */
import { ref, type Ref } from 'vue'
import { staffMoveApi } from '../api/staffMove.api'
import type { StaffMoveChangedPart, StaffMovePreview, StaffMoveRequest } from '../interfaces/staff-move.types'
import {
  needsStaffMoveCheck,
  newStaffMoveKey,
  staffMoveFailureOf,
  staffMoveFingerprint,
  type StaffMoveContext,
  type StaffMoveFailure,
} from '../utils/staffMove.utils'

export type StaffMoveCommitPhase = 'idle' | 'moving' | 'checking' | 'unknown' | 'done'

export interface StaffMoveOutcome {
  toTenantId: string
  keepOrigin: boolean
  reassigned: number | null
  kept: number | null
}

function lostTwice(): StaffMoveFailure {
  return {
    code: 'UNKNOWN_OUTCOME',
    title: 'No sabemos si se movió',
    text: 'No llegó la respuesta. «Reintentar» manda exactamente lo mismo: si ya se movió, solo te confirma el resultado; nunca se mueve dos veces.',
    action: 'confirm',
    focus: null,
    changed: [],
    refused: false,
    blocksMove: false,
  }
}

export function useStaffMoveCommit(userId: Ref<string>) {
  const phase = ref<StaffMoveCommitPhase>('idle')
  const failure = ref<StaffMoveFailure | null>(null)
  const outcome = ref<StaffMoveOutcome | null>(null)
  const changed = ref<StaffMoveChangedPart[]>([])
  let attempt: { key: string; fingerprint: string; refused: boolean; body: StaffMoveRequest } | null = null
  let busy = false

  function keyFor(body: StaffMoveRequest): string {
    const fingerprint = staffMoveFingerprint(body)
    if (!attempt || attempt.refused || attempt.fingerprint !== fingerprint) attempt = { key: newStaffMoveKey(), fingerprint, refused: false, body }
    return attempt.key
  }

  /** One POST of the current attempt (its key and its body, exactly). */
  async function send(ctx: StaffMoveContext, preview: StaffMovePreview | null, replayOnLoss: boolean): Promise<void> {
    if (!attempt) return
    const { key, body } = attempt
    try {
      const result = await staffMoveApi.move(userId.value, body, key)
      outcome.value = { toTenantId: result.toTenantId, keepOrigin: result.keepOrigin, reassigned: result.reassigned, kept: result.kept }
      failure.value = null
      phase.value = 'done'
    } catch (error) {
      if (needsStaffMoveCheck(error)) {
        if (replayOnLoss) {
          phase.value = 'checking'
          return send(ctx, preview, false)
        }
        failure.value = lostTwice()
        phase.value = 'unknown'
        return
      }
      const refusal = staffMoveFailureOf(error, ctx, preview)
      if (refusal.refused) attempt.refused = true
      failure.value = refusal
      changed.value = refusal.changed
      phase.value = 'idle'
    }
  }

  async function submit(body: StaffMoveRequest, ctx: StaffMoveContext, preview: StaffMovePreview | null): Promise<void> {
    if (busy || phase.value === 'done' || phase.value === 'unknown') return
    busy = true
    keyFor(body)
    phase.value = 'moving'
    failure.value = null
    changed.value = []
    try {
      await send(ctx, preview, true)
    } finally {
      busy = false
    }
  }

  /** «Reintentar» after a lost answer: the identical request again (same key, same body). */
  async function confirm(ctx: StaffMoveContext, preview: StaffMovePreview | null = null): Promise<void> {
    if (busy || phase.value !== 'unknown' || !attempt) return
    busy = true
    phase.value = 'checking'
    try {
      await send(ctx, preview, false)
    } finally {
      busy = false
    }
  }

  function clearFailure() {
    if (phase.value === 'unknown') return
    failure.value = null
  }

  function reset() {
    if (busy) return
    phase.value = 'idle'
    failure.value = null
    outcome.value = null
    changed.value = []
    attempt = null
  }

  return { phase, failure, outcome, changed, submit, confirm, clearFailure, reset }
}
