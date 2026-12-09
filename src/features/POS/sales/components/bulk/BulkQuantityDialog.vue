<script setup lang="ts">
/**
 * bulk-selling T2 (S2, handoff 73 §9.1) — how much of a bulk product: «Peso», «Monto» or
 * «Presentación» (HfSegmented, design/system.md).
 *
 * - Peso: kg / l with up to 3 decimals, sent as text (`quantityKg`), never rounded here.
 * - Monto: pesos (HfMoneyInput, cents). The server weighs what the amount buys (floor, §2).
 * - Presentación: one of the product's active presentations (of the variant, when there is one)
 *   plus the package count on the quantity stepper.
 * Changing a weight line (`mode: 'edit'`) offers Peso and Monto only (a PATCH takes no presentation).
 * The owner's `onSubmit` sends the request; a rejection stays in the dialog in clear Spanish.
 */
import { computed, ref, watch } from 'vue'
import HfSegmented from '@/core/shared/components/form/HfSegmented.vue'
import HfFormField from '@/core/shared/components/form/HfFormField.vue'
import HfMoneyInput from '@/core/shared/components/form/HfMoneyInput.vue'
import { HfRadioCards } from '@/core/shared/components/selection'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { productBulkApi } from '@/features/POS/products/api/product-bulk.api'
import type { ProductPresentation } from '@/features/POS/products/interfaces/bulk.types'
import { formatPricePerUnit, parseKgInput } from '@/features/POS/products/utils/bulk'
import { bulkLineErrorMessage, type BulkQuantityChoice } from '../../utils/bulkLine.utils'
import type { BulkAddTarget } from './bulkTarget'

type Mode = BulkQuantityChoice['mode']

const props = withDefaults(
  defineProps<{
    open: boolean
    target: BulkAddTarget | null
    /** `add` offers the three ways; `edit` (a weight line) offers Peso and Monto. */
    mode?: 'add' | 'edit'
    initialKg?: string | null
    initialAmountCents?: number | null
    onSubmit: (choice: BulkQuantityChoice) => Promise<unknown>
    portalClass?: string
  }>(),
  { mode: 'add', initialKg: null, initialAmountCents: null, portalClass: undefined },
)

const emit = defineEmits<{ 'update:open': [value: boolean] }>()

const choice = ref<Mode>('weight')
const kg = ref('')
const amountCents = ref<number | null>(null)
const amountInvalid = ref(false)
const presentationId = ref<string | null>(null)
const packages = ref<number>(1)
const fieldError = ref<string | null>(null)
const serverError = ref<string | null>(null)
const saving = ref(false)

const presentations = ref<ProductPresentation[]>([])
const presentationsState = ref<'idle' | 'loading' | 'error'>('idle')

const unit = computed(() => props.target?.displayUnit ?? 'kg')
const baseUnit = computed(() => (unit.value === 'l' ? 'ml' : 'g'))
const title = computed(() => {
  const target = props.target
  if (!target) return ''
  return target.variantName ? `${target.productName} · ${target.variantName}` : target.productName
})
const priceLabel = computed(() =>
  props.target?.priceCents != null ? formatPricePerUnit(props.target.priceCents, unit.value) : 'Sin precio por kg',
)

const segments = computed(() => {
  const items = [
    { label: 'Peso', value: 'weight' },
    { label: 'Monto', value: 'amount' },
  ]
  if (props.mode === 'add') {
    items.push({ label: 'Presentación', value: 'presentation', disabled: presentations.value.length === 0 } as never)
  }
  return items
})

const presentationItems = computed(() =>
  presentations.value.map((p) => ({
    value: p.id,
    label: p.name,
    description: `${p.baseQuantityDisplay} ${p.displayUnit ?? unit.value} · ${formatCentsMXN(p.priceCents)}`,
  })),
)

async function loadPresentations() {
  const target = props.target
  if (!target || props.mode !== 'add') return
  presentationsState.value = 'loading'
  try {
    const list = await productBulkApi.listPresentations(target.productId, 'exclude')
    presentations.value = list.filter((p) => !target.variantId || p.variantId === target.variantId)
    presentationsState.value = 'idle'
  } catch {
    // read:Product missing or network: the cashier still sells by weight or by amount.
    presentations.value = []
    presentationsState.value = 'error'
  }
}

watch(
  () => [props.open, props.target?.productId, props.target?.variantId] as const,
  ([open]) => {
    if (!open) return
    choice.value = props.initialAmountCents != null ? 'amount' : 'weight'
    kg.value = props.initialKg ?? ''
    amountCents.value = props.initialAmountCents ?? null
    amountInvalid.value = false
    presentationId.value = null
    packages.value = 1
    fieldError.value = null
    serverError.value = null
    presentations.value = []
    void loadPresentations()
  },
  { immediate: true },
)

watch(choice, () => {
  fieldError.value = null
  serverError.value = null
})

function readChoice(): BulkQuantityChoice | null {
  if (choice.value === 'weight') {
    const parsed = parseKgInput(kg.value)
    if (!parsed.ok) {
      fieldError.value = `Escribe el peso en ${unit.value}, mayor que 0 y con hasta 3 decimales.`
      return null
    }
    return { mode: 'weight', quantityKg: parsed.value }
  }
  if (choice.value === 'amount') {
    if (amountInvalid.value || amountCents.value == null || amountCents.value < 1) {
      fieldError.value = 'Escribe el monto en pesos, mayor que $0.00.'
      return null
    }
    return { mode: 'amount', amountCents: amountCents.value }
  }
  if (!presentationId.value) {
    fieldError.value = 'Elige una presentación.'
    return null
  }
  if (!Number.isInteger(packages.value) || packages.value < 1) {
    fieldError.value = 'Los paquetes son enteros, desde 1.'
    return null
  }
  return { mode: 'presentation', presentationId: presentationId.value, packages: packages.value }
}

async function submit() {
  fieldError.value = null
  serverError.value = null
  const next = readChoice()
  if (!next) return
  saving.value = true
  try {
    await props.onSubmit(next)
    emit('update:open', false)
  } catch (error) {
    serverError.value =
      bulkLineErrorMessage(error, unit.value) ??
      (error instanceof Error && error.message ? error.message : 'No se pudo guardar la cantidad. Intenta de nuevo.')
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
    :open="open && !!target"
    :title="title"
    :dismissible="!saving"
    :close="saving ? false : { class: 'size-11 justify-center' }"
    :ui="portalClass ? { content: portalClass } : undefined"
    @update:open="(value: boolean) => (value ? emit('update:open', true) : close())"
  >
    <template #description>
      <span data-testid="bulk-qty-price">{{ priceLabel }}</span>
    </template>
    <template #body>
      <form class="flex flex-col gap-4" novalidate data-testid="bulk-qty-form" @submit.prevent="submit">
        <HfSegmented
          :items="segments"
          :model-value="choice"
          label="Cómo se vende"
          :disabled="saving"
          @update:model-value="choice = $event as Mode"
        />

        <HfFormField
          v-if="choice === 'weight'"
          :label="`Peso (${unit})`"
          for="bulk-qty-kg"
          :help="`Hasta 3 decimales: 0.400 = 400 ${baseUnit}.`"
          :error="fieldError ?? undefined"
        >
          <UInput
            id="bulk-qty-kg"
            v-model="kg"
            data-testid="bulk-qty-kg"
            inputmode="decimal"
            autocomplete="off"
            placeholder="0.400"
            size="lg"
            class="w-full"
            autofocus
          >
            <template #trailing><span class="text-sm text-muted">{{ unit }}</span></template>
          </UInput>
        </HfFormField>

        <HfFormField
          v-else-if="choice === 'amount'"
          label="Monto"
          for="bulk-qty-amount"
          help="Se pesa lo que alcance; nunca se cobra más del monto."
          :error="fieldError ?? undefined"
        >
          <HfMoneyInput
            id="bulk-qty-amount"
            v-model="amountCents"
            data-testid="bulk-qty-amount"
            size="lg"
            placeholder="20.00"
            @validation="amountInvalid = $event !== null"
          />
        </HfFormField>

        <template v-else>
          <HfRadioCards
            v-model="presentationId"
            :items="presentationItems"
            label="Presentación"
            selected-label=""
          />
          <HfFormField label="Paquetes" label-id="bulk-qty-packages-label" :error="fieldError ?? undefined">
            <UInputNumber
              v-model="packages"
              data-testid="bulk-qty-packages"
              :min="1"
              :format-options="{ maximumFractionDigits: 0, useGrouping: false }"
              aria-labelledby="bulk-qty-packages-label"
              :increment="{ 'aria-label': 'Agregar un paquete' }"
              :decrement="{ 'aria-label': 'Quitar un paquete' }"
            />
          </HfFormField>
        </template>

        <p v-if="mode === 'add' && presentationsState === 'error'" class="m-0 text-xs text-muted">
          No se pudieron leer las presentaciones; puedes vender por peso o por monto.
        </p>
        <p v-if="serverError" role="alert" class="m-0 text-sm text-[var(--hf-danger)]" data-testid="bulk-qty-error">
          {{ serverError }}
        </p>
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
          class="min-h-11 w-full justify-center sm:min-h-0 sm:w-auto"
          @click="close"
        />
        <UButton
          type="button"
          data-testid="bulk-qty-submit"
          :label="mode === 'edit' ? 'Cambiar cantidad' : 'Agregar'"
          color="primary"
          :loading="saving"
          class="min-h-11 w-full justify-center sm:min-h-0 sm:w-auto"
          @click="submit"
        />
      </div>
    </template>
  </UModal>
</template>
