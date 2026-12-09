<script setup lang="ts">
/**
 * «Entregar pedido» (handoff 36 §2): hands a STORE_PICKUP order to the customer. With an open
 * balance the whole balance is collected in the same call (the backend rejects a handover with a
 * balance left, ORDER_BALANCE_DUE). Cash goes into the user's OPEN till, read from the same source
 * as the debt payment sheet; card and transfer need no till.
 *
 * The dialog owns the attempt: opening it starts a new one, and «Entregar» after an uncertain
 * failure retries the same key (useOrderHandover).
 */
import { computed, ref, watch } from 'vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { useCashSaleSession } from '@/features/POS/cash-register/composables/useCashSaleSession'
import { useCashRegisterNames } from '@/features/POS/sales/composables/useCashRegisterNames'
import CashSaleSessionPicker from '@/features/POS/sales/components/CashSaleSessionPicker.vue'
import { cashSessionLabel } from '@/features/POS/sales/utils/cashSessionLabel.utils'
import { useOrderHandover } from '../composables/useOrderHandover'
import type { HandoverPayload, HandoverPaymentMethod } from '../interfaces/orders.types'
import type { ShortageLine } from '@/features/POS/sales/utils/saleStock.utils'

const props = defineProps<{
  open: boolean
  saleId: string
  /** Open balance as last read (row `openDebtCents` or detail `debtCents`). */
  openDebtCents: number
  /** «Venta A-202612-000012 · Cliente» under the title. */
  title?: string
  /** The sale's lines, when known: a `SALE_STOCK_SHORTAGE` then names the product (handoff 70 §8.4). */
  items?: ReadonlyArray<ShortageLine>
  portalClass?: string
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  success: []
}>()

const METHODS: { value: HandoverPaymentMethod; label: string; icon: string }[] = [
  { value: 'cash', label: 'Efectivo', icon: 'i-lucide-banknote' },
  { value: 'card_debit', label: 'Tarjeta de débito', icon: 'i-lucide-credit-card' },
  { value: 'card_credit', label: 'Tarjeta de crédito', icon: 'i-lucide-credit-card' },
  { value: 'transfer', label: 'Transferencia', icon: 'i-lucide-arrow-right-left' },
]

const { handover, resetAttempt, isPending } = useOrderHandover(() => props.saleId, () => props.items)

const debtCents = ref(props.openDebtCents)
const method = ref<HandoverPaymentMethod>('cash')
const reference = ref('')
const errorMessage = ref<string | null>(null)

const collects = computed(() => debtCents.value > 0)

const cashSaleSession = useCashSaleSession()
const registerNames = useCashRegisterNames()
const openSessions = computed(() => cashSaleSession.availableSessions.value)
const needsSessionPick = computed(() => openSessions.value.length > 1)
const cashSessionId = computed<string | null>(() => {
  const sessions = openSessions.value
  if (sessions.length === 1) return sessions[0]!.id
  if (sessions.length > 1 && cashSaleSession.isSelectionEligible.value) return cashSaleSession.selectedId.value
  return null
})
const singleSessionLabel = computed(() =>
  openSessions.value.length === 1 ? cashSessionLabel(openSessions.value[0]!, registerNames.value) : null,
)
const paysCash = computed(() => collects.value && method.value === 'cash')
const cashBlocked = computed(() => paysCash.value && cashSessionId.value === null)
const noOpenTill = computed(
  () => paysCash.value && !cashSaleSession.isFetching.value && openSessions.value.length === 0,
)
const showsReference = computed(() => collects.value && method.value !== 'cash')

const canSubmit = computed(() => !isPending.value && !cashBlocked.value)
const confirmLabel = computed(() =>
  collects.value ? `Cobrar ${formatCentsMXN(debtCents.value)} y entregar` : 'Entregar pedido',
)

function payload(): HandoverPayload | null {
  if (!collects.value) return {}
  const note = reference.value.trim()
  const payment = { method: method.value, amountCents: debtCents.value, ...(note && method.value !== 'cash' ? { reference: note } : {}) }
  if (method.value !== 'cash') return { payments: [payment] }
  if (needsSessionPick.value && !cashSaleSession.revalidateSelection()) return null
  const sessionId = cashSessionId.value
  return sessionId ? { payments: [payment], cashSessionId: sessionId } : null
}

async function submit() {
  if (!canSubmit.value) return
  const body = payload()
  if (!body) return
  errorMessage.value = null
  const result = await handover(body)
  if (result.ok) {
    emit('success')
    emit('update:open', false)
    return
  }
  if (result.code === 'PENDING') return
  if (result.code === 'ORDER_BALANCE_DUE') {
    const open = 'openDebtCents' in result ? result.openDebtCents : null
    if (typeof open === 'number') debtCents.value = open
    errorMessage.value = result.message
    return
  }
  if ('closes' in result && result.closes) {
    emit('update:open', false)
    return
  }
  errorMessage.value = result.message
}

function reset() {
  resetAttempt()
  debtCents.value = props.openDebtCents
  method.value = 'cash'
  reference.value = ''
  errorMessage.value = null
  cashSaleSession.clearSelection()
  void cashSaleSession.refetch()
}

watch(
  () => props.open,
  (open) => {
    if (open) reset()
  },
  { immediate: true },
)

watch([method, reference], () => {
  errorMessage.value = null
})

const modalUi = computed(() => (props.portalClass ? { content: props.portalClass } : undefined))
</script>

<template>
  <UModal
    :open="open"
    title="Entregar pedido"
    :description="title"
    :dismissible="!isPending"
    :content="{ class: 'sm:max-w-md' }"
    :ui="modalUi"
    @update:open="emit('update:open', $event)"
  >
    <template #body>
      <form id="order-handover-form" class="space-y-4" data-testid="order-handover-dialog" @submit.prevent="submit">
        <p v-if="!collects" class="text-sm text-(--hf-ink)" data-testid="handover-paid">
          El pedido está pagado. Confirma que el cliente recibió sus productos.
        </p>
        <template v-else>
          <div class="order-handover__balance" data-testid="handover-balance">
            <span class="text-sm text-(--hf-muted)">Saldo por cobrar</span>
            <span class="hf-figure text-lg font-semibold text-(--hf-warning)">{{ formatCentsMXN(debtCents) }}</span>
          </div>
          <p class="text-sm text-(--hf-muted)">Cobra el saldo completo para entregar el pedido.</p>

          <fieldset class="space-y-2">
            <legend class="text-sm font-semibold text-(--hf-heading)">Método de pago</legend>
            <div class="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Método de pago">
              <button
                v-for="option in METHODS"
                :key="option.value"
                type="button"
                role="radio"
                class="order-handover__method"
                :aria-checked="method === option.value"
                :data-selected="method === option.value ? 'true' : undefined"
                :data-testid="`handover-method-${option.value}`"
                @click="method = option.value"
              >
                <UIcon :name="option.icon" class="size-4 shrink-0" aria-hidden="true" />
                <span>{{ option.label }}</span>
              </button>
            </div>
          </fieldset>

          <template v-if="paysCash">
            <p v-if="noOpenTill" class="text-sm font-semibold text-(--hf-warning)" data-testid="handover-no-till">
              Abre una caja para cobrar en efectivo, o cobra con tarjeta o transferencia.
            </p>
            <p v-else-if="singleSessionLabel" class="text-xs text-(--hf-muted)" data-testid="handover-till">
              El efectivo entra en {{ singleSessionLabel }}.
            </p>
            <template v-else-if="needsSessionPick">
              <CashSaleSessionPicker
                :sessions="openSessions"
                :selected-id="cashSaleSession.selectedId.value"
                :is-selection-eligible="cashSaleSession.isSelectionEligible.value"
                :is-fetching="cashSaleSession.isFetching.value"
                :is-error="cashSaleSession.isError.value"
                :page="cashSaleSession.page.value"
                :page-count="cashSaleSession.pageCount.value"
                :total="cashSaleSession.total.value"
                :portal-class="portalClass"
                :register-names="registerNames"
                :allow-unbound="false"
                @update:selected-id="cashSaleSession.selectSession($event)"
                @update:page="cashSaleSession.setPage($event)"
              />
              <p v-if="cashSessionId === null" class="text-xs text-(--hf-muted)">Elige la caja donde entra el efectivo.</p>
            </template>
          </template>

          <UFormField v-if="showsReference" label="Referencia (opcional)" name="handover-reference">
            <UInput v-model="reference" class="w-full" maxlength="120" data-testid="handover-reference" />
          </UFormField>
        </template>

        <UAlert
          v-if="errorMessage"
          color="warning"
          variant="soft"
          :description="errorMessage"
          data-testid="handover-error"
        />
      </form>
    </template>

    <template #footer>
      <div class="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <UButton
          color="neutral"
          variant="ghost"
          class="min-h-11 justify-center sm:min-h-0"
          :disabled="isPending"
          data-testid="handover-cancel"
          @click="emit('update:open', false)"
        >
          Cancelar
        </UButton>
        <UButton
          type="submit"
          form="order-handover-form"
          class="hf-primary-control min-h-11 justify-center sm:min-h-0"
          :disabled="!canSubmit"
          :loading="isPending"
          data-testid="handover-confirm"
        >
          {{ confirmLabel }}
        </UButton>
      </div>
    </template>
  </UModal>
</template>

<style scoped>
.order-handover__balance { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; padding: 12px; border: 1px solid var(--hf-border); border-radius: var(--hf-radius-card); background: var(--hf-surface-muted); }
.order-handover__method { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 12px; border: 1px solid var(--hf-border); border-radius: var(--hf-radius-control); background: var(--hf-field); color: var(--hf-ink); font-size: 14px; text-align: left; cursor: pointer; }
.order-handover__method:hover:not(:disabled):not([data-selected='true']) { border-color: var(--hf-field-border); }
.order-handover__method[data-selected='true'] { border-color: var(--hf-active); background: var(--hf-active-soft); color: var(--hf-active); font-weight: 600; }
.order-handover__method:focus-visible { outline: 2px solid var(--hf-focus); outline-offset: 2px; }
</style>
