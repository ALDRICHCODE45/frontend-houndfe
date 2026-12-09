<script setup lang="ts">
/**
 * `QuotationItemRow.vue` — S5 / S8.
 *
 * Single horizontal item card rendered inside the quotation detail view.
 * Mirrors the "compact card" layout that `SaleItemRow.vue` standardized
 * for the POS sales module but adapted to the quotation DTO shape:
 *   - product image · product name + SKU · variant chip · unit price ·
 *     line subtotal · status badges · qty stepper (DRAFT only).
 *   - DRAFT-only actions (price override, remove) live in a single
 *     `UDropdownMenu` at the end of the row.
 *
 * Read-only: when `readonly=true` (SENT/EXPIRED/CANCELLED), all editing
 * affordances disappear; the card becomes a pure read-only row.
 *
 * S8: stock badge. `useQuotationItemStock(item.productId)` is invoked
 * reactively here so each row hydrates its own stock chip; TanStack
 * de-dupes concurrent fetches for the same productId via the shared
 * `productQueryKeys.detail(tenantId, productId)` cache slot.
 *
 * The stock badge MUST stay purely informational — it never gates any
 * action (REQ-QTN-013).
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useQuotationItemStock } from '../composables/useQuotationItemStock'
import type { QuotationItemResponseDto } from '../interfaces/quotation.types'
import { formatCentsMXN } from '../utils/currency.utils'
import BulkQuantityDialog from '@/features/POS/sales/components/bulk/BulkQuantityDialog.vue'
import type { BulkAddTarget } from '@/features/POS/sales/components/bulk/bulkTarget'
import {
  changeQuantityBody,
  isWeightLine,
  lineGrossCents,
  lineQuantityText,
  requestedAmountText,
  type BulkQuantityChoice,
  type LineQuantityBody,
} from '@/features/POS/sales/utils/bulkLine.utils'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import RowActionsMenu, { type RowAction } from '@/core/shared/components/RowActionsMenu.vue'

const props = withDefaults(
  defineProps<{
    item: QuotationItemResponseDto
    readonly?: boolean
    /** Verify L3: a weight line's Peso / Monto change, awaited by its dialog (inline errors). */
    onUpdateQuantity?: (itemId: string, body: LineQuantityBody) => Promise<unknown>
  }>(),
  { readonly: false, onUpdateQuantity: undefined },
)

const emit = defineEmits<{
  /** Handoff 73 §9.1: a number for units / packages; a weight line sends its `quantityKg` / `amountCents` body. */
  'update-quantity': [itemId: string, quantity: number | LineQuantityBody]
  'request-price-override': [itemId: string]
  'request-remove': [itemId: string]
}>()

// Image fallback when the product has no URL OR the URL 404s — the parent's
// productApi/cache does not currently expose images explicitly so we render
// a generic package icon instead of breaking the row.
const imageBroken = ref(false)

// ── Local quantity state (mirrors SaleItemRow's stepper pattern) ────────────

const localQty = ref<number>(props.item.quantity)
const previousQty = ref<number>(props.item.quantity)

// ── Derived display helpers ──────────────────────────────────────────────────

/** D16 / D18 (handoff 56 §12.1): a reward line carries the FULL unit price and the WHOLE-line saving. */
const isRewardLine = computed(() => props.item.rewardKind != null)

/** Whole saving of the line: `lineDiscountCents`; older payloads: per-unit × qty (plain) or as-is (reward). */
const lineSavingCents = computed(() => {
  if (typeof props.item.lineDiscountCents === 'number') return props.item.lineDiscountCents
  return isRewardLine.value
    ? props.item.discountAmountCents
    : props.item.discountAmountCents * props.item.quantity
})

/** NET line total: the API's `subtotalCents` when sent (never `unit × qty` on a reward line). */
const lineSubtotalCents = computed(() => {
  if (typeof props.item.subtotalCents === 'number') return props.item.subtotalCents
  // Handoff 73 §2: a weight line is per kg rounded half up, never price × grams.
  const gross = lineGrossCents(props.item.unitPriceCents, props.item)
  return isRewardLine.value ? Math.max(0, gross - lineSavingCents.value) : gross
})

/** «− $34.50» inside the line formula of a reward line, so the numbers add up. */
const rewardSavingText = computed(() =>
  isRewardLine.value && lineSavingCents.value > 0 ? ` − ${formatCentsMXN(lineSavingCents.value)}` : '',
)

/** D18: «Descuento en 3 de 5 unidades» when the promotion reached only part of the line. */
const discountUnitsText = computed<string | null>(() => {
  const units = props.item.rewardUnitCount
  // Handoff 73 §9.5: a weight line is 1 unit of a promotion's quota; it never reads «1 de 400 unidades».
  if (isWeightLine(props.item)) return null
  if (!isRewardLine.value || typeof units !== 'number' || units <= 0) return null
  if (units >= props.item.quantity) return null
  return `Descuento en ${units} de ${props.item.quantity} ${props.item.quantity === 1 ? 'unidad' : 'unidades'}`
})

// ── bulk-selling T2 (handoff 73 §9.2) ────────────────────────────────────────
const isWeight = computed(() => isWeightLine(props.item))
const quantityText = computed(() => lineQuantityText(props.item))
const requestedText = computed(() => requestedAmountText(props.item))
const bulkEditOpen = ref(false)
const bulkEditTarget = computed<BulkAddTarget | null>(() =>
  isWeight.value && props.item.displayUnit
    ? {
        productId: props.item.productId,
        variantId: props.item.variantId,
        productName: props.item.productName,
        variantName: props.item.variantName,
        displayUnit: props.item.displayUnit,
        priceCents: props.item.unitPriceCents,
      }
    : null,
)
async function submitBulkEdit(choice: BulkQuantityChoice) {
  const body = changeQuantityBody(choice)
  if (props.onUpdateQuantity) {
    await props.onUpdateQuantity(props.item.id, body)
    return
  }
  emit('update-quantity', props.item.id, body)
}

/** Compact `${formatted}` for the unit price — matches SaleItemRow. A weight line's price is per kg / l. */
const unitPriceText = computed(() =>
  isWeight.value
    ? `${formatCentsMXN(props.item.unitPriceCents)} / ${props.item.displayUnit}`
    : formatCentsMXN(props.item.unitPriceCents),
)

/** Subtotal for the line (price × qty). Backend also returns this indirectly
 *  via quotation totals, but per-line is what the cashier mentally tracks. */
const lineSubtotalText = computed(() => formatCentsMXN(lineSubtotalCents.value))

/** Display label for the variant badge, if present. */
const variantName = computed(() => props.item.variantName ?? props.item.variant?.name ?? null)

const isCustomPrice = computed(() => props.item.priceSource === 'CUSTOM')

const isPromotionPriced = computed(() => props.item.priceSource === 'PROMOTION')

/** Discount line — only show when the backend actually applied one. COT-06:
 *  the whole-line saving (`lineDiscountCents`, handoff 56 §5; derived from the
 *  per-unit `discountAmountCents` × quantity for older payloads) next to the
 *  promotion's name, like the PDF. */
const hasDiscount = computed(() => props.item.discountAmountCents > 0)
const discountLabel = computed(() => {
  const cents = formatCentsMXN(lineSavingCents.value)
  return props.item.discountTitle ? `${props.item.discountTitle} −${cents}` : `−${cents}`
})

// ── S8: stock badge (REQ-QTN-013) ──────────────────────────────────────────
// Each row calls `useQuotationItemStock(productId, variantId)` reactively.
// When a variant is selected the composable fetches variant-level stock via
// `GET /products/:id/variants` so the badge reflects the specific variant's
// quantity, not the product-level aggregate.
const { stock, isAvailable: isStockAvailable } = useQuotationItemStock(
  () => props.item.productId,
  () => props.item.variantId,
)

/** Stock badge tone ladder:
 *    isOut  → danger  (zero quantity, "Agotado")
 *    isLow  → warning (below minQuantity but > 0)
 *    else   → neutral (informational, never gates actions)
 * Mirrors the `ProductSearchResultItem` stock chip from sales. */
const stockBadgeTone = computed<'danger' | 'warning' | 'neutral'>(() => {
  if (!stock.value) return 'neutral'
  if (stock.value.isOut) return 'danger'
  if (stock.value.isLow) return 'warning'
  return 'neutral'
})

const stockBadgeLabel = computed<string | null>(() => {
  if (!stock.value) return null
  if (stock.value.isOut) return 'Agotado'
  return `Stock: ${stock.value.display ?? stock.value.quantity}`
})

// ── Quantity stepper handlers ────────────────────────────────────────────────

function emitQuantity(next: number): void {
  // Local guard so the input doesn't reset to NaN — the view's mutation
  // is still subject to its own client validation, this is purely about
  // keeping the input control sane.
  if (!Number.isInteger(next) || next < 1) {
    return
  }
  if (next === previousQty.value) return
  previousQty.value = next
  emit('update-quantity', props.item.id, next)
}

function handleQtyCommit(): void {
  emitQuantity(localQty.value)
}

// Sync local qty when the parent pushes a new value (e.g. after a successful
// mutation or cache refresh from a different tab).
function syncFromProp() {
  localQty.value = props.item.quantity
  previousQty.value = props.item.quantity
}

// Vue 3 watch via effectScope: keep this simple — re-sync whenever the prop
// changes (the parent's value is the source of truth).
const unwatch = watch(
  () => props.item.quantity,
  () => syncFromProp(),
)
onBeforeUnmount(() => unwatch())

// ── Override / remove handlers ───────────────────────────────────────────────

function handleImageError(): void {
  imageBroken.value = true
}

function handleOverride(): void {
  emit('request-price-override', props.item.id)
}

function handleRemove(): void {
  emit('request-remove', props.item.id)
}

/** Draft-only actions in the ⋮ menu (destructive last). Empty when readonly,
 *  so no trigger renders. */
const itemActions = computed<RowAction[]>(() => {
  if (props.readonly) return []
  return [
    { key: 'override', label: 'Cambiar precio…', icon: 'i-lucide-pencil' },
    { key: 'remove', label: 'Quitar producto…', icon: 'i-lucide-trash-2', destructive: true },
  ]
})

function onItemAction(key: string): void {
  if (key === 'override') handleOverride()
  else if (key === 'remove') handleRemove()
}
</script>

<template>
  <article
    class="flex items-start gap-3 rounded-xl border border-default bg-default p-4 hover:border-default"
    :class="{ 'opacity-90': props.readonly }"
    data-testid="quotation-item-row"
    :data-item-id="props.item.id"
  >
    <!-- LEFT: thumbnail (48px square, package icon fallback) -->
    <div
      class="h-12 w-12 shrink-0 rounded-lg flex items-center justify-center overflow-hidden bg-elevated border border-default"
    >
      <UIcon
        v-if="!props.item.product?.imageUrl || imageBroken"
        name="i-lucide-package"
        class="h-6 w-6 text-muted"
        data-testid="product-fallback-icon"
      />
      <img
        v-else
        :src="props.item.product!.imageUrl!"
        :alt="props.item.productName || props.item.product!.name"
        class="h-full w-full object-cover"
        loading="lazy"
        data-testid="product-thumbnail"
        @error="handleImageError"
      />
    </div>

    <!-- CENTER: product info + stepper + badges (all stacked) -->
    <div class="flex-1 min-w-0 flex flex-col gap-1">
      <!-- Product name (bold, prominent) -->
      <p class="text-sm font-semibold text-highlighted truncate" data-testid="product-name">
        {{ props.item.productName }}
      </p>

      <!-- Variant + unit price meta -->
      <p class="text-xs text-muted truncate" data-testid="product-meta">
        <span v-if="variantName" data-testid="variant-badge"
          >{{ variantName }} ·
        </span>
        <span v-if="props.item.product?.sku" class="font-mono"
          >{{ props.item.product.sku }} ·
        </span>
        <span v-if="props.item.presentation" data-testid="presentation-name"
          >{{ props.item.presentation.name }} ·
        </span>
        <span class="font-medium text-toned" data-testid="unit-price">
          {{ unitPriceText }}{{ isWeight ? '' : ' c/u' }}
        </span>
      </p>
      <p v-if="requestedText" class="text-xs text-muted" data-testid="requested-amount">{{ requestedText }}</p>

      <!-- Discount info -->
      <p v-if="hasDiscount" class="text-xs text-muted truncate" data-testid="discount-info">
        {{ discountLabel }}
      </p>
      <p v-if="hasDiscount && discountUnitsText" class="text-xs text-muted" data-testid="discount-units">
        {{ discountUnitsText }}
      </p>

      <!-- Stepper + subtotal (DRAFT only) -->
      <div v-if="!props.readonly && isWeight" class="flex items-center gap-1.5 mt-1" data-testid="quantity-row">
        <span class="hf-figure text-sm font-medium" data-testid="bulk-quantity">{{ quantityText }}</span>
        <UButton
          size="sm"
          color="neutral"
          variant="outline"
          icon="i-lucide-scale"
          label="Cambiar cantidad"
          class="min-h-11"
          data-testid="bulk-quantity-change"
          :aria-label="`Cambiar la cantidad de ${props.item.productName}`"
          @click="bulkEditOpen = true"
        />
        <span class="text-sm tabular-nums ml-auto whitespace-nowrap" data-testid="line-subtotal">
          <span class="text-muted">× {{ unitPriceText }}{{ rewardSavingText }} = </span>
          <span class="font-semibold text-highlighted">{{ lineSubtotalText }}</span>
        </span>
      </div>
      <div v-else-if="!props.readonly" class="flex items-center gap-1.5 mt-1" data-testid="quantity-row">
        <UInputNumber
          v-model="localQty"
          size="sm"
          :min="1"
          :format-options="{ maximumFractionDigits: 0, useGrouping: false }"
          data-testid="quantity-input"
          @blur="handleQtyCommit"
          @change="handleQtyCommit"
        />
        <span class="text-sm tabular-nums ml-auto whitespace-nowrap" data-testid="line-subtotal">
          <span class="text-muted">× {{ unitPriceText }}{{ rewardSavingText }} = </span>
          <span class="font-semibold text-highlighted">{{ lineSubtotalText }}</span>
        </span>
      </div>

      <!-- Badges row: stock, manual price, promotion -->
      <div
        v-if="isStockAvailable || isCustomPrice || (isPromotionPriced && props.item.discountTitle)"
        class="flex flex-wrap items-center gap-1 pt-0.5"
        data-testid="badges-row"
      >
        <StatusBadge
          v-if="isStockAvailable && stockBadgeLabel"
          :tone="stockBadgeTone"
          :label="stockBadgeLabel"
          :aria-label="stockBadgeLabel"
          data-testid="stock-badge"
        />
        <StatusBadge
          v-if="isCustomPrice"
          tone="warning"
          label="Precio manual"
          aria-label="Precio manual"
          data-testid="manual-price-badge"
        />
        <StatusBadge
          v-if="isPromotionPriced && props.item.discountTitle"
          tone="info"
          :label="props.item.discountTitle"
          :aria-label="`Promoción: ${props.item.discountTitle}`"
          data-testid="promotion-badge"
        />
      </div>
    </div>

    <!-- RIGHT: compact pricing (read-only or alongside stepper) -->
    <!-- COT-08: read-only says the quantity, once: «2 × $24.65 = $49.30». -->
    <div v-if="props.readonly" class="shrink-0 text-right flex flex-col items-end min-w-[80px]">
      <p class="text-sm tabular-nums whitespace-nowrap" data-testid="readonly-line">
        <span class="text-muted">{{ quantityText }} × {{ unitPriceText }}{{ rewardSavingText }} = </span>
        <span class="font-semibold text-highlighted">{{ lineSubtotalText }}</span>
      </p>
    </div>

    <BulkQuantityDialog
      v-if="bulkEditOpen"
      v-model:open="bulkEditOpen"
      mode="edit"
      :target="bulkEditTarget"
      :initial-kg="props.item.requestedAmountCents == null ? (props.item.quantityDisplay ?? null) : null"
      :initial-amount-cents="props.item.requestedAmountCents ?? null"
      portal-class="quotations-workspace-portal"
      :on-submit="submitBulkEdit"
    />

    <!-- Item actions (DRAFT only, right-aligned) -->
    <RowActionsMenu
      :actions="itemActions"
      :row-label="props.item.productName"
      portal-class="quotations-workspace-portal"
      data-testid="item-actions-menu"
      @select="onItemAction"
    />
  </article>
</template>
