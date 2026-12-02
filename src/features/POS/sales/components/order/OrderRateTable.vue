<script setup lang="ts">
/**
 * OrderRateTable — every priced rate of every provider (owner D1: all options,
 * cheapest preselected), one row per option: carrier · service, provider, ETA,
 * pickup and cost, with the charge to the customer under the cost when the
 * shipping credit applies. A radiogroup of row buttons: the chosen row is the
 * only tab stop; arrows move the focus, Enter / Space / click choose (each
 * choice is a server write, so moving the focus never writes).
 *
 * While a newer quote is on its way the rows stay, dimmed, with `aria-busy`
 * (L8 «actualizando»). Unavailable providers render below the rows (slot).
 */
import { computed, ref } from 'vue'
import HfSelectionMark from '@/core/shared/components/selection/HfSelectionMark.vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { providerName } from '@/features/shipping/shipping-providers/utils/providerStatus'
import { etaText, pickupText } from '@/features/shipping/pos-order/utils/posOrderFormat'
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

function choose(option: QuoteOption) {
  if (props.disabled || option.optionId === props.selectedId) return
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
      :aria-disabled="disabled ? 'true' : undefined"
      :tabindex="index === tabStop ? 0 : -1"
      @click="choose(option)"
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
      </span>
      <span data-column="provider">
        <span class="sales-pos-order-provider">{{ providerName(option.provider) }}</span>
      </span>
      <span data-column="eta" class="sales-pos-order__fig">{{ etaText(option.etaDays) }}</span>
      <span data-column="pickup">{{ pickupText(option.pickup) }}</span>
      <span class="sales-pos-order-rate__price">
        {{ formatCentsMXN(option.costCents) }}
        <span v-if="option.customerChargeCents !== option.costCents" class="sales-pos-order-rate__sub">
          Cliente paga {{ formatCentsMXN(option.customerChargeCents) }}
        </span>
        <span v-if="showInsurance" class="sales-pos-order-rate__sub">{{ insuranceText(option) }}</span>
      </span>
    </button>
    <slot />
  </div>
</template>
