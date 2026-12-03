<script setup lang="ts">
/**
 * «Reimprimir» (handoff 37 §3): download a bought label in a chosen format. Envíos Perros reprints
 * in either format; Skydropx only in the format it was bought in (`labelFormats.reprint` of
 * GET /shipping/providers). A `422 LABEL_FORMAT_NOT_SUPPORTED { supported }` narrows the choice.
 */
import { computed, ref, watch } from 'vue'
import { useShippingProviders } from '@/features/shipping/shipping-providers/composables/useShippingProviders'
import { useShipmentDocuments } from '../composables/useShipmentDocuments'
import type { LabelFormat, Shipment } from '../interfaces/shipments.types'
import { isLabelFormat, labelFormatLabel, reprintFormats, shipmentCarrierText } from '../utils/shipmentFormat'

const props = defineProps<{
  open: boolean
  shipment: Pick<Shipment, 'id' | 'provider' | 'carrier' | 'trackingNumber' | 'labelFormat'> | null
  portalClass?: string
}>()

const emit = defineEmits<{ 'update:open': [value: boolean] }>()

const { query: providersQuery } = useShippingProviders({ canRead: () => props.open })
const documents = useShipmentDocuments()

const supported = ref<string[] | null>(null)
const format = ref<LabelFormat>('thermal_4x6')
const errorMessage = ref<string | null>(null)

const options = computed(() =>
  props.shipment ? reprintFormats(props.shipment, providersQuery.data.value?.providers, supported.value) : [],
)
const reason = computed(() => options.value.find((option) => !option.enabled)?.reason ?? null)
const selected = computed(() => options.value.find((option) => option.format === format.value) ?? null)
const description = computed(() => {
  if (!props.shipment) return undefined
  const text = shipmentCarrierText(props.shipment)
  return `${text.carrier} · ${text.detail}`
})

function pickEnabled() {
  if (selected.value?.enabled) return
  const first = options.value.find((option) => option.enabled)
  if (first) format.value = first.format
}

watch(
  () => props.open,
  (open) => {
    if (!open) return
    supported.value = null
    errorMessage.value = null
    format.value = isLabelFormat(props.shipment?.labelFormat) ? props.shipment.labelFormat : 'thermal_4x6'
    pickEnabled()
  },
  { immediate: true },
)
watch(options, pickEnabled)

async function confirm() {
  if (!props.shipment || !selected.value?.enabled) return
  errorMessage.value = null
  const outcome = await documents.downloadLabel(props.shipment.id, format.value)
  if (outcome.ok) {
    emit('update:open', false)
    return
  }
  if (outcome.code === 'PENDING') return
  if (outcome.code === 'LABEL_FORMAT_NOT_SUPPORTED' && outcome.supported?.length) supported.value = outcome.supported
  errorMessage.value = outcome.message
}

const modalUi = computed(() => (props.portalClass ? { content: props.portalClass } : undefined))
</script>

<template>
  <UModal
    :open="open"
    title="Reimprimir guía"
    :description="description"
    :content="{ class: 'sm:max-w-md' }"
    :ui="modalUi"
    @update:open="emit('update:open', $event)"
  >
    <template #body>
      <div class="space-y-3" data-testid="label-reprint-dialog">
        <div class="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Formato de la guía">
          <button
            v-for="option in options"
            :key="option.format"
            type="button"
            role="radio"
            class="reprint-dialog__choice"
            :aria-checked="format === option.format"
            :data-selected="format === option.format ? 'true' : undefined"
            :disabled="!option.enabled"
            :data-testid="`reprint-format-${option.format}`"
            @click="format = option.format"
          >
            {{ labelFormatLabel(option.format) }}
          </button>
        </div>
        <p v-if="reason" class="text-xs text-(--hf-muted)" data-testid="reprint-reason">{{ reason }}</p>
        <UAlert v-if="errorMessage" color="warning" variant="soft" :description="errorMessage" data-testid="reprint-error" />
      </div>
    </template>
    <template #footer>
      <div class="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <UButton color="neutral" variant="ghost" class="min-h-11 justify-center sm:min-h-0" @click="emit('update:open', false)">Cancelar</UButton>
        <UButton
          icon="i-lucide-printer"
          class="hf-primary-control min-h-11 justify-center sm:min-h-0"
          :disabled="!selected?.enabled || documents.downloading.value !== null"
          :loading="documents.downloading.value === 'label'"
          data-testid="reprint-confirm"
          @click="confirm"
        >
          Descargar
        </UButton>
      </div>
    </template>
  </UModal>
</template>

<style scoped>
.reprint-dialog__choice { min-height: 44px; padding: 0 12px; border: 1px solid var(--hf-border); border-radius: var(--hf-radius-control); background: var(--hf-field); color: var(--hf-ink); font-size: 14px; font-weight: 600; cursor: pointer; }
.reprint-dialog__choice:hover:not(:disabled):not([data-selected='true']) { border-color: var(--hf-field-border); }
.reprint-dialog__choice[data-selected='true'] { border-color: var(--hf-active); background: var(--hf-active-soft); color: var(--hf-active); }
.reprint-dialog__choice:disabled { cursor: not-allowed; background: var(--hf-page); color: var(--hf-muted); border-color: var(--hf-border); }
.reprint-dialog__choice:focus-visible { outline: 2px solid var(--hf-focus); outline-offset: 2px; }
</style>
