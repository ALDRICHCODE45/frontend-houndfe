<script setup lang="ts">
/**
 * SupportConflictDialog — 409 POLICY_VERSION_CONFLICT (design 06 frame 3).
 * Someone published while the user was editing: nothing was sent, the draft
 * stays. Shows what the other version changed and what the user changed;
 * «Revisar sobre la versión X» reapplies the draft on top of it (the owner
 * rebases and the user reviews and publishes again), «Descartar mis cambios»
 * adopts the newer version.
 */
import { computed } from 'vue'
import type { SupportPolicyView } from '../interfaces/support-policy.types'
import type { DraftChange } from '../utils/policyDraft'
import { formatPublishedAt } from '../utils/policyDates'

const props = defineProps<{
  open: boolean
  current: SupportPolicyView | null
  theirChanges: DraftChange[]
  myChanges: DraftChange[]
}>()
const emit = defineEmits<{ rebase: []; discard: []; close: [] }>()

const title = computed(() => (props.current ? `Alguien publicó la versión ${props.current.version}` : ''))
const who = computed(() => {
  const current = props.current
  if (!current) return ''
  const name = current.actor?.name ?? 'Alguien'
  return `${name} publicó la versión ${current.version} el ${formatPublishedAt(current.publishedAt)}, mientras editabas.`
})

function changeText(change: DraftChange) {
  return change.from ? `${change.label}: ${change.from} → ${change.to}` : `${change.label}: ${change.to}`
}
</script>

<template>
  <UModal
    :open="open && !!current"
    :title="title"
    :ui="{ content: 'hf-theme hf-ui support-dialog' }"
    @update:open="(value: boolean) => !value && emit('close')"
  >
    <template #description>
      <span class="sr-only">Tus cambios no se publicaron y siguen aquí.</span>
    </template>

    <template #body>
      <div v-if="current" class="support-conflict" role="alert" data-testid="conflict-dialog">
        <p>{{ who }} Tus cambios no se publicaron y siguen aquí.</p>
        <div class="support-conflict__cols">
          <section class="support-conflict__box">
            <h3>Versión {{ current.version }}<template v-if="current.actor"> (de {{ current.actor.name }})</template></h3>
            <ul v-if="theirChanges.length">
              <li v-for="change in theirChanges" :key="change.key">{{ changeText(change) }}</li>
            </ul>
            <p v-else class="support-conflict__muted">Sin diferencias con la versión de la que partiste.</p>
          </section>
          <section class="support-conflict__box" data-tone="info">
            <h3>Tus cambios</h3>
            <ul>
              <li v-for="change in myChanges" :key="change.key">{{ changeText(change) }}</li>
            </ul>
          </section>
        </div>
        <p class="support-conflict__muted">
          Al revisar, tus cambios quedan encima de la versión {{ current.version }}; donde los dos cambiaron lo mismo se queda lo tuyo. Revisa la prueba y publica de nuevo.
        </p>
      </div>
    </template>

    <template #footer>
      <div v-if="current" class="support-conflict__foot">
        <UButton color="neutral" variant="outline" label="Descartar mis cambios" data-testid="conflict-discard" @click="emit('discard')" />
        <UButton class="hf-primary-control" :label="`Revisar sobre la versión ${current.version}`" data-testid="conflict-rebase" @click="emit('rebase')" />
      </div>
    </template>
  </UModal>
</template>

<style scoped>
.support-conflict { display: grid; gap: 14px; color: var(--hf-ink); font-size: 14px; }
.support-conflict__cols { display: grid; gap: 12px; }
.support-conflict__box { display: grid; gap: 6px; border-radius: var(--hf-radius-card); background: var(--hf-surface-muted); padding: 12px; font-size: 13px; }
.support-conflict__box[data-tone='info'] { background: var(--hf-active-soft); }
.support-conflict__box h3 { color: var(--hf-heading); font-size: 13px; font-weight: 600; }
.support-conflict__box ul { display: grid; gap: 4px; padding-left: 16px; list-style: disc; }
.support-conflict__muted { color: var(--hf-muted); font-size: 13px; }
.support-conflict__foot { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; width: 100%; }
@media (min-width: 640px) {
  .support-conflict__cols { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 639px) {
  .support-conflict__foot > * { flex: 1 1 100%; justify-content: center; min-height: 44px; }
}
</style>
