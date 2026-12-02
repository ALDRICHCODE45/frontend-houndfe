<script setup lang="ts">
/**
 * «Cambiar tarifa» on a charged CARRIER order without an active label (handoff 37 §2.6; owner
 * L17/L18: «Re-cotizar y elegir otra tarifa sin cambiar el cobro»). Re-quotes the order (address
 * fixed to the charge-time copy), lists the carrier options, and saves the new one with a mandatory
 * reason (audited as OPTION_CHANGE). The customer charge never changes: a more expensive service is
 * absorbed by the store, and the purchase later confirms the increase against the original cost.
 *
 * Insurance follows §2.6: paid by the customer → the new option must keep it charged; absorbed →
 * kept absorbed; none → none. Options that cannot carry it, and Envíos Perros «Económica con
 * Recolección» (pickup required at purchase), are shown disabled with the reason.
 */
import { computed, ref, watch } from 'vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import type { InsuranceChoice, QuoteOption, ShippingQuote } from '@/features/shipping/pos-order/interfaces/pos-order.types'
import { unavailableProviderText, unavailableProviderTitle } from '@/features/shipping/pos-order/utils/posOrderErrors'
import { etaText, optionPurchaseBlockReason } from '@/features/shipping/pos-order/utils/posOrderFormat'
import { useOrderReselection } from '../composables/useOrderReselection'
import { providerLabel, readOrderDetail } from '../utils/orderFormat'

// useToast is auto-imported by the @nuxt/ui/vite plugin (unplugin-auto-import).
declare const useToast: () => { add: (options: { title: string; description?: string; color?: 'success' | 'error' | 'warning' }) => void }

interface ReselectSale {
  id: string
  totalCents?: number | null
  shippingChargeCents?: number | null
  order?: unknown
}

const props = defineProps<{
  open: boolean
  sale: ReselectSale
  portalClass?: string
}>()

const emit = defineEmits<{ 'update:open': [value: boolean]; changed: [] }>()

const toast = useToast()
const { requote, select, isQuoting, isSelecting } = useOrderReselection(() => props.sale.id)

const order = computed(() => readOrderDetail(props.sale))
const shipping = computed(() => order.value?.shipping ?? null)
const insuranceMode = computed<'charged' | 'absorbed' | 'none'>(() => {
  const charged = shipping.value?.insuranceChargedToCustomer
  if (charged === true) return 'charged'
  if (charged === false) return 'absorbed'
  return 'none'
})
const insurance = computed<InsuranceChoice | null>(() =>
  insuranceMode.value === 'none' ? null : { enabled: true, chargeToCustomer: insuranceMode.value === 'charged' },
)
/**
 * Declared value of the re-quote (backend L18): the newest shipment's insurance, else the original
 * selection's (`order.shipping.declaredValueCents`, slice 6). Never guessed from the merchandise
 * total: a different value changes the insurance cost (store cost, or 422 INSURANCE_CHARGE_LOCKED).
 * Without insurance, or when the value is unknown, the re-quote is `{}` (slice 6 reuses the
 * original declared value on `{}`).
 */
const declaredValueCents = computed<number | null>(() => {
  if (insuranceMode.value === 'none') return null
  const fromShipment = order.value?.shipments.find((s) => (s.insurance?.declaredValueCents ?? 0) > 0)?.insurance?.declaredValueCents
  if (fromShipment) return fromShipment
  const fromSelection = shipping.value?.declaredValueCents ?? null
  return fromSelection !== null && fromSelection > 0 ? fromSelection : null
})
const originalCostCents = computed(() => shipping.value?.costCents ?? null)
const currentText = computed(() => {
  const s = shipping.value
  if (!s) return undefined
  const service = [s.carrier, s.service].filter(Boolean).join(' ')
  return `Actual: ${[service, providerLabel(s.provider), s.costCents !== null ? formatCentsMXN(s.costCents) : null].filter(Boolean).join(' · ')}`
})

const quote = ref<ShippingQuote | null>(null)
const selectedId = ref<string | null>(null)
const reason = ref('')
const errorMessage = ref<string | null>(null)

function disabledReason(option: QuoteOption): string | null {
  const blocked = optionPurchaseBlockReason(option)
  if (blocked) return blocked
  if (insuranceMode.value !== 'none' && option.insuranceCostCents == null) return 'No permite seguro y este pedido lo lleva.'
  return null
}

const options = computed(() =>
  (quote.value?.options ?? []).map((option) => ({ option, reason: disabledReason(option) })),
)
const unavailable = computed(() => quote.value?.unavailableProviders ?? [])
const selected = computed(() => options.value.find((entry) => entry.option.optionId === selectedId.value && !entry.reason)?.option ?? null)
const extraCost = computed(() => {
  if (!selected.value || originalCostCents.value === null) return 0
  return Math.max(0, selected.value.costCents - originalCostCents.value)
})
const reasonValid = computed(() => {
  const length = reason.value.trim().length
  return length >= 3 && length <= 200
})
const canSubmit = computed(() => !!quote.value && !!selected.value && reasonValid.value && !isSelecting.value && !isQuoting.value)

async function loadQuote() {
  errorMessage.value = null
  quote.value = null
  selectedId.value = null
  const result = await requote(declaredValueCents.value)
  if (result.ok) quote.value = result.quote
  else errorMessage.value = result.message
}

watch(
  () => props.open,
  (open) => {
    if (!open) return
    reason.value = ''
    void loadQuote()
  },
  { immediate: true },
)

async function confirm() {
  if (!canSubmit.value || !quote.value || !selected.value) return
  errorMessage.value = null
  const result = await select({
    quoteId: quote.value.quoteId,
    optionId: selected.value.optionId,
    insurance: insurance.value,
    reason: reason.value.trim(),
  })
  if (result.ok) {
    toast.add({ title: 'Tarifa cambiada', description: 'El cobro al cliente no cambia.', color: 'success' })
    emit('changed')
    emit('update:open', false)
    return
  }
  if (result.code === 'PENDING') return
  if (result.requote) {
    const message = result.message
    await loadQuote()
    errorMessage.value = message
    return
  }
  errorMessage.value = result.message
}

const modalUi = computed(() => (props.portalClass ? { content: props.portalClass } : undefined))
</script>

<template>
  <UModal
    :open="open"
    title="Cambiar tarifa"
    :description="currentText"
    :dismissible="!isSelecting"
    :content="{ class: 'sm:max-w-xl' }"
    :ui="modalUi"
    @update:open="emit('update:open', $event)"
  >
    <template #body>
      <div class="space-y-4" data-testid="reselect-dialog">
        <p class="text-sm text-(--hf-ink)">
          El cobro al cliente no cambia. Si la nueva tarifa cuesta más, la diferencia la absorbe la tienda.
        </p>
        <p v-if="insuranceMode === 'charged'" class="text-xs text-(--hf-muted)">El cliente pagó seguro: la nueva tarifa debe llevar seguro.</p>
        <p v-else-if="insuranceMode === 'absorbed'" class="text-xs text-(--hf-muted)">El seguro lo absorbe la tienda y se mantiene.</p>

        <p v-if="isQuoting" class="text-sm text-(--hf-muted)" data-testid="reselect-quoting">Cotizando…</p>

        <div v-else-if="quote" class="space-y-2">
          <p v-if="options.length === 0" class="text-sm text-(--hf-muted)">Ninguna paquetería ofreció tarifas para este pedido.</p>
          <div v-else class="grid gap-2" role="radiogroup" aria-label="Tarifas">
            <button
              v-for="entry in options"
              :key="entry.option.optionId"
              type="button"
              role="radio"
              class="reselect-dialog__option"
              :aria-checked="selectedId === entry.option.optionId"
              :data-selected="selectedId === entry.option.optionId ? 'true' : undefined"
              :disabled="!!entry.reason"
              :data-testid="`reselect-option-${entry.option.optionId}`"
              @click="selectedId = entry.option.optionId"
            >
              <span class="min-w-0 flex-1">
                <span class="block font-semibold">{{ entry.option.carrier }} {{ entry.option.service }}</span>
                <span class="block text-xs text-(--hf-muted)">
                  {{ providerLabel(entry.option.provider) }} · {{ etaText(entry.option.etaDays) }}
                </span>
                <span v-if="entry.reason" class="block text-xs text-(--hf-muted)">{{ entry.reason }}</span>
              </span>
              <span class="hf-figure font-semibold">{{ formatCentsMXN(entry.option.costCents) }}</span>
            </button>
          </div>
          <ul v-if="unavailable.length" class="space-y-1 text-xs text-(--hf-muted)">
            <li v-for="entry in unavailable" :key="`${entry.provider}-${entry.reason}`">
              <span class="font-semibold">{{ unavailableProviderTitle(entry) }}:</span> {{ unavailableProviderText(entry) }}
            </li>
          </ul>
          <p v-if="extraCost > 0" class="text-xs font-semibold text-(--hf-warning)" data-testid="reselect-extra-cost">
            Cuesta más que la tarifa original: la diferencia ({{ formatCentsMXN(extraCost) }}) la absorbe la tienda.
          </p>
        </div>

        <UFormField label="Motivo del cambio" name="reselect-reason" help="De 3 a 200 caracteres. Queda en el historial del pedido.">
          <UTextarea v-model="reason" class="w-full" :rows="2" maxlength="200" data-testid="reselect-reason" />
        </UFormField>

        <UAlert v-if="errorMessage" color="warning" variant="soft" :description="errorMessage" data-testid="reselect-error" />
      </div>
    </template>

    <template #footer>
      <div class="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <UButton color="neutral" variant="ghost" class="min-h-11 justify-center sm:min-h-0" :disabled="isSelecting" @click="emit('update:open', false)">
          Cancelar
        </UButton>
        <UButton
          v-if="!quote && !isQuoting"
          color="neutral"
          variant="outline"
          icon="i-lucide-refresh-cw"
          class="min-h-11 justify-center sm:min-h-0"
          data-testid="reselect-requote"
          @click="loadQuote"
        >
          Volver a cotizar
        </UButton>
        <UButton
          class="hf-primary-control min-h-11 justify-center sm:min-h-0"
          :disabled="!canSubmit"
          :loading="isSelecting"
          data-testid="reselect-confirm"
          @click="confirm"
        >
          Guardar tarifa
        </UButton>
      </div>
    </template>
  </UModal>
</template>

<style scoped>
.reselect-dialog__option { display: flex; width: 100%; align-items: center; gap: 12px; min-height: 52px; padding: 10px 14px; border: 1px solid var(--hf-border); border-radius: var(--hf-radius-card); background: var(--hf-surface); color: var(--hf-ink); font-size: 14px; text-align: left; cursor: pointer; }
.reselect-dialog__option:hover:not(:disabled) { border-color: var(--hf-field-border); }
.reselect-dialog__option[data-selected='true'] { border-color: var(--hf-active); background: var(--hf-active-soft); }
.reselect-dialog__option[data-selected='true'] .font-semibold { color: var(--hf-active); }
.reselect-dialog__option:disabled { cursor: not-allowed; background: var(--hf-page); color: var(--hf-muted); }
.reselect-dialog__option:focus-visible { outline: 2px solid var(--hf-focus); outline-offset: 2px; }
</style>
