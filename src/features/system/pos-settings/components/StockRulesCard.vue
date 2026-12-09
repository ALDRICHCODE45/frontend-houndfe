<script setup lang="ts">
/**
 * StockRulesCard — «Cuándo se descuenta el inventario» and «Stock apartado» of the branch (handoff 70
 * §2, reserved-stock T1). Two segmented radio groups with a plain explanation of the chosen option.
 * «Guardar» sends both fields with the saved threshold (the PUT needs it); going back to the saved
 * values disables it again. Without `update:PosSettings` it is read-only.
 */
import { computed, shallowRef, useId, watch } from 'vue'
import HfSectionCard from '@/core/shared/components/form/HfSectionCard.vue'
import HfSegmented from '@/core/shared/components/form/HfSegmented.vue'
import type {
  PosSettings,
  PosSettingsPutBody,
  ReservedStockPolicy,
  StockDeductionMode,
} from '../interfaces/pos-settings.types'
import {
  RESERVED_POLICY_ITEMS,
  STOCK_MODE_ITEMS,
  STOCK_MODE_SCOPE_NOTE,
  reservedPolicyHelp,
  stockModeHelp,
} from '../utils/stockRules'
import '../styles/pos-settings-choices.css'

const props = defineProps<{
  settings: PosSettings
  canUpdate: boolean
  saving: boolean
  save: (body: PosSettingsPutBody) => Promise<unknown>
}>()

const uid = useId()
const modeLabelId = `${uid}-mode`
const policyLabelId = `${uid}-policy`

const mode = shallowRef<StockDeductionMode>(props.settings.stockDeductionMode)
const policy = shallowRef<ReservedStockPolicy>(props.settings.reservedStockPolicy)
const saveState = shallowRef<'idle' | 'saved' | 'error'>('idle')

watch(
  () => [props.settings.stockDeductionMode, props.settings.reservedStockPolicy] as const,
  ([savedMode, savedPolicy]) => {
    mode.value = savedMode
    policy.value = savedPolicy
  },
)
watch([mode, policy], () => {
  if (saveState.value !== 'idle') saveState.value = 'idle'
})

const changed = computed(
  () => mode.value !== props.settings.stockDeductionMode || policy.value !== props.settings.reservedStockPolicy,
)
const canSave = computed(() => props.canUpdate && changed.value && !props.saving)

function onMode(value: string) {
  if (value === 'AT_SALE' || value === 'AT_DELIVERY') mode.value = value
}
function onPolicy(value: string) {
  if (value === 'BLOCK' || value === 'ALLOW_WITH_PIN') policy.value = value
}

async function onSave() {
  if (!canSave.value) return
  try {
    await props.save({
      manualPriceManagerApprovalPercent: props.settings.manualPriceManagerApprovalPercent,
      stockDeductionMode: mode.value,
      reservedStockPolicy: policy.value,
    })
    saveState.value = 'saved'
  } catch {
    saveState.value = 'error'
  }
}
</script>

<template>
  <HfSectionCard title="Inventario" :heading-level="2" data-testid="pos-stock-rules">
    <form class="space-y-6" @submit.prevent="onSave">
      <div class="space-y-2">
        <p :id="modeLabelId" class="text-[13px] font-semibold text-(--hf-ink)">Cuándo se descuenta el inventario</p>
        <HfSegmented
          data-testid="pos-stock-mode"
          class="pos-settings-choices"
          :items="STOCK_MODE_ITEMS"
          :model-value="mode"
          :labelledby="modeLabelId"
          :disabled="!canUpdate"
          @update:model-value="onMode"
        />
        <p class="text-[13px] text-(--hf-muted)" data-testid="pos-stock-mode-help">{{ stockModeHelp(mode) }}</p>
        <p class="text-[13px] text-(--hf-muted)">{{ STOCK_MODE_SCOPE_NOTE }}</p>
      </div>

      <div class="space-y-2">
        <p :id="policyLabelId" class="text-[13px] font-semibold text-(--hf-ink)">Stock apartado</p>
        <HfSegmented
          data-testid="pos-reserved-policy"
          class="pos-settings-choices"
          :items="RESERVED_POLICY_ITEMS"
          :model-value="policy"
          :labelledby="policyLabelId"
          :disabled="!canUpdate"
          @update:model-value="onPolicy"
        />
        <p class="text-[13px] text-(--hf-muted)" data-testid="pos-reserved-policy-help">{{ reservedPolicyHelp(policy) }}</p>
        <p v-if="policy === 'ALLOW_WITH_PIN'" class="text-[13px] text-(--hf-muted)">
          Quien autoriza necesita el permiso «Autorizar la venta de stock apartado» y su PIN personal.
        </p>
      </div>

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
          data-testid="pos-stock-save"
          class="min-h-11"
          :loading="saving"
          :disabled="!canSave"
        />
      </div>
    </form>
  </HfSectionCard>
</template>
