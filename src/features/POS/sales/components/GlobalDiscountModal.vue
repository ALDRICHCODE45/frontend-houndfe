<script setup lang="ts">
/**
 * GlobalDiscountModal — one discount for every line of the sale.
 *
 * Handoff 44 §4 (T4h1): an optional «Motivo» goes as the top-level `reason`
 * (3–200 characters). If any line goes over the threshold the request answers
 * `422 APPROVAL_REQUIRED` once for all of them; ManagerApprovalDialog asks for
 * the approver, PIN and reason and re-sends the same body plus `reason` and
 * `approval` once.
 */
import { computed, ref, watch } from 'vue'
import type { ApprovalRequiredDetails } from '../interfaces/approval.types'
import type { ApplyGlobalDiscountPayload, GlobalDiscountStrategy } from '../interfaces/sale.types'
import ManagerApprovalDialog from './approval/ManagerApprovalDialog.vue'
import { REASON_MAX, REASON_MIN, normalizeReason, readApprovalRequired } from './approval/managerApproval'
import { parseDecimalInput, parseMoneyInput } from '@/core/shared/utils/money-input.utils'
import { hasSalesEntryToken } from '../utils/salesEntryPortal'

const props = defineProps<{
  open: boolean
  itemCount: number
  hasExistingDiscounts: boolean
  onApplyGlobalDiscount: (payload: ApplyGlobalDiscountPayload) => Promise<unknown>
  /**
   * Optional teleport boundary marker forwarded to the installed Modal's
   * `ui.content`. Absent by default, so the dialog keeps `sm:max-w-lg` and
   * every native default.
   */
  portalClass?: string
}>()

const emit = defineEmits<{ 'update:open': [value: boolean] }>()

const mode = ref<'amount' | 'percentage'>('percentage')
const strategy = ref<GlobalDiscountStrategy>('replace')
const amountInput = ref('')
const percentInput = ref('')
const titleInput = ref('')
const reasonInput = ref('')
const error = ref<string | null>(null)
const isSubmitting = ref(false)

// Manager step (handoff 44 §4): the numbers of the 422 and the body that got it.
const approvalDetails = ref<ApprovalRequiredDetails | null>(null)
const approvalBody = ref<ApplyGlobalDiscountPayload | null>(null)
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

const canSubmit = computed(() => {
  if (isSubmitting.value || reasonError.value) return false
  if (mode.value === 'amount') {
    return Number.isInteger(amountCents.value) && (amountCents.value ?? 0) > 0
  }
  return (percentValue.value ?? 0) > 0 && (percentValue.value ?? 0) <= 99
})

// T3: optional, inert unless the caller supplies the marker. The owned
// checkout marker is appended only for the sales opt-in.
const modalUi = computed(() => {
  if (!props.portalClass) return undefined
  const content = hasSalesEntryToken(props.portalClass)
    ? `${props.portalClass} sales-pos-checkout`
    : props.portalClass
  return { content }
})

async function submit() {
  error.value = null
  if (isSubmitting.value) return
  if (!canSubmit.value) {
    // A short reason is explained under its own field.
    if (!reasonError.value) error.value = 'Ingresa un descuento válido.'
    return
  }

  isSubmitting.value = true
  const title = titleInput.value.trim()
  const reason = reasonText.value
  const base = {
    ...(title ? { discountTitle: title } : {}),
    strategy: strategy.value,
    ...(reason ? { reason } : {}),
  }

  const payload: ApplyGlobalDiscountPayload =
    mode.value === 'amount'
      ? { type: 'amount', amountCents: amountCents.value ?? 0, ...base }
      : { type: 'percentage', percent: percentValue.value ?? 0, ...base }
  try {
    await props.onApplyGlobalDiscount(payload)
    emit('update:open', false)
  } catch (failure) {
    const details = readApprovalRequired(failure)
    if (details) {
      approvalBody.value = payload
      approvalDetails.value = details
      approvalOpen.value = true
    } else {
      error.value = 'No se pudo aplicar el descuento. Intenta de nuevo.'
    }
  } finally {
    isSubmitting.value = false
  }
}

/** One re-send of the approved body through the caller's own submit. */
function sendApproved(body: object) {
  return props.onApplyGlobalDiscount(body as ApplyGlobalDiscountPayload)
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
    mode.value = 'percentage'
    strategy.value = 'replace'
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
  <UModal class="hf-dialog" :open="open" title="Descuento global" :content="{ class: 'sm:max-w-lg' }" :ui="modalUi" @update:open="emit('update:open', $event)">
    <template #body>
      <form id="global-discount-form" class="space-y-4 sales-pos-checkout-window" @submit.prevent="submit">
        <!-- Info section -->
        <section class="rounded-lg border border-default p-3 space-y-1 bg-elevated/30">
          <div class="flex items-center gap-2">
            <UIcon name="i-lucide-badge-percent" class="h-4 w-4 text-primary" />
            <p class="text-sm font-medium text-highlighted">Aplicar a toda la venta</p>
          </div>
          <p class="text-xs text-muted">
            <template v-if="itemCount === 1">El descuento se aplicará al producto del carrito.</template>
            <template v-else>El descuento se aplicará a los <strong>{{ itemCount }} productos</strong> del carrito.</template>
          </p>
        </section>

        <!-- Mode toggle -->
        <section class="rounded-lg border border-default p-3 space-y-3">
          <p class="text-sm font-medium">Tipo de descuento</p>
          <div class="grid grid-cols-2 gap-2">
            <UButton type="button" class="w-full" label="Porcentaje" :variant="mode === 'percentage' ? 'solid' : 'outline'" @click="mode = 'percentage'" />
            <UButton type="button" class="w-full" label="Monto fijo" :variant="mode === 'amount' ? 'solid' : 'outline'" @click="mode = 'amount'" />
          </div>
          <p v-if="mode === 'percentage'" class="text-xs text-muted">Aplica un porcentaje (1–99%) sobre el precio unitario de cada producto.</p>
          <p v-else class="text-xs text-muted">Descuenta un monto fijo en MXN a cada producto. Si algún producto tiene precio menor, se omitirá.</p>
        </section>

        <!-- Input fields -->
        <UFormField v-if="mode === 'percentage'" label="Porcentaje de descuento (%)" description="Rango válido: 1 a 99." :error="percentError">
          <UInput
            v-model="percentInput"
            class="w-full"
            type="text"
            inputmode="decimal"
            placeholder="Ej: 10"
          />
        </UFormField>

        <UFormField v-else label="Descuento en pesos (MXN)" description="Se aplica a cada producto individualmente." :error="amountError">
          <UInput
            v-model="amountInput"
            class="w-full"
            type="text"
            inputmode="decimal"
            placeholder="Ej: 50"
          />
        </UFormField>

        <UFormField label="Título (opcional)">
          <UInput v-model="titleInput" class="w-full" placeholder="Ej: Promo del día" />
        </UFormField>

        <UFormField
          label="Motivo (opcional)"
          description="Queda en el registro del cambio. Si el descuento necesita autorización de un gerente, será obligatorio."
          :error="reasonError"
        >
          <UInput
            v-model="reasonInput"
            data-testid="global-discount-reason"
            class="w-full"
            :maxlength="REASON_MAX"
            placeholder="Ej: Liquidación de temporada"
          />
        </UFormField>

        <!-- Strategy toggle (only shown when items already have discounts) -->
        <section v-if="hasExistingDiscounts" class="rounded-lg border border-default p-3 space-y-3">
          <p class="text-sm font-medium">Descuentos existentes</p>
          <p class="text-xs text-muted">Algunos productos ya tienen descuento. ¿Qué hacer con ellos?</p>
          <div class="grid grid-cols-2 gap-2">
            <UButton
              type="button"
              class="w-full"
              :variant="strategy === 'replace' ? 'solid' : 'outline'"
              @click="strategy = 'replace'"
            >
              <template #leading>
                <UIcon name="i-lucide-replace" class="h-4 w-4" />
              </template>
              Reemplazar
            </UButton>
            <UButton
              type="button"
              class="w-full"
              :variant="strategy === 'skip' ? 'solid' : 'outline'"
              @click="strategy = 'skip'"
            >
              <template #leading>
                <UIcon name="i-lucide-shield-check" class="h-4 w-4" />
              </template>
              Mantener
            </UButton>
          </div>
          <p v-if="strategy === 'replace'" class="text-xs text-muted">
            Se reemplazarán todos los descuentos actuales con el nuevo descuento global.
          </p>
          <p v-else class="text-xs text-muted">
            Los productos que ya tienen descuento lo mantendrán. Solo se aplicará a los que no tienen.
          </p>
        </section>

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
      <div class="flex justify-end gap-2">
        <UButton type="button" color="neutral" variant="soft" label="Cancelar" @click="emit('update:open', false)" />
        <UButton
          type="submit"
          form="global-discount-form"
          color="primary"
          label="Aplicar a todos"
          :disabled="!canSubmit"
          :loading="isSubmitting"
        />
      </div>
    </template>
  </UModal>
</template>
