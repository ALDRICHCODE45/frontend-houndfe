<script setup lang="ts">
/**
 * RequestDetailSlaPanel — «Tiempo límite» of the rail: the backend traffic light, the absolute
 * deadlines (already net of closed time), when it expired, and the pause («se reanuda …») — all
 * as the server sent them; nothing is computed here — plus who holds the request.
 *
 * A CANCELLATION approval has no clock (handoff 74 §4.1, §13-2): the panel says so, since when it
 * waits and the staff reminders (§9, repeated every X hours until someone decides): «Se recordó 3 veces
 * · último hace 2 h» from `reminderCount` + `lastReminderAt` (L3, backend T2), or the older
 * `reminderSentAt` line as the fallback.
 */
import { computed, useId } from 'vue'
import type { ChatbotRequestDetail } from '../interfaces/chatbot-request.types'
import { formatAge } from '../utils/list-format'
import { formatWhen, hasSlaClock } from '../utils/requestLabels'
import SlaIndicator from './SlaIndicator.vue'

const props = defineProps<{
  request: ChatbotRequestDetail
  currentUserId?: string | null
  timeZone?: string
  now?: Date
}>()

const headingId = useId()
const when = (iso: string | null) => formatWhen(iso, { timeZone: props.timeZone, now: props.now })

const open = computed(() => props.request.status === 'NEW' || props.request.status === 'IN_PROGRESS')
const claimDeadline = computed(() => (props.request.status === 'NEW' ? when(props.request.claimDeadlineAt) : null))
const resolveDeadline = computed(() => when(props.request.resolveDeadlineAt))
const overdueAt = computed(() => (open.value ? when(props.request.overdueAt) : null))
const clock = computed(() => hasSlaClock(props.request.subtype))
const waitingSince = computed(() => {
  if (clock.value) return null
  const at = when(props.request.createdAt)
  const age = formatAge(props.request.createdAt, props.now)
  return at ? `Esperando desde ${at}${age && age !== '—' ? ` (${age})` : ''}` : null
})
const cancellation = computed(() => {
  const d = props.request.decision
  return !clock.value && d?.subtype === 'CANCELLATION' ? d : null
})
/** L3: how many reminders and how long ago the last one; null without the new fields. */
const reminderSummary = computed(() => {
  const d = cancellation.value
  const count = d?.reminderCount
  if (!d || typeof count !== 'number' || !Number.isSafeInteger(count) || count < 1 || !d.lastReminderAt) return null
  const age = formatAge(d.lastReminderAt, props.now)
  if (age === '—') return null
  return `Se recordó ${count} ${count === 1 ? 'vez' : 'veces'} · último hace ${age}`
})
const reminderAt = computed(() => {
  const d = cancellation.value
  if (!d || d.reminderCount === 0) return null
  return when(d.reminderSentAt ?? null)
})
const assignee = computed(() => {
  const who = props.request.assignee
  if (!who) return 'Sin responsable'
  return who.id === props.currentUserId ? 'La atiendes tú' : `La atiende ${who.displayName}`
})
</script>

<template>
  <section class="rd-panel" :aria-labelledby="headingId" data-testid="sla-panel">
    <h2 :id="headingId">{{ clock ? 'Tiempo límite' : 'Espera' }}</h2>

    <p v-if="!open" class="rd-sub">La solicitud ya se cerró.</p>
    <template v-else-if="!clock">
      <p class="rd-sub" data-testid="no-clock">
        Sin tiempo límite: queda pendiente hasta que alguien decida.
      </p>
      <p v-if="waitingSince" class="rd-help" data-testid="waiting-since">{{ waitingSince }}</p>
      <p v-if="reminderSummary" class="rd-help" data-testid="reminder-sent">
        <UIcon name="i-lucide-bell" aria-hidden="true" />
        {{ reminderSummary }}. Se repite hasta que alguien decida.
      </p>
      <p v-else-if="reminderAt" class="rd-help" data-testid="reminder-sent">
        <UIcon name="i-lucide-bell" aria-hidden="true" />
        Se envió un recordatorio al equipo {{ reminderAt }}. Se repite hasta que alguien decida.
      </p>
      <p class="rd-assignee" data-testid="assignee">{{ assignee }}</p>
    </template>
    <template v-else>
      <div class="rd-slabox">
        <SlaIndicator :row="request" :now="now" :time-zone="timeZone" />
      </div>
      <dl v-if="claimDeadline || resolveDeadline" class="rd-kv">
        <template v-if="claimDeadline">
          <dt>Para tomarla</dt>
          <dd data-testid="deadline-claim">{{ claimDeadline }}</dd>
        </template>
        <template v-if="resolveDeadline">
          <dt>Para resolverla</dt>
          <dd data-testid="deadline-resolve">{{ resolveDeadline }}</dd>
        </template>
      </dl>
      <p v-if="overdueAt" class="rd-help" data-testid="overdue-note">
        Venció {{ overdueAt }}. Sigue abierta y se puede responder.
      </p>
      <p v-if="request.slaPaused" class="rd-help" data-testid="pause-note">
        <UIcon name="i-lucide-moon" aria-hidden="true" />
        Fuera de horario de atención: el tiempo está en pausa.
      </p>
      <p class="rd-assignee" data-testid="assignee">{{ assignee }}</p>
    </template>
  </section>
</template>
