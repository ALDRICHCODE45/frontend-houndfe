<script setup lang="ts">
/**
 * OrderRateTable — every priced rate of every provider (owner D1: all options,
 * cheapest preselected), drawn as board 07 frame 1: Servicio | Entrega | Precio.
 * «Servicio» carries carrier · service, the «Recomendada» badge and a secondary
 * line with the provider and the pickup («Skydropx · recolección hoy»). «Precio»
 * is ONE figure, what the customer pays (`customerChargeCents`); only when the
 * option has apoyo the cost and the apoyo go on a small line under it (pin 4:
 * no «$147.18 $147.18»). The chosen rate wears a ✓ (no radio circles).
 *
 * A listbox of row buttons (`role="option"`, `aria-selected`): the chosen row is
 * the only tab stop; arrows move the focus, Enter / Space / click choose (each
 * choice is a server write, so moving the focus never writes).
 *
 * While a newer quote is on its way the rows stay, dimmed, with `aria-busy`
 * (L8 «actualizando»). Unavailable providers render below the rows (slot).
 *
 * Options the POS cannot buy a label for (Envíos Perros «Económica con
 * Recolección», pickup required at purchase — L17/L18) stay listed but
 * disabled, with the reason under the service; they are never chosen.
 *
 * On a phone-wide column (board 08 frame 3) the ETA joins the secondary line
 * («Skydropx · 2 días») and the row is Servicio | Precio | ✓.
 */
import { computed, ref } from 'vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { providerName } from '@/features/shipping/shipping-providers/utils/providerStatus'
import { etaText, optionPurchaseBlockReason, shortDate, todayIso } from '@/features/shipping/pos-order/utils/posOrderFormat'
import type { OptionPickup, QuoteOption } from '@/features/shipping/pos-order/interfaces/pos-order.types'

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

/** Pickup as the board's secondary line: «recolección hoy», «recolección desde 4 dic», «sin recolección». */
function pickupLine(pickup: OptionPickup | null | undefined): string {
  if (!pickup || !pickup.available) return 'sin recolección'
  if (pickup.requiredAtPurchase) return 'recolección al comprar la guía'
  if (pickup.earliestDate) {
    return pickup.earliestDate.slice(0, 10) === todayIso() ? 'recolección hoy' : `recolección desde ${shortDate(pickup.earliestDate)}`
  }
  return 'recolección disponible'
}

function insuranceText(option: QuoteOption): string {
  if (option.insuranceCostCents != null) return `Seguro ${formatCentsMXN(option.insuranceCostCents)}`
  return option.provider === 'SKYDROPX' ? 'Seguro: costo al comprar la guía' : 'Sin seguro'
}
</script>

<template>
  <div class="sales-pos-order-rates" data-testid="order-rates" :aria-busy="updating ? 'true' : 'false'">
    <div class="sales-pos-order-rates__head" aria-hidden="true">
      <span>Servicio</span>
      <span>Entrega</span>
      <span class="sales-pos-order-rates__num">Precio</span>
      <span />
    </div>
    <div role="listbox" aria-label="Tarifas de envío" class="sales-pos-order-rates__list">
      <button
        v-for="(option, index) in options"
        :key="option.optionId"
        ref="rows"
        type="button"
        role="option"
        class="sales-pos-order-rate"
        data-testid="order-rate-row"
        :data-option-id="option.optionId"
        :aria-selected="option.optionId === selectedId ? 'true' : 'false'"
        :aria-disabled="disabled || blockReasons[index] ? 'true' : undefined"
        :data-blocked="blockReasons[index] ? 'true' : undefined"
        :aria-describedby="blockReasons[index] ? `order-rate-block-${option.optionId}` : undefined"
        :tabindex="index === tabStop ? 0 : -1"
        @click="choose(option, index)"
        @keydown="onKeydown($event, index)"
      >
        <span data-column="service" class="min-w-0">
          <span class="sales-pos-order-rate__name">
            <span class="sales-pos-order-rate__carrier">{{ option.carrier }} · {{ option.service }}</span>
            <UBadge v-if="option.recommended" color="success" variant="soft" size="sm" label="Recomendada" />
          </span>
          <span class="sales-pos-order-rate__meta" data-testid="order-rate-meta">
            {{ providerName(option.provider) }} · {{ pickupLine(option.pickup) }}
          </span>
          <span class="sales-pos-order-rate__meta-narrow" data-testid="order-rate-meta-narrow">
            {{ providerName(option.provider) }} · {{ etaText(option.etaDays) }}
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
        <span data-column="eta" class="sales-pos-order-rate__eta">{{ etaText(option.etaDays) }}</span>
        <span data-column="price" class="sales-pos-order-rate__price-cell">
          <span class="sales-pos-order-rate__price" data-testid="order-rate-price">{{ formatCentsMXN(option.customerChargeCents) }}</span>
          <span v-if="option.creditCents > 0" class="sales-pos-order-rate__sub" data-testid="order-rate-support">
            Cuesta {{ formatCentsMXN(option.costCents) }} ·
            <span class="sales-pos-order-rate__support">apoyo −{{ formatCentsMXN(option.creditCents) }}</span>
          </span>
          <span v-if="showInsurance" class="sales-pos-order-rate__sub">{{ insuranceText(option) }}</span>
        </span>
        <span
          class="sales-pos-order-rate__check"
          data-testid="order-rate-check"
          :data-visible="option.optionId === selectedId ? 'true' : 'false'"
        >
          <UIcon name="i-lucide-check" aria-hidden="true" />
        </span>
      </button>
    </div>
    <slot />
  </div>
</template>
