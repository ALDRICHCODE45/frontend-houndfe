<script setup lang="ts">
import { ref, computed } from 'vue'
import type { PosCatalogVariant } from '../interfaces/sale.types'
import { hasReservedStock, reservedStockText } from '@/core/shared/components/ReservedStockLabel.vue'
import { posBulkUnitOf, posReservedStockText, posStockQuantityText } from '../utils/posStockText'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { hasSalesEntryToken } from '../utils/salesEntryPortal'

// ── Props ─────────────────────────────────────────────────────────────────────

const props = defineProps<{
  open: boolean
  productId: string | null
  productName: string
  variants: PosCatalogVariant[]
  /** Handoff 73 §5: the variants of a bulk product read kg (never «12400 unidades»). */
  displayUnit?: 'kg' | 'l' | null
  quantityScale?: number | null
  /**
   * Optional teleport boundary marker forwarded to the installed modal content
   * root. Absent by default, which preserves every existing consumer's
   * original presentation and behavior.
   */
  portalClass?: string
}>()

// ── Emits ─────────────────────────────────────────────────────────────────────

const emit = defineEmits<{
  'update:open': [value: boolean]
  'add-variant': [productId: string, variantId: string]
}>()

// ── State ─────────────────────────────────────────────────────────────────────

const filterQuery = ref('')
const brokenImages = ref<Set<string>>(new Set())

// ── Computed ──────────────────────────────────────────────────────────────────

const filteredVariants = computed(() => {
  if (!filterQuery.value) return props.variants

  const search = filterQuery.value.toLowerCase().trim()
  return props.variants.filter((v) => v.name.toLowerCase().includes(search))
})

// T3: optional, inert unless the caller supplies the marker. The owned checkout
// marker is appended only for the sales opt-in, so other consumers keep their
// `ui` value byte-identical.
const modalUi = computed(() => {
  if (!props.portalClass) return undefined
  const content = hasSalesEntryToken(props.portalClass)
    ? `${props.portalClass} sales-pos-checkout`
    : props.portalClass
  return { content }
})

// ── Handlers ──────────────────────────────────────────────────────────────────

/**
 * UX audit 3.7: a stock-tracked variant with nothing left cannot be sold at the counter (the add would
 * answer «Stock insuficiente»), so the picker blocks it and says «Agotado» in the danger tone, like
 * the catalog card does.
 */
function isSoldOut(variant: PosCatalogVariant): boolean {
  return variant.stock != null && variant.stock.quantity <= 0 && reservedOf(variant) == null
}

function handleVariantClick(variantId: string) {
  if (!props.productId) return
  const variant = props.variants.find((v) => v.id === variantId)
  if (variant && isSoldOut(variant)) return
  emit('add-variant', props.productId, variantId)
}

function formatPrice(priceDecimal: number): string {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(priceDecimal)
}

function isLowStock(variant: PosCatalogVariant): boolean {
  return variant.stock != null && variant.stock.quantity <= variant.stock.minQuantity
}

// Restock backorders: units held for «pedidos por reposición» are shown beside what is sellable, in the
// warning tone (the stock is promised, not gone).
function reservedOf(variant: PosCatalogVariant): number | null {
  const reserved = variant.stock?.reservedForBackorders
  return hasReservedStock(reserved) ? reserved : null
}

function stockLabel(variant: PosCatalogVariant): string {
  const stock = variant.stock ?? { quantity: 0 }
  const reserved = reservedOf(variant)
  const bulk = posBulkUnitOf({ soldInBulk: !!props.displayUnit, displayUnit: props.displayUnit, quantityScale: props.quantityScale })
  if (reserved != null) return bulk ? posReservedStockText(stock, reserved, bulk) : reservedStockText(stock.quantity, reserved)
  return posStockQuantityText(stock, bulk) ?? `${stock.quantity} unidades`
}
</script>

<template>
  <UModal class="hf-dialog"
    :open="open"
    :title="`Agregar ${productName}`"
    :ui="modalUi"
    @update:open="emit('update:open', $event)"
  >
    <template #body>
      <!-- Filter input -->
      <div class="mb-4">
        <UInput
          v-model="filterQuery"
          placeholder="Filtrar variantes"
          icon="i-lucide-search"
        />
      </div>

      <!-- Variant list (immediate render, no loading) -->
      <div v-if="filteredVariants.length > 0" class="space-y-2 max-h-96 overflow-y-auto sales-pos-checkout-variant-list">
        <button
          v-for="variant in filteredVariants"
          :key="variant.id"
          type="button"
          :data-testid="`variant-row-${variant.id}`"
          :disabled="isSoldOut(variant)"
          class="flex w-full items-center gap-3 p-3 rounded-lg border border-default text-left transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--hf-focus) sales-pos-checkout-variant-row"
          :class="isSoldOut(variant) ? 'cursor-not-allowed bg-(--hf-page)' : 'hover:bg-elevated/60 hover:border-primary/30 cursor-pointer'"
          @click="handleVariantClick(variant.id)"
        >
          <!-- Variant image or placeholder -->
          <div
            class="h-12 w-12 shrink-0 rounded-lg bg-elevated border border-default flex items-center justify-center overflow-hidden"
          >
            <UIcon
              v-if="!variant.mainImage || brokenImages.has(variant.id)"
              name="i-lucide-package"
              class="h-6 w-6 text-dimmed"
            />
            <img
              v-else
              :src="variant.mainImage"
              :alt="variant.name"
              class="h-full w-full object-cover rounded-lg"
              loading="lazy"
              @error="brokenImages.add(variant.id)"
            />
          </div>

          <!-- Variant info -->
          <div class="flex-1 min-w-0">
            <p class="text-sm font-medium text-highlighted truncate mb-0.5">
              {{ variant.name }}
            </p>
            <p v-if="variant.sku" class="text-xs text-dimmed truncate mb-0.5">
              {{ variant.sku }}
            </p>
            <p class="text-sm text-toned">
              {{ variant.price && variant.price.priceDecimal > 0 ? formatPrice(variant.price.priceDecimal) : 'Sin precio' }}
            </p>
          </div>

          <!-- Stock badge -->
          <div v-if="variant.stock != null" class="shrink-0">
            <StatusBadge
              v-if="isSoldOut(variant)"
              tone="danger"
              label="Agotado"
              aria-prefix="Existencias:"
            />
            <StatusBadge
              v-else
              :tone="reservedOf(variant) != null || isLowStock(variant) ? 'warning' : 'success'"
              :label="stockLabel(variant)"
              aria-prefix="Existencias:"
            />
          </div>
        </button>
      </div>

      <!-- Empty state (no variants after filter) -->
      <div v-else class="flex flex-col items-center justify-center py-12">
        <div class="rounded-full bg-elevated p-4 mb-3">
          <UIcon name="i-lucide-package-x" class="h-8 w-8 text-dimmed" />
        </div>
        <p class="text-sm font-medium text-highlighted mb-1">Sin resultados</p>
        <p class="text-sm text-muted">No se encontraron variantes con ese filtro</p>
      </div>
    </template>
  </UModal>
</template>
