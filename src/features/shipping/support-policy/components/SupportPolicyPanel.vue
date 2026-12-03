<script setup lang="ts">
/**
 * SupportPolicyPanel — the «Apoyo de envío» tab of Envíos (ODD
 * shipping-support-policy T2; design 01 A «Reglas con prueba al lado», mobile
 * and edge states from 06). Left: the policy (rules, «Aplica a», optional max
 * per order, chatbot limits). Right, fixed at 404 px on wide screens and below
 * the policy on tablet and phone: «Prueba con un pedido», recalculated with the
 * draft. Publishing creates a new version (PUT with expectedVersion) after a
 * confirmation listing the changes; 400/403/409 are handled here.
 *
 * read:ShippingSupport opens it (the view hides the tab otherwise);
 * manage:ShippingSupport makes it editable. Without manage it is plain text
 * and the test order still works against the active version.
 */
import { computed, shallowRef, watch } from 'vue'
import { useQueryClient } from '@tanstack/vue-query'
import { useToast } from '@nuxt/ui/composables/useToast'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import HfMoneyInput from '@/core/shared/components/form/HfMoneyInput.vue'
import HfSectionCard from '@/core/shared/components/form/HfSectionCard.vue'
import HfSwitchRow from '@/core/shared/components/selection/HfSwitchRow.vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { readApiErrorEnvelope } from '@/core/shared/utils/api-error-envelope'
import { supportPolicyKeys } from '../composables/supportPolicyKeys'
import { useSupportPolicy } from '../composables/useSupportPolicy'
import { useSupportPreview } from '../composables/useSupportPreview'
import type { SupportPolicyView, SupportRuleKind } from '../interfaces/support-policy.types'
import { formatPublishedAt } from '../utils/policyDates'
import {
  draftChanges,
  draftToPolicyBody,
  formatMoneyShort,
  policyToDraft,
  rebaseDraft,
  RULE_TITLES,
  toPublishBody,
  validateDraft,
  type DraftIssue,
  type DraftRule,
  type PolicyDraft,
} from '../utils/policyDraft'
import { mapPreviewError, mapPublishError } from '../utils/policyErrors'
import { defaultSample, sampleToPreviewBody, type SampleDraft } from '../utils/previewSample'
import SupportConflictDialog from './SupportConflictDialog.vue'
import SupportHistorySlideover from './SupportHistorySlideover.vue'
import SupportPreviewCard, { type PreviewMode } from './SupportPreviewCard.vue'
import SupportPublishBar from './SupportPublishBar.vue'
import SupportPublishDialog from './SupportPublishDialog.vue'
import SupportRuleList from './SupportRuleList.vue'

const props = defineProps<{ tenantId: string; canManage: boolean }>()
const emit = defineEmits<{ dirty: [dirty: boolean] }>()

const toast = useToast()
const queryClient = useQueryClient()
const { query, publish } = useSupportPolicy(() => props.tenantId, () => true)
const active = computed(() => query.data.value ?? null)

// The draft and the version it starts from (the active one, or the newer one after a rebase).
const base = shallowRef<PolicyDraft | null>(null)
const baseVersion = shallowRef(0)
const draft = shallowRef<PolicyDraft | null>(null)
const editing = shallowRef<SupportRuleKind | null>(null)
const showErrors = shallowRef(false)
const parseErrors = shallowRef<Record<string, string>>({})
const serverErrors = shallowRef<Record<string, string>>({})
const banner = shallowRef<string | null>(null)
const warning = shallowRef<string | null>(null)

const changes = computed(() => (base.value && draft.value ? draftChanges(base.value, draft.value) : []))
const dirty = computed(() => props.canManage && changes.value.length > 0)
watch(dirty, (value) => emit('dirty', value), { immediate: true })

function reset(policy: SupportPolicyView) {
  base.value = policyToDraft(policy)
  baseVersion.value = policy.version
  draft.value = policyToDraft(policy)
  editing.value = null
  showErrors.value = false
  parseErrors.value = {}
  serverErrors.value = {}
  banner.value = null
}

watch(active, (policy) => {
  if (policy && (!draft.value || !dirty.value)) reset(policy)
}, { immediate: true })

function setDraft(next: PolicyDraft) {
  draft.value = next
  serverErrors.value = {}
  banner.value = null
  warning.value = null
}

function patchDraft(patch: Partial<PolicyDraft>) {
  if (draft.value) setDraft({ ...draft.value, ...patch })
}

function onRules(rules: DraftRule[]) {
  patchDraft({ rules })
}

function onParseError(key: string, message: string | null) {
  const next = { ...parseErrors.value }
  if (message) next[key] = message
  else delete next[key]
  parseErrors.value = next
}

const PARSE_LABEL: Record<string, string> = {
  maxPerOrderCents: 'Tope por pedido',
  'botEscalation.orderTotalAboveCents': 'Chatbot, pedido',
  'botEscalation.supportAboveCents': 'Chatbot, apoyo',
}
function parseLabel(key: string) {
  const type = /^rule:(\w+):/.exec(key)?.[1] as SupportRuleKind | undefined
  return `${type ? RULE_TITLES[type] : (PARSE_LABEL[key] ?? 'Campo')}: monto no válido`
}

const issues = computed<DraftIssue[]>(() => {
  if (!draft.value) return []
  const client = validateDraft(draft.value)
  const seen = new Set(client.map((issue) => issue.key))
  const parse = Object.entries(parseErrors.value)
    .filter(([key]) => !seen.has(key))
    .map(([key, message]) => ({ key, message, label: parseLabel(key) }))
  return [...client, ...parse]
})
const clientErrors = computed(() => Object.fromEntries(issues.value.map((issue) => [issue.key, issue.message])))

// «Prueba con un pedido»: with unpublished changes it tests the draft (or the active version on request).
const sample = shallowRef<SampleDraft>(defaultSample())
const previewMode = shallowRef<PreviewMode>('draft')
const testsDraft = computed(() => dirty.value && previewMode.value === 'draft')
const previewPolicy = computed(() => {
  if (testsDraft.value && draft.value) return draftToPolicyBody(draft.value)
  return active.value ? draftToPolicyBody(policyToDraft(active.value)) : null
})
const previewBlocked = computed(() => testsDraft.value && issues.value.length > 0)
const previewBody = computed(() => {
  if (!active.value || previewBlocked.value || !draft.value) return null
  return sampleToPreviewBody(sample.value, testsDraft.value ? draftToPolicyBody(draft.value) : undefined)
})
const preview = useSupportPreview(() => props.tenantId, previewBody)
// A 400 of the preview on the draft (`policy.<path>`) lands under its field like a publish error.
const previewIssue = computed(() =>
  preview.isError.value ? mapPreviewError(preview.error.value, preview.sentBody.value?.policy) : null,
)

const fieldServerErrors = computed<Record<string, string>>(() => {
  const issue = previewIssue.value
  return { ...(issue?.fieldKey ? { [issue.fieldKey]: issue.message } : {}), ...serverErrors.value }
})
const listErrors = computed(() => ({
  ...clientErrors.value,
  ...Object.fromEntries(Object.entries(fieldServerErrors.value).map(([key, message]) => [`server:${key}`, message])),
}))
const limitError = (key: string) => clientErrors.value[key] ?? fieldServerErrors.value[key]

// Version line and read-only texts.
const versionLine = computed(() => {
  const policy = active.value
  if (!policy) return ''
  return `Publicada el ${formatPublishedAt(policy.publishedAt)} por ${policy.actor?.name ?? 'Sistema'} · la usan el punto de venta y el chatbot`
})
const appliesText = computed(() => {
  const applies = draft.value?.appliesTo
  if (!applies) return ''
  if (applies.carrier && applies.ownRouteSurcharge) return 'Paquetería y recargo de reparto propio'
  if (applies.carrier) return 'Solo paquetería'
  if (applies.ownRouteSurcharge) return 'Solo recargo de reparto propio'
  return 'Nada: es lo mismo que «Sin apoyo»'
})
const maxText = computed(() => (draft.value?.maxPerOrderCents == null ? 'Sin tope' : formatMoneyShort(draft.value.maxPerOrderCents)))
const botText = computed(() => {
  const bot = draft.value?.botEscalation
  if (!bot) return ''
  const parts = [
    bot.orderTotalAboveCents != null ? `si el pedido supera ${formatMoneyShort(bot.orderTotalAboveCents)}` : null,
    bot.supportAboveCents != null ? `si el apoyo supera ${formatMoneyShort(bot.supportAboveCents)}` : null,
  ].filter(Boolean)
  return parts.length ? `Pasa a una persona ${parts.join(' o ')}` : 'Nunca'
})
const ruleCount = computed(() => {
  const count = draft.value?.rules.length ?? 0
  return count ? `${count} ${count === 1 ? 'regla' : 'reglas'}` : 'Sin apoyo'
})
const nothingApplies = computed(() => !!draft.value && !draft.value.appliesTo.carrier && !draft.value.appliesTo.ownRouteSurcharge)

const loadForbidden = computed(() => readApiErrorEnvelope(query.error.value).status === 403)

// Publish.
const confirmOpen = shallowRef(false)
const publishError = shallowRef<string | null>(null)
const conflict = shallowRef<SupportPolicyView | null>(null)
const historyOpen = shallowRef(false)

function onPublish() {
  if (issues.value.length > 0) {
    showErrors.value = true
    const firstRule = issues.value.map((issue) => /^rule:(\w+):/.exec(issue.key)?.[1]).find(Boolean)
    if (firstRule && !editing.value) editing.value = firstRule as SupportRuleKind
    return
  }
  publishError.value = null
  confirmOpen.value = true
}

async function onConfirm(note: string) {
  if (!draft.value) return
  const body = toPublishBody(draft.value, baseVersion.value, note)
  publishError.value = null
  try {
    const answer = await publish.mutateAsync(body)
    confirmOpen.value = false
    reset(answer.policy)
    warning.value = answer.warnings.includes('NO_SUPPORT_APPLIES')
      ? `Publicaste la versión ${answer.policy.version}. Este apoyo no aplica a ningún envío: paquetería y recargo de reparto propio están apagados.`
      : null
    toast.add({ title: `Versión ${answer.policy.version} publicada`, description: 'El punto de venta y el chatbot ya la usan.', color: 'success' })
  } catch (err) {
    const outcome = mapPublishError(err, body)
    if (outcome.kind === 'conflict') {
      confirmOpen.value = false
      conflict.value = outcome.current
    } else if (outcome.kind === 'invalid') {
      confirmOpen.value = false
      showErrors.value = true
      const key = outcome.fieldKey
      const visible = key && (key.startsWith('rule:') || key === 'rules' || key in PARSE_LABEL)
      if (key && visible) {
        serverErrors.value = { [key]: outcome.message }
        const type = /^rule:(\w+)/.exec(key)?.[1] as SupportRuleKind | undefined
        if (type) editing.value = type
      } else banner.value = outcome.message
    } else publishError.value = outcome.message
  }
}

const theirChanges = computed(() => (conflict.value && base.value ? draftChanges(base.value, policyToDraft(conflict.value)) : []))

function adoptCurrent(current: SupportPolicyView) {
  queryClient.setQueryData(supportPolicyKeys.policy(props.tenantId), current)
  void queryClient.invalidateQueries({ queryKey: supportPolicyKeys.versions(props.tenantId) })
}

function onRebase() {
  const current = conflict.value
  if (!current || !base.value || !draft.value) return
  const theirs = policyToDraft(current)
  const next = rebaseDraft(base.value, draft.value, theirs)
  base.value = theirs
  baseVersion.value = current.version
  draft.value = next
  conflict.value = null
  adoptCurrent(current)
}

function onConflictDiscard() {
  const current = conflict.value
  if (!current) return
  conflict.value = null
  reset(current)
  adoptCurrent(current)
}

function onDiscard() {
  if (active.value) reset(active.value)
}
</script>

<template>
  <section class="support-panel" aria-labelledby="support-policy-title">
    <h2 id="support-policy-title" class="sr-only">Apoyo de envío</h2>

    <div v-if="query.isLoading.value" class="support-panel__skeleton" aria-busy="true" data-testid="support-loading">
      <USkeleton class="h-6 w-64" />
      <USkeleton class="h-40 w-full" />
      <USkeleton class="h-24 w-full" />
    </div>

    <EmptyState
      v-else-if="query.isError.value && loadForbidden"
      kind="forbidden"
      title="No tienes acceso a la política de apoyo"
      description="Pide el permiso «Ver apoyo de envío»."
    />

    <EmptyState
      v-else-if="query.isError.value || !active || !draft || !base"
      kind="error"
      title="No se pudo cargar la política de apoyo"
      action-label="Reintentar"
      :action-loading="query.isFetching.value"
      @action="query.refetch()"
    />

    <template v-else>
      <div class="support-panel__version" data-testid="support-version">
        <StatusBadge :label="`Versión ${active.version} vigente`" tone="success" />
        <span class="support-panel__version-text">{{ versionLine }}</span>
        <UButton
          color="neutral"
          variant="outline"
          icon="i-lucide-history"
          label="Historial de versiones"
          class="support-panel__history"
          data-testid="support-history-open"
          @click="historyOpen = true"
        />
      </div>

      <p v-if="!canManage" class="support-panel__notice" data-testid="support-readonly">
        <UIcon name="i-lucide-lock" aria-hidden="true" />
        <span><b>Solo lectura</b> · Para cambiar la política necesitas el permiso «Administrar apoyo de envío».</span>
      </p>
      <p v-if="warning" class="support-panel__notice" data-tone="warning" role="status" data-testid="support-warning">
        <UIcon name="i-lucide-triangle-alert" aria-hidden="true" /><span>{{ warning }}</span>
      </p>
      <p v-if="banner" class="support-panel__notice" data-tone="danger" role="alert" data-testid="support-banner">
        <UIcon name="i-lucide-circle-alert" aria-hidden="true" /><span>{{ banner }}</span>
      </p>

      <div class="support-panel__grid">
        <div class="support-panel__policy">
          <HfSectionCard title="Reglas de apoyo">
            <template #meta>{{ ruleCount }}</template>
            <p class="support-panel__lead">El apoyo es lo que la tienda paga del envío; el cliente paga el resto.</p>
            <SupportRuleList
              v-model:editing="editing"
              :rules="draft.rules"
              :base="base"
              :can-manage="canManage"
              :errors="listErrors"
              :show-errors="showErrors"
              @update:rules="onRules"
              @parse-error="onParseError"
            />
          </HfSectionCard>

          <HfSectionCard title="Aplica a">
            <div v-if="canManage" class="support-panel__switches">
              <HfSwitchRow
                :model-value="draft.appliesTo.carrier"
                label="Paquetería"
                description="Guías de las paqueterías conectadas"
                test-id="support-applies-carrier"
                @update:model-value="patchDraft({ appliesTo: { ...draft.appliesTo, carrier: $event } })"
              />
              <HfSwitchRow
                :model-value="draft.appliesTo.ownRouteSurcharge"
                label="Recargo de reparto propio"
                description="Solo el recargo de las zonas que lo tienen; las zonas sin recargo ya son gratis"
                test-id="support-applies-surcharge"
                @update:model-value="patchDraft({ appliesTo: { ...draft.appliesTo, ownRouteSurcharge: $event } })"
              />
            </div>
            <p v-else class="support-panel__value">{{ appliesText }}</p>
          </HfSectionCard>

          <HfSectionCard title="Tope por pedido">
            <template #meta>Opcional</template>
            <div v-if="canManage" class="support-panel__field">
              <label for="support-max-per-order" class="support-panel__label">Apoyo máximo por pedido</label>
              <HfMoneyInput
                id="support-max-per-order"
                :model-value="draft.maxPerOrderCents"
                placeholder="Sin tope"
                :error="limitError('maxPerOrderCents')"
                data-testid="support-max-per-order"
                @update:model-value="patchDraft({ maxPerOrderCents: $event })"
                @validation="onParseError('maxPerOrderCents', $event)"
              />
              <span class="support-panel__help">Vacío = sin tope. De todos modos, el apoyo nunca pasa del costo del envío.</span>
            </div>
            <p v-else class="support-panel__value">{{ maxText }}</p>
          </HfSectionCard>

          <HfSectionCard title="Chatbot: cuándo pasar a una persona">
            <p class="support-panel__lead">
              El chatbot usa estas mismas reglas. Fuera de estos límites no confirma el envío: lo pasa a una persona en «Solicitudes».
            </p>
            <template v-if="canManage">
              <div class="support-panel__pair">
                <div class="support-panel__field">
                  <label for="support-bot-order" class="support-panel__label">Si el pedido supera</label>
                  <HfMoneyInput
                    id="support-bot-order"
                    :model-value="draft.botEscalation.orderTotalAboveCents"
                    placeholder="Nunca"
                    :error="limitError('botEscalation.orderTotalAboveCents')"
                    data-testid="support-bot-order"
                    @update:model-value="patchDraft({ botEscalation: { ...draft.botEscalation, orderTotalAboveCents: $event } })"
                    @validation="onParseError('botEscalation.orderTotalAboveCents', $event)"
                  />
                </div>
                <div class="support-panel__field">
                  <label for="support-bot-support" class="support-panel__label">Si el apoyo supera</label>
                  <HfMoneyInput
                    id="support-bot-support"
                    :model-value="draft.botEscalation.supportAboveCents"
                    placeholder="Nunca"
                    :error="limitError('botEscalation.supportAboveCents')"
                    data-testid="support-bot-support"
                    @update:model-value="patchDraft({ botEscalation: { ...draft.botEscalation, supportAboveCents: $event } })"
                    @validation="onParseError('botEscalation.supportAboveCents', $event)"
                  />
                </div>
              </div>
              <span class="support-panel__help">Vacío = nunca pasa por ese motivo.</span>
            </template>
            <p v-else class="support-panel__value">{{ botText }}</p>
          </HfSectionCard>

          <div v-if="canManage && showErrors && issues.length" class="support-panel__issues" role="group" aria-label="Pendientes para publicar" data-testid="support-issues">
            <p v-for="issue in issues" :key="issue.key" class="support-panel__issue">
              <UIcon name="i-lucide-triangle-alert" aria-hidden="true" /><span>{{ issue.label }}</span>
            </p>
          </div>
        </div>

        <aside class="support-panel__preview" aria-label="Prueba con un pedido">
          <SupportPreviewCard
            v-model:sample="sample"
            v-model:mode="previewMode"
            :result="preview.data.value ?? null"
            :policy="previewPolicy"
            :loading="preview.calculating.value"
            :error="preview.isError.value"
            :error-message="previewIssue?.message ?? null"
            :blocked="previewBlocked"
            :show-mode="dirty"
            :active-version="active.version"
            @retry="preview.retry()"
          />
        </aside>
      </div>

      <SupportPublishBar
        v-if="dirty"
        :change-count="changes.length"
        :active-version="baseVersion"
        :saving="publish.isPending.value"
        :invalid-count="issues.length"
        :show-errors="showErrors"
        @publish="onPublish"
        @discard="onDiscard"
      />

      <SupportPublishDialog
        v-model:open="confirmOpen"
        :next-version="baseVersion + 1"
        :active-version="baseVersion"
        :changes="changes"
        :no-support="draft.rules.length === 0"
        :nothing-applies="nothingApplies"
        :saving="publish.isPending.value"
        :error="publishError"
        @confirm="onConfirm"
      />

      <SupportConflictDialog
        :open="conflict !== null"
        :current="conflict"
        :their-changes="theirChanges"
        :my-changes="changes"
        @rebase="onRebase"
        @discard="onConflictDiscard"
        @close="conflict = null"
      />
    </template>

    <SupportHistorySlideover v-model:open="historyOpen" :tenant-id="tenantId" />
  </section>
</template>

<style scoped>
.support-panel { display: grid; gap: 16px; min-width: 0; }
.support-panel__skeleton { display: grid; gap: 12px; }
.support-panel__version { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; color: var(--hf-muted); font-size: 13px; }
.support-panel__version-text { flex: 1 1 18rem; min-width: 0; }
.support-panel__history { min-height: 44px; }
.support-panel__notice { display: flex; align-items: flex-start; gap: 8px; border: 1px solid var(--hf-border); border-radius: var(--hf-radius-card); background: var(--hf-surface-muted); padding: 12px 16px; color: var(--hf-ink); font-size: 13px; }
.support-panel__notice :deep(svg) { flex: none; width: 16px; height: 16px; margin-top: 1px; color: var(--hf-muted); }
.support-panel__notice[data-tone='warning'] { border-color: transparent; background: var(--hf-warning-soft); }
.support-panel__notice[data-tone='warning'] :deep(svg) { color: var(--hf-warning); }
.support-panel__notice[data-tone='danger'] { border-color: var(--hf-danger-border); background: var(--hf-danger-soft); color: var(--hf-danger); }
.support-panel__notice[data-tone='danger'] :deep(svg) { color: var(--hf-danger); }
.support-panel__grid { display: grid; gap: 24px; align-items: start; }
.support-panel__policy { display: grid; gap: 24px; min-width: 0; }
.support-panel__lead { margin: -8px 0 12px; color: var(--hf-muted); font-size: 13px; }
.support-panel__switches { display: grid; gap: 8px; }
.support-panel__field { display: grid; align-content: start; gap: 6px; max-width: 22rem; }
.support-panel__pair { display: grid; gap: 16px; }
.support-panel__label { color: var(--hf-ink); font-size: 13px; font-weight: 500; }
.support-panel__help { display: block; margin-top: 4px; color: var(--hf-muted); font-size: 12px; }
.support-panel__value { color: var(--hf-ink); font-size: 14px; }
.support-panel__issues { display: grid; gap: 6px; border: 1px solid var(--hf-border); border-radius: var(--hf-radius-card); background: var(--hf-surface-muted); padding: 12px 16px; font-size: 13px; }
.support-panel__issue { display: flex; align-items: flex-start; gap: 6px; color: var(--hf-warning); font-weight: 600; }
.support-panel__issue :deep(svg) { flex: none; width: 14px; height: 14px; margin-top: 2px; }
.support-panel__preview { min-width: 0; }
@media (min-width: 640px) {
  .support-panel__pair { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .support-panel__pair .support-panel__field { max-width: none; }
}
/* Direction A: the test order sits beside the policy at 404 px and stays in view while editing. */
@media (min-width: 1280px) {
  .support-panel__grid { grid-template-columns: minmax(0, 1fr) 404px; }
  .support-panel__preview { position: sticky; top: 16px; }
}
</style>
