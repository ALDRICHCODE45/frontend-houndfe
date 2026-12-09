<script setup lang="ts">
import { computed, inject, ref } from 'vue'
import ReservedStockLabel, { hasReservedStock } from '@/core/shared/components/ReservedStockLabel.vue'
import { posBulkUnitOf, posReservedStockText, posStockQuantityText } from '../utils/posStockText'
import type { PosCatalogItem } from '../interfaces/sale.types'
import { catalogStockReading, reservedUnitsOf, type CatalogStockFacts } from '../utils/posCatalogStock.utils'
import { RESERVED_STOCK_POLICY_KEY } from './reservedStockPolicy'

// ── Props ─────────────────────────────────────────────────────────────────────

const props = defineProps<{
  item: PosCatalogItem
  /**
   * S12 Venta-only v0 card (image/name open the detail, the visible button
   * adds). Omitted by default, so quotations keep the whole-card select.
   */
  composition?: boolean
}>()

// ── Emits ─────────────────────────────────────────────────────────────────────

const emit = defineEmits<{
  select: [item: PosCatalogItem]
  'view-detail': [item: PosCatalogItem]
}>()

// S12 composition facts: real catalog fields only, nothing invented.
const hasVariantList = computed(() => props.item.hasVariants && props.item.variants.length > 0)
// Integration smoke L3: «1 variante», «2 variantes».
const variantCountLabel = computed(() => {
  const count = props.item.variants.length
  return `${count} ${count === 1 ? 'variante' : 'variantes'}`
})

const identityLine = computed(() =>
  [props.item.brand?.name, props.item.sku].filter((part) => part && part.trim() !== '').join(' · '),
)

// UX audit 3.8: the image badge already says «N variantes»; one term, never «N presentaciones» too.
const detailLine = computed(() => {
  const description = props.item.description?.trim()
  return description ? description : null
})

// D9 / VENTAS-06: a $0.00 price means «no price», never a sellable «$0.00» or «Desde $0.00».
// Handoff 73 §11: a bulk product's price reads «$80.00 / kg».
const unitSuffix = computed(() => (props.item.soldInBulk && props.item.displayUnit ? ` / ${props.item.displayUnit}` : ''))
const priceLabel = computed(() => {
  if (props.item.price && props.item.price.priceDecimal > 0) return `${formatPrice(props.item.price.priceDecimal)}${unitSuffix.value}`
  const prices = props.item.variants
    .map((variant) => variant.price?.priceDecimal)
    .filter((price): price is number => typeof price === 'number' && price > 0)
  if (prices.length > 0) return `Desde ${formatPrice(Math.min(...prices))}${unitSuffix.value}`
  return 'Sin precio'
})

// Stock is shown only under the existing `useStock` gate: product stock, or
// the sum of variant stock when the product row carries none.
const stockFacts = computed<CatalogStockFacts | null>(() => {
  if (!props.item.useStock) return null
  if (props.item.stock) return props.item.stock
  const variantStocks = props.item.variants
    .map((variant) => variant.stock)
    .filter((stock): stock is NonNullable<typeof stock> => stock != null)
  if (variantStocks.length === 0) return null
  const deferred = variantStocks.reduce((sum, stock) => sum + reservedUnitsOf(stock).deferred, 0)
  const backorders = variantStocks.reduce((sum, stock) => sum + reservedUnitsOf(stock).backorders, 0)
  return {
    quantity: variantStocks.reduce((sum, stock) => sum + stock.quantity, 0),
    minQuantity: variantStocks.reduce((sum, stock) => sum + stock.minQuantity, 0),
    ...(deferred + backorders > 0 ? { reserved: { total: deferred + backorders, backorders, deferredSales: deferred } } : {}),
  }
})

// Live audit H1 (handoff 70 §2, §8.1): the branch policy decides whether units held by deferred sales
// can be added (the charge then asks for the PIN). `null` = unknown, the charge decides.
const reservedPolicy = inject(RESERVED_STOCK_POLICY_KEY, null)
// Handoff 73 §5: a bulk product (or the gram sum of its variants) writes its figures in kg; the
// policy decision above is the same for it (catalogStockReading runs on base units).
const bulkUnit = computed(() => posBulkUnitOf(props.item))
const reading = computed(() =>
  stockFacts.value
    ? catalogStockReading(stockFacts.value, hasVariantList.value, reservedPolicy?.value ?? null, bulkUnit.value)
    : null,
)

// Units held by restock backorders and deferred sales, shown next to what is sellable now.
const reservedUnits = computed(() => {
  if (!stockFacts.value) return null
  const { deferred, backorders } = reservedUnitsOf(stockFacts.value)
  return hasReservedStock(deferred + backorders) ? deferred + backorders : null
})

const bulkStockText = computed(() => (stockFacts.value ? posStockQuantityText(stockFacts.value, bulkUnit.value) : null))
const bulkReservedText = computed(() =>
  stockFacts.value && reservedUnits.value != null && bulkUnit.value
    ? posReservedStockText(stockFacts.value, reservedUnits.value, bulkUnit.value)
    : null,
)

const isStockLow = computed(() => reading.value?.tone === 'low')

// VENTAS-05: a product without variants and nothing sellable cannot be added at the counter.
const isSoldOut = computed(() => reading.value?.soldOut === true)
const stockNote = computed(() => reading.value?.note ?? null)
// UX audit 3.8: nothing left (also across every variant) reads «Agotado», never «Solo 0 disponibles».
const stockLabel = computed(() => {
  if (!reading.value || !stockFacts.value) return null
  if (reading.value.tone !== 'reserved' && stockFacts.value.quantity <= 0) return 'Agotado'
  return reading.value.label
})

// ── Image Error Handling ──────────────────────────────────────────────────────

const imageError = ref(false)

function handleImageError() {
  imageError.value = true
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatPrice(priceDecimal: number): string {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(priceDecimal)
}

function isLowStock(item: PosCatalogItem): boolean {
  return item.stock != null && item.stock.quantity <= item.stock.minQuantity
}
</script>

<template>
  <article
    v-if="composition"
    data-testid="result-card"
    class="flex sm:flex-col overflow-hidden sales-pos-product-card sales-pos-product-card-composition"
  >
    <!-- S12: v0 catalog card (Venta opt-in). The media and the name open the
         product detail; the visible button is the only add / variants action.
         The comment lives inside the root so the component keeps one root. -->
    <button
      type="button"
      data-testid="card-view-detail-media"
      class="relative shrink-0 flex items-center justify-center overflow-hidden sales-pos-product-media"
      :aria-label="`Ver detalle de ${item.name}`"
      @click="emit('view-detail', item)"
    >
      <UIcon
        v-if="!item.mainImage || imageError"
        name="i-lucide-package"
        class="h-10 w-10 text-primary/25"
        data-testid="placeholder-icon"
      />
      <img
        v-else
        :src="item.mainImage"
        :alt="item.name"
        class="absolute inset-0 h-full w-full sales-pos-product-image"
        loading="lazy"
        @error="handleImageError"
      />
      <span
        v-if="hasVariantList"
        data-testid="variant-count-badge"
        class="sales-pos-product-image-badge"
      >{{ variantCountLabel }}</span>
    </button>

    <div class="flex-1 min-w-0 flex flex-col sales-pos-product-body">
      <p v-if="identityLine" class="truncate sales-pos-product-brand">{{ identityLine }}</p>
      <button
        type="button"
        data-testid="card-view-detail-name"
        class="line-clamp-2 sales-pos-product-name"
        @click="emit('view-detail', item)"
      >{{ item.name }}</button>
      <p v-if="detailLine" data-testid="card-detail-line" class="line-clamp-1 sales-pos-product-detail">{{ detailLine }}</p>
      <p class="tabular-nums sales-pos-product-price">{{ priceLabel }}</p>
      <p
        v-if="stockLabel"
        data-testid="card-stock-line"
        class="sales-pos-product-stock-line"
        :data-sales-pos-stock="reservedUnits != null ? 'reserved' : stockLabel === 'Agotado' ? 'out' : isStockLow ? 'low' : 'ok'"
      ><span class="sales-pos-product-stock-dot" aria-hidden="true" />{{ stockLabel }}</p>
      <p
        v-if="stockNote"
        data-testid="card-stock-note"
        class="text-xs font-semibold text-(--hf-warning)"
      >{{ stockNote }}</p>
      <button
        type="button"
        data-testid="add-action"
        class="sales-pos-product-add"
        :class="{ 'sales-pos-product-add-variants': hasVariantList }"
        :disabled="isSoldOut"
        @click="emit('select', item)"
      >
        <template v-if="isSoldOut">Agotado</template>
        <template v-else>
          <UIcon :name="hasVariantList ? 'i-lucide-sliders-horizontal' : 'i-lucide-plus'" class="h-4 w-4" />{{ hasVariantList ? 'Ver variantes' : 'Agregar' }}
        </template>
      </button>
    </div>
  </article>

  <div
    v-else
    data-testid="result-card"
    class="group rounded-2xl border border-default bg-elevated overflow-hidden cursor-pointer hover:border-primary/30 hover:shadow-md dark:hover:shadow-none transition-all duration-200 flex sm:flex-col sales-pos-product-card"
    @click="emit('select', item)"
  >
    <!-- Image area — fixed height (not aspect-ratio) so cards stay uniform
         with or without image; aspect-ratio + flex content let the no-image
         branch collapse to the 40px icon height. -->
    <div
      data-testid="image-area"
      class="relative w-[43%] min-h-28 sm:h-32 sm:w-full shrink-0 flex items-center justify-center overflow-hidden bg-muted/30 sales-pos-product-media"
    >
      <UIcon
        v-if="!item.mainImage || imageError"
        name="i-lucide-package"
        class="h-10 w-10 text-primary/25"
        data-testid="placeholder-icon"
      />
      <img
        v-else
        :src="item.mainImage"
        :alt="item.name"
        class="absolute inset-0 h-full w-full object-cover sales-pos-product-image"
        loading="lazy"
        @error="handleImageError"
      />

      <!-- 14a.2 (sales-screen-redesign — R7): stock badge reads `#N` (e.g.
           `#11`) and is gated on BOTH `useStock === true` AND `stock != null`.
           Old `N u` format is replaced; the unit suffix is implied by the
           #N convention used across the catalog UI. -->
      <span
        v-if="item.useStock && item.stock != null"
        :class="[
          'absolute top-2 right-2 text-[10px] font-semibold px-1.5 py-0.5 rounded-md sales-pos-product-stock',
          isLowStock(item)
            ? 'bg-(--hf-warning-soft) text-(--hf-warning)'
            : 'bg-default/80 text-muted',
        ]"
        data-testid="stock-badge"
      >
        {{ bulkStockText ?? `#${item.stock.quantity}` }}
      </span>
    </div>

    <!-- Card body: right column on mobile, bottom band from sm. -->
    <div class="flex-1 min-w-0 flex flex-col px-3 py-3 space-y-1.5 sm:border-t sm:border-default/50 sales-pos-product-body">
      <!-- Brand -->
      <p v-if="item.brand" class="text-xs text-dimmed font-medium truncate sales-pos-product-brand">
        {{ item.brand.name }}
      </p>
      <p v-else-if="item.sku" class="text-xs text-muted font-medium truncate sales-pos-product-brand" data-testid="sku-subtitle">
        {{ item.sku }}
      </p>

      <!-- Product name -->
      <p class="text-[13px] font-medium text-highlighted leading-snug line-clamp-2 sales-pos-product-name">
        {{ item.name }}
      </p>

      <!-- Price row + action -->
      <div class="flex items-center justify-between pt-1">
        <div>
          <p v-if="item.price" class="text-sm font-semibold text-(--hf-heading) tabular-nums sales-pos-product-price">
            {{ formatPrice(item.price.priceDecimal) }}{{ unitSuffix }}
          </p>
          <p v-else class="text-xs text-toned flex items-center gap-0.5">
            Ver variantes
            <UIcon name="i-lucide-chevron-right" class="h-3 w-3" data-testid="chevron-icon" />
          </p>
        </div>

        <!-- Compact hover affordance from sm; mobile uses the full-width action below. -->
        <span
          data-testid="add-hint"
          class="text-xs font-semibold text-primary hidden sm:flex items-center gap-0.5 sales-pos-product-add-hint
                 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity duration-150"
        >
          <UIcon name="i-lucide-plus" class="h-3 w-3" />
          Agregar
        </span>
      </div>

      <p v-if="item.useStock && reservedUnits != null && stockFacts" class="text-[11px] text-(--hf-muted)">
        <span v-if="bulkReservedText" class="tabular-nums">{{ bulkReservedText }}</span>
        <ReservedStockLabel v-else :available="stockFacts.quantity" :reserved="reservedUnits" />
      </p>

      <!-- Variant count badge -->
      <p v-if="item.hasVariants && item.variants.length > 0" class="text-[11px] text-(--hf-muted) font-medium">
        {{ variantCountLabel }}
      </p>

      <button
        type="button"
        data-testid="add-action"
        class="mt-1 w-full flex items-center justify-center gap-1 rounded-xl bg-(--hf-active-soft) text-(--hf-action) text-xs font-semibold py-2 hover:bg-primary/20 active:bg-primary/20 transition-colors duration-150 sm:hidden dark:bg-(--hf-action) dark:text-(--hf-on-action) dark:hover:bg-primary/90 dark:active:bg-primary/90 sales-pos-product-add"
        @click.stop="emit('select', item)"
      >
        <UIcon name="i-lucide-plus" class="h-3.5 w-3.5" />
        Agregar
      </button>
    </div>
  </div>
</template>
