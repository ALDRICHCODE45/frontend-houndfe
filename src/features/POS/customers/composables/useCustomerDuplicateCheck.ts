/**
 * linked-customers T2 (board 01 «Revisión al crear», S1, S3, S5; handoff 76 §5.1): while the
 * person types, ~400 ms after a checkable phone (with its country code) or email, one POST
 * /customers/duplicate-check. Only when `enabled` (a user with more than one membership and the
 * customers screens: a single-branch user never asks, S1). Read only and never blocking: a failure
 * says so and creating stays possible. An answer for older text is dropped.
 *
 * Each match keeps the person's choice («Es el mismo» / «Es otro cliente» / «Decidir después»);
 * the choices are sent only after the customer is saved (`decisions`), because they need its id.
 * Plain refs, no pinia or vue-query: the form also mounts in screens without them.
 */
import { computed, getCurrentScope, onScopeDispose, reactive, ref, watch } from 'vue'
import { customerLinksApi } from '../api/customer-links.api'
import type { CustomerDuplicateMatch, DecisionAnswer } from '../interfaces/customer-links.types'
import { checkableEmail, checkablePhone } from '../utils/linkedCustomers'

export interface DuplicateCheckValues {
  phoneCountryCode: string
  phone: string
  email: string
}

export interface DuplicateCheckOptions {
  enabled: () => boolean
  values: () => DuplicateCheckValues
  /** The edited customer (excludes its own linked customers, §5.1); null when creating. */
  customerId: () => string | null
  /** Editing: the saved phone and email; nothing is asked while both are unchanged. */
  baseline?: () => DuplicateCheckValues | null
  delayMs?: number
}

export type DuplicateCheckStatus = 'idle' | 'checking' | 'ready' | 'failed'
export type DuplicateCheckField = 'phone' | 'email'

export interface DuplicateDecision {
  match: CustomerDuplicateMatch
  answer: DecisionAnswer
}

/** Stable per match within the hour (`matchToken` is stable per pair, §5.1). */
export const matchKey = (match: Pick<CustomerDuplicateMatch, 'tenantId' | 'customerId' | 'matchToken' | 'customerName'>) =>
  `${match.tenantId}:${match.customerId ?? match.matchToken ?? match.customerName}`

const normalize = (values: DuplicateCheckValues) => ({
  phoneCountryCode: values.phoneCountryCode.replace(/\D/g, ''),
  phone: values.phone.replace(/\D/g, ''),
  email: values.email.trim().toLowerCase(),
})

export function useCustomerDuplicateCheck(options: DuplicateCheckOptions) {
  const delay = options.delayMs ?? 400
  const status = ref<DuplicateCheckStatus>('idle')
  const trigger = ref<DuplicateCheckField | null>(null)
  const matches = ref<CustomerDuplicateMatch[]>([])
  const choices = reactive(new Map<string, DecisionAnswer>())
  let timer: ReturnType<typeof setTimeout> | null = null
  let request = 0
  let lastSignature = ''

  function cancel() {
    if (timer) clearTimeout(timer)
    timer = null
    request++
  }

  function clear() {
    cancel()
    status.value = 'idle'
    matches.value = []
    lastSignature = ''
  }

  function reset() {
    clear()
    trigger.value = null
    choices.clear()
  }

  async function run() {
    timer = null
    const current = ++request
    const values = options.values()
    status.value = 'checking'
    try {
      const found = await customerLinksApi.duplicateCheck({
        phoneCountryCode: values.phoneCountryCode,
        phone: values.phone,
        email: values.email,
        customerId: options.customerId(),
      })
      if (current !== request) return
      matches.value = found
      status.value = 'ready'
      // A vanished match takes its choice with it (it would never be sent).
      const keys = new Set(found.map(matchKey))
      for (const key of [...choices.keys()]) if (!keys.has(key)) choices.delete(key)
    } catch {
      if (current !== request) return
      matches.value = []
      status.value = 'failed'
    }
  }

  watch(
    () => {
      const values = options.values()
      return [options.enabled(), values.phoneCountryCode, values.phone, values.email] as const
    },
    ([enabled], previous) => {
      if (!enabled) {
        if (status.value !== 'idle' || matches.value.length) reset()
        return
      }
      const values = options.values()
      const phoneOk = checkablePhone(values.phoneCountryCode, values.phone)
      const emailOk = checkableEmail(values.email)
      const baseline = options.baseline?.()
      const now = normalize(values)
      const unchanged =
        !!baseline &&
        (() => {
          const saved = normalize(baseline)
          return saved.phoneCountryCode === now.phoneCountryCode && saved.phone === now.phone && saved.email === now.email
        })()
      if ((!phoneOk && !emailOk) || unchanged) {
        clear()
        return
      }
      const signature = JSON.stringify([phoneOk ? now.phoneCountryCode : '', phoneOk ? now.phone : '', emailOk ? now.email : ''])
      if (signature === lastSignature && status.value !== 'failed') return
      lastSignature = signature
      const prev = previous ?? [false, '', '', '']
      trigger.value = values.email !== prev[3] && emailOk ? 'email' : phoneOk ? 'phone' : 'email'
      cancel()
      timer = setTimeout(() => void run(), delay)
    },
    { immediate: true },
  )

  if (getCurrentScope()) onScopeDispose(cancel)

  function retry() {
    cancel()
    void run()
  }

  function choose(match: CustomerDuplicateMatch, answer: DecisionAnswer | null) {
    const key = matchKey(match)
    if (answer) choices.set(key, answer)
    else choices.delete(key)
  }

  const choiceOf = (match: CustomerDuplicateMatch) => choices.get(matchKey(match)) ?? null

  const decisions = computed<DuplicateDecision[]>(() =>
    matches.value.flatMap((match) => {
      const answer = choices.get(matchKey(match))
      return answer ? [{ match, answer }] : []
    }),
  )
  const undecidedCount = computed(() => matches.value.filter((match) => !choices.has(matchKey(match))).length)

  return { status, trigger, matches, decisions, undecidedCount, choose, choiceOf, retry, reset }
}
