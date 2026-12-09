<script setup lang="ts">
/**
 * ProductAxisAddModal — Adds an axis to a saved product with variants (handoff 68 «Agregar un
 * eje»): the new axis goes last and every variant needs its value. For the first axis of a
 * names-only product the value replaces the variant name, so each row starts from that name
 * (`prefill`) and the values must not repeat.
 *
 * Validates before emitting: the name (free, ≤ 50, not another axis ignoring case and accents),
 * one value per variant (≤ 100) and no repeated combination. The owner sends the request and
 * passes back `pending` / `error`.
 *
 * Events: submit({ name, values: [{ variantId, value }] })
 */
import { computed, reactive, shallowRef, watch } from 'vue'
import {
  COMBINATION_DUPLICATE_MESSAGE,
  axisNameError,
  axisValueError,
  hasDuplicateCombination,
} from '../utils/variantAxes'

export interface AxisAddVariantRow {
  id: string
  label: string
  /** The variant's values on the current axes, in order (`[]` for a names-only variant). */
  currentValues: string[]
  /** Where the value field starts. */
  prefill: string
}

const open = defineModel<boolean>('open', { required: true })

const props = defineProps<{
  initialName: string
  /** The product's current axis names. */
  existingNames: string[]
  variants: AxisAddVariantRow[]
  pending?: boolean
  error?: string
}>()

const emit = defineEmits<{
  submit: [payload: { name: string; values: { variantId: string; value: string }[] }]
}>()

const name = shallowRef('')
const values = reactive<Record<string, string>>({})
const nameError = shallowRef('')
const rowErrors = reactive<Record<string, string>>({})
const formError = shallowRef('')

const isFirstAxis = computed(() => props.variants.every((variant) => variant.currentValues.length === 0))
const valueLabel = computed(() => name.value.trim() || 'Valor')

function reset() {
  name.value = props.initialName
  nameError.value = ''
  formError.value = ''
  for (const key of Object.keys(values)) delete values[key]
  for (const key of Object.keys(rowErrors)) delete rowErrors[key]
  for (const variant of props.variants) values[variant.id] = variant.prefill
}

watch(open, (isOpen) => { if (isOpen) reset() }, { immediate: true })

function submit() {
  nameError.value = axisNameError(name.value, props.existingNames) ?? ''
  formError.value = ''
  let valid = !nameError.value
  for (const variant of props.variants) {
    const error = axisValueError(valueLabel.value, values[variant.id] ?? '')
    rowErrors[variant.id] = error ?? ''
    if (error) valid = false
  }
  if (!valid) return
  if (hasDuplicateCombination(props.variants.map((variant) => [...variant.currentValues, values[variant.id] ?? '']))) {
    formError.value = COMBINATION_DUPLICATE_MESSAGE
    return
  }
  emit('submit', {
    name: name.value.trim(),
    values: props.variants.map((variant) => ({ variantId: variant.id, value: (values[variant.id] ?? '').trim() })),
  })
}
</script>

<template>
  <UModal class="hf-dialog"
    v-model:open="open"
    title="Agregar eje"
    :content="{ class: 'hf-theme hf-ui sm:max-w-xl' }"
  >
    <template #body>
      <form class="flex flex-col gap-4" novalidate @submit.prevent="submit">
        <UFormField label="Nombre del eje" :error="nameError || undefined">
          <UInput v-model="name" aria-label="Nombre del eje" :maxlength="50" class="w-full" />
        </UFormField>

        <p class="text-sm text-muted" data-testid="axis-add-note">
          <template v-if="isFirstAxis">
            El valor que escribas reemplaza el nombre de cada variante; empieza con su nombre actual.
          </template>
          <template v-else>
            El valor se agrega al final del nombre de cada variante (ej. «Chico / Azul / Nylon»).
          </template>
          Las ventas, cotizaciones y demás registros ya guardados conservan su texto.
        </p>

        <fieldset class="flex flex-col gap-3">
          <legend class="mb-1 text-sm font-semibold text-highlighted">Valor de cada variante</legend>
          <UFormField
            v-for="variant in variants"
            :key="variant.id"
            :label="variant.label"
            :error="rowErrors[variant.id] || undefined"
          >
            <UInput
              v-model="values[variant.id]"
              :aria-label="`${valueLabel} de ${variant.label}`"
              :aria-invalid="rowErrors[variant.id] ? 'true' : undefined"
              :maxlength="100"
              required
              class="w-full"
            />
          </UFormField>
        </fieldset>

        <p v-if="formError || error" class="text-sm text-[var(--hf-danger)]" role="alert" data-testid="axis-add-error">
          {{ formError || error }}
        </p>
      </form>
    </template>

    <template #footer>
      <div class="flex w-full justify-end gap-3">
        <UButton type="button" label="Cancelar" color="neutral" variant="outline" :disabled="pending" @click="open = false" />
        <UButton type="button" label="Agregar eje" color="primary" class="hf-primary-control" :loading="pending" @click="submit" />
      </div>
    </template>
  </UModal>
</template>
