<script setup lang="ts">
/**
 * SaleMoveRulesCard — «Mover ventas a otra sucursal» of the branch (ODD move-sale T4, doc 79 §6, §7.2).
 * «Corregir cortes cerrados hasta N días» (`saleMoveClosedTillCorrectionMaxDays`): an integer 0–3650,
 * empty = no limit (`null`), 30 by default. Same pattern as the other cards: «Guardar» sends this key
 * plus the saved manager threshold (the PUT needs it); going back to the saved value disables it; the
 * error goes under the field. Without `update:PosSettings` it is read-only.
 */
import { computed, shallowRef, useId, watch } from 'vue'
import HfSectionCard from '@/core/shared/components/form/HfSectionCard.vue'
import type { PosSettings, PosSettingsPutBody } from '../interfaces/pos-settings.types'
import {
  SALE_MOVE_CONSEQUENCE,
  SALE_MOVE_DAYS_HINT,
  describeSaleMoveDays,
  parseSaleMoveDays,
} from '../utils/saleMoveRules'

const props = defineProps<{
  settings: PosSettings
  canUpdate: boolean
  saving: boolean
  save: (body: PosSettingsPutBody) => Promise<unknown>
}>()

const uid = useId()
const fieldId = `${uid}-days`
const hintId = `${uid}-days-hint`

const text = shallowRef('')
const saveState = shallowRef<'idle' | 'saved' | 'error'>('idle')

const saved = computed(() => props.settings.saleMoveClosedTillCorrectionMaxDays)
const parsed = computed(() => parseSaleMoveDays(text.value))
const fieldError = computed(() => ('error' in parsed.value ? parsed.value.error : undefined))
const changed = computed(() => 'value' in parsed.value && parsed.value.value !== saved.value)
const canSave = computed(() => props.canUpdate && changed.value && !props.saving)
// What is saved today (like the threshold card), never the unsaved draft.
const current = computed(() => describeSaleMoveDays(saved.value))

watch(
  saved,
  (value) => {
    text.value = value === null ? '' : String(value)
  },
  { immediate: true },
)
watch(text, () => {
  if (saveState.value !== 'idle') saveState.value = 'idle'
})

async function onSave() {
  if (!canSave.value || !('value' in parsed.value)) return
  try {
    await props.save({
      manualPriceManagerApprovalPercent: props.settings.manualPriceManagerApprovalPercent,
      saleMoveClosedTillCorrectionMaxDays: parsed.value.value,
    })
    saveState.value = 'saved'
  } catch {
    saveState.value = 'error'
  }
}
</script>

<template>
  <HfSectionCard title="Mover ventas a otra sucursal" :heading-level="2" data-testid="pos-sale-move-rules">
    <form class="space-y-4" @submit.prevent="onSave">
      <p class="text-sm text-(--hf-ink)" data-testid="pos-sale-move-current">{{ current }}</p>

      <div class="space-y-1.5">
        <label :for="fieldId" class="block text-[13px] font-semibold text-(--hf-ink)">Corregir cortes cerrados hasta</label>
        <div class="flex items-center gap-2" data-testid="pos-sale-move-days">
          <UInput
            :id="fieldId"
            v-model="text"
            inputmode="numeric"
            placeholder="Sin límite"
            class="w-32"
            :disabled="!canUpdate"
            :aria-invalid="fieldError ? 'true' : undefined"
            :aria-describedby="hintId"
          />
          <span class="text-sm text-(--hf-muted)" aria-hidden="true">días</span>
        </div>
        <p v-if="fieldError" :id="hintId" class="flex items-start gap-1 text-[13px] font-medium text-(--hf-danger)" role="alert">
          <UIcon name="i-lucide-circle-alert" class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{{ fieldError }}</span>
        </p>
        <p v-else :id="hintId" class="text-[13px] text-(--hf-muted)">{{ SALE_MOVE_DAYS_HINT }}</p>
      </div>

      <p class="text-[13px] text-(--hf-muted)" data-testid="pos-sale-move-consequence">{{ SALE_MOVE_CONSEQUENCE }}</p>

      <p v-if="!canUpdate" class="text-[13px] text-(--hf-muted)">
        Solo lectura: para cambiarlo se necesita el permiso «Editar ajustes del punto de venta».
      </p>

      <div v-else class="flex flex-wrap items-center justify-end gap-3">
        <span v-if="saveState === 'saved'" class="text-[13px] text-(--hf-success)" role="status">Guardado</span>
        <span v-else-if="saveState === 'error'" class="text-[13px] text-(--hf-danger)" role="alert">
          No se pudo guardar. Intenta de nuevo.
        </span>
        <UButton
          type="submit"
          color="primary"
          label="Guardar"
          data-testid="pos-sale-move-save"
          class="min-h-11"
          :loading="saving"
          :disabled="!canSave"
        />
      </div>
    </form>
  </HfSectionCard>
</template>
