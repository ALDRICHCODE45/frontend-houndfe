<script setup lang="ts">
/**
 * linked-products T4 (S2, S4; handoff 75 §7): change «¿Aplicar también en…?» outside the save
 * dialog (it no longer shows with ALL_EXCEPT_OWN / ALL / NEVER). Four radio cards with the owner's
 * labels; saved on «Guardar preferencia» (server-side, per user, every branch and device).
 */
import { computed, ref, watch } from 'vue'
import HfRadioCards, { type HfRadioCardItem } from '@/core/shared/components/selection/HfRadioCards.vue'
import { LINKED_APPLY_MODES, type LinkedApplyMode } from '../interfaces/product-links.types'
import { useLinkedApplyPreference } from '../composables/useLinkedApply'
import { LINKED_APPLY_MODE_DESCRIPTIONS, LINKED_APPLY_MODE_LABELS } from '../utils/linkedApply'

declare const useToast: () => {
  add: (options: { title: string; description?: string; color?: 'success' | 'error' | 'warning' | 'primary' | 'neutral' }) => void
}

const open = defineModel<boolean>('open', { default: false })
const toast = useToast()
const preference = useLinkedApplyPreference(false)
const choice = ref<LinkedApplyMode>('ASK')
const saving = ref(false)
const error = ref('')

const items = computed<HfRadioCardItem[]>(() =>
  LINKED_APPLY_MODES.map((mode) => ({ value: mode, label: LINKED_APPLY_MODE_LABELS[mode], description: LINKED_APPLY_MODE_DESCRIPTIONS[mode] })),
)

watch(open, async (isOpen) => {
  if (!isOpen) return
  error.value = ''
  choice.value = await preference.read()
})

async function save() {
  saving.value = true
  error.value = ''
  try {
    await preference.save(choice.value)
    open.value = false
    toast.add({ title: 'Preferencia guardada', description: LINKED_APPLY_MODE_LABELS[choice.value], color: 'success' })
  } catch {
    error.value = 'No se pudo guardar tu preferencia. Inténtalo de nuevo.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <UModal
    v-model:open="open"
    class="hf-dialog"
    title="Cuando guardes un producto vinculado"
    description="Es tu preferencia: te sigue en todas tus sucursales y dispositivos."
    :content="{ class: 'hf-theme hf-ui sm:max-w-lg' }"
    :ui="{ header: 'shrink-0 pe-14 sm:pe-14' }"
  >
    <template #body>
      <div class="flex flex-col gap-3" data-testid="linked-preference-dialog">
        <HfRadioCards
          :model-value="choice"
          :items="items"
          label="Cuando guardes un producto vinculado"
          @update:model-value="choice = $event as LinkedApplyMode"
        />
        <p class="text-xs text-[var(--hf-muted)]">El stock nunca se copia. Sin preguntar, igual te avisamos qué sucursal se omitió.</p>
        <p v-if="error" class="flex items-start gap-1.5 text-[13px] font-medium text-[var(--hf-danger)]" role="alert">
          <UIcon name="i-lucide-circle-alert" class="mt-px size-4 shrink-0" aria-hidden="true" />
          {{ error }}
        </p>
      </div>
    </template>
    <template #footer>
      <div class="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
        <UButton label="Cancelar" color="neutral" variant="outline" class="justify-center" :disabled="saving" @click="open = false" />
        <UButton label="Guardar preferencia" color="primary" class="hf-primary-control justify-center" :loading="saving" @click="save" />
      </div>
    </template>
  </UModal>
</template>
