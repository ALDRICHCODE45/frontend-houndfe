<script setup lang="ts">
/**
 * SupportPublishBar — the sticky save bar of the policy (HfSaveBar look, design
 * 01 A frame 1 and 06 frame 2): «N cambios sin publicar · los pedidos siguen con
 * la versión V hasta que publiques», «Descartar» and the single primary
 * «Publicar versión V+1…». With invalid fields after a publish attempt it says
 * how many to fix; the checklist above is the explanation. Shown only with
 * manage:ShippingSupport and unpublished changes.
 */
import { computed } from 'vue'
import '@/core/shared/components/form/hf-form.css'

const props = defineProps<{
  changeCount: number
  activeVersion: number
  saving: boolean
  invalidCount: number
  showErrors: boolean
}>()
const emit = defineEmits<{ publish: []; discard: [] }>()

const state = computed(() => {
  if (props.saving) return 'saving'
  if (props.showErrors && props.invalidCount > 0) return 'error'
  return 'dirty'
})
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`
</script>

<template>
  <div class="hf-save-bar support-publish-bar" role="region" aria-label="Publicar cambios" data-testid="support-publish-bar">
    <p class="hf-save-bar__status" :data-state="state" aria-live="polite">
      <template v-if="state === 'saving'">Publicando…</template>
      <template v-else-if="state === 'error'">
        <UIcon name="i-lucide-circle-alert" class="hf-save-bar__icon" aria-hidden="true" />
        {{ plural(invalidCount, 'campo por corregir', 'campos por corregir') }} para publicar
      </template>
      <template v-else>
        <span class="hf-save-bar__dot" aria-hidden="true" />
        <span>
          {{ plural(changeCount, 'cambio sin publicar', 'cambios sin publicar') }}
          <span class="support-publish-bar__hint">· los pedidos siguen con la versión {{ activeVersion }} hasta que publiques</span>
        </span>
      </template>
    </p>
    <div class="hf-save-bar__actions">
      <UButton
        color="neutral"
        variant="ghost"
        class="hf-save-bar__discard"
        :disabled="saving"
        label="Descartar"
        data-testid="support-discard"
        @click="emit('discard')"
      />
      <UButton
        class="hf-primary-control"
        :disabled="saving"
        :aria-busy="saving || undefined"
        :label="`Publicar versión ${activeVersion + 1}…`"
        data-testid="support-publish"
        @click="emit('publish')"
      />
    </div>
  </div>
</template>

<style scoped>
.support-publish-bar__hint { color: var(--hf-muted); font-weight: 400; }
@media (max-width: 767px) {
  .support-publish-bar__hint { display: none; }
}
</style>
