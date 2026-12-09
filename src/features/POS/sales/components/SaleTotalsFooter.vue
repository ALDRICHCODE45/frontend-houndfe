<script setup lang="ts">
import { computed, inject, ref, useId } from 'vue'
import type { Sale } from '../interfaces/sale.types'
import { formatCentsMXN } from '../utils/currency.utils'
import { lineUnitCount } from '../utils/bulkLine.utils'
import { zeroPriceBlockMessage } from '../utils/zeroPrice.utils'
import { SALE_LINE_ZERO_PRICE_KEY } from './zeroPrice/saleLineZeroPrice'
import {
  buildDiscountBreakdown,
  excludedPromotionLabel,
  readExcludedPromotions,
  readPromotionNotices,
  type DiscountBreakdownRow,
  type DiscountRowKind,
} from './discounts/saleDiscounts'
import { canRemovePromotion, NO_PROMOTION_REMOVAL, type PromotionRemovalGate } from './discounts/promotionRemoval'

// ── Props ─────────────────────────────────────────────────────────────────────

const props = withDefaults(defineProps<{
  sale: Sale
  isChargePending?: boolean
  /** Optional native tooltip boundary; independent of the charge styling. */
  portalClass?: string
  /** T4a: the «F8» hint on «Cobrar» (hidden in the phone sheet, where there is no F8). */
  showShortcut?: boolean
  /**
   * T4i/T4g (handoff 44 §6.1–6.2): «Volver a aplicar» and the ✕ of an AUTOMATIC order promotion need
   * `delete:SalePromotion`; a MANUAL one (draft `method`) always keeps its ✕. Defaults to no automatic
   * removal; SalesView passes the real gate.
   */
  promotionRemoval?: PromotionRemovalGate
}>(), {
  isChargePending: false,
  portalClass: undefined,
  showShortcut: true,
  promotionRemoval: () => ({ ...NO_PROMOTION_REMOVAL }),
})

// ── Emits ─────────────────────────────────────────────────────────────────────

// T4a: «Vaciar venta…» moved to the cart header's ⋯ menu (board 01 · A).
const emit = defineEmits<{
  'charge-click': []
  'remove-order-promo': [promotionId: string]
  /** T4i (§6.3): «Volver a aplicar» a removed promotion. */
  'restore-promotion': [promotionId: string]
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
  items.value.reduce((sum, item) => sum + lineUnitCount(item), 0),
)

const subtotalCents = computed(() => props.sale.subtotalCents ?? 0)
const discountCents = computed(() => props.sale.discountCents ?? 0)
const totalCents = computed(() => props.sale.totalCents ?? 0)

const hasItems = computed(() => items.value.length > 0)
// D9 + handoff 67 (S6): the lines still without price are announced and pointed to their own
// actions («Pedir autorización», «Cambiar precio»); a held approval no longer counts. «Cobrar» stays
// available: the server is the authority (LINE_PRICE_MISSING / ZERO_TOTAL_APPROVAL_REQUIRED).
const zeroPrice = inject(SALE_LINE_ZERO_PRICE_KEY, null)
const zeroPriceWarning = computed(() =>
  zeroPrice
    ? zeroPriceBlockMessage(items.value, (item) => zeroPrice.lineState(props.sale.id, item).kind === 'unpriced')
    : zeroPriceBlockMessage(items.value),
)
/**
 * «Resolver»: brings the first line without price into view and focuses its first action
 * («Pedir autorización» or «Cambiar precio»). Both carts (desktop and the phone sheet) may be mounted,
 * so only a visible one counts.
 */
function focusFirstUnpricedLine() {
  const actions = [...document.querySelectorAll<HTMLElement>('[data-testid="sale-item-unpriced"] button')]
  const target = actions.find((el) => el.offsetParent !== null) ?? actions[0]
  target?.scrollIntoView?.({ block: 'nearest' })
  target?.focus()
}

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
/** Recheck N14: a gift line makes the discounts row neutral (a gift is never a success). */
const hasGift = computed(() => items.value.some((item) => item.zeroPriceApproval?.kind === 'gift'))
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

// T4i (handoff 44 §6.4): removed promotions stay visible (even with no discount left), each with
// who removed it and why, and «Volver a aplicar» for whoever may remove promotions.
const excludedPromotions = computed(() =>
  readExcludedPromotions(props.sale).map((entry) => ({ ...entry, label: excludedPromotionLabel(entry) })),
)
const canRestorePromotions = computed(() => props.promotionRemoval.canRemoveAutomatic)

// D18 (handoff 56 §12.2): a promotion the capacity cut short says how many units it reached.
const promotionNotices = computed(() => readPromotionNotices(props.sale))

function canRemoveRow(row: DiscountBreakdownRow) {
  return canRemovePromotion(row.promotionId, row.method, props.promotionRemoval)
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
        :data-gift="hasGift ? 'true' : undefined"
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
            v-if="row.kind === 'order' && row.promotionId && canRemoveRow(row)"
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

    <!-- T4i (handoff 44 §6.4): «Quitada: … · por …: "…"» / «Quitada antes: …» + «Volver a aplicar». -->
    <ul
      v-if="excludedPromotions.length > 0"
      data-testid="totals-excluded-promotions"
      class="sales-pos-discount-list"
      aria-label="Promociones quitadas"
    >
      <li
        v-for="entry in excludedPromotions"
        :key="entry.promotionId"
        data-testid="totals-excluded-promotion"
        class="sales-pos-discount-item"
      >
        <UIcon name="i-lucide-tag" class="size-3.5 sales-pos-discount-item-icon" aria-hidden="true" />
        <span class="sales-pos-discount-item-text">
          <span class="sales-pos-discount-item-why">{{ entry.label }}</span>
        </span>
        <UButton
          v-if="canRestorePromotions"
          data-testid="totals-excluded-restore"
          size="xs"
          color="neutral"
          variant="ghost"
          icon="i-lucide-undo-2"
          label="Volver a aplicar"
          :disabled="isChargePending"
          :aria-label="`Volver a aplicar ${entry.title}`"
          @click="emit('restore-promotion', entry.promotionId)"
        />
      </li>
    </ul>

    <!-- D18: «La promoción «X» solo alcanzó para N unidades». -->
    <ul
      v-if="promotionNotices.length > 0"
      data-testid="totals-promotion-notices"
      role="status"
      class="space-y-1 text-xs font-medium text-(--hf-warning)"
      aria-label="Avisos de cupo de promociones"
    >
      <li v-for="notice in promotionNotices" :key="notice.id" data-testid="totals-promotion-notice">
        {{ notice.message }}
      </li>
    </ul>

    <!-- UX audit 3.9 (system «Issue checklist»): one short pending item and «Resolver». -->
    <div
      v-if="zeroPriceWarning"
      data-testid="zero-price-block"
      role="status"
      class="flex items-center justify-between gap-2 rounded-(--hf-radius-card) border border-(--hf-border) bg-(--hf-surface-muted) px-3 py-1.5 text-[13px]"
    >
      <span class="flex min-w-0 items-center gap-1.5 font-semibold text-(--hf-warning)">
        <UIcon name="i-lucide-triangle-alert" class="size-4 shrink-0" aria-hidden="true" />
        {{ zeroPriceWarning }}
      </span>
      <button
        type="button"
        data-testid="zero-price-resolve"
        class="min-h-9 pointer-coarse:min-h-11 shrink-0 rounded-(--hf-radius-control) px-2 font-semibold text-(--hf-action) underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--hf-focus)"
        @click="focusFirstUnpricedLine"
      >Resolver</button>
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
