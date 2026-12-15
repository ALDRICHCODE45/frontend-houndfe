<script setup lang="ts">
/**
 * PosSettingsView — «Punto de venta» under Sistema (`/sistema/punto-de-venta`, handoff 44 §2, T4h1).
 *
 * «Pedir gerente si el precio baja más de» N % (integer 1–99; empty = never): manual prices and manual
 * discounts that lower a line by more than N % against the sale's list price need a manager's PIN.
 * Price lists never ask. Handoff 70 §2: the «Inventario» card (StockRulesCard) chooses when stock
 * leaves inventory and whether reserved stock can be sold with a manager PIN. Handoff 72 §2: the
 * «Crédito a clientes» card (CreditRulesCard) sets the branch credit defaults. Handoff 74 §2: the
 * «Cancelaciones y reembolsos» card (CancellationRulesCard) sets the WhatsApp cancellation approval and
 * the refund deduction policy. ODD move-sale T4 (doc 79 §7.2): the «Mover ventas a otra sucursal» card
 * (SaleMoveRulesCard) sets how many days after its cut a closed till can still be corrected. `read:PosSettings`
 * opens it, `update:PosSettings` edits it.
 */
import { computed, ref, useId, watch } from 'vue'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import HfSectionCard from '@/core/shared/components/form/HfSectionCard.vue'
import StockRulesCard from '../components/StockRulesCard.vue'
import CreditRulesCard from '../components/CreditRulesCard.vue'
import CancellationRulesCard from '../components/CancellationRulesCard.vue'
import SaleMoveRulesCard from '../components/SaleMoveRulesCard.vue'
import { usePosSettings } from '../composables/usePosSettings'
import { describeThreshold, parseThresholdInput } from '../utils/posSettingsForm'

const { access, settings, isLoading, isError, refetch, save, saving } = usePosSettings()
const fieldId = useId()
const hintId = `${fieldId}-hint`

const text = ref('')
const saveState = ref<'idle' | 'saved' | 'error'>('idle')

const saved = computed(() => settings.value?.manualPriceManagerApprovalPercent ?? null)
const parsed = computed(() => parseThresholdInput(text.value))
const fieldError = computed(() => ('error' in parsed.value ? parsed.value.error : undefined))
const changed = computed(() => 'value' in parsed.value && parsed.value.value !== saved.value)
const canSave = computed(() => access.canUpdate.value && changed.value && !saving.value)

watch(
  () => settings.value,
  (value) => {
    if (!value) return
    text.value = value.manualPriceManagerApprovalPercent === null ? '' : String(value.manualPriceManagerApprovalPercent)
  },
  { immediate: true },
)

watch(text, () => {
  if (saveState.value !== 'idle') saveState.value = 'idle'
})

async function onSave() {
  if (!canSave.value || !('value' in parsed.value)) return
  try {
    await save({ manualPriceManagerApprovalPercent: parsed.value.value })
    saveState.value = 'saved'
  } catch {
    saveState.value = 'error'
  }
}
</script>

<template>
  <div class="hf-theme hf-ui mx-auto flex w-full max-w-3xl min-w-0 flex-col gap-6 md:px-6" data-testid="pos-settings-view">
    <header class="hf-page-header">
      <h1 class="hf-page-title">Punto de venta</h1>
      <p class="hf-page-subtitle">Reglas de la venta en mostrador para esta sucursal.</p>
    </header>

    <EmptyState
      v-if="!access.canRead.value"
      kind="forbidden"
      title="No tienes acceso a esta pantalla"
      description="Pide a quien administra tu rol el permiso «Ver ajustes del punto de venta»."
    />

    <div v-else-if="isLoading" class="text-sm text-(--hf-muted)" role="status">Cargando los ajustes…</div>

    <EmptyState
      v-else-if="isError"
      kind="error"
      title="No se pudieron cargar los ajustes"
      description="Revisa tu conexión e intenta de nuevo."
    >
      <UButton type="button" variant="outline" color="neutral" label="Reintentar" @click="refetch()" />
    </EmptyState>

    <HfSectionCard v-else-if="settings" title="Autorización de gerente" :heading-level="2">
      <form class="space-y-4" @submit.prevent="onSave">
        <p class="text-sm text-(--hf-ink)" data-testid="pos-threshold-current">{{ describeThreshold(saved) }}</p>

        <div class="space-y-1.5">
          <label :for="fieldId" class="block text-[13px] font-semibold text-(--hf-ink)">
            Pedir gerente si el precio baja más de
          </label>
          <div class="flex items-center gap-2">
            <UInput
              :id="fieldId"
              v-model="text"
              data-testid="pos-threshold-input"
              inputmode="numeric"
              placeholder="Nunca"
              class="w-28"
              :disabled="!access.canUpdate.value"
              :aria-invalid="fieldError ? 'true' : undefined"
              :aria-describedby="hintId"
            />
            <span class="text-sm text-(--hf-muted)" aria-hidden="true">%</span>
          </div>
          <p v-if="fieldError" :id="hintId" class="text-[13px] text-(--hf-danger)" role="alert">{{ fieldError }}</p>
          <p v-else :id="hintId" class="text-[13px] text-(--hf-muted)">
            De 1 a 99 %. Déjalo vacío para no pedir nunca. Se mide contra el precio de la lista de la venta; elegir
            una lista de precios nunca pide gerente.
          </p>
        </div>

        <p v-if="!access.canUpdate.value" class="text-[13px] text-(--hf-muted)">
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
            data-testid="pos-settings-save"
            class="min-h-11"
            :loading="saving"
            :disabled="!canSave"
          />
        </div>
      </form>
    </HfSectionCard>

    <StockRulesCard
      v-if="access.canRead.value && !isLoading && !isError && settings"
      :settings="settings"
      :can-update="access.canUpdate.value"
      :saving="saving"
      :save="save"
    />

    <CreditRulesCard
      v-if="access.canRead.value && !isLoading && !isError && settings"
      :settings="settings"
      :can-update="access.canUpdate.value"
      :saving="saving"
      :save="save"
    />

    <CancellationRulesCard
      v-if="access.canRead.value && !isLoading && !isError && settings"
      :settings="settings"
      :can-update="access.canUpdate.value"
      :saving="saving"
      :save="save"
    />

    <SaleMoveRulesCard
      v-if="access.canRead.value && !isLoading && !isError && settings"
      :settings="settings"
      :can-update="access.canUpdate.value"
      :saving="saving"
      :save="save"
    />
  </div>
</template>
