<script setup lang="ts">
/**
 * OrderRateTable — every priced rate of every provider (owner D1: all options,
 * cheapest preselected), one row per option: carrier · service, provider, ETA,
 * pickup, cost (with the apoyo under it when the option has one) and «Paga el
 * cliente» (the option's `customerChargeCents` = cost − apoyo, design 04 of the
 * shipping support policy) so the cashier compares what each option really costs
 * the customer. A radiogroup of row buttons: the chosen row is the
 * only tab stop; arrows move the focus, Enter / Space / click choose (each
 * choice is a server write, so moving the focus never writes).
 *
 * While a newer quote is on its way the rows stay, dimmed, with `aria-busy`
 * (L8 «actualizando»). Unavailable providers render below the rows (slot).
 *
 * Options the POS cannot buy a label for (Envíos Perros «Económica con
 * Recolección», pickup required at purchase — L17/L18) stay listed but
 * disabled, with the reason under the service; they are never chosen.
 */
import { computed, ref } from 'vue'
import HfSelectionMark from '@/core/shared/components/selection/HfSelectionMark.vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { providerName } from '@/features/shipping/shipping-providers/utils/providerStatus'
import { etaText, optionPurchaseBlockReason, pickupText } from '@/features/shipping/pos-order/utils/posOrderFormat'
import type { QuoteOption } from '@/features/shipping/pos-order/interfaces/pos-order.types'

const props = defineProps<{
  options: readonly QuoteOption[]
  selectedId: string | null
  updating?: boolean
  disabled?: boolean
  /** The quote carries a declared value: show the insurance price per row. */
  showInsurance?: boolean
}>()

const emit = defineEmits<{ select: [optionId: string] }>()

const rows = ref<HTMLButtonElement[]>([])
const selectedIndex = computed(() => props.options.findIndex((o) => o.optionId === props.selectedId))
const tabStop = computed(() => Math.max(0, selectedIndex.value))

const blockReasons = computed(() => props.options.map((option) => optionPurchaseBlockReason(option)))

function choose(option: QuoteOption, index: number) {
  if (props.disabled || blockReasons.value[index] || option.optionId === props.selectedId) return
  emit('select', option.optionId)
}

function onKeydown(event: KeyboardEvent, index: number) {
  const count = props.options.length
  let next = -1
  if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = (index + 1) % count
  else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') next = (index - 1 + count) % count
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = count - 1
  else return
  event.preventDefault()
  rows.value[next]?.focus()
}

function insuranceText(option: QuoteOption): string {
  if (option.insuranceCostCents != null) return `Seguro ${formatCentsMXN(option.insuranceCostCents)}`
  return option.provider === 'SKYDROPX' ? 'Seguro: costo al comprar la guía' : 'Sin seguro'
}
</script>

<template>
  <div
    class="sales-pos-order-rates"
    role="radiogroup"
    aria-label="Tarifas de envío"
    data-testid="order-rates"
    :aria-busy="updating ? 'true' : 'false'"
  >
    <div class="sales-pos-order-rates__head" aria-hidden="true">
      <span />
      <span>Paquetería y servicio</span>
      <span>Proveedor</span>
      <span>Entrega</span>
      <span>Recolección</span>
      <span class="sales-pos-order-rates__num">Costo</span>
      <span class="sales-pos-order-rates__num">Paga el cliente</span>
    </div>
    <button
      v-for="(option, index) in options"
      :key="option.optionId"
      ref="rows"
      type="button"
      role="radio"
      class="sales-pos-order-rate"
      data-testid="order-rate-row"
      :data-option-id="option.optionId"
      :aria-checked="option.optionId === selectedId ? 'true' : 'false'"
      :aria-disabled="disabled || blockReasons[index] ? 'true' : undefined"
      :data-blocked="blockReasons[index] ? 'true' : undefined"
      :aria-describedby="blockReasons[index] ? `order-rate-block-${option.optionId}` : undefined"
      :tabindex="index === tabStop ? 0 : -1"
      @click="choose(option, index)"
      @keydown="onKeydown($event, index)"
    >
      <HfSelectionMark :state="option.optionId === selectedId ? 'checked' : 'unchecked'" />
      <span class="min-w-0">
        <span class="sales-pos-order-rate__carrier">{{ option.carrier }}</span>
        · {{ option.service }}
        <UBadge
          v-if="option.recommended"
          class="ml-1"
          color="success"
          variant="soft"
          size="sm"
          label="Recomendada"
        />
        <span class="sales-pos-order-rate__meta">
          {{ providerName(option.provider) }} · {{ etaText(option.etaDays) }} · {{ pickupText(option.pickup) }}
        </span>
        <span
          v-if="blockReasons[index]"
          :id="`order-rate-block-${option.optionId}`"
          class="sales-pos-order-rate__blocked"
          data-testid="order-rate-block-reason"
        >
          {{ blockReasons[index] }}
        </span>
      </span>
      <span data-column="provider">
        <span class="sales-pos-order-provider">{{ providerName(option.provider) }}</span>
      </span>
      <span data-column="eta" class="sales-pos-order__fig">{{ etaText(option.etaDays) }}</span>
      <span data-column="pickup">{{ pickupText(option.pickup) }}</span>
      <span data-column="cost" class="sales-pos-order-rate__cost">
        {{ formatCentsMXN(option.costCents) }}
        <span v-if="option.creditCents > 0" class="sales-pos-order-rate__sub sales-pos-order-rate__support">
          Apoyo −{{ formatCentsMXN(option.creditCents) }}
        </span>
        <span v-if="showInsurance" class="sales-pos-order-rate__sub">{{ insuranceText(option) }}</span>
      </span>
      <span data-column="customer" class="sales-pos-order-rate__price">{{ formatCentsMXN(option.customerChargeCents) }}</span>
    </button>
    <slot />
  </div>
</template>

<style scoped>
/* One more column than the shared grid: «Costo» (with the apoyo) and «Paga el cliente». */
.sales-pos-order-rates__head,
.sales-pos-order-rate {
  grid-template-columns: 32px minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.2fr) minmax(84px, auto) minmax(88px, auto);
}
.sales-pos-order-rate__cost { text-align: right; font-variant-numeric: tabular-nums; color: var(--hf-ink); }
.sales-pos-order-rate__support { color: var(--hf-success); }
@container (max-width: 640px) {
  .sales-pos-order-rate { grid-template-columns: 32px minmax(0, 1fr) auto auto; }
}
.sales-pos-order-rate[data-blocked='true'] { cursor: not-allowed; background-color: var(--hf-surface-muted); }
.sales-pos-order-rate[data-blocked='true'] .sales-pos-order-rate__carrier,
.sales-pos-order-rate[data-blocked='true'] .sales-pos-order-rate__price,
.sales-pos-order-rate[data-blocked='true'] .sales-pos-order-rate__cost { color: var(--hf-muted); }
.sales-pos-order-rate__blocked { display: block; margin-top: 2px; font-size: 12px; font-weight: 600; color: var(--hf-warning); }
</style>
