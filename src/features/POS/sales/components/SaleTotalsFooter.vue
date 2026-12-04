<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import type { Sale } from '../interfaces/sale.types'
import { formatCentsMXN } from '../utils/currency.utils'
import { buildDiscountBreakdown, type DiscountRowKind } from './discounts/saleDiscounts'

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
const totalFormatted = computed(() => formatCentsMXN(totalCents.value))

// T4c (S6/S12, board 04, handoff 43 §1): «Descuentos» never stands alone — it
// opens one row per line promotion (grouped by title), the order promotion with
// its value and «Otros descuentos» when the backend could not attribute an amount.
const breakdown = computed(() => buildDiscountBreakdown(props.sale))
const hasDiscounts = computed(() => discountCents.value > 0)
const discountsOpen = ref(false)
const breakdownId = `sale-discounts-${useId()}`

const ROW_ICON: Record<DiscountRowKind, string> = {
  promotion: 'i-lucide-tag',
  reward: 'i-lucide-gift',
  manual: 'i-lucide-hand-coins',
  order: 'i-lucide-badge-percent',
  other: 'i-lucide-circle-help',
}

function rowTestId(kind: DiscountRowKind) {
  return kind === 'other' ? 'totals-discount-other' : 'totals-discount-row'
}

function handleRemoveOrderPromo(promotionId: string | null) {
  if (promotionId) emit('remove-order-promo', promotionId)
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

    <!-- T4c: the discounts toggle opens the breakdown (board 04). -->
    <template v-if="hasDiscounts">
      <button
        type="button"
        data-testid="totals-discount-toggle"
        class="sales-pos-totals-row sales-pos-totals-discount sales-pos-discount-toggle"
        :aria-expanded="discountsOpen ? 'true' : 'false'"
        :aria-controls="breakdownId"
        @click="discountsOpen = !discountsOpen"
      >
        <span class="sales-pos-discount-toggle-label">
          <UIcon name="i-lucide-badge-percent" class="size-3.5 shrink-0" aria-hidden="true" />
          <span class="truncate">{{ breakdown.summary }}</span>
          <UIcon
            name="i-lucide-chevron-down"
            class="size-3.5 shrink-0 sales-pos-discount-chevron"
            :class="{ 'sales-pos-discount-chevron-open': discountsOpen }"
            aria-hidden="true"
          />
        </span>
        <span class="tabular-nums shrink-0">−{{ formatCentsMXN(breakdown.totalCents) }}</span>
      </button>

      <ul
        v-show="discountsOpen"
        :id="breakdownId"
        data-testid="totals-discount-breakdown"
        class="sales-pos-discount-list"
        aria-label="Desglose de descuentos"
      >
        <li
          v-for="row in breakdown.rows"
          :key="row.key"
          :data-testid="rowTestId(row.kind)"
          :data-kind="row.kind"
          class="sales-pos-discount-item"
          :class="{ 'sales-pos-discount-item-other': row.kind === 'other' }"
        >
          <UIcon :name="ROW_ICON[row.kind]" class="size-3.5 sales-pos-discount-item-icon" aria-hidden="true" />
          <span class="sales-pos-discount-item-text">
            <b data-testid="totals-discount-row-title">{{ row.title }}</b>
            <span class="sales-pos-discount-item-why">{{ row.detail }}</span>
          </span>
          <span data-testid="totals-discount-row-amount" class="sales-pos-discount-item-amount tabular-nums">
            −{{ formatCentsMXN(row.cents) }}
          </span>
          <UButton
            v-if="row.kind === 'order' && row.promotionId"
            data-testid="order-promo-remove"
            icon="i-lucide-x"
            size="xs"
            color="neutral"
            variant="ghost"
            :aria-label="`Quitar promoción ${row.title}`"
            class="sales-pos-discount-item-remove"
            @click="handleRemoveOrderPromo(row.promotionId)"
          />
        </li>
      </ul>
    </template>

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
