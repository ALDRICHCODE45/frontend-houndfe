<script setup lang="ts">
/**
 * The package the quote priced (contract §10.8): box name (or «Capturado a
 * mano»), weight and measures. «Cambiar paquete» is manager-only
 * (`update:ShippingCharge`, owner Q8): the form opens in place, asks the
 * measures in cm, the weight in kg and a mandatory reason, and quotes again
 * with the override. A cashier sees the control locked with its reason.
 *
 * Board 07 (T4k-B): one line «Caja mediana · 13.9 kg · 45 × 35 × 30 cm» under
 * the address in the same card; «✎ Cambiar paquete» and «↶ Usar caja
 * automática» are outline icon + label buttons (no text-only buttons).
 */
import { computed, nextTick, reactive, ref } from 'vue'
import { dimensionsText, weightText } from '@/features/shipping/pos-order/utils/posOrderFormat'
import type { PackageDimensions, QuotePackage } from '@/features/shipping/pos-order/interfaces/pos-order.types'

const props = defineProps<{
  pkg: QuotePackage | null
  override: { dimensions: PackageDimensions; reason: string } | null
  canOverride: boolean
  /** No package to show yet because the quote failed for packaging reasons. */
  needsOverride?: boolean
}>()

const emit = defineEmits<{
  override: [dimensions: PackageDimensions, reason: string]
  clear: []
}>()

const open = ref(false)
const root = ref<HTMLElement | null>(null)

/** Closes the form and gives the focus back to «Cambiar paquete» (Cancelar, Esc, submit). */
async function closeForm() {
  open.value = false
  await nextTick()
  root.value?.querySelector<HTMLElement>('[data-testid="order-package-change"]')?.focus()
}
const form = reactive({ length: '', width: '', height: '', weight: '', reason: '' })
const errors = reactive<{ measures: string | null; reason: string | null }>({ measures: null, reason: null })

const shown = computed(() => props.pkg ?? null)

function startEdit() {
  const base = props.override?.dimensions ?? props.pkg
  form.length = base ? String(base.lengthCm) : ''
  form.width = base ? String(base.widthCm) : ''
  form.height = base ? String(base.heightCm) : ''
  form.weight = base ? String(base.weightGrams / 1000) : ''
  form.reason = props.override?.reason ?? ''
  errors.measures = null
  errors.reason = null
  open.value = true
}

// ENVIOS-02: the quote problem's «Cambiar paquete» opens this form directly.
defineExpose({ startEdit })

function onFormEscape(event: KeyboardEvent) {
  if (event.defaultPrevented) return
  event.stopPropagation()
  void closeForm()
}

function positiveInt(text: string): number | null {
  const value = Number(text.replace(',', '.'))
  if (!Number.isFinite(value) || value <= 0) return null
  return Math.round(value)
}

function submit() {
  const lengthCm = positiveInt(form.length)
  const widthCm = positiveInt(form.width)
  const heightCm = positiveInt(form.height)
  const weightKg = Number(form.weight.replace(',', '.'))
  const weightGrams = Number.isFinite(weightKg) && weightKg > 0 ? Math.round(weightKg * 1000) : null
  const reason = form.reason.trim()
  errors.measures = lengthCm && widthCm && heightCm && weightGrams ? null : 'Escribe largo, ancho y alto en cm y el peso en kg (mayores que cero).'
  errors.reason = reason.length >= 3 && reason.length <= 200 ? null : 'Escribe el motivo para usar este paquete.'
  if (errors.measures || errors.reason) return
  emit('override', { lengthCm: lengthCm!, widthCm: widthCm!, heightCm: heightCm!, weightGrams: weightGrams! }, reason)
  void closeForm()
}
</script>

<template>
  <div ref="root" class="grid gap-3" data-testid="order-package">
    <div class="sales-pos-order__line sales-pos-order__line-actions">
      <UIcon name="i-lucide-package" class="sales-pos-order__line-icon" aria-hidden="true" />
      <div class="min-w-0 flex-1 sales-pos-order__line-text">
        <!-- Handoff 48 §6: an own-route quote without package data built no parcel. -->
        <p v-if="shown?.source === 'NONE'" data-testid="order-package-none">
          <span class="sales-pos-order__strong">Sin paquete (reparto propio)</span>
        </p>
        <p v-else-if="shown">
          <span class="sr-only">Paquete: </span>
          <span class="sales-pos-order__strong">
            {{ shown.source === 'OVERRIDE' ? 'Capturado a mano' : shown.boxName ?? 'Caja estándar' }}
          </span>
          · <span class="sales-pos-order__fig">{{ weightText(shown.weightGrams) }}</span>
          · <span class="sales-pos-order__fig">{{ dimensionsText(shown) }}</span>
        </p>
        <p v-else class="sales-pos-order__muted">El paquete se arma al cotizar.</p>
        <p v-if="override" class="sales-pos-order__muted">Motivo del cambio: {{ override.reason }}</p>
      </div>
      <template v-if="canOverride">
        <UButton
          v-if="override"
          data-testid="order-package-clear"
          color="neutral"
          variant="outline"
          size="sm"
          icon="i-lucide-undo-2"
          label="Usar caja automática"
          @click="emit('clear')"
        />
        <UButton
          v-if="!open"
          data-testid="order-package-change"
          color="neutral"
          variant="outline"
          size="sm"
          icon="i-lucide-pencil"
          label="Cambiar paquete"
          @click="startEdit"
        />
      </template>
      <span v-else class="sales-pos-order__lock" data-testid="order-package-locked">
        <UIcon name="i-lucide-lock" aria-hidden="true" />
        Cambiar paquete · Solo gerente
      </span>
    </div>

    <form
      v-if="open"
      class="sales-pos-order__form"
      data-testid="order-package-form"
      @submit.prevent="submit"
      @keydown.esc="onFormEscape"
    >
      <p class="sales-pos-order__section-title">Cambiar paquete</p>
      <div class="sales-pos-order__grid">
        <label class="sales-pos-order__field">
          Largo (cm)
          <UInput v-model="form.length" data-testid="pkg-length" inputmode="decimal" autocomplete="off" />
        </label>
        <label class="sales-pos-order__field">
          Ancho (cm)
          <UInput v-model="form.width" data-testid="pkg-width" inputmode="decimal" autocomplete="off" />
        </label>
        <label class="sales-pos-order__field">
          Alto (cm)
          <UInput v-model="form.height" data-testid="pkg-height" inputmode="decimal" autocomplete="off" />
        </label>
        <label class="sales-pos-order__field">
          Peso (kg)
          <UInput v-model="form.weight" data-testid="pkg-weight" inputmode="decimal" autocomplete="off" />
        </label>
      </div>
      <p v-if="errors.measures" class="sales-pos-order__error" role="alert">{{ errors.measures }}</p>
      <label class="sales-pos-order__field">
        Motivo (obligatorio)
        <UTextarea
          v-model="form.reason"
          data-testid="pkg-reason"
          :rows="2"
          :maxlength="200"
          placeholder="Ej. medido en mostrador"
        />
      </label>
      <p v-if="errors.reason" class="sales-pos-order__error" role="alert">{{ errors.reason }}</p>
      <p class="sales-pos-order__muted">Queda en el historial del pedido.</p>
      <div class="sales-pos-order__actions">
        <UButton
          color="neutral"
          variant="outline"
          icon="i-lucide-x"
          label="Cancelar"
          data-testid="pkg-cancel"
          @click="closeForm"
        />
        <UButton type="submit" data-testid="pkg-submit" icon="i-lucide-check" label="Usar y cotizar" @click.prevent="submit" />
      </div>
    </form>
  </div>
</template>
