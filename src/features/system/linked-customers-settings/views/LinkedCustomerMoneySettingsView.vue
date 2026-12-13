<script setup lang="ts">
/**
 * LinkedCustomerMoneySettingsView — «Clientes vinculados» under Configuración (`/sistema/clientes-vinculados`,
 * handoff 76 §9.2–§9.4, linked-customers T3a, board 07 with its provisional copy replaced by §9).
 *
 * Two independent switch rows («Selección sin checkboxes»), both off by default: «Saldo a favor
 * compartido» and «Crédito compartido», each with its consequence and a concrete example in the correct
 * direction (the branch whose balance is used owes the branch that sold). A switch never flips on its own:
 * it opens a confirm dialog (what changes / what does not) and PUTs only that key. Without
 * update:LinkedCustomerMoneySettings the rows are read only with the reason.
 */
import { computed, ref, shallowRef } from 'vue'
import { RouterLink } from 'vue-router'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import HfSectionCard from '@/core/shared/components/form/HfSectionCard.vue'
import HfSwitchRow from '@/core/shared/components/selection/HfSwitchRow.vue'
import LinkedMoneySwitchConfirmDialog from '../components/LinkedMoneySwitchConfirmDialog.vue'
import { useLinkedMoneySettings } from '../composables/useLinkedMoneySettings'
import type { LinkedMoneySwitch } from '../interfaces/linkedMoneySettings.types'
import {
  SETTINGS_PERMISSION_LABEL,
  settingCopy,
  settingsSaveErrorMessage,
  switchConfirmCopy,
  updatedByLine,
} from '../utils/linkedMoneySettingsCopy'

const SWITCHES: LinkedMoneySwitch[] = ['sharedStoreCredit', 'sharedCredit']
const SAVED_WORDS: Record<LinkedMoneySwitch, string> = {
  sharedStoreCredit: 'saldo a favor compartido',
  sharedCredit: 'crédito compartido',
}

const state = useLinkedMoneySettings()
const readOnlyReason = `Solo lectura: para cambiarlo se necesita el permiso «${SETTINGS_PERMISSION_LABEL}» en todas las sucursales.`

const rows = computed(() => SWITCHES.map((key) => ({ key, ...settingCopy(key, state.names.value) })))
const lastChange = computed(() => (state.settings.value ? updatedByLine(state.settings.value) : null))

const pending = shallowRef<{ key: LinkedMoneySwitch; value: boolean } | null>(null)
const dialogOpen = computed({
  get: () => pending.value !== null,
  set: (open: boolean) => {
    if (!open && !state.saving.value) pending.value = null
  },
})
const confirmCopy = computed(() =>
  pending.value ? switchConfirmCopy(pending.value.key, pending.value.value, state.names.value) : null,
)
const saveError = ref<string | null>(null)
const savedText = ref<string | null>(null)

function ask(key: LinkedMoneySwitch, value: boolean) {
  if (!state.canUpdate.value) return
  saveError.value = null
  savedText.value = null
  pending.value = { key, value }
}

async function confirm() {
  const change = pending.value
  if (!change) return
  saveError.value = null
  try {
    await state.save({ [change.key]: change.value })
    savedText.value = `Guardado: ${SAVED_WORDS[change.key]} ${change.value ? 'prendido' : 'apagado'}.`
    pending.value = null
  } catch (error) {
    saveError.value = settingsSaveErrorMessage(error)
  }
}
</script>

<template>
  <div class="hf-theme hf-ui mx-auto flex w-full max-w-3xl min-w-0 flex-col gap-6 md:px-6" data-testid="linked-money-view">
    <header class="hf-page-header">
      <h1 class="hf-page-title">Clientes vinculados</h1>
      <p class="hf-page-subtitle">Crédito y saldo a favor de un mismo cliente en varias sucursales. Aplica a todo el negocio.</p>
    </header>

    <EmptyState
      v-if="!state.canRead.value"
      kind="forbidden"
      title="No tienes acceso a este ajuste"
      description="Pide a quien administra tu rol el permiso «Ver clientes»."
    />

    <div v-else-if="state.isLoading.value" class="grid gap-3" aria-busy="true">
      <span class="sr-only" role="status">Cargando el ajuste…</span>
      <USkeleton v-for="index in 2" :key="index" class="h-24 w-full !rounded-xl" />
    </div>

    <EmptyState
      v-else-if="state.isError.value"
      kind="error"
      title="No se pudo cargar el ajuste"
      description="Revisa tu conexión e intenta de nuevo."
      action-label="Reintentar"
      @action="state.refetch()"
    />

    <HfSectionCard v-else-if="state.settings.value" title="Crédito y saldo a favor" :heading-level="2">
      <div class="grid gap-5">
        <p class="text-sm text-(--hf-ink)">
          Por defecto cada sucursal lleva su propio crédito y su propio saldo a favor. Prender una opción no mueve dinero:
          solo cambia cómo se leen y se usan los saldos desde ese momento. Los clientes no vinculados no cambian.
        </p>

        <div v-for="row in rows" :key="row.key" class="grid gap-2">
          <HfSwitchRow
            :model-value="state.settings.value[row.key]"
            :label="row.label"
            :description="row.description"
            on-label="Compartido"
            off-label="Por sucursal"
            :saving="state.saving.value && pending?.key === row.key"
            :disabled="!state.canUpdate.value"
            :disabled-reason="state.canUpdate.value ? undefined : readOnlyReason"
            :test-id="`linked-money-switch-${row.key}`"
            @update:model-value="ask(row.key, $event)"
          />
          <p
            class="flex items-start gap-2 px-4 text-[13px] text-(--hf-muted)"
            :data-testid="`linked-money-example-${row.key}`"
          >
            <UIcon name="i-lucide-lightbulb" class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>{{ row.example }}</span>
          </p>
        </div>

        <p
          v-if="savedText"
          class="flex items-center gap-1.5 text-[13px] font-medium text-(--hf-success)"
          role="status"
          data-testid="linked-money-saved"
        >
          <UIcon name="i-lucide-circle-check" class="size-4 shrink-0" aria-hidden="true" />
          <span>{{ savedText }}</span>
        </p>

        <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-(--hf-border) pt-3 text-[13px]">
          <span class="text-(--hf-muted)" data-testid="linked-money-last-change">{{ lastChange ?? 'Sin cambios desde que existe el ajuste.' }}</span>
          <RouterLink
            v-if="state.canReadBalances.value"
            to="/pos/cuentas-entre-sucursales"
            class="inline-flex min-h-11 items-center gap-1 font-semibold text-(--hf-action) underline underline-offset-2"
          >
            Ver cuentas entre sucursales
            <UIcon name="i-lucide-arrow-right" class="size-4" aria-hidden="true" />
          </RouterLink>
        </div>
      </div>
    </HfSectionCard>

    <LinkedMoneySwitchConfirmDialog
      v-if="confirmCopy"
      v-model:open="dialogOpen"
      :copy="confirmCopy"
      :saving="state.saving.value"
      :error="saveError"
      @confirm="confirm"
    />
  </div>
</template>
