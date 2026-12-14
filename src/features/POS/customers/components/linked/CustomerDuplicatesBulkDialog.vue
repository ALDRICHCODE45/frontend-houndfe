<script setup lang="ts">
/**
 * linked-customers T4 (board 06 «¿Vincular 3 pares con teléfono y correo iguales?»; handoff 76
 * §5.4): the bulk «Son el mismo» exists only for the exact group (same phone AND e-mail) and always
 * confirms. Every pair is a selectable row (round mark, live count) so one that is not the same can
 * be removed; «Qué pasa al vincular» says what changes before anything is linked.
 */
import { computed, ref, watch } from 'vue'
import HfSelectableRows from '@/core/shared/components/selection/HfSelectableRows.vue'
import type { InboxPair } from '../../interfaces/customer-links.types'

const props = defineProps<{ pairs: readonly InboxPair[]; busy?: boolean }>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ confirm: [pairs: InboxPair[]] }>()

const selected = ref<string[]>([])
watch(
  open,
  (isOpen) => {
    if (isOpen) selected.value = props.pairs.map((pair) => pair.id)
  },
  { immediate: true },
)

const items = computed(() =>
  props.pairs.map((pair) => ({
    value: pair.id,
    label: `${pair.customer.customerName} ↔ ${pair.other.customerName}`,
    description:
      pair.other.customerId === null
        ? `${pair.other.name} · sin acceso: se vincula, no verás sus datos`
        : pair.other.name,
  })),
)
const count = computed(() => selected.value.length)
const title = computed(() => `¿Vincular ${props.pairs.length === 1 ? '1 par' : `${props.pairs.length} pares`} con teléfono y correo iguales?`)
const confirmLabel = computed(() => (count.value === 0 ? 'Elige un par' : `Vincular ${count.value === 1 ? '1 par' : `${count.value} pares`}`))
const countLabel = (chosen: number, total: number) => `${chosen} de ${total} seleccionados`

function confirm() {
  emit(
    'confirm',
    props.pairs.filter((pair) => selected.value.includes(pair.id)),
  )
}
</script>

<template>
  <UModal
    v-model:open="open"
    class="hf-dialog"
    :title="title"
    description="Cada par queda como el mismo cliente. Revisa la lista: si uno no es, quítalo."
    :dismissible="!busy"
    :close="!busy"
    :content="{ class: 'hf-theme hf-ui sm:max-w-xl' }"
    :ui="{ header: 'shrink-0 pe-14 sm:pe-14' }"
  >
    <template #body>
      <div class="flex flex-col gap-4 text-sm" data-testid="duplicates-bulk-dialog">
        <HfSelectableRows v-model="selected" :items="items" label="Pares a vincular" :count-label="countLabel" :disabled="busy" />
        <p class="flex items-start gap-1.5 rounded-[var(--hf-radius-control)] bg-[var(--hf-surface-muted)] p-3 text-[13px] text-[var(--hf-ink)]">
          <UIcon name="i-lucide-info" class="mt-0.5 size-4 shrink-0 text-[var(--hf-muted)]" aria-hidden="true" />
          <span>
            <b class="font-semibold text-[var(--hf-heading)]">Qué pasa al vincular:</b> cada ficha dirá «Mismo cliente que en …». No se mezclan
            ventas, saldos ni datos: cada uno conserva los suyos. Puedes desvincular después desde la ficha.
          </span>
        </p>
      </div>
    </template>
    <template #footer>
      <div class="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
        <UButton label="Cancelar" color="neutral" variant="outline" class="justify-center" :disabled="busy" @click="open = false" />
        <UButton
          :label="confirmLabel"
          color="primary"
          class="hf-primary-control justify-center"
          :disabled="count === 0"
          :loading="busy"
          data-testid="duplicates-bulk-confirm"
          @click="confirm"
        />
      </div>
    </template>
  </UModal>
</template>
