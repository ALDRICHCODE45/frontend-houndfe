<script setup lang="ts">
import { computed, ref } from 'vue'
import type { SaleDetailPayment } from '../interfaces/sale.types'
import { formatCentsMXN } from '../utils/currency.utils'
import { paymentChargeBreakdown } from '../utils/paymentChange.utils'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import { getMethodMeta, paymentMethodDisplayLabel } from '../utils/paymentMethodMeta'
import { shouldShowEditReference } from '../utils/referenceEditAffordance'
import EditReferenceSlideover from './EditReferenceSlideover.vue'
import { otherBranchStoreCreditSourceOf, storeCreditSourceLabel } from '../utils/saleCancelRefund.utils'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'

/**
 * sales-pos-charge WU-B.4 — presentational list of the payments attached to
 * a sale. The component is presentation + local slideover orchestration; the
 * mutation lives in the parent view (`SaleDetailView.vue`) per design D6
 * ("PaymentsListSection is presentational; the view owns the mutation").
 *
 * Contract (REQ-NEW-3, REQ-NEW-4, REQ-NEW-5):
 *   - one row per payment with method / amount / reference / paidAt
 *   - "Editar referencia" affordance ONLY for rows where
 *     `shouldShowEditReference` is true (non-CASH + has paymentId)
 *   - empty state when no payments AND not loading
 *   - skeleton rows while loading
 *   - reference truncation at 20 chars (tooltip shows the full value)
 */
const props = withDefaults(
  defineProps<{
    payments: SaleDetailPayment[]
    loading?: boolean
    /**
     * Optional teleport boundary marker forwarded to the owned reference
     * slideover. Absent by default, which preserves the previous `ui` value.
     */
    portalClass?: string
    /** A cancelled sale: the payments show without «Editar referencia» (the backend answers 404). */
    readonly?: boolean
    /** VENTAS-14: the change handed back on the sale, to tell received cash from charged cash. */
    changeDueCents?: number
  }>(),
  {
    loading: false,
    readonly: false,
    changeDueCents: 0,
  },
)

const emit = defineEmits<{
  submit: [payload: { paymentId: string; reference: string | null }]
}>()

const editingPaymentId = ref<string | null>(null)
const editingReference = ref<string | null>(null)
const editingMethod = ref<string>('')

const editingPayment = computed(() =>
  editingPaymentId.value
    ? props.payments.find((payment) => payment.paymentId === editingPaymentId.value) ?? null
    : null,
)

// custom-payment-methods S5B (REQ-CAT-005/006): one resolved display per row
// (label = paymentMethodName ?? base method label, subtitle = trimmed-or-null),
// computed once per payments change instead of re-deriving in the template.
// linked-customers fix 13 (handoff 76 §9.7): another branch's store-credit part names its branch
// («Saldo a favor · Sucursal Norte»); this branch's part and every other row read as before.
// S6: «another» is decided against the current branch, the same rule as the cancel summary.
const authStore = useAuthStore()
const paymentDisplays = computed(() =>
  new Map(
    props.payments.map((payment) => {
      const display = paymentMethodDisplayLabel(payment, getMethodMeta(payment.method).label)
      const source = otherBranchStoreCreditSourceOf(payment, authStore.currentTenantId)
      return [payment.paymentId, source ? { ...display, label: storeCreditSourceLabel(source.branchName) } : display]
    }),
  ),
)

const breakdowns = computed(
  () =>
    new Map(
      props.payments.map((payment) => [
        payment.paymentId,
        paymentChargeBreakdown(payment, props.payments, props.changeDueCents),
      ]),
    ),
)

function startEdit(payment: SaleDetailPayment) {
  editingPaymentId.value = payment.paymentId
  editingReference.value = payment.reference
  editingMethod.value = payment.method
}

function closeEdit() {
  editingPaymentId.value = null
  editingReference.value = null
  editingMethod.value = ''
}

function handleSubmit(payload: { reference: string | null }) {
  if (!editingPaymentId.value) return
  emit('submit', { paymentId: editingPaymentId.value, reference: payload.reference })
  closeEdit()
}

const TRUNCATE_AT = 20

function truncateReference(reference: string | null): string {
  if (!reference) return ''
  return reference.length > TRUNCATE_AT ? `${reference.slice(0, TRUNCATE_AT)}…` : reference
}

function isReferenceTruncated(reference: string | null): boolean {
  return !!reference && reference.length > TRUNCATE_AT
}
</script>

<template>
  <UCard data-testid="payments-list-section">
    <template #header>
      <div class="flex items-center justify-between">
        <h3 class="sale-detail-section-title">
          <UIcon name="i-lucide-credit-card" class="size-4" />
          Pagos registrados
        </h3>
        <UBadge v-if="!loading" variant="soft" color="neutral" :data-testid="`payments-count`">
          {{ payments.length }}
        </UBadge>
      </div>
    </template>

    <!-- Loading: one skeleton row per row we will render. The shape mirrors
         the real table so layout does not jump when data arrives. -->
    <div v-if="loading" class="space-y-2" data-testid="payments-list-skeleton">
      <USkeleton v-for="row in 3" :key="row" class="h-12 w-full rounded-lg" />
    </div>

    <!-- Empty state: when no payments AND not loading, render a subtle hint
         (per spec — NOT a placeholder card). -->
    <p
      v-else-if="payments.length === 0"
      class="text-sm text-muted"
      data-testid="payments-list-empty"
    >
      Sin pagos registrados
    </p>

    <!-- Real list -->
    <!-- UX audit 4.4: one list with hairlines inside the section card, never a card per payment. -->
    <ul v-else class="divide-y divide-(--hf-border)" data-testid="payments-list">
      <li
        v-for="payment in payments"
        :key="payment.paymentId"
        class="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
        :data-testid="`payment-row-${payment.paymentId}`"
      >
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2">
            <UIcon :name="getMethodMeta(payment.method).icon" class="size-4 text-muted" />
            <span
              class="font-semibold text-highlighted"
              :data-testid="`payment-label-${payment.paymentId}`"
            >
              {{ paymentDisplays.get(payment.paymentId)?.label }}
            </span>
          </div>

          <p
            v-if="paymentDisplays.get(payment.paymentId)?.subtitle"
            class="mt-0.5 text-xs text-muted"
            :data-testid="`payment-subtitle-${payment.paymentId}`"
          >
            {{ paymentDisplays.get(payment.paymentId)?.subtitle }}
          </p>

          <div class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            <!-- UX audit 4.3: one short date format across the sale detail. -->
            <span class="tabular-nums">{{ formatShortDateTime(payment.paidAt) }}</span>
            <UTooltip
              v-if="payment.reference"
              :text="payment.reference"
              :disabled="!isReferenceTruncated(payment.reference)"
              :ui="{ content: 'hf-theme hf-ui sales-detail-portal' }"
            >
              <span
                class="font-mono tabular-nums"
                :data-testid="`payment-reference-${payment.paymentId}`"
              >
                {{ truncateReference(payment.reference) }}
              </span>
            </UTooltip>
            <span v-else class="italic">Sin referencia</span>
          </div>
        </div>

        <div class="flex items-center gap-3">
          <span class="flex flex-col items-end">
            <span class="font-semibold tabular-nums" :data-testid="`payment-amount-${payment.paymentId}`">
              {{ formatCentsMXN(breakdowns.get(payment.paymentId)?.chargedCents ?? payment.amountCents) }}
            </span>
            <span
              v-if="(breakdowns.get(payment.paymentId)?.changeCents ?? 0) > 0"
              class="text-xs text-muted tabular-nums"
              :data-testid="`payment-tendered-${payment.paymentId}`"
            >
              Recibido {{ formatCentsMXN(breakdowns.get(payment.paymentId)!.tenderedCents) }} · Cambio
              {{ formatCentsMXN(breakdowns.get(payment.paymentId)!.changeCents) }}
            </span>
          </span>
          <UButton
            v-if="!readonly && shouldShowEditReference(payment)"
            size="xs"
            variant="ghost"
            color="neutral"
            icon="i-lucide-pencil"
            class="min-h-11 min-w-11 justify-center"
            :disabled="loading"
            :data-testid="`payment-edit-${payment.paymentId}`"
            aria-label="Editar referencia"
            @click="startEdit(payment)"
          />
        </div>
      </li>
    </ul>

    <EditReferenceSlideover
      v-if="editingPayment"
      :open="editingPaymentId !== null"
      :current-reference="editingReference"
      :payment-method="editingMethod"
      :loading="loading"
      :portal-class="portalClass"
      data-testid="payments-list-edit-slideover"
      @update:open="(open) => !open && closeEdit()"
      @submit="handleSubmit"
    />
  </UCard>
</template>