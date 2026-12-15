/**
 * ODD move-sale T3 (doc 79 §4, §11; risk item 1): the move itself, one request per click.
 *
 * - A click while a request (or the check after it) is running does nothing: one click = one POST.
 * - Nothing is ever resent by itself. A refusal is said in words; the next attempt is a click.
 * - The Idempotency-Key follows the body without the token: the same decisions keep the key, any
 *   changed decision or a refusal gets a new one. A lost answer keeps it (the server may have used
 *   it, and the same key with the same body replays the same 201).
 * - No answer, a 5xx or an unreadable 201: the sale is read (`GET /sales/:id`) before saying
 *   anything. MOVED → success; still there → «Todavía no se ve movida» (T4 L2: the server may still
 *   be finishing); unreadable → «No sabemos si se movió». In both only «Comprobar si se movió» (a
 *   read) is offered; closing the panel starts over.
 */
import { ref, type Ref } from 'vue'
import { parseSaleMoveLink, saleMoveApi } from '../api/saleMove.api'
import { saleApi } from '../api/sale.api'
import type { SaleMoveChangedPart, SaleMoveRequest, SaleMoveWarning } from '../interfaces/sale-move.types'
import {
  moveFailureOf,
  moveFingerprint,
  needsSaleCheck,
  newMoveKey,
  notSeenYetFailure,
  unknownMoveFailure,
  type MoveFailure,
  type MoveFailureContext,
} from '../utils/saleMoveCommit.utils'

export type MoveCommitPhase = 'idle' | 'moving' | 'checking' | 'unknown' | 'done'

/** What the person sees after a move: from the 201, or read back from the sale after a lost answer. */
export interface SaleMoveOutcome {
  targetSaleId: string | null
  targetFolio: string | null
  warnings: SaleMoveWarning[]
  /** The answer was lost and the sale itself said it moved. */
  confirmedByRead: boolean
}

export function useSaleMoveCommit(saleId: Ref<string>) {
  const phase = ref<MoveCommitPhase>('idle')
  const failure = ref<MoveFailure | null>(null)
  const outcome = ref<SaleMoveOutcome | null>(null)
  const changed = ref<SaleMoveChangedPart[]>([])
  let attempt: { key: string; fingerprint: string; refused: boolean } | null = null
  let busy = false

  function keyFor(body: SaleMoveRequest): string {
    const fingerprint = moveFingerprint(body)
    if (!attempt || attempt.refused || attempt.fingerprint !== fingerprint) attempt = { key: newMoveKey(), fingerprint, refused: false }
    return attempt.key
  }

  /** Reads the sale after a lost answer; never sends the move again. */
  async function checkSale(ctx: MoveFailureContext) {
    phase.value = 'checking'
    try {
      const sale = (await saleApi.getById(saleId.value)) as { status?: string; movedTo?: unknown }
      if (sale.status === 'MOVED') {
        const link = parseSaleMoveLink(sale.movedTo)
        outcome.value = { targetSaleId: link?.saleId ?? null, targetFolio: link?.folio ?? null, warnings: [], confirmedByRead: true }
        failure.value = null
        phase.value = 'done'
        return
      }
      // L2: not «No se movió» — the server may still be finishing; only «Comprobar» (a read).
      failure.value = notSeenYetFailure(ctx)
      phase.value = 'unknown'
    } catch {
      failure.value = unknownMoveFailure()
      phase.value = 'unknown'
    }
  }

  async function submit(body: SaleMoveRequest, ctx: MoveFailureContext): Promise<void> {
    if (busy || phase.value === 'done' || phase.value === 'unknown') return
    busy = true
    const key = keyFor(body)
    phase.value = 'moving'
    failure.value = null
    changed.value = []
    try {
      const result = await saleMoveApi.move(saleId.value, body, key)
      outcome.value = { targetSaleId: result.targetSaleId, targetFolio: result.targetFolio, warnings: result.warnings, confirmedByRead: false }
      phase.value = 'done'
    } catch (error) {
      if (needsSaleCheck(error)) await checkSale(ctx)
      else {
        const refusal = moveFailureOf(error, ctx)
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
  async function confirm(ctx: MoveFailureContext): Promise<void> {
    if (busy || phase.value !== 'unknown') return
    busy = true
    try {
      await checkSale(ctx)
    } finally {
      busy = false
    }
  }

  /** Forgets the message (e.g. after «Revisar de nuevo»); the «Cambió» marks stay until the next attempt. */
  function clearFailure() {
    if (phase.value === 'unknown') return
    failure.value = null
  }

  /** A closed panel starts over (never while a request runs). */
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
