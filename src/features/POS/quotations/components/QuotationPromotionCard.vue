<script setup lang="ts">
/**
 * `QuotationPromotionCard.vue` — T-UI-18/19 / REQ-UI-008.
 *
 * Renders a single applied promotion as a neutral bordered row:
 *   - Title (semibold) + optional description (muted)
 *   - Automática / Manual method badge (StatusBadge)
 *   - Discount in the heading ink with a minus
 *   - Outlined removal button: "No aplicar" for AUTOMATIC, "Quitar" for MANUAL
 *
 * The component emits `veto` (AUTOMATIC) or `remove` (MANUAL) so the
 * parent can route through the correct mutation endpoint (vetoPromotion
 * vs removeManualPromotion on `useQuotationDraft`). It does NOT call
 * any API directly — that's the parent's responsibility.
 *
 * Props:
 *   promotion: AppliedPromotion — the snapshot from the quotation response
 *   method:    'MANUAL' | 'AUTOMATIC' — how the promotion was applied
 *   readonly:  boolean              — hide the removal button
 *
 * Emits:
 *   veto:   [promotionId]  (when method='AUTOMATIC')
 *   remove: [promotionId]  (when method='MANUAL')
 *
 * Testids:
 *   root:        quotation-promotion-card
 *   title:       promo-title
 *   discount:    promo-discount
 *   method:      promo-method-badge
 *   remove btn:  promo-remove-btn
 *   description: promo-description
 */
import { computed } from 'vue'
import type { AppliedPromotion } from '../interfaces/quotation.types'
import { formatCentsMXN } from '../utils/currency.utils'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'

const props = withDefaults(
  defineProps<{
    promotion: AppliedPromotion & { description?: string | null }
    method: 'MANUAL' | 'AUTOMATIC'
    readonly?: boolean
    /**
     * COT-06: what the customer really saves with this promotion on the
     * quotation (sum of its lines). The API's `appliedPromotions[].discountCents`
     * is the discount of ONE unit, so the parent computes this from the lines;
     * `null` falls back to `discountCents` (an order-level promotion).
     */
    savingsCents?: number | null
  }>(),
  { readonly: false, savingsCents: null },
)

const emit = defineEmits<{
  remove: [promotionId: string]
  veto: [promotionId: string]
}>()

// formatCentsMXN already carries the «$»: the template adds only the minus.
const discountFormatted = computed<string>(() =>
  formatCentsMXN(props.savingsCents ?? props.promotion.discountCents),
)

// COT-20: store language — an automatic promotion is «not applied» here.
const buttonLabel = computed<string>(() =>
  props.method === 'MANUAL' ? 'Quitar' : 'No aplicar',
)

const badgeLabel = computed<string>(() =>
  props.method === 'MANUAL' ? 'Manual' : 'Automática',
)

function handleRemoveClick(): void {
  if (props.method === 'MANUAL') {
    emit('remove', props.promotion.promotionId)
  } else {
    emit('veto', props.promotion.promotionId)
  }
}

const hasDescription = computed<boolean>(() => {
  const description = props.promotion.description
  return typeof description === 'string' && description.trim().length > 0
})
</script>

<template>
  <article
    class="flex items-start justify-between gap-3 rounded-lg border border-default bg-default px-3 py-2"
    data-testid="quotation-promotion-card"
    :data-promotion-id="props.promotion.promotionId"
  >
    <div class="flex-1 min-w-0 flex flex-col gap-1">
      <p
        class="text-sm font-semibold text-highlighted truncate"
        data-testid="promo-title"
      >{{ props.promotion.title }}</p>
      <p
        v-if="hasDescription"
        class="text-xs text-muted"
        data-testid="promo-description"
      >{{ props.promotion.description }}</p>
      <div class="flex items-center gap-2">
        <StatusBadge
          :label="badgeLabel"
          :tone="method === 'MANUAL' ? 'neutral' : 'info'"
          :aria-label="`Promoción ${badgeLabel.toLowerCase()}`"
          data-testid="promo-method-badge"
        />
        <span
          class="text-xs font-semibold tabular-nums text-[var(--hf-heading)]"
          data-testid="promo-discount"
        >−{{ discountFormatted }}</span>
      </div>
    </div>
    <button
      v-if="!readonly"
      type="button"
      class="inline-flex items-center gap-1 rounded-lg border border-default px-3 py-1.5 text-xs font-medium hover:bg-elevated shrink-0"
      data-testid="promo-remove-btn"
      @click="handleRemoveClick"
    >
      <UIcon name="i-lucide-x" class="h-3.5 w-3.5" />
      {{ buttonLabel }}
    </button>
  </article>
</template>
