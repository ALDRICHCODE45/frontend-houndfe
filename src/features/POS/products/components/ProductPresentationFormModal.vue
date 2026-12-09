<script setup lang="ts">
/**
 * bulk-selling T1 (handoff 73 §4.1) — «Armar presentación» / «Editar presentación».
 *
 * The quantity is typed in kg / l with up to 3 decimals and sent as `baseQuantityKg` (text, never a
 * float). Fixed price, SKU and barcode are optional (an empty price = «calculado» from the price
 * per kg of the sale's list, PUBLICO when it has none — handoff 73 §9.3, owner 2026-12-09). A product with variants picks the variant on create; it cannot change later.
 * Server errors (BARCODE_IN_USE with its owner, SKU_IN_USE, …) stay inside the dialog.
 */
import { computed, ref, watch } from 'vue'
import HfFormField from '@/core/shared/components/form/HfFormField.vue'
import HfMoneyInput from '@/core/shared/components/form/HfMoneyInput.vue'
import HfCombobox from '@/core/shared/components/form/HfCombobox.vue'
import type {
  BulkDisplayUnit,
  CreatePresentationBody,
  ProductPresentation,
  UpdatePresentationBody,
} from '../interfaces/bulk.types'
import { parseKgInput, presentationErrorMessage } from '../utils/bulk'

const props = defineProps<{
  open: boolean
  /** null = a new presentation. */
  presentation: ProductPresentation | null
  displayUnit: BulkDisplayUnit
  variants: readonly { id: string; name: string }[]
  onSubmit: (body: CreatePresentationBody | UpdatePresentationBody) => Promise<unknown>
}>()

const emit = defineEmits<{ 'update:open': [value: boolean] }>()

const name = ref('')
const kg = ref('')
const priceCents = ref<number | null>(null)
const priceInvalid = ref(false)
const sku = ref('')
const barcode = ref('')
const variantId = ref<string | null>(null)
const errors = ref<{ name?: string; kg?: string; variant?: string }>({})
const serverError = ref<string | null>(null)
const saving = ref(false)

const isEdit = computed(() => props.presentation !== null)
// Audit M9: bulk packs are «Paquetes» on screen (the contract calls them presentations).
const title = computed(() => (isEdit.value ? 'Editar paquete' : 'Armar paquete'))
const variantItems = computed(() => props.variants.map((v) => ({ label: v.name, value: v.id })))
const needsVariant = computed(() => !isEdit.value && props.variants.length > 0)

watch(
  () => props.open,
  (open) => {
    if (!open) return
    const current = props.presentation
    name.value = current?.name ?? ''
    kg.value = current?.baseQuantityDisplay ?? ''
    priceCents.value = current?.fixedPriceCents ?? null
    priceInvalid.value = false
    sku.value = current?.sku ?? ''
    barcode.value = current?.barcode ?? ''
    variantId.value = current?.variantId ?? null
    errors.value = {}
    serverError.value = null
  },
  { immediate: true },
)

const optional = (text: string) => (text.trim() === '' ? null : text.trim())

async function save() {
  const next: typeof errors.value = {}
  const trimmed = name.value.trim()
  if (!trimmed || trimmed.length > 60) next.name = 'Escribe un nombre de 1 a 60 caracteres.'
  const quantity = parseKgInput(kg.value)
  if (!quantity.ok) next.kg = `Escribe la cantidad en ${props.displayUnit}, mayor que 0 y con hasta 3 decimales.`
  if (needsVariant.value && !variantId.value) next.variant = 'Elige la variante de la que se descuenta.'
  errors.value = next
  if (Object.keys(next).length > 0 || priceInvalid.value || !quantity.ok) return

  const body: CreatePresentationBody = {
    name: trimmed,
    baseQuantityKg: quantity.value,
    fixedPriceCents: priceCents.value,
    sku: optional(sku.value),
    barcode: optional(barcode.value),
    ...(needsVariant.value ? { variantId: variantId.value } : {}),
  }
  saving.value = true
  serverError.value = null
  try {
    await props.onSubmit(body)
    emit('update:open', false)
  } catch (error) {
    serverError.value = presentationErrorMessage(error)
  } finally {
    saving.value = false
  }
}

function close() {
  if (!saving.value) emit('update:open', false)
}
</script>

<template>
  <UModal
    :open="open"
    :title="title"
    description="Un paquete armado del producto: al venderse descuenta su cantidad del stock."
    :dismissible="!saving"
    :close="saving ? false : { class: 'size-11 justify-center' }"
    @update:open="(value: boolean) => (value ? emit('update:open', true) : close())"
  >
    <template #body>
      <form class="flex flex-col gap-4" novalidate @submit.prevent="save">
        <HfFormField label="Nombre" for="presentation-name" required required-label="Obligatorio" :error="errors.name">
          <UInput
            id="presentation-name"
            v-model="name"
            data-testid="presentation-name"
            placeholder="Ej. Bolsa 400 g"
            autofocus
            class="w-full"
            :maxlength="60"
          />
        </HfFormField>

        <HfFormField
          v-if="needsVariant"
          label="Variante"
          label-id="presentation-variant-label"
          required
          required-label="Obligatorio"
          :error="errors.variant"
        >
          <HfCombobox
            id="presentation-variant"
            label="Variante"
            :items="variantItems"
            :model-value="variantId"
            :invalid="!!errors.variant"
            @update:model-value="variantId = typeof $event === 'string' ? $event : null"
          />
        </HfFormField>

        <HfFormField
          :label="`Cantidad (${displayUnit})`"
          for="presentation-kg"
          required
          required-label="Obligatorio"
          :help="`Hasta 3 decimales: 0.4 = 400 ${displayUnit === 'kg' ? 'g' : 'ml'}.`"
          :error="errors.kg"
        >
          <UInput
            id="presentation-kg"
            v-model="kg"
            data-testid="presentation-kg"
            inputmode="decimal"
            placeholder="Ej. 0.400"
            class="w-full"
          >
            <template #trailing>
              <span class="text-sm text-muted">{{ displayUnit }}</span>
            </template>
          </UInput>
        </HfFormField>

        <HfFormField
          label="Precio fijo (opcional)"
          for="presentation-price"
          :help="`Vacío: se calcula con el precio por ${displayUnit} de la lista de la venta (PUBLICO si no tiene). Con precio fijo, cuesta lo mismo en todas las listas.`"
        >
          <HfMoneyInput
            id="presentation-price"
            v-model="priceCents"
            data-testid="presentation-price"
            :min-cents="1"
            placeholder="Calculado"
            @validation="priceInvalid = $event !== null"
          />
        </HfFormField>

        <div class="grid gap-4 sm:grid-cols-2">
          <HfFormField label="SKU (opcional)" for="presentation-sku">
            <UInput id="presentation-sku" v-model="sku" data-testid="presentation-sku" class="w-full" />
          </HfFormField>
          <HfFormField label="Código de barras (opcional)" for="presentation-barcode">
            <UInput
              id="presentation-barcode"
              v-model="barcode"
              data-testid="presentation-barcode"
              inputmode="numeric"
              class="w-full"
            />
          </HfFormField>
        </div>

        <p
          v-if="serverError"
          role="alert"
          class="m-0 text-sm text-[var(--hf-danger)]"
          data-testid="presentation-form-error"
        >{{ serverError }}</p>
      </form>
    </template>
    <template #footer>
      <div class="flex w-full flex-col gap-2 sm:flex-row sm:justify-end sm:gap-3">
        <UButton
          type="button"
          label="Cancelar"
          color="neutral"
          variant="outline"
          :disabled="saving"
          class="min-h-11 w-full justify-center sm:w-auto"
          @click="close"
        />
        <UButton
          type="button"
          data-testid="presentation-save"
          :label="isEdit ? 'Guardar' : 'Armar paquete'"
          color="primary"
          :loading="saving"
          class="min-h-11 w-full justify-center sm:w-auto"
          @click="save"
        />
      </div>
    </template>
  </UModal>
</template>
