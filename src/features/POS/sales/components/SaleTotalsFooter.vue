<script setup lang="ts">
import { computed } from 'vue'
import type { Sale } from '../interfaces/sale.types'
import { formatCentsMXN } from '../utils/currency.utils'

// ── Props ─────────────────────────────────────────────────────────────────────

const props = withDefaults(defineProps<{
  sale: Sale
  isChargePending?: boolean
  /** Optional native tooltip boundary; independent of the charge styling. */
  portalClass?: string
  /** T4a: the «F8» hint on «Cobrar» (hidden in the phone sheet, where there is no F8). */
  showShortcut?: boolean
}>(), { isChargePending: false, portalClass: undefined, showShortcut: true })

// ── Emits ─────────────────────────────────────────────────────────────────────

// T4a: «Vaciar venta…» moved to the cart header's ⋯ menu (board 01 · A).
const emit = defineEmits<{
  'charge-click': []
  'remove-order-promo': [promotionId: string]
}>()

// ── Computed ──────────────────────────────────────────────────────────────────

const items = computed(() => props.sale.items)

const lineCount = computed(() => items.value.length)

const countText = computed(() => {
  const lines = lineCount.value
  const units = totalQuantity.value
  return `${lines} ${lines === 1 ? 'producto' : 'productos'} · ${units} ${units === 1 ? 'unidad' : 'unidades'}`
})

const totalQuantity = computed(() =>
  items.value.reduce((sum, item) => sum + item.quantity, 0),
)

const subtotalCents = computed(() => props.sale.subtotalCents ?? 0)
const discountCents = computed(() => props.sale.discountCents ?? 0)
const totalCents = computed(() => props.sale.totalCents ?? 0)

const hasItems = computed(() => items.value.length > 0)
const isChargeDisabled = computed(() => !hasItems.value || Boolean(props.isChargePending))
const chargeTooltip = computed(() => {
  if (!hasItems.value) return 'La venta no tiene productos'
  if (props.isChargePending) return 'Cobro en proceso'
  return ''
})

const subtotalFormatted = computed(() => formatCentsMXN(subtotalCents.value))
const discountFormatted = computed(() => formatCentsMXN(discountCents.value))
const totalFormatted = computed(() => formatCentsMXN(totalCents.value))

const hasDiscounts = computed(() => discountCents.value > 0)

const orderPromotion = computed(() => props.sale.appliedOrderPromotion ?? null)
const hasOrderPromotion = computed(() => orderPromotion.value !== null)

function handleRemoveOrderPromo() {
  if (orderPromotion.value) {
    emit('remove-order-promo', orderPromotion.value.promotionId)
  }
}
</script>

<template>
  <div class="sales-pos-totals sales-pos-totals-composition">
    <!-- T4a (S1/S2, board 01 · A): compact totals pinned under the lines —
         «Subtotal · N productos · U unidades», the discount rows, then one pay bar
         with «Total a cobrar» (announced) beside «Cobrar». -->
    <div data-testid="totals-summary" class="sales-pos-totals-row sales-pos-totals-summary">
      <span class="text-muted">
        Subtotal ·
        <span data-testid="totals-count" class="sales-pos-totals-count">{{ countText }}</span>
      </span>
      <span class="tabular-nums text-muted">{{ subtotalFormatted }}</span>
    </div>

    <!-- Discounts row (only when there are discounts) — T4c redoes the breakdown. -->
    <div v-if="hasDiscounts" class="sales-pos-totals-row sales-pos-totals-discount">
      <span class="flex items-center gap-1">
        <UIcon name="i-lucide-badge-percent" class="size-3.5" aria-hidden="true" />
        Descuentos
      </span>
      <span class="font-medium tabular-nums">-{{ discountFormatted }}</span>
    </div>

    <!-- Order promotion (BACKEND-PROVIDED) -->
    <div
      v-if="hasOrderPromotion && orderPromotion"
      data-testid="order-promotion-row"
      class="sales-pos-totals-row sales-pos-totals-order-promo"
    >
      <span class="flex items-center gap-1.5 min-w-0">
        <UIcon name="i-lucide-badge-percent" class="size-3.5 shrink-0" aria-hidden="true" />
        <span class="truncate">{{ orderPromotion.discountTitle }}</span>
        <span class="tabular-nums shrink-0">−{{ formatCentsMXN(orderPromotion.discountAmountCents) }}</span>
      </span>
      <UButton
        data-testid="order-promo-remove"
        icon="i-lucide-x"
        size="xs"
        color="neutral"
        variant="ghost"
        aria-label="Quitar promoción"
        @click="handleRemoveOrderPromo"
      />
    </div>

    <div class="sales-pos-paybar">
      <div class="sales-pos-paybar-total" role="status" aria-live="polite" aria-atomic="true">
        <span class="sales-pos-totals-label">Total a cobrar</span>
        <span
          data-testid="total-amount"
          class="text-highlighted tabular-nums sales-pos-total-amount"
        >{{ totalFormatted }}</span>
      </div>

      <div class="sales-pos-charge">
        <UTooltip
          :text="chargeTooltip"
          :ui="portalClass ? { content: portalClass } : undefined"
          class="w-full"
        >
          <UButton
            color="primary"
            block
            size="xl"
            :loading="isChargePending"
            :disabled="isChargeDisabled"
            class="relative sales-entry-primary-action sales-pos-charge-button font-semibold w-full"
            @click="emit('charge-click')"
          >
            <template #leading>
              <UIcon name="i-lucide-wallet" class="h-5 w-5" />
            </template>
            Cobrar
            <template v-if="showShortcut" #trailing>
              <UKbd class="ml-auto">F8</UKbd>
            </template>
          </UButton>
        </UTooltip>
      </div>
    </div>
  </div>
</template>
