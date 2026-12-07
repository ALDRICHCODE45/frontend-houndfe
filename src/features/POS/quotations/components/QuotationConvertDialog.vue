<script setup lang="ts">
/**
 * `QuotationConvertDialog.vue` — odd T3 / S4-S5: confirm «Convertir en venta» and show why the
 * backend refused it.
 *
 * Presentational: the parent owns `useConvertQuotationToSale` and passes `pending` / `failure`.
 *   Props ↓  open, pending, failure (decoded rejection or null), confirmLabel, portalClass
 *   Events ↑ confirm (convert, or retry), close, view-sale (saleId of QUOTATION_ALREADY_CONVERTED)
 *
 * Without a failure the body states the pricing rule. With one it shows the Spanish title and line
 * (`conversionFailureCopy`), the unavailable lines with their reason, «Ver venta» when the backend
 * names the sale, and «Reintentar» only when pressing again can succeed.
 *
 * Expired promotions (backend handoff 60, odd S2): with `expiredPromotions` the dialog becomes the
 * user's choice — each promotion with its expiry date (Mexico City), «Respetar el precio cotizado»
 * (emits `honor-expired`) or «Quitar las promociones vencidas» (emits `drop-expired`), and
 * «Cancelar» (emits `close`; nothing else is sent).
 */
import { computed } from 'vue'
import type {
  ExpiredPromotion,
  QuotationConversionFailure,
} from '../interfaces/quotation.types'
import {
  CONVERT_TO_SALE_RULE,
  conversionFailureCopy,
} from '../composables/useConvertQuotationToSale'

const props = withDefaults(
  defineProps<{
    open: boolean
    pending?: boolean
    failure?: QuotationConversionFailure | null
    /** 409 EXPIRED_PROMOTIONS: the choice is pending (`null` otherwise). */
    expiredPromotions?: ExpiredPromotion[] | null
    confirmLabel?: string
    portalClass?: string
  }>(),
  {
    pending: false,
    failure: null,
    expiredPromotions: null,
    confirmLabel: 'Convertir en venta',
    portalClass: 'quotations-workspace-portal',
  },
)

const emit = defineEmits<{
  confirm: []
  close: []
  'view-sale': [saleId: string]
  'honor-expired': []
  'drop-expired': []
}>()

const failureCopy = computed(() => (props.failure ? conversionFailureCopy(props.failure) : null))

const isExpiredChoice = computed(() => props.expiredPromotions !== null)
const title = computed(() =>
  isExpiredChoice.value ? 'Estas promociones ya vencieron' : '¿Convertir en venta?',
)
const showConfirm = computed(
  () => !isExpiredChoice.value && (!failureCopy.value || failureCopy.value.retryable),
)
const confirmText = computed(() => (failureCopy.value ? 'Reintentar' : props.confirmLabel))
const cancelText = computed(() => {
  if (isExpiredChoice.value) return 'Cancelar'
  return failureCopy.value ? 'Cerrar' : 'Volver'
})

const expiryFormatter = new Intl.DateTimeFormat('es-MX', {
  dateStyle: 'medium',
  timeZone: 'America/Mexico_City',
})

/** An unreadable instant never throws (RangeError): it reads «—». */
function formatExpiry(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : expiryFormatter.format(date)
}

function handleClose(): void {
  if (props.pending) return
  emit('close')
}

function handleViewSale(): void {
  const saleId = failureCopy.value?.saleId
  if (saleId) emit('view-sale', saleId)
}
</script>

<template>
  <UModal
    :open="props.open"
    :title="title"
    :dismissible="!props.pending"
    :close="!props.pending"
    :ui="{ content: `hf-theme hf-ui hf-form-overlay ${props.portalClass}` }"
    @update:open="
      (value: boolean) => {
        if (!value) handleClose()
      }
    "
  >
    <template #body>
      <div class="flex flex-col gap-3 text-sm" data-testid="convert-dialog">
        <template v-if="props.expiredPromotions">
          <p class="text-muted" data-testid="convert-dialog-expired-intro">
            Vencieron después de hacer la cotización. Elige cómo convertirla en venta:
          </p>
          <ul
            v-if="props.expiredPromotions.length > 0"
            class="convert-dialog-expired-list"
            data-testid="convert-dialog-expired-list"
          >
            <li
              v-for="promotion in props.expiredPromotions"
              :key="promotion.promotionId"
              class="convert-dialog-expired-item"
              data-testid="convert-dialog-expired-promotion"
            >
              <span class="convert-dialog-expired-title">{{ promotion.title }}</span>
              <span class="text-muted">Venció el {{ formatExpiry(promotion.expiredAt) }}</span>
            </li>
          </ul>
          <dl class="convert-dialog-expired-options">
            <div>
              <dt class="convert-dialog-expired-option">Respetar el precio cotizado</dt>
              <dd class="text-muted" data-testid="convert-dialog-honor-hint">
                La venta queda con el precio cotizado. Los descuentos vencidos pasan como descuentos
                manuales y pueden pedir la autorización de un gerente.
              </dd>
            </div>
            <div>
              <dt class="convert-dialog-expired-option">Quitar las promociones vencidas</dt>
              <dd class="text-muted" data-testid="convert-dialog-drop-hint">
                La venta se cobra sin esos descuentos, así que el total puede subir. Las promociones
                vigentes se mantienen.
              </dd>
            </div>
          </dl>
        </template>
        <p v-else-if="!failureCopy" class="text-muted" data-testid="convert-dialog-rule">
          {{ CONVERT_TO_SALE_RULE }}
        </p>
        <div
          v-else
          role="alert"
          class="convert-dialog-failure"
          data-testid="convert-dialog-failure"
        >
          <p class="convert-dialog-failure-title">{{ failureCopy.title }}</p>
          <p class="mt-1 text-muted">{{ failureCopy.description }}</p>
          <ul v-if="failureCopy.lines.length > 0" class="mt-2 flex list-disc flex-col gap-1 pl-5">
            <li v-for="line in failureCopy.lines" :key="line" data-testid="convert-dialog-line">
              {{ line }}
            </li>
          </ul>
          <button
            v-if="failureCopy.saleId"
            type="button"
            class="quotation-inline-link mt-2"
            data-testid="convert-dialog-view-sale"
            @click="handleViewSale"
          >Ver venta</button>
        </div>
      </div>
    </template>

    <template #footer>
      <div class="flex w-full flex-col gap-2 sm:flex-row sm:justify-end sm:gap-3">
        <UButton
          :label="cancelText"
          color="neutral"
          variant="outline"
          :disabled="props.pending"
          class="min-h-11 w-full justify-center sm:min-h-0 sm:w-auto"
          data-testid="convert-dialog-cancel"
          @click="handleClose"
        />
        <template v-if="isExpiredChoice">
          <UButton
            label="Quitar las promociones vencidas"
            color="neutral"
            variant="outline"
            :disabled="props.pending"
            class="min-h-11 w-full justify-center sm:min-h-0 sm:w-auto"
            data-testid="convert-dialog-drop"
            @click="emit('drop-expired')"
          />
          <UButton
            label="Respetar el precio cotizado"
            color="primary"
            :disabled="props.pending"
            class="min-h-11 w-full justify-center sm:min-h-0 sm:w-auto"
            data-testid="convert-dialog-honor"
            @click="emit('honor-expired')"
          />
        </template>
        <UButton
          v-if="showConfirm"
          :label="confirmText"
          color="primary"
          :loading="props.pending"
          class="min-h-11 w-full justify-center sm:min-h-0 sm:w-auto"
          data-testid="convert-dialog-confirm"
          @click="emit('confirm')"
        />
      </div>
    </template>
  </UModal>
</template>

<style scoped>
/* Teleported: the detail view's scoped banner classes do not reach here. */
.convert-dialog-expired-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  border: 1px solid color-mix(in srgb, var(--hf-warning) 35%, var(--hf-border));
  border-radius: var(--hf-radius-card);
  background: var(--hf-warning-soft);
  padding: 12px 16px;
}
.convert-dialog-expired-item {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 4px 12px;
}
.convert-dialog-expired-title {
  font-weight: 600;
}
.convert-dialog-expired-options {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.convert-dialog-expired-option {
  font-weight: 600;
}
.convert-dialog-failure {
  border: 1px solid var(--hf-danger-border);
  border-radius: var(--hf-radius-card);
  background: var(--hf-danger-soft);
  padding: 16px;
}
.convert-dialog-failure-title {
  color: var(--hf-danger);
  font-weight: 600;
}
.quotation-inline-link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--hf-action);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}
.quotation-inline-link:focus-visible {
  outline: 2px solid var(--hf-focus);
  outline-offset: 2px;
  border-radius: 2px;
}
</style>
