/**
 * ODD move-user-customer T3 (doc 80 §3.3, §3.5): the move itself, one request per click.
 *
 * - A click while a request (or the read after it) is running does nothing: one click = one POST.
 * - Nothing is ever resent by itself; a refusal is said in words and the next attempt is a click.
 * - The Idempotency-Key follows the body without the token: same decisions keep the key, a changed
 *   decision or a refusal gets a new one. A lost answer keeps it (the server may have used it).
 * - No answer, a 5xx or an unreadable 201: the trail (`GET /users/:id/moves`) is read before saying
 *   anything. The move made with this key → success; none yet → «Todavía no se ve movido»;
 *   unreadable → «No sabemos si se movió». Then only «Comprobar si se movió» (a read) is offered.
 */
import { ref, type Ref } from 'vue'
import { staffMoveApi } from '../api/staffMove.api'
import type { StaffMoveChangedPart, StaffMovePreview, StaffMoveRecord, StaffMoveRequest } from '../interfaces/staff-move.types'
import {
  needsStaffMoveCheck,
  newStaffMoveKey,
  shortBranch,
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
  /** The answer was lost and the trail said it moved. */
  confirmedByRead: boolean
}

function notSeenYet(ctx: StaffMoveContext): StaffMoveFailure {
  return {
    code: 'NOT_SEEN_YET',
    title: 'Todavía no se ve movido',
    text: `Se perdió la respuesta y su historial aún no muestra el cambio a ${shortBranch(ctx.targetName)}. Vuelve a comprobar en un momento; no se vuelve a enviar nada.`,
    action: 'confirm',
    focus: null,
    changed: [],
    refused: false,
    blocksMove: false,
  }
}

function unknownMove(): StaffMoveFailure {
  return {
    code: 'UNKNOWN_OUTCOME',
    title: 'No sabemos si se movió',
    text: 'No pudimos leer su historial. Revisa tu conexión y comprueba de nuevo; no se vuelve a enviar nada.',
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

  function matches(record: StaffMoveRecord): boolean {
    if (!attempt) return false
    if (record.idempotencyKey) return record.idempotencyKey === attempt.key
    return record.toTenantId === attempt.body.targetTenantId && record.reason?.trim() === attempt.body.reason
  }

  async function readTrail(ctx: StaffMoveContext) {
    phase.value = 'checking'
    try {
      const moves = await staffMoveApi.moves(userId.value)
      const made = moves.find(matches)
      if (made && attempt) {
        outcome.value = { toTenantId: attempt.body.targetTenantId, keepOrigin: made.keepOrigin, reassigned: null, kept: null, confirmedByRead: true }
        failure.value = null
        phase.value = 'done'
        return
      }
      failure.value = notSeenYet(ctx)
      phase.value = 'unknown'
    } catch {
      failure.value = unknownMove()
      phase.value = 'unknown'
    }
  }

  async function submit(body: StaffMoveRequest, ctx: StaffMoveContext, preview: StaffMovePreview | null): Promise<void> {
    if (busy || phase.value === 'done' || phase.value === 'unknown') return
    busy = true
    const key = keyFor(body)
    phase.value = 'moving'
    failure.value = null
    changed.value = []
    try {
      const result = await staffMoveApi.move(userId.value, body, key)
      outcome.value = { toTenantId: result.toTenantId, keepOrigin: result.keepOrigin, reassigned: result.reassigned, kept: result.kept, confirmedByRead: false }
      phase.value = 'done'
    } catch (error) {
      if (needsStaffMoveCheck(error)) await readTrail(ctx)
      else {
        const refusal = staffMoveFailureOf(error, ctx, preview)
        if (attempt && refusal.refused) attempt.refused = true
        failure.value = refusal
        changed.value = refusal.changed
        phase.value = 'idle'
      }
    } finally {
      busy = false
    }
  }

  /** «Comprobar si se movió»: only a read. */
  async function confirm(ctx: StaffMoveContext): Promise<void> {
    if (busy || phase.value !== 'unknown') return
    busy = true
    try {
      await readTrail(ctx)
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
