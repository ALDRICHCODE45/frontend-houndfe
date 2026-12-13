<script setup lang="ts">
/**
 * LinkedMoneySwitchConfirmDialog — the question before turning «Saldo a favor compartido» or «Crédito
 * compartido» on or off (handoff 76 §9.4, linked-customers T3a). Two short lists, «Qué cambia» and «Qué no
 * cambia», so the person sees that existing balances stay where they are and nothing moves. A refusal
 * (403 NO_PERMISSION_IN_ALL_BRANCHES) stays inside the dialog in words; the switch does not move.
 */
import type { SwitchConfirmCopy } from '../utils/linkedMoneySettingsCopy'

defineProps<{
  copy: SwitchConfirmCopy
  saving: boolean
  error: string | null
}>()

const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ confirm: [] }>()
</script>

<template>
  <UModal
    v-model:open="open"
    class="hf-dialog"
    :title="copy.title"
    description="Revisa qué cambia antes de guardar. Aplica a todas las sucursales del negocio."
    :dismissible="!saving"
    :close="saving ? false : { class: 'size-11 justify-center' }"
    :content="{ class: 'hf-theme hf-ui sm:max-w-lg' }"
    :ui="{ header: 'shrink-0 pe-14 sm:pe-14' }"
  >
    <template #body>
      <div class="grid gap-4 text-sm" data-testid="linked-money-confirm">
        <section class="grid gap-2" aria-labelledby="linked-money-confirm-changes">
          <h3 id="linked-money-confirm-changes" class="text-[13px] font-semibold text-(--hf-heading)">Qué cambia</h3>
          <ul class="grid gap-1.5">
            <li v-for="line in copy.changes" :key="line" class="flex items-start gap-2 text-(--hf-ink)">
              <UIcon name="i-lucide-arrow-right" class="mt-0.5 size-4 shrink-0 text-(--hf-active)" aria-hidden="true" />
              <span>{{ line }}</span>
            </li>
          </ul>
        </section>
        <section class="grid gap-2 rounded-xl border border-(--hf-border) bg-(--hf-page) p-3" aria-labelledby="linked-money-confirm-unchanged">
          <h3 id="linked-money-confirm-unchanged" class="text-[13px] font-semibold text-(--hf-heading)">Qué no cambia</h3>
          <ul class="grid gap-1.5">
            <li v-for="line in copy.unchanged" :key="line" class="flex items-start gap-2 text-[13px] text-(--hf-ink)">
              <UIcon name="i-lucide-shield-check" class="mt-0.5 size-4 shrink-0 text-(--hf-success)" aria-hidden="true" />
              <span>{{ line }}</span>
            </li>
          </ul>
        </section>
        <p
          v-if="error"
          class="flex items-start gap-1.5 text-[13px] font-medium text-(--hf-danger)"
          role="alert"
          data-testid="linked-money-confirm-error"
        >
          <UIcon name="i-lucide-circle-alert" class="mt-px size-4 shrink-0" aria-hidden="true" />
          <span>{{ error }}</span>
        </p>
      </div>
    </template>
    <template #footer>
      <div class="flex w-full flex-col gap-2 sm:flex-row sm:justify-end sm:gap-3">
        <UButton
          label="Cancelar"
          color="neutral"
          variant="outline"
          class="justify-center"
          data-testid="linked-money-confirm-cancel"
          :disabled="saving"
          @click="open = false"
        />
        <UButton
          :label="copy.confirmLabel"
          color="primary"
          class="hf-primary-control justify-center"
          data-testid="linked-money-confirm-submit"
          :loading="saving"
          @click="emit('confirm')"
        />
      </div>
    </template>
  </UModal>
</template>
