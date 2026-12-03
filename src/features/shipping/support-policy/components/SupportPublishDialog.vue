<script setup lang="ts">
/**
 * SupportPublishDialog — «¿Publicar la versión N?» (design 01 A frame 3; «Sin
 * apoyo» and empty «Aplica a» warnings from 06 frame 2). Lists what changes
 * against the active version, takes an optional note and says what does not
 * change: existing quotes and sales keep the version they were made with.
 */
import { computed, shallowRef, useId, watch } from 'vue'
import type { DraftChange } from '../utils/policyDraft'

const props = defineProps<{
  open: boolean
  nextVersion: number
  activeVersion: number
  changes: DraftChange[]
  noSupport: boolean
  nothingApplies: boolean
  saving: boolean
  error: string | null
}>()
const emit = defineEmits<{ 'update:open': [open: boolean]; confirm: [note: string] }>()

const note = shallowRef('')
const noteId = useId()
watch(() => props.open, (open) => { if (open) note.value = '' })

const OP_LABEL = { add: 'Se agrega', remove: 'Se quita', change: 'Cambia' } as const
const OP_MARK = { add: '+', remove: '−', change: '~' } as const
const title = computed(() => `¿Publicar la versión ${props.nextVersion}?`)
</script>

<template>
  <UModal
    :open="open"
    :title="title"
    :dismissible="!saving"
    :close="saving ? false : { class: 'size-11 justify-center' }"
    :ui="{ content: 'hf-theme hf-ui support-dialog' }"
    @update:open="emit('update:open', $event)"
  >
    <template #description>
      <span class="sr-only">Reemplaza a la versión {{ activeVersion }} en el punto de venta y en el chatbot.</span>
    </template>

    <template #body>
      <div class="support-dialog__body" data-testid="publish-dialog">
        <p class="support-dialog__lead">Reemplaza a la versión {{ activeVersion }} en el punto de venta y en el chatbot.</p>
        <ul class="support-diff" aria-label="Cambios">
          <li v-for="change in changes" :key="change.key" class="support-diff__item" data-testid="publish-change">
            <span class="support-diff__op" :data-op="change.op" :aria-label="OP_LABEL[change.op]">{{ OP_MARK[change.op] }}</span>
            <span>
              {{ change.label }}:
              <template v-if="change.from"><del>{{ change.from }}</del> → </template>
              <ins v-if="change.op !== 'remove'">{{ change.to }}</ins>
              <del v-else>{{ change.to }}</del>
            </span>
          </li>
        </ul>

        <p v-if="noSupport" class="support-dialog__panel" data-tone="warning">
          <UIcon name="i-lucide-triangle-alert" aria-hidden="true" />
          <span><b>¿Publicar sin apoyo?</b> · Desde la versión {{ nextVersion }} ningún pedido nuevo tendrá apoyo; el cliente paga el envío completo.</span>
        </p>
        <p v-if="nothingApplies" class="support-dialog__panel" data-tone="warning">
          <UIcon name="i-lucide-triangle-alert" aria-hidden="true" />
          <span><b>«Aplica a» está vacío</b> · Con paquetería y recargo apagados, las reglas no aplican a nada. Es lo mismo que «Sin apoyo».</span>
        </p>

        <div class="support-dialog__field">
          <label :for="noteId" class="support-dialog__label">Nota <span class="support-dialog__optional">(opcional)</span></label>
          <UTextarea
            :id="noteId"
            v-model="note"
            :rows="2"
            :maxlength="500"
            autoresize
            placeholder="Por qué cambias la política"
            data-testid="publish-note"
            class="w-full"
          />
        </div>

        <p class="support-dialog__panel" data-tone="info">
          <UIcon name="i-lucide-info" aria-hidden="true" />
          <span>Las cotizaciones y ventas existentes no cambian: se quedan con la versión {{ activeVersion }}. Solo lo que se cotice desde ahora usa la versión {{ nextVersion }}.</span>
        </p>

        <p v-if="error" class="support-dialog__error" role="alert" data-testid="publish-error">
          <UIcon name="i-lucide-circle-alert" aria-hidden="true" /><span>{{ error }}</span>
        </p>
      </div>
    </template>

    <template #footer>
      <div class="support-dialog__foot">
        <UButton color="neutral" variant="outline" label="Cancelar" :disabled="saving" @click="emit('update:open', false)" />
        <UButton
          class="hf-primary-control"
          :loading="saving"
          :disabled="saving"
          :label="`Publicar versión ${nextVersion}`"
          data-testid="publish-confirm"
          @click="emit('confirm', note)"
        />
      </div>
    </template>
  </UModal>
</template>

<style scoped>
.support-dialog__body { display: grid; gap: 14px; font-size: 14px; color: var(--hf-ink); }
.support-dialog__lead { color: var(--hf-muted); font-size: 13px; }
.support-diff { display: grid; gap: 8px; }
.support-diff__item { display: grid; grid-template-columns: 20px minmax(0, 1fr); gap: 8px; align-items: start; }
.support-diff__op { display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 6px; background: var(--hf-surface-muted); color: var(--hf-muted); font-size: 13px; font-weight: 600; }
.support-diff__op[data-op='add'] { background: color-mix(in srgb, var(--hf-success) 12%, var(--hf-surface)); color: var(--hf-success); }
.support-diff__op[data-op='remove'] { background: var(--hf-danger-soft); color: var(--hf-danger); }
.support-diff del { color: var(--hf-muted); }
.support-diff ins { color: var(--hf-heading); font-weight: 600; text-decoration: none; }
.support-dialog__panel { display: flex; align-items: flex-start; gap: 8px; border-radius: var(--hf-radius-card); background: var(--hf-surface-muted); padding: 12px; font-size: 13px; }
.support-dialog__panel[data-tone='info'] { background: var(--hf-active-soft); }
.support-dialog__panel[data-tone='warning'] { background: var(--hf-warning-soft); }
.support-dialog__panel[data-tone='warning'] b { color: var(--hf-warning); }
.support-dialog__panel :deep(svg), .support-dialog__error :deep(svg) { flex: none; width: 16px; height: 16px; margin-top: 1px; }
.support-dialog__field { display: grid; gap: 6px; }
.support-dialog__label { font-size: 13px; font-weight: 500; }
.support-dialog__optional { color: var(--hf-muted); font-weight: 400; }
.support-dialog__error { display: flex; align-items: flex-start; gap: 6px; color: var(--hf-danger); font-size: 13px; }
.support-dialog__foot { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; width: 100%; }
@media (max-width: 639px) {
  .support-dialog__foot > * { flex: 1 1 100%; justify-content: center; min-height: 44px; }
}
</style>
