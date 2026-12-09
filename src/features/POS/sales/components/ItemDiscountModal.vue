<script setup lang="ts">
/**
 * ItemDiscountModal — manual discount of one sale line.
 *
 * Handoff 44 §4 (T4h1): an optional «Motivo» goes as the top-level `reason`
 * (3–200 characters). When the discount answers `422 APPROVAL_REQUIRED`,
 * ManagerApprovalDialog asks for the approver, PIN and reason and re-sends the
 * same body plus `reason` and `approval` once.
 */
import { computed, ref, watch } from 'vue'
import type { ApprovalRequiredDetails } from '../interfaces/approval.types'
import type { ApplyItemDiscountPayload, SaleItem } from '../interfaces/sale.types'
import ManagerApprovalDialog from './approval/ManagerApprovalDialog.vue'
import HfSegmented from '@/core/shared/components/form/HfSegmented.vue'
import { REASON_MAX, REASON_MIN, normalizeReason, readApprovalRequired } from './approval/managerApproval'
import { formatCentsMXN } from '../utils/currency.utils'
import { parseDecimalInput, parseMoneyInput } from '@/core/shared/utils/money-input.utils'
import { hasSalesEntryToken } from '../utils/salesEntryPortal'

const props = defineProps<{
  open: boolean
  item: SaleItem
  onApplyDiscount: (itemId: string, payload: ApplyItemDiscountPayload) => Promise<unknown>
  /**
   * Optional teleport boundary marker forwarded to the installed Modal's
   * `ui.content`. Absent by default, so the dialog keeps `sm:max-w-lg` and
   * every native default.
   */
  portalClass?: string
}>()
const emit = defineEmits<{ 'update:open': [value: boolean] }>()

const mode = ref<'amount' | 'percentage'>('amount')
// Recheck N6: a short single choice (system «Segmented geometry»).
const MODE_ITEMS = [
  { label: 'Monto', value: 'amount' },
  { label: 'Porcentaje', value: 'percentage' },
]
const amountInput = ref('')
const percentInput = ref('')
const titleInput = ref('')
const reasonInput = ref('')
const error = ref<string | null>(null)
const isSubmitting = ref(false)

// Manager step (handoff 44 §4): the numbers of the 422 and the body that got it.
const approvalDetails = ref<ApprovalRequiredDetails | null>(null)
const approvalBody = ref<ApplyItemDiscountPayload | null>(null)
const approvalOpen = ref(false)

const reasonText = computed(() => normalizeReason(reasonInput.value))
const reasonError = computed(() =>
  reasonText.value.length > 0 && reasonText.value.length < REASON_MIN
    ? `Escribe al menos ${REASON_MIN} caracteres o deja el motivo vacío.`
    : undefined,
)

// T22/S18: the one money rule (`70,55` is 70.55; an ambiguous comma or a third
// decimal is an error, never a guess). Blank text is no value and no error.
const amountParse = computed(() => (amountInput.value.trim() ? parseMoneyInput(amountInput.value) : null))
const amountCents = computed(() => (amountParse.value && 'cents' in amountParse.value ? amountParse.value.cents : null))
const amountError = computed(() => (amountParse.value && 'error' in amountParse.value ? amountParse.value.error : undefined))

const percentParse = computed(() =>
  percentInput.value.trim() ? parseDecimalInput(percentInput.value, { maxFractionDigits: 2 }) : null,
)
const percentValue = computed(() => (percentParse.value && 'text' in percentParse.value ? Number(percentParse.value.text) : null))
const percentError = computed(() => (percentParse.value && 'error' in percentParse.value ? percentParse.value.error : undefined))

const previewDiscountCents = computed(() => {
  if (mode.value === 'amount') return amountCents.value ?? 0
  const percent = percentValue.value ?? 0
  return Math.round((props.item.unitPriceCents * percent) / 100)
})

const previewFinalCents = computed(() => props.item.unitPriceCents - previewDiscountCents.value)

// T3: optional, inert unless the caller supplies the marker. The owned
// checkout marker is appended only for the sales opt-in.
const modalUi = computed(() => {
  if (!props.portalClass) return undefined
  const content = hasSalesEntryToken(props.portalClass)
    ? `${props.portalClass} sales-pos-checkout`
    : props.portalClass
  return { content }
})

const canSubmit = computed(() => {
  if (isSubmitting.value || reasonError.value) return false
  if (mode.value === 'amount') {
    return Number.isInteger(amountCents.value) && (amountCents.value ?? 0) > 0 && (amountCents.value ?? 0) < props.item.unitPriceCents
  }
  return (percentValue.value ?? 0) > 0 && (percentValue.value ?? 0) <= 100
})

async function submit() {
  error.value = null
  if (isSubmitting.value) return
  if (!canSubmit.value) {
    // A short reason is explained under its own field.
    if (!reasonError.value) error.value = 'Ingresa un descuento válido.'
    return
  }

  const title = titleInput.value.trim()
  const reason = reasonText.value
  const extra = { ...(title ? { title } : {}), ...(reason ? { reason } : {}) }
  const payload: ApplyItemDiscountPayload =
    mode.value === 'amount'
      ? { type: 'amount', amountCents: amountCents.value ?? 0, ...extra }
      : { type: 'percentage', percent: percentValue.value ?? 0, ...extra }

  isSubmitting.value = true
  try {
    await props.onApplyDiscount(props.item.id, payload)
    emit('update:open', false)
  } catch (failure) {
    const details = readApprovalRequired(failure)
    if (details) {
      approvalBody.value = payload
      approvalDetails.value = details
      approvalOpen.value = true
    } else {
      error.value = 'No se pudo aplicar el descuento.'
    }
  } finally {
    isSubmitting.value = false
  }
}

/** One re-send of the approved body through the caller's own submit. */
function sendApproved(body: object) {
  return props.onApplyDiscount(props.item.id, body as ApplyItemDiscountPayload)
}

function onApprovalOpen(value: boolean) {
  approvalOpen.value = value
  if (!value) {
    approvalDetails.value = null
    approvalBody.value = null
  }
}

function onApproved() {
  onApprovalOpen(false)
  emit('update:open', false)
}

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) return
    mode.value = 'amount'
    amountInput.value = ''
    percentInput.value = ''
    titleInput.value = ''
    reasonInput.value = ''
    error.value = null
    isSubmitting.value = false
    onApprovalOpen(false)
  },
)
</script>

<template>
  <UModal class="hf-dialog" :open="open" title="Agregar descuento" :content="{ class: 'sm:max-w-lg' }" :ui="modalUi" @update:open="emit('update:open', $event)">
    <template #body>
      <form id="item-discount-form" class="space-y-4 sales-pos-checkout-window" @submit.prevent="submit">
        <section class="rounded-lg border border-default p-3 space-y-2 bg-elevated/30">
          <p class="text-sm font-medium">Resumen del ítem</p>
          <p class="text-xs text-muted">Precio actual: {{ formatCentsMXN(item.unitPriceCents) }}</p>
        </section>

        <section class="rounded-lg border border-default p-3 space-y-3">
          <p id="item-discount-mode-label" class="text-sm font-medium">Modo de descuento</p>
          <HfSegmented
            :items="MODE_ITEMS"
            :model-value="mode"
            labelledby="item-discount-mode-label"
            @update:model-value="mode = $event as 'amount' | 'percentage'"
          />
          <p v-if="mode === 'amount'" class="text-xs text-muted">Descuenta un monto fijo en MXN sobre el precio unitario.</p>
          <p v-else class="text-xs text-muted">Aplica un porcentaje mayor a 0 y hasta 100 sobre el precio unitario.</p>
        </section>

        <UFormField v-if="mode === 'amount'" label="Descuento en pesos (MXN)" description="Debe ser mayor a 0 y menor que el precio actual." :error="amountError">
          <UInput
            v-model="amountInput"
            class="w-full"
            type="text"
            inputmode="decimal"
            placeholder="Ej: 50"
          />
        </UFormField>

        <UFormField v-else label="Porcentaje de descuento (%)" description="Rango válido: mayor a 0 y hasta 100." :error="percentError">
          <UInput
            v-model="percentInput"
            class="w-full"
            type="text"
            inputmode="decimal"
            placeholder="Ej: 10"
          />
        </UFormField>

        <UFormField label="Título (opcional)">
          <UInput v-model="titleInput" class="w-full" placeholder="Ej: Promo especial" />
        </UFormField>

        <UFormField
          label="Motivo (opcional)"
          description="Queda en el registro del cambio. Si el descuento necesita autorización de un gerente, será obligatorio."
          :error="reasonError"
        >
          <UInput
            v-model="reasonInput"
            data-testid="item-discount-reason"
            class="w-full"
            :maxlength="REASON_MAX"
            placeholder="Ej: Producto de exhibición"
          />
        </UFormField>

        <p class="text-xs text-muted font-medium">
          Precio actual: {{ formatCentsMXN(item.unitPriceCents) }} → Precio final: {{ formatCentsMXN(Math.max(previewFinalCents, 0)) }}
        </p>
        <UAlert v-if="error" color="warning" variant="soft" :description="error" />
      </form>

      <ManagerApprovalDialog
        v-if="approvalDetails && approvalBody"
        :open="approvalOpen"
        :details="approvalDetails"
        :body="approvalBody"
        :send="sendApproved"
        :initial-reason="reasonText"
        :portal-class="portalClass"
        @update:open="onApprovalOpen"
        @approved="onApproved"
      />
    </template>

    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton type="button" color="neutral" variant="outline" label="Cancelar" @click="emit('update:open', false)" />
        <UButton type="submit" form="item-discount-form" color="primary" label="Aplicar descuento" :disabled="!canSubmit" :loading="isSubmitting" />
      </div>
    </template>
  </UModal>
</template>
