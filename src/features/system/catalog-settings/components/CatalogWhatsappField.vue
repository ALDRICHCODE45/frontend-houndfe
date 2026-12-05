<script setup lang="ts">
/**
 * CatalogWhatsappField — «WhatsApp de la sucursal» (D32, handoff 58).
 *
 * The number the store uses for «Pedir por WhatsApp». The owner types it with
 * the country code; spaces, dashes, dots and parentheses are allowed and are
 * dropped before saving (same as the backend). Empty clears it, and then the
 * store falls back to the chatbot's general number. Nothing is ever sent from
 * here: the backend only stores and shows the number.
 *
 * The rule (E.164) is checked by the draft validation; its message shows under
 * the field. Read-only mode shows the saved number as text.
 */
import { useId } from 'vue'
import { WHATSAPP_NUMBER_ERROR } from '../utils/catalogSettingsMappers'

const props = withDefaults(
  defineProps<{
    value: string
    invalid?: boolean
    disabled?: boolean
    readonly?: boolean
  }>(),
  { invalid: false, disabled: false, readonly: false },
)

const emit = defineEmits<{ (event: 'change', value: string): void }>()

const headingId = useId()
const inputId = useId()

const HELP =
  'Con lada, por ejemplo +52 1 55 1234 5678. Si lo dejas vacío, la tienda usa el número general del chatbot.'
</script>

<template>
  <section class="cs-group" :aria-labelledby="headingId" data-testid="whatsapp-card">
    <div class="cs-group-head">
      <div>
        <h2 :id="headingId" class="cs-group-title">WhatsApp de la sucursal</h2>
        <p class="cs-group-desc">
          El número al que la tienda en línea manda a tus clientes con «Pedir por WhatsApp».
        </p>
      </div>
    </div>

    <p v-if="props.readonly" class="text-sm text-(--hf-ink)" data-testid="whatsapp-value">
      <template v-if="props.value">{{ props.value }}</template>
      <template v-else>Sin número propio: la tienda usa el número general del chatbot.</template>
    </p>
    <UFormField
      v-else
      label="WhatsApp de la sucursal"
      :name="inputId"
      :help="HELP"
      :error="props.invalid ? WHATSAPP_NUMBER_ERROR : undefined"
      class="max-w-md"
    >
      <UInput
        :id="inputId"
        type="tel"
        inputmode="tel"
        autocomplete="off"
        placeholder="+52 1 55 1234 5678"
        class="w-full"
        :model-value="props.value"
        :disabled="props.disabled"
        data-testid="whatsapp-input"
        @update:model-value="emit('change', String($event ?? ''))"
      />
    </UFormField>
  </section>
</template>
