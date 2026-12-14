/**
 * linked-customers T2 (board 01 «Qué pasa al crear», S3, S4; handoff 76 §5.2): the answers to the
 * duplicate check are sent right after the customer is saved (they need its id), one by one. Each
 * result is said in words: all saved → one toast; a failure, or a link whose data can be brought
 * («Traer sus datos», only with read access there, §5.3) → a results dialog with «Reintentar».
 * The customer stays saved whatever happens here.
 *
 * T4 (L8 L4, L5): a hidden match without a `matchToken` is never sent (it says so), and an expired
 * token (410 MATCH_TOKEN_EXPIRED) offers «Revisar de nuevo»: the check runs again for the saved
 * customer (§5.1 with its id), and a match that still matches can be answered right there.
 */
import { computed, ref } from 'vue'
import { customerLinksApi, decisionErrorMessage, linkErrorCode } from '../api/customer-links.api'
import type { DecisionAnswer, DecisionRequest, LinkedDecisionDraft } from '../interfaces/customer-links.types'
import { matchKey } from './useCustomerDuplicateCheck'

interface Toast {
  add: (options: { title: string; description?: string; color?: 'success' | 'error' | 'warning' | 'primary' | 'neutral' }) => void
}

export interface LinkDecisionOutcome {
  key: string
  draft: LinkedDecisionDraft
  /** `checking`: «Revisar de nuevo» running; `ask`: it still matches, answer again; `gone`: no longer matches. */
  state: 'sending' | 'done' | 'failed' | 'checking' | 'ask' | 'gone'
  text: string
  /** «Traer sus datos»: linked, and the user can read customers there. */
  canBring: boolean
  /** «Reintentar» only where sending again can work (a race or a failed request, not a refusal). */
  retryable: boolean
  /** «Revisar de nuevo»: the match token is missing or expired; the check runs again for this customer. */
  recheck: boolean
}

/** The saved phone and email, to run the check again (§5.1). */
export interface LinkDecisionContact {
  phoneCountryCode: string
  phone: string
  email: string
}

const RETRYABLE_CODES = new Set(['LINKED_CONCURRENT_UPDATE'])

const who = (draft: LinkedDecisionDraft) => `${draft.match.customerName} (${draft.match.branchName})`

function doneText(draft: LinkedDecisionDraft): string {
  if (draft.answer === 'SAME') return `Se vinculó con ${who(draft)}. Las dos fichas dicen «Mismo cliente».`
  if (draft.answer === 'DISTINCT') return `${who(draft)} quedó como otro cliente.`
  return `${who(draft)} quedó en Posibles duplicados.`
}

/** Null when the other customer cannot be named: no id and no token (never an empty token, L8 L4). */
function requestOf(customerId: string, draft: LinkedDecisionDraft): DecisionRequest | null {
  const { match } = draft
  if (match.customerId) return { customerId, other: { tenantId: match.tenantId, customerId: match.customerId }, answer: draft.answer }
  if (match.matchToken) return { customerId, other: { tenantId: match.tenantId, matchToken: match.matchToken }, answer: draft.answer }
  return null
}

const sameMatch = (a: LinkedDecisionDraft['match'], b: LinkedDecisionDraft['match']) =>
  a.tenantId === b.tenantId && (a.customerId && b.customerId ? a.customerId === b.customerId : a.customerName === b.customerName)

export function useCustomerLinkDecisions(options: { toast: Toast; onChanged?: (customerId: string) => void }) {
  const open = ref(false)
  const customerId = ref<string | null>(null)
  const customerName = ref('El cliente')
  const outcomes = ref<LinkDecisionOutcome[]>([])
  let contact: LinkDecisionContact | null = null

  async function sendOne(target: string, draft: LinkedDecisionDraft, key = matchKey(draft.match)): Promise<LinkDecisionOutcome> {
    const request = requestOf(target, draft)
    if (!request) {
      return {
        key,
        draft,
        state: 'failed',
        text: `No se envió tu respuesta sobre ${who(draft)}: la revisión no trajo cómo identificarlo. Revisa de nuevo para responder.`,
        canBring: false,
        retryable: false,
        recheck: contact !== null,
      }
    }
    try {
      await customerLinksApi.decide(request)
      return {
        key,
        draft,
        state: 'done',
        text: doneText(draft),
        canBring: draft.answer === 'SAME' && draft.match.access !== 'NONE' && !!draft.match.customerId,
        retryable: false,
        recheck: false,
      }
    } catch (error) {
      const code = linkErrorCode(error)
      const expired = code === 'MATCH_TOKEN_EXPIRED'
      return {
        key,
        draft,
        state: 'failed',
        text: expired ? 'La revisión venció. Revisa de nuevo para responder.' : decisionErrorMessage(error),
        canBring: false,
        retryable: !expired && (!code || RETRYABLE_CODES.has(code)),
        recheck: expired && contact !== null,
      }
    }
  }

  async function send(
    target: string,
    drafts: readonly LinkedDecisionDraft[],
    name?: string | null,
    savedContact?: LinkDecisionContact | null,
  ): Promise<void> {
    if (drafts.length === 0) return
    customerId.value = target
    customerName.value = name?.trim() || 'El cliente'
    contact = savedContact ?? null
    const results: LinkDecisionOutcome[] = []
    // One by one: two links into the same group must not race (409 LINKED_CONCURRENT_UPDATE).
    for (const draft of drafts) results.push(await sendOne(target, draft))
    outcomes.value = results
    options.onChanged?.(target)
    if (results.some((outcome) => outcome.state !== 'done' || outcome.canBring)) {
      open.value = true
      return
    }
    options.toast.add({ title: 'Respuestas guardadas', description: results.map((outcome) => outcome.text).join(' '), color: 'success' })
  }

  async function retry(key: string): Promise<void> {
    const target = customerId.value
    const index = outcomes.value.findIndex((outcome) => outcome.key === key)
    const current = outcomes.value[index]
    if (!target || !current || current.state !== 'failed' || !current.retryable) return
    outcomes.value = outcomes.value.map((outcome, i) => (i === index ? { ...outcome, state: 'sending' } : outcome))
    const next = await sendOne(target, current.draft, current.key)
    outcomes.value = outcomes.value.map((outcome, i) => (i === index ? next : outcome))
    if (next.state === 'done') options.onChanged?.(target)
  }

  function replace(key: string, next: (outcome: LinkDecisionOutcome) => LinkDecisionOutcome) {
    outcomes.value = outcomes.value.map((outcome) => (outcome.key === key ? next(outcome) : outcome))
  }

  /** «Revisar de nuevo» (L8 L5): the check again for the saved customer; a match that still matches is asked again. */
  async function recheck(key: string): Promise<void> {
    const target = customerId.value
    const current = outcomes.value.find((outcome) => outcome.key === key)
    if (!target || !contact || !current?.recheck || current.state === 'checking') return
    replace(key, (outcome) => ({ ...outcome, state: 'checking' }))
    try {
      const matches = await customerLinksApi.duplicateCheck({ ...contact, customerId: target })
      const fresh = matches.find((match) => sameMatch(match, current.draft.match))
      if (!fresh) {
        replace(key, (outcome) => ({ ...outcome, state: 'gone', recheck: false, retryable: false, text: `${who(outcome.draft)} ya no coincide: no hay nada que decidir.` }))
        return
      }
      replace(key, (outcome) => ({ ...outcome, draft: { ...outcome.draft, match: fresh }, state: 'ask', recheck: false, retryable: false, text: `Sigue coincidiendo con ${who({ ...outcome.draft, match: fresh })}. ¿Es la misma persona?` }))
    } catch {
      replace(key, (outcome) => ({ ...outcome, state: 'failed', recheck: true, text: 'No se pudo revisar de nuevo. Inténtalo en un momento.' }))
    }
  }

  /** The answer after «Revisar de nuevo». */
  async function answer(key: string, choice: DecisionAnswer): Promise<void> {
    const target = customerId.value
    const current = outcomes.value.find((outcome) => outcome.key === key)
    if (!target || current?.state !== 'ask') return
    if (choice === 'SAME' && !current.draft.match.linkable) return
    const draft = { ...current.draft, answer: choice }
    replace(key, (outcome) => ({ ...outcome, draft, state: 'sending' }))
    const next = await sendOne(target, draft, key)
    replace(key, () => next)
    if (next.state === 'done') options.onChanged?.(target)
  }

  const summary = computed(() => {
    const failed = outcomes.value.filter((outcome) => outcome.state === 'failed' || outcome.state === 'ask' || outcome.state === 'checking')
    if (failed.length === 0) return 'Se guardaron todas las respuestas.'
    const count = failed.length === 1 ? '1 respuesta no se pudo guardar' : `${failed.length} respuestas no se pudieron guardar`
    const next = failed.some((outcome) => outcome.retryable) ? '; puedes reintentar' : failed.some((outcome) => outcome.recheck || outcome.state === 'ask') ? '; puedes revisar de nuevo' : ''
    return `Se guardó el cliente. ${count}${next}.`
  })

  return { open, customerId, customerName, outcomes, summary, send, retry, recheck, answer }
}
