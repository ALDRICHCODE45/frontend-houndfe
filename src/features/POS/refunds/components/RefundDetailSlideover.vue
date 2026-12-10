<script setup lang="ts">
/**
 * RefundDetailSlideover — one refund (handoff 74 §5.3, §5.7-2): gross, deductions (reason, who,
 * when), net, paid and pending, destination, payments and history, plus its actions by permission
 * (S6: permissions, never roles):
 *
 *   - «Ver CLABE»: `read:RefundBankDetails` and a BANK_TRANSFER destination. The full CLABE lives
 *     only in memory while the panel is open and is dropped on close or on another refund.
 *   - «Editar deducciones»: `update:RefundDeduction` alone (§5.4, §10 after L6), with a reason per
 *     changed, added or removed item (Log L2/L3); without it the deductions are view only.
 *   - «Cambiar destino»: `update:SaleRefund` (§5.5).
 *   - «Registrar pago»: `update:SaleRefund`, something pending and not a store-credit destination;
 *     emits `settle` so the page opens the settle panel.
 *
 * A save error shows in place; a VERSION_CONFLICT refetches the refund and keeps the form and its
 * edits open, so the next save goes with the new version.
 */
import { storeCreditCreditedText } from '@/core/shared/payments/storeCredit'
import { computed, shallowRef, watch } from 'vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import type { RefundDestinationInput } from '@/features/POS/sales/interfaces/pending-refund.types'
import { useBankDetailsReveal, useRefundDetail } from '../composables/useRefundDetail'
import DeductionsEditor from '@/core/shared/components/refunds/DeductionsEditor.vue'
import { toRefundPatchDeductions, type DeductionsEditResult } from '@/core/shared/refunds/deductions'
import {
  canceledViaLongLabel,
  canRegisterSettlement,
  refundStatusLabel,
  type RefundView,
} from '../utils/refundView'
import RefundActivity from './RefundActivity.vue'
import RefundBankDetails from './RefundBankDetails.vue'
import RefundDestinationForm from './RefundDestinationForm.vue'
import '../styles/refunds-visual.css'

declare const useToast: () => {
  add: (options: { title: string; description?: string; color?: 'success' | 'error' | 'warning' | 'primary' | 'neutral' }) => void
}

const props = defineProps<{
  refundId: string | null
  /** The list row, shown while the detail loads (and as the detail before backend T3). */
  fallback: RefundView | null
}>()

const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ settle: [refund: RefundView] }>()

const toast = useToast()
const authStore = useAuthStore()

const canUpdate = computed(() => authStore.userCan('update', 'SaleRefund'))
const canEditDeductionItems = computed(() => authStore.userCan('update', 'RefundDeduction'))
const canReveal = computed(() => authStore.userCan('read', 'RefundBankDetails'))

const detail = useRefundDetail({
  tenantId: () => authStore.currentTenantId,
  refundId: () => props.refundId,
  enabled: () => open.value && authStore.userCan('read', 'SaleRefund'),
  fallback: () => (props.fallback?.id === props.refundId ? props.fallback : null),
})
const bank = useBankDetailsReveal({ onRevealed: () => detail.refresh() })

const refund = computed(() => detail.refund.value)
const isSettled = computed(() => refund.value?.status === 'SETTLED')

type Mode = 'view' | 'deductions' | 'destination'
const mode = shallowRef<Mode>('view')
const alert = shallowRef<{ tone: 'danger' | 'success'; message: string } | null>(null)

/** The editor's last result while editing; a new session (key) discards the edits. */
const editResult = shallowRef<DeductionsEditResult | null>(null)
const editSession = shallowRef(0)
const deductionsReason = shallowRef('')
const deductionsTried = shallowRef(false)
const serverClabeError = shallowRef<string | null>(null)

// A closed panel or another refund forgets the CLABE, the forms and the messages.
watch(
  [open, () => props.refundId],
  () => {
    bank.hide()
    mode.value = 'view'
    alert.value = null
  },
  { immediate: true },
)

const showEditDeductions = computed(
  () =>
    canEditDeductionItems.value &&
    !isSettled.value &&
    Boolean(refund.value?.capabilities.deductions) &&
    refund.value?.version !== null,
)
const showChangeDestination = computed(
  () => canUpdate.value && !isSettled.value && Boolean(refund.value?.capabilities.destination) && refund.value?.version !== null,
)
const showRegisterSettlement = computed(
  () => canUpdate.value && Boolean(refund.value && canRegisterSettlement(refund.value)),
)

const editorDeductions = computed(() => refund.value?.deductions ?? [])
const editorEditable = computed(() => mode.value === 'deductions' && canEditDeductionItems.value)

/**
 * The PATCH's own checks: the general reason (§5.4, 1–500) and something to change. The list rules
 * (a reason per changed, added or removed item, gross, settled, five at most) live in the editor.
 */
const deductionErrors = computed<{ reason?: string; form?: string }>(() => {
  if (!deductionsTried.value) return {}
  const errors: { reason?: string; form?: string } = {}
  const reason = deductionsReason.value.trim()
  if (!reason) errors.reason = 'Escribe el motivo del cambio.'
  else if (reason.length > 500) errors.reason = 'El motivo admite hasta 500 caracteres.'
  if (editResult.value && !editResult.value.changed) errors.form = 'No hay cambios en las deducciones.'
  return errors
})

function onDeductionsChange(result: DeductionsEditResult) {
  if (mode.value === 'deductions') editResult.value = result
}

function startDeductions() {
  editResult.value = null
  editSession.value += 1
  deductionsReason.value = ''
  deductionsTried.value = false
  alert.value = null
  mode.value = 'deductions'
}

function startDestination() {
  serverClabeError.value = null
  alert.value = null
  mode.value = 'destination'
}

function backToView() {
  if (mode.value === 'deductions') editSession.value += 1
  mode.value = 'view'
  alert.value = null
}

async function saveDeductions() {
  const current = refund.value
  if (!current || current.version === null || !canEditDeductionItems.value) return
  deductionsTried.value = true
  const result = editResult.value
  if (!result || !result.valid || Object.keys(deductionErrors.value).length > 0) return
  alert.value = null
  const outcome = await detail.saveDeductions({ reason: deductionsReason.value.trim(), ...toRefundPatchDeductions(result) })
  if (outcome.status === 'saved') {
    toast.add({ title: 'Deducciones actualizadas.', color: 'success' })
    // A fresh editor shows the saved list (the old one still holds the local edits).
    editSession.value += 1
    mode.value = 'view'
  } else if (outcome.status === 'failed') {
    alert.value = { tone: 'danger', message: outcome.error.message }
  }
}

async function saveDestination(value: { reason: string; destination: RefundDestinationInput }) {
  alert.value = null
  serverClabeError.value = null
  // Doc 74 «Diferencias (T4)» 7: STORE_CREDIT credits everything pending at once (then SETTLED).
  const pendingBefore = refund.value?.remainingCents ?? 0
  const customerName = refund.value?.customer?.name ?? null
  const outcome = await detail.saveDestination(value)
  if (outcome.status === 'saved') {
    toast.add({
      title:
        value.destination.type === 'STORE_CREDIT'
          ? storeCreditCreditedText(pendingBefore, customerName)
          : 'Destino actualizado.',
      color: 'success',
    })
    mode.value = 'view'
  } else if (outcome.status === 'failed') {
    if (outcome.error.code === 'CLABE_INVALID') serverClabeError.value = outcome.error.message
    alert.value = { tone: 'danger', message: outcome.error.message }
  }
}

function revealClabe() {
  if (refund.value) void bank.reveal(refund.value.id)
}

function settle() {
  if (refund.value) emit('settle', refund.value)
}

const channelLine = computed(() => (refund.value ? canceledViaLongLabel(refund.value.canceledVia) : null))
const createdAt = computed(() => (refund.value ? formatShortDateTime(refund.value.createdAt) : ''))
const statusTone = computed(() =>
  refund.value?.status === 'SETTLED' ? 'success' : refund.value?.status === 'PARTIALLY_SETTLED' ? 'info' : 'warning',
)
const customerPhone = computed(() => refund.value?.customer?.phone ?? null)
</script>

<template>
  <USlideover
    :open="open"
    side="right"
    :ui="{ content: 'hf-theme hf-ui w-full max-w-none sm:max-w-lg' }"
    @update:open="(value: boolean) => (open = value)"
  >
    <template #content>
      <div class="refund-settle" role="document" aria-labelledby="refund-detail-title">
        <header class="refund-settle__head">
          <div class="min-w-0">
            <p class="refund-settle__meta">
              <template v-if="refund">{{ refund.folioLabel }} · {{ refund.customerLabel }}<template v-if="customerPhone"> · {{ customerPhone }}</template></template>
            </p>
            <h2 id="refund-detail-title" class="refund-settle__title">Reembolso</h2>
          </div>
          <UButton
            icon="i-lucide-x"
            color="neutral"
            variant="ghost"
            class="refund-settle__close"
            aria-label="Cerrar panel"
            data-testid="detail-close"
            @click="open = false"
          />
        </header>

        <div class="refund-settle__body">
          <p v-if="detail.notFound.value" class="refund-detail__muted" data-testid="refund-not-found">
            No encontramos este reembolso en esta sucursal.
          </p>
          <p v-else-if="!refund && detail.isLoading.value" class="refund-detail__muted" role="status">Cargando reembolso…</p>
          <p v-else-if="!refund" class="refund-detail__muted" role="alert">
            {{ detail.error.value?.message ?? 'No pudimos cargar el reembolso.' }}
          </p>

          <template v-if="refund">
            <p v-if="refund.originLabel" class="refund-detail__muted" data-testid="refund-origin">Origen: {{ refund.originLabel }}</p>
            <p class="refund-settle__facts">
              <StatusBadge :label="refundStatusLabel(refund.status)" :tone="statusTone" aria-prefix="Estado:" />
              <StatusBadge v-if="refund.canceledVia === 'BOT'" label="WhatsApp" tone="neutral" aria-prefix="Canal:" />
              <span v-if="channelLine">{{ channelLine }}</span>
              <span><UIcon name="i-lucide-calendar" aria-hidden="true" />{{ createdAt }}</span>
            </p>

            <section class="refund-settle__summary" data-testid="refund-summary" aria-label="Montos del reembolso">
              <dl class="refund-detail__amounts">
                <template v-if="refund.grossKnown">
                  <div><dt>Pagado (bruto)</dt><dd class="hf-figure">{{ formatCentsMXN(refund.grossCents) }}</dd></div>
                  <div><dt>Neto</dt><dd class="hf-figure">{{ formatCentsMXN(refund.netCents) }}</dd></div>
                </template>
                <!-- Doc 74 «Diferencias (T1)» #1: a /pending row only brings the net (`amountCents`). -->
                <div v-else><dt>A devolver (neto)</dt><dd class="hf-figure">{{ formatCentsMXN(refund.netCents) }}</dd></div>
                <div><dt>Devuelto</dt><dd class="hf-figure">{{ refund.settledCents ? formatCentsMXN(refund.settledCents) : '—' }}</dd></div>
                <div><dt>Pendiente</dt><dd class="hf-figure refund-owe">{{ formatCentsMXN(refund.remainingCents) }}</dd></div>
              </dl>
            </section>

            <div v-if="alert" class="refund-settle__alert" :data-tone="alert.tone" role="alert">
              <UIcon name="i-lucide-triangle-alert" class="size-4 shrink-0" aria-hidden="true" />
              <span>{{ alert.message }}</span>
            </div>

            <section class="refund-detail__block" aria-labelledby="refund-deductions-title">
              <div class="refund-detail__block-head">
                <h3 id="refund-deductions-title" class="refund-settle__section">Deducciones</h3>
                <UButton
                  v-if="mode === 'view' && showEditDeductions"
                  type="button"
                  color="neutral"
                  variant="outline"
                  size="sm"
                  icon="i-lucide-pencil"
                  data-testid="edit-deductions"
                  @click="startDeductions"
                >
                  Editar deducciones
                </UButton>
              </div>
              <p v-if="!refund.grossKnown" class="refund-detail__muted" data-testid="refund-deductions-unknown">
                Este reembolso todavía no muestra lo pagado ni sus deducciones; el monto a devolver ya las descuenta.
              </p>
              <DeductionsEditor
                v-else
                :key="editSession"
                :gross="refund.grossCents"
                :deductions="editorDeductions"
                :editable="editorEditable"
                :show-errors="deductionsTried"
                :disabled="detail.isSaving.value"
                :settled-cents="refund.settledCents"
                @change="onDeductionsChange"
              />
              <template v-if="mode === 'deductions'">
                <template v-if="canEditDeductionItems">
                  <p v-if="deductionErrors.form" class="refund-detail__inline-error" role="alert">{{ deductionErrors.form }}</p>
                  <label class="refund-deductions__field" for="deductions-reason">
                    <span>Motivo del cambio</span>
                    <textarea
                      id="deductions-reason"
                      v-model="deductionsReason"
                      class="hf-field-control w-full refund-detail__textarea"
                      rows="2"
                      maxlength="500"
                      data-testid="deductions-reason"
                      :aria-invalid="deductionErrors.reason ? 'true' : 'false'"
                    />
                    <span v-if="deductionErrors.reason" class="refund-deductions__error" role="alert">{{ deductionErrors.reason }}</span>
                  </label>
                </template>
                <div class="refund-detail__form-actions">
                  <UButton type="button" color="neutral" variant="ghost" :disabled="detail.isSaving.value" @click="backToView">
                    Volver
                  </UButton>
                  <UButton
                    v-if="canEditDeductionItems"
                    type="button"
                    class="hf-primary-control"
                    data-testid="save-deductions"
                    :loading="detail.isSaving.value"
                    :disabled="detail.isSaving.value"
                    @click="saveDeductions"
                  >
                    Guardar deducciones
                  </UButton>
                </div>
              </template>
            </section>

            <RefundDestinationForm
              v-if="mode === 'destination'"
              :current="refund.destination"
              :has-customer="Boolean(refund.customer)"
              :allow-store-credit="refund.capabilities.storeCreditDestination"
              :saving="detail.isSaving.value"
              :server-clabe-error="serverClabeError"
              @submit="saveDestination"
              @cancel="backToView"
            />
            <template v-else>
              <RefundBankDetails
                :destination="refund.destination"
                :can-reveal="canReveal"
                :revealed="bank.revealed.value"
                :is-revealing="bank.isRevealing.value"
                :error="bank.error.value"
                @reveal="revealClabe"
              />
              <UButton
                v-if="mode === 'view' && showChangeDestination"
                type="button"
                color="neutral"
                variant="outline"
                size="sm"
                icon="i-lucide-arrow-left-right"
                class="refund-detail__inline-action"
                data-testid="change-destination"
                @click="startDestination"
              >
                Cambiar destino
              </UButton>
            </template>

            <RefundActivity
              :settlements="refund.settlements"
              :history="detail.history.value"
              :has-history="detail.hasDetail.value"
            />
          </template>
        </div>

        <footer class="refund-settle__foot">
          <UButton color="neutral" variant="outline" label="Cerrar" class="refund-settle__btn" @click="open = false" />
          <UButton
            v-if="mode === 'view' && showRegisterSettlement"
            type="button"
            class="refund-settle__btn hf-primary-control"
            icon="i-lucide-hand-coins"
            data-testid="register-settlement"
            @click="settle"
          >
            Registrar pago
          </UButton>
        </footer>
      </div>
    </template>
  </USlideover>
</template>
