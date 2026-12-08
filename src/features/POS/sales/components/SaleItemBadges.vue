<script setup lang="ts">
import { computed } from 'vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { formatCentsMXN } from '../utils/currency.utils'
import { getRewardBadgeLabel } from '../utils/promotion.utils'
import type { PriceSource, SaleRewardKind } from '../interfaces/sale.types'

// Shared between draft items (SaleItem) and confirmed-sale items
// (SaleDetailItem). Both expose the same traceability fields, so a
// single presentational component covers both surfaces and guarantees
// visual consistency between the POS draft and the sale detail view.
//
// `promotionId` discriminates a line discount originated from a
// promotion (auto or manual apply) from a seller's manual free-form
// discount. When set, a distinct PROMO badge renders with the
// promotion's title. The remove control is gated behind `removable`
// because SaleDetailItem (confirmed-sale surface) has no remove
// affordance — that surface MUST render the badge but NOT the remove
// button. Only the draft context (SaleItemRow) sets `removable=true`.
//
// `rewardKind` + `rewardDiscountPercent` (bxgy-reward-badge-label +
// advanced-promotion-type WU-B):
// when the backend marks a line as a reward unit (BXGY or ADVANCED), this
// component renders a reward badge whose text depends on the reward's
// discount percent: 100 => `GRATIS`, a positive partial => `-N%`
// (e.g. `-50%`), null/absent/<=0 => no reward badge (defensive — never
// assume free). Any other non-null `rewardKind` falls back to the stable
// "Recompensa" generic label so future reward families never break the
// surrounding line render. The label rule lives in the pure
// `getRewardBadgeLabel` helper. Prop-driven and pure: parents pass both
// values, this component only decides whether (and what) to render.
const props = withDefaults(
  defineProps<{
    priceSource?: PriceSource | null
    originalPriceCents?: number | null
    unitPriceCents: number
    discountType?: 'amount' | 'percentage' | null
    discountValue?: number | null
    discountAmountCents?: number | null
    discountTitle?: string | null
    promotionId?: string | null
    removable?: boolean
    rewardKind?: SaleRewardKind
    rewardDiscountPercent?: number | null
    /** Optional native tooltip boundary; omitted keeps the installed ui. */
    portalClass?: string
    /**
     * Handoff 67 S8: the line is a manager-approved gift (a 100 % manual discount underneath);
     * a «Regalo» label replaces the generic discount chip.
     */
    gift?: boolean
  }>(),
  {
    removable: false,
    gift: false,
  },
)

const emit = defineEmits<{
  'remove-promo': [promotionId: string]
}>()

const priceChanged = computed(
  () =>
    props.originalPriceCents != null &&
    props.originalPriceCents !== props.unitPriceCents,
)

const priceSourceBadge = computed(() => {
  if (props.priceSource === 'price_list' && priceChanged.value) {
    return {
      label: 'PRECIO LISTA',
      tone: 'info' as const,
    }
  }
  if (props.priceSource === 'custom' && priceChanged.value) {
    return {
      label: 'PRECIO MANUAL',
      tone: 'warning' as const,
    }
  }
  return null
})

const discountBadgeLabel = computed(() => {
  if (props.discountType === 'percentage') {
    return `DESCUENTO -${props.discountValue ?? 0}%`
  }
  if (props.discountAmountCents) {
    return `DESCUENTO -${formatCentsMXN(props.discountAmountCents)}`
  }
  return 'DESCUENTO'
})

const hasPromotion = computed(() => props.promotionId != null)

const rewardBadgeLabel = computed(() =>
  getRewardBadgeLabel(props.rewardKind, props.rewardDiscountPercent),
)

const hasAnyBadge = computed(
  () =>
    priceSourceBadge.value !== null ||
    props.discountType != null ||
    props.gift ||
    hasPromotion.value ||
    rewardBadgeLabel.value != null,
)

function handleRemovePromo() {
  if (props.promotionId == null) return
  emit('remove-promo', props.promotionId)
}
</script>

<template>
  <div
    v-if="hasAnyBadge"
    data-testid="sale-item-badge-group"
    class="flex flex-wrap items-center gap-1"
  >
    <StatusBadge
      v-if="priceSourceBadge"
      :tone="priceSourceBadge.tone"
      :label="priceSourceBadge.label"
      :aria-label="priceSourceBadge.label"
    />

    <span
      v-if="hasPromotion"
      class="inline-flex items-center gap-0.5"
      data-testid="sale-item-promo-badge"
    >
      <UTooltip
        v-if="discountTitle"
        :text="discountTitle"
        :ui="portalClass ? { content: portalClass } : undefined"
      >
        <StatusBadge
          tone="info"
          :label="discountTitle"
          :aria-label="discountTitle"
        />
      </UTooltip>
      <StatusBadge
        v-else
        tone="info"
        label="Promoción"
        aria-label="Promoción"
      />
      <UButton
        v-if="removable"
        size="xs"
        color="neutral"
        variant="ghost"
        icon="i-lucide-x"
        aria-label="Quitar promoción"
        data-testid="sale-item-remove-promo"
        @click.stop="handleRemovePromo"
      />
    </span>

    <StatusBadge
      v-if="gift"
      tone="success"
      label="Regalo"
      aria-label="Regalo"
      data-testid="sale-item-gift-badge"
    />
    <UTooltip
      v-else-if="discountType && discountTitle"
      :text="discountTitle"
      :ui="portalClass ? { content: portalClass } : undefined"
    >
      <StatusBadge
        tone="success"
        :label="discountBadgeLabel"
        :aria-label="discountBadgeLabel"
      />
    </UTooltip>
    <StatusBadge
      v-else-if="discountType"
      tone="success"
      :label="discountBadgeLabel"
      :aria-label="discountBadgeLabel"
    />

    <StatusBadge
      v-if="rewardBadgeLabel != null"
      tone="success"
      :label="rewardBadgeLabel"
      :aria-label="rewardBadgeLabel"
      data-testid="sale-item-reward-badge"
    />
  </div>
</template>
