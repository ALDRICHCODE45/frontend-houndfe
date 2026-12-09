<script setup lang="ts">
import { computed } from 'vue'
import { breakpointsTailwind, useBreakpoints } from '@vueuse/core'
import { formatCentsMXN } from '../utils/currency.utils'
import type { SaleDetailItem } from '../interfaces/sale.types'
import HfSectionCard from '@/core/shared/components/form/HfSectionCard.vue'
import SaleItemBadges from './SaleItemBadges.vue'
import SaleLinePetLabel from './SaleLinePetLabel.vue'
import SaleLineZeroPriceNote from './SaleLineZeroPriceNote.vue'
import { zeroPriceApprovalNote } from '../utils/zeroPrice.utils'
import { lineStockNote } from '../utils/saleStock.utils'
import SaleLineStockNote from './SaleLineStockNote.vue'
import { isWeightLine, lineFormula, lineGrossCents, lineQuantityText, lineUnitCount, requestedAmountText } from '../utils/bulkLine.utils'

const props = defineProps<{
  items: SaleDetailItem[]
  /** Forwarded only to the owned badge tooltips; absent by default. */
  portalClass?: string
}>()

// Below md the lines are compact rows: a 5-column table at 390px squeezes
// every cell to ~11px text.
const mobile = useBreakpoints(breakpointsTailwind).smaller('md')

// Per-item view model. Decoupling presentation logic from the template
// keeps the v-for body readable and makes the strikethrough rules
// explicit and unit-testable from outside (via item presence in DOM).
const itemsView = computed(() =>
  props.items.map((item) => {
    const priceOverridden =
      ['price_list', 'custom'].includes(item.priceSource ?? '') &&
      item.originalPriceCents != null &&
      // VENTAS-13: a $0.00 list price (sent for some manual prices) is unknown, never struck.
      item.originalPriceCents > 0 &&
      item.originalPriceCents !== item.unitPriceCents

    const hasLineDiscount = item.discountType != null && item.prePriceCentsBeforeDiscount != null

    // Handoff 67 S8: who approved a $0.00 line (gift or sold without price); null otherwise.
    const zeroPriceNote = zeroPriceApprovalNote(item.zeroPriceApproval)

    return {
      ...item,
      priceOverridden,
      hasLineDiscount,
      zeroPriceNote,
      // Handoff 70 §3 / §8.3: «Apartado: 1 · Falta: 2»; null when the line holds and misses nothing.
      stockNote: lineStockNote(item),
      isGift: item.zeroPriceApproval?.kind === 'gift' && zeroPriceNote !== null,
    }
  }),
)
/** Handoff 73 §9.2: a weight line's unit price is per kg / l. */
function unitPriceText(item: SaleDetailItem): string {
  return isWeightLine(item) ? `${formatCentsMXN(item.unitPriceCents)}/${item.displayUnit}` : formatCentsMXN(item.unitPriceCents)
}
// VENTAS-27: «productos · unidades», the words of the sale screen (never «artículos»).
const countText = computed(() => {
  const lines = props.items.length
  // Handoff 73 §9.5: a weight line counts as 1 piece (grams are never summed with units).
  const units = props.items.reduce((sum, item) => sum + lineUnitCount(item), 0)
  return `${lines} ${lines === 1 ? 'producto' : 'productos'} · ${units} ${units === 1 ? 'unidad' : 'unidades'}`
})
</script>

<template>
  <!-- T6c: the shared section card; the count rides in its meta slot. -->
  <HfSectionCard title="Productos">
    <template #meta>
      <span class="hf-figure" data-testid="items-count">
        {{ countText }}
      </span>
    </template>
    <ul v-if="mobile" class="divide-y divide-(--hf-border)" data-testid="items-compact">
      <li
        v-for="(item, index) in itemsView"
        :key="`${item.productName}-${index}`"
        :data-testid="`item-compact-${index}`"
        class="space-y-1 py-3 first:pt-0 last:pb-0"
      >
        <p class="line-clamp-2 text-sm font-semibold text-(--hf-heading)">{{ item.productName }}</p>
        <p v-if="item.variantName" class="text-[13px] text-(--hf-muted)">{{ item.variantName }}</p>
        <SaleLinePetLabel v-if="item.pet" :pet="item.pet" />
        <SaleLineStockNote v-if="item.stockNote" :note="item.stockNote" :data-testid="`item-stock-${index}`" />
        <div class="flex items-baseline justify-between gap-3 text-sm">
          <span class="text-(--hf-muted) tabular-nums">
            {{ lineFormula(item) }}
            <span v-if="item.presentation"> · {{ item.presentation.name }}</span>
            <span v-if="requestedAmountText(item)"> · {{ requestedAmountText(item) }}</span>
            <span v-if="item.discountAmountCents">
              · -{{ formatCentsMXN(item.discountAmountCents) }}</span
            >
          </span>
          <span class="hf-figure font-semibold text-(--hf-heading)">{{
            formatCentsMXN(item.subtotalCents)
          }}</span>
        </div>
        <SaleItemBadges
          :portal-class="portalClass"
          :price-source="item.priceSource"
          :original-price-cents="item.originalPriceCents"
          :unit-price-cents="item.unitPriceCents"
          :discount-type="item.discountType"
          :discount-value="item.discountValue"
          :discount-amount-cents="item.discountAmountCents"
          :discount-title="item.discountTitle"
          :reward-kind="item.rewardKind"
          :reward-discount-percent="item.rewardDiscountPercent"
          :promotion-id="item.promotionId"
          :gift="item.isGift"
        />
        <SaleLineZeroPriceNote v-if="item.zeroPriceNote" :note="item.zeroPriceNote" />
      </li>
    </ul>
    <table
      v-else
      class="hf-plain-table sale-detail-items-table w-full text-sm"
      data-testid="items-table"
    >
      <thead>
        <tr>
          <th class="py-2 text-left">Producto</th>
          <th class="py-2 pl-4 text-right">Cant.</th>
          <th class="py-2 pl-4 text-right">Precio unit.</th>
          <th class="py-2 pl-4 text-right">Desc.</th>
          <th class="py-2 pl-4 text-right">Subtotal</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="(item, index) in itemsView"
          :key="`${item.productName}-${index}`"
          :data-testid="`item-row-${index}`"
          class="align-top"
        >
          <td class="py-2">
            <p :data-testid="`item-name-${index}`" class="font-semibold text-(--hf-heading)">
              {{ item.productName }}
            </p>
            <p
              v-if="item.variantName || item.priceOverridden || item.hasLineDiscount"
              :data-testid="`item-subtitle-${index}`"
              class="text-xs text-(--hf-muted)"
            >
              <span v-if="item.variantName"
                >{{ item.variantName
                }}<template v-if="item.priceOverridden || item.hasLineDiscount"> · </template></span
              >
              <span
                v-if="item.priceOverridden"
                :data-testid="`item-original-price-${index}`"
                class="line-through mr-1"
              >
                {{ formatCentsMXN(item.originalPriceCents ?? 0) }}
              </span>
              <span
                v-if="item.hasLineDiscount"
                :data-testid="`item-pre-discount-price-${index}`"
                class="line-through mr-1"
              >
                {{ formatCentsMXN(item.prePriceCentsBeforeDiscount ?? 0) }}
              </span>
            </p>
            <SaleLinePetLabel v-if="item.pet" :pet="item.pet" />
            <SaleLineStockNote v-if="item.stockNote" :note="item.stockNote" :data-testid="`item-stock-${index}`" />
            <SaleItemBadges
              class="mt-1"
              :portal-class="portalClass"
              :price-source="item.priceSource"
              :original-price-cents="item.originalPriceCents"
              :unit-price-cents="item.unitPriceCents"
              :discount-type="item.discountType"
              :discount-value="item.discountValue"
              :discount-amount-cents="item.discountAmountCents"
              :discount-title="item.discountTitle"
              :reward-kind="item.rewardKind"
              :reward-discount-percent="item.rewardDiscountPercent"
              :promotion-id="item.promotionId"
              :gift="item.isGift"
            />
            <SaleLineZeroPriceNote
              v-if="item.zeroPriceNote"
              class="mt-1"
              :note="item.zeroPriceNote"
            />
          </td>
          <td
            :data-testid="`item-quantity-${index}`"
            class="py-2 pl-4 text-right text-(--hf-muted) tabular-nums"
          >
            × {{ lineQuantityText(item) }}
            <span v-if="item.presentation" class="block text-xs">{{ item.presentation.name }}</span>
            <span v-if="requestedAmountText(item)" class="block text-xs">{{ requestedAmountText(item) }}</span>
          </td>
          <td class="py-2 pl-4 text-right tabular-nums">
            {{ unitPriceText(item) }}
          </td>
          <td :data-testid="`item-discount-${index}`" class="py-2 pl-4 text-right tabular-nums">
            <span v-if="item.discountAmountCents" class="text-(--hf-muted)">
              -{{ formatCentsMXN(item.discountAmountCents) }}
            </span>
            <span v-else>—</span>
          </td>
          <td class="py-2 pl-4 text-right">
            <p
              :data-testid="`item-subtotal-${index}`"
              class="font-semibold tabular-nums text-(--hf-heading)"
            >
              {{ formatCentsMXN(item.subtotalCents) }}
            </p>
            <p
              v-if="item.hasLineDiscount"
              :data-testid="`item-line-original-${index}`"
              class="text-right text-xs text-(--hf-muted) line-through tabular-nums"
            >
              {{ formatCentsMXN(lineGrossCents(item.prePriceCentsBeforeDiscount ?? 0, item)) }}
            </p>
          </td>
        </tr>
      </tbody>
    </table>
  </HfSectionCard>
</template>
