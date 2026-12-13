/**
 * linked-customers T2 (board 01 «Qué pasa al crear», S3, S4; handoff 76 §5.2): the answers to the
 * duplicate check are sent right after the customer is saved (they need its id), one by one. Each
 * result is said in words: all saved → one toast; a failure, or a link whose data can be brought
 * («Traer sus datos», only with read access there, §5.3) → a results dialog with «Reintentar».
 * The customer stays saved whatever happens here.
 */
import { computed, ref } from 'vue'
import { customerLinksApi, decisionErrorMessage, linkErrorCode } from '../api/customer-links.api'
import type { DecisionRequest, LinkedDecisionDraft } from '../interfaces/customer-links.types'
import { matchKey } from './useCustomerDuplicateCheck'

interface Toast {
  add: (options: { title: string; description?: string; color?: 'success' | 'error' | 'warning' | 'primary' | 'neutral' }) => void
}

export interface LinkDecisionOutcome {
  key: string
  draft: LinkedDecisionDraft
  state: 'sending' | 'done' | 'failed'
  text: string
  /** «Traer sus datos»: linked, and the user can read customers there. */
  canBring: boolean
  /** «Reintentar» only where sending again can work (a race or a failed request, not a refusal). */
  retryable: boolean
}

const RETRYABLE_CODES = new Set(['LINKED_CONCURRENT_UPDATE'])

const who = (draft: LinkedDecisionDraft) => `${draft.match.customerName} (${draft.match.branchName})`

function doneText(draft: LinkedDecisionDraft): string {
  if (draft.answer === 'SAME') return `Se vinculó con ${who(draft)}. Las dos fichas dicen «Mismo cliente».`
  if (draft.answer === 'DISTINCT') return `${who(draft)} quedó como otro cliente.`
  return `${who(draft)} quedó en Posibles duplicados.`
}

function requestOf(customerId: string, draft: LinkedDecisionDraft): DecisionRequest {
  const { match } = draft
  const other = match.customerId
    ? { tenantId: match.tenantId, customerId: match.customerId }
    : { tenantId: match.tenantId, matchToken: match.matchToken ?? '' }
  return { customerId, other, answer: draft.answer }
}

export function useCustomerLinkDecisions(options: { toast: Toast; onChanged?: (customerId: string) => void }) {
  const open = ref(false)
  const customerId = ref<string | null>(null)
  const customerName = ref('El cliente')
  const outcomes = ref<LinkDecisionOutcome[]>([])

  async function sendOne(target: string, draft: LinkedDecisionDraft): Promise<LinkDecisionOutcome> {
    const key = matchKey(draft.match)
    try {
      await customerLinksApi.decide(requestOf(target, draft))
      return {
        key,
        draft,
        state: 'done',
        text: doneText(draft),
        canBring: draft.answer === 'SAME' && draft.match.access !== 'NONE' && !!draft.match.customerId,
        retryable: false,
      }
    } catch (error) {
      const code = linkErrorCode(error)
      return { key, draft, state: 'failed', text: decisionErrorMessage(error), canBring: false, retryable: !code || RETRYABLE_CODES.has(code) }
    }
  }

  async function send(target: string, drafts: readonly LinkedDecisionDraft[], name?: string | null): Promise<void> {
    if (drafts.length === 0) return
    customerId.value = target
    customerName.value = name?.trim() || 'El cliente'
    const results: LinkDecisionOutcome[] = []
    // One by one: two links into the same group must not race (409 LINKED_CONCURRENT_UPDATE).
    for (const draft of drafts) results.push(await sendOne(target, draft))
    outcomes.value = results
    options.onChanged?.(target)
    if (results.some((outcome) => outcome.state === 'failed' || outcome.canBring)) {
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
    const next = await sendOne(target, current.draft)
    outcomes.value = outcomes.value.map((outcome, i) => (i === index ? next : outcome))
    if (next.state === 'done') options.onChanged?.(target)
  }

  const summary = computed(() => {
    const failed = outcomes.value.filter((outcome) => outcome.state === 'failed')
    if (failed.length === 0) return 'Se guardaron todas las respuestas.'
    const count = failed.length === 1 ? '1 respuesta no se pudo guardar' : `${failed.length} respuestas no se pudieron guardar`
    return `Se guardó el cliente. ${count}${failed.some((outcome) => outcome.retryable) ? '; puedes reintentar' : ''}.`
  })

  return { open, customerId, customerName, outcomes, summary, send, retry }
}
