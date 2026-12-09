<script setup lang="ts">
import { computed, inject, nextTick, ref, useId, watch } from 'vue'
import type { SaleItem } from '../interfaces/sale.types'
import type { ApplyItemDiscountPayload, OverrideItemPricePayload } from '../interfaces/sale.types'
import { formatCentsMXN } from '../utils/currency.utils'
import {
  changeQuantityBody,
  isWeightLine,
  lineFormula,
  lineGrossCents,
  lineQuantityText,
  requestedAmountText,
  type BulkQuantityChoice,
  type LineQuantityBody,
} from '../utils/bulkLine.utils'
import BulkQuantityDialog from './bulk/BulkQuantityDialog.vue'
import type { BulkAddTarget } from './bulk/bulkTarget'
import { getRewardBadgeLabel } from '../utils/promotion.utils'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import SaleItemBadges from './SaleItemBadges.vue'
import PriceOverrideModal from './PriceOverrideModal.vue'
import ItemDiscountModal from './ItemDiscountModal.vue'
import ProductDetailModal from './ProductDetailModal.vue'
import SaleLinePetLabel from './SaleLinePetLabel.vue'
import SaleLinePetPicker from './SaleLinePetPicker.vue'
import { lineTotalsWithDiscount, priceFallbackNote, readLineDiscount } from './discounts/saleDiscounts'
import { canRemovePromotion, NO_PROMOTION_REMOVAL, type PromotionRemovalGate } from './discounts/promotionRemoval'
import type { Pet } from '@/features/POS/customers/pets/pet.types'
import { SALE_LINE_ZERO_PRICE_KEY } from './zeroPrice/saleLineZeroPrice'
import { SALE_LINE_STOCK_NOTICE_KEY } from './saleLineStockNotice'
import { zeroPriceLineState } from '../utils/zeroPrice.utils'

// ── Props ─────────────────────────────────────────────────────────────────────

const props = withDefaults(
  defineProps<{
    item: SaleItem
    imageUrl?: string | null
     isUpdating?: boolean
     isDraft?: boolean
     saleId: string
      onSubmitPriceOverride: (itemId: string, payload: OverrideItemPricePayload) => Promise<unknown>
      onApplyDiscount: (itemId: string, payload: ApplyItemDiscountPayload) => Promise<unknown>
      onRemoveDiscount: (itemId: string) => Promise<unknown>
      onRemoveItem?: (itemId: string) => Promise<unknown>
      /** Presentation-only density flag for the mobile cart sheet. */
      mobileSheet?: boolean
      /**
       * Optional teleport boundary marker forwarded to the installed row menu
       * and to the owned item dialogs. Absent by default, so the row and its
       * dialogs keep their native defaults and prior paint.
       */
      portalClass?: string
      /**
       * Handoff 27 §5.2: ACTIVE pets of the sale customer. Empty hides the line pet picker unless
       * the line already has a pet (archived-line-pet S1: it can still be cleared).
       */
      pets?: Pet[]
      /** read:Customer on a draft with a customer; without it no picker (archived-line-pet S2). */
      canReadPets?: boolean
      onSetPet?: (itemId: string, petId: string | null) => Promise<unknown>
      /** T4a: controlled open state of the in-place detail; absent = the row keeps its own. */
      expanded?: boolean
      /**
       * T4i/T4g (handoff 44 §6.1–6.2): who may remove the line promotion. The draft's `method` decides:
       * MANUAL always shows the ✕; AUTOMATIC (or an old draft without it) needs `delete:SalePromotion`.
       * Defaults to no automatic removal; SalesView passes the real gate.
       */
      promotionRemoval?: PromotionRemovalGate
      /**
       * Verify L3: sends a weight line's new quantity and resolves once saved. The Peso / Monto dialog
       * waits for it and shows a refusal inline. Without it the row emits `update-qty` (fire and forget).
       */
      onUpdateQuantity?: (itemId: string, body: LineQuantityBody) => Promise<unknown>
     }>(),
  {
    pets: () => [],
    canReadPets: false,
    imageUrl: null,
    isUpdating: false,
    isDraft: true,
    mobileSheet: false,
    onSubmitPriceOverride: async () => undefined,
    onApplyDiscount: async () => undefined,
    onRemoveDiscount: async () => undefined,
    onRemoveItem: async () => undefined,
    expanded: undefined,
    promotionRemoval: () => ({ ...NO_PROMOTION_REMOVAL }),
  },
)

const showPetPicker = computed(
  () =>
    props.isDraft &&
    props.canReadPets &&
    props.onSetPet !== undefined &&
    (props.pets.length > 0 || !!props.item.pet?.id),
)

function handleSelectPet(petId: string | null) {
  void props.onSetPet?.(props.item.id, petId)
}

// T4a (pos-sale-ux-redesign S2, board 01 · A «Lista compacta»): a 48 px line
// (quantity · name · «2 × $89.00» + small badges · line total). The whole line
// toggles an in-place detail with the quantity stepper, the pet, «Cambiar precio»
// (the existing PriceOverrideModal), the discount, «Ver detalles» and «Quitar».
// The legacy hooks stay on the root so the cart adapters keep their reach.
const cardClass =
  'sales-pos-cart-row sales-pos-cart-row-composition sales-pos-line transition-colors duration-150'

// ── Emits ─────────────────────────────────────────────────────────────────────

const emit = defineEmits<{
  /** Handoff 73 §9.1: a number for units / packages; a weight line sends its `quantityKg` / `amountCents` body. */
  'update-qty': [itemId: string, quantity: number | LineQuantityBody]
  'remove-promo': [promotionId: string]
  /** The line opened (true) or closed (false); ActiveSalePanel keeps one open at a time. */
  toggle: [itemId: string, open: boolean]
}>()

// ── Local state ───────────────────────────────────────────────────────────────

const localQty = ref(props.item.quantity)
const previousQty = ref(props.item.quantity)
const isPriceModalOpen = ref(false)
const isDiscountModalOpen = ref(false)
const isDetailModalOpen = ref(false)

// Open state: the parent controls it through `expanded`; alone, the row keeps its own.
const openLocal = ref(false)
const isOpen = computed(() => props.expanded ?? openLocal.value)
const detailId = `sale-line-detail-${useId()}`
const toggleRef = ref<HTMLButtonElement | null>(null)

function setOpen(next: boolean) {
  openLocal.value = next
  emit('toggle', props.item.id, next)
}

function handleToggle() {
  if (!props.isDraft) return
  setOpen(!isOpen.value)
}

function handleDetailKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.defaultPrevented || !isOpen.value) return
  event.stopPropagation()
  setOpen(false)
  void nextTick(() => toggleRef.value?.focus())
}

// zero-price-lines (handoff 67): a line without price says so and offers «Pedir autorización» (S3,
// only inside the POS that holds the approval) and «Cambiar precio»; an approved line or a gift says
// who approved (S3/S4). The context comes from SalesView; without it the draft alone decides.
const zeroPrice = inject(SALE_LINE_ZERO_PRICE_KEY, null)
// Live audit M5 (handoff 70 §8.1): the add-time stock warning stays on the line.
const stockNoticeOf = inject(SALE_LINE_STOCK_NOTICE_KEY, null)
const stockNotice = computed(() => (stockNoticeOf ? stockNoticeOf(props.saleId, props.item.id) : null))
const zeroState = computed(() =>
  zeroPrice ? zeroPrice.lineState(props.saleId, props.item) : zeroPriceLineState(props.item),
)
const isGift = computed(() => zeroState.value.kind === 'gift')
/** What the gift takes off the line: the applied discount, else the price before it times the pieces. */
const giftCents = computed(
  () => lineDiscount.value?.cents ?? (props.item.prePriceCentsBeforeDiscount ?? 0) * props.item.quantity,
)
/**
 * UX audit 3.2–3.4 (system «Línea de atribución»): one line, one verb («Autorizó»). A held approval
 * is checked at the charge (no PIN-verify endpoint), so it reads «Autorización pendiente de cobro»
 * in the warning tone; a gift carries its amount, so no second «Manual · Regalo» chip is needed.
 */
const zeroApprovalLabel = computed(() => {
  const state = zeroState.value
  if (state.kind === 'gift') {
    const amount = giftCents.value > 0 ? ` −${formatCentsMXN(giftCents.value)}` : ''
    return `Regalo${amount} · Autorizó: ${state.approverName}`
  }
  if (state.kind === 'unpriced-held') return `Autorización pendiente de cobro · Autorizó: ${state.approverName}`
  if (state.kind === 'unpriced-approved') return `Sin precio · Autorizó: ${state.approverName}`
  return null
})
const zeroApprovalTone = computed(() => (zeroState.value.kind === 'unpriced-held' ? 'warning' : 'neutral'))
// S4: «Regalar» needs update:Sale (SalesView decides) and a line with a price (a $0.00 line is S3).
const canGift = computed(
  () =>
    !!zeroPrice?.requestGift &&
    (zeroPrice.canGift?.() ?? false) &&
    zeroState.value.kind === 'priced' &&
    props.item.unitPriceCents > 0,
)
// Handoff 67 S4: a gift covers only its pieces (GIFT_QUANTITY_LOCKED); lowering is allowed.
const maxQty = computed(() => (isGift.value ? props.item.quantity : undefined))

function requestZeroApproval() {
  zeroPrice?.requestApproval(props.saleId, props.item)
}
function withdrawZeroApproval() {
  zeroPrice?.withdrawApproval(props.saleId, props.item.id)
}
function requestGift() {
  zeroPrice?.requestGift?.(props.saleId, props.item)
}
function removeGift() {
  zeroPrice?.removeGift?.(props.saleId, props.item.id)
}

const hasDiscount = computed(() => !!props.item.discountType)
const canAddDiscount = computed(() => props.item.unitPriceCents > 0)

function handleDiscountAction() {
  if (hasDiscount.value) {
    void props.onRemoveDiscount(props.item.id)
    return
  }
  if (canAddDiscount.value) isDiscountModalOpen.value = true
}

const showPriceOrigin = computed(
  () =>
    ['price_list', 'custom'].includes(props.item.priceSource ?? '') &&
    props.item.originalPriceCents != null &&
    props.item.originalPriceCents > props.item.unitPriceCents,
)
const showDiscountOrigin = computed(
  () =>
    props.item.discountType != null &&
    props.item.prePriceCentsBeforeDiscount != null &&
    props.item.prePriceCentsBeforeDiscount > props.item.unitPriceCents,
)

// T4c (S6/S12, board 04, handoff 43): the line's discount and why. `undefined`
// = a draft from before the field (the old chips stay); null = no discount.
const lineDiscount = computed(() => readLineDiscount(props.item))
const fallbackNote = computed(() => priceFallbackNote(props.item))
const LINE_DISCOUNT_ICON = { promotion: 'i-lucide-tag', reward: 'i-lucide-gift', manual: 'i-lucide-hand-coins' } as const

const canRemoveLinePromotion = computed(() =>
  canRemovePromotion(lineDiscount.value?.promotionId, lineDiscount.value?.method, props.promotionRemoval),
)
// A draft from before handoff 43 has no `method`: the automatic rule applies.
const canRemoveLegacyPromotion = computed(() =>
  canRemovePromotion(props.item.promotionId, undefined, props.promotionRemoval),
)

function handleRemoveLinePromotion() {
  const promotionId = lineDiscount.value?.promotionId
  if (promotionId) emit('remove-promo', promotionId)
}

const lineDisplay = computed(() => {
  const discount = lineDiscount.value
  if (discount) {
    const { netLine, grossLine } = lineTotalsWithDiscount(discount, props.item)
    return { grossPerUnit: props.item.unitPriceCents, grossLine, netLine, showStruckGross: netLine < grossLine }
  }
  const grossPerUnit = props.item.prePriceCentsBeforeDiscount ?? props.item.unitPriceCents
  // Handoff 73 §2: a weight line is per kg rounded half up, never price × grams.
  const grossLine = lineGrossCents(grossPerUnit, props.item)
  const netLine = props.item.subtotalCents ?? grossLine
  const showStruckGross = netLine < grossLine
  return { grossPerUnit, grossLine, netLine, showStruckGross }
})

// Handoff 73 §9.2 + audit B8: «0.400 kg × $100.00 / kg» on a weight line, «2 × $89.00» otherwise.
const unitTimesQty = computed(() => lineFormula(props.item))

// ── bulk-selling T2: a weight line changes by Peso or Monto in the same dialog as the add ──────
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
  emit('update-qty', props.item.id, body)
}
const rowLabel = computed(() => {
  const discount = lineDiscount.value ? `, ${lineDiscount.value.description}` : ''
  // Audit B1: the accessible name also says the pack and what was asked by amount.
  const pack = props.item.presentation ? `, ${props.item.presentation.name}` : ''
  const asked = requestedText.value ? `, ${requestedText.value}` : ''
  return `${props.item.productName}${pack}, ${unitTimesQty.value}${asked}${discount}, total ${formatCentsMXN(lineDisplay.value.netLine)}`
})

// Inline badge computed (phase 14b — draft surface renders badges inline instead of SaleItemBadges)

const inlinePriceSourceBadge = computed(() => {
  if (showPriceOrigin.value && props.item.priceSource === 'price_list') {
    return { label: 'PRECIO LISTA', tone: 'info' as const }
  }
  if (showPriceOrigin.value && props.item.priceSource === 'custom') {
    return { label: 'PRECIO MANUAL', tone: 'warning' as const }
  }
  return null
})

const inlineDiscountLabel = computed(() => {
  if (props.item.discountType === 'percentage') {
    return `DESCUENTO -${props.item.discountValue ?? 0}%`
  }
  if (props.item.discountAmountCents) {
    return `DESCUENTO -${formatCentsMXN(props.item.discountAmountCents)}`
  }
  if (props.item.discountType) return 'DESCUENTO'
  return null
})

const inlinePromotionTitle = computed(() => {
  if (props.item.promotionId == null) return null
  return props.item.discountTitle || 'Promoción'
})

const inlineRewardLabel = computed(() =>
  getRewardBadgeLabel(props.item.rewardKind, props.item.rewardDiscountPercent),
)

/** The old promotion / discount / reward chips, only for drafts without `appliedPromotion`. */
const showLegacyDiscountChips = computed(() => lineDiscount.value === undefined)

/** UX audit 3.4: a gift's discount is said in its attribution line, never as a second chip. */
const showLineDiscountBadge = computed(() => !!lineDiscount.value && !isGift.value)

const inlineHasAnyBadge = computed(
  () =>
    inlinePriceSourceBadge.value !== null ||
    showLineDiscountBadge.value ||
    (showLegacyDiscountChips.value &&
      (props.item.discountType != null || props.item.promotionId != null || inlineRewardLabel.value != null)),
)

function handleInlineRemovePromo() {
  if (props.item.promotionId == null) return
  emit('remove-promo', props.item.promotionId)
}

// Sync localQty when item.quantity changes from parent
watch(
  () => props.item.quantity,
  (newQty) => {
    localQty.value = newQty
    previousQty.value = newQty
  },
)

// T4h2 (handoff 44 §4.1): a quantity that did not land (rejected, or waiting for a manager's
// approval) must not stay on the stepper. When the cart stops updating, the server value wins.
// The stepper is disabled while updating, so no typing is lost.
watch(
  () => props.isUpdating,
  (updating, wasUpdating) => {
    if (updating || !wasUpdating) return
    localQty.value = props.item.quantity
    previousQty.value = props.item.quantity
  },
)

// ── Handlers ──────────────────────────────────────────────────────────────────

function handleQtyCommit() {
  const newQty = localQty.value

  if (newQty === previousQty.value) {
    return
  }

  // Whole units only: a cleared or unreadable field (Reka gives undefined) or
  // a fraction keeps the previous quantity.
  if (!Number.isInteger(newQty) || newQty < 1) {
    localQty.value = previousQty.value
    return
  }

  previousQty.value = newQty
  emit('update-qty', props.item.id, newQty)
}
</script>

<template>
  <div
    data-testid="sale-item-card"
    :class="[cardClass, { 'sales-pos-line-open': isOpen, 'sales-pos-line-sheet': mobileSheet, 'sales-pos-line-bulk': isWeight }]"
    role="listitem"
  >
    <!-- T4a — compact line: quantity · name + «unit × qty» and badges · line total.
         The toggle stretches over the whole line; the badge ✕ stays above it. -->
    <div data-testid="sale-item-head" class="sales-pos-line-main">
      <span data-testid="sale-item-qty-badge" class="sales-pos-line-qty" aria-hidden="true">{{ quantityText }}</span>

      <div class="sales-pos-line-body">
        <button
          v-if="isDraft"
          ref="toggleRef"
          type="button"
          data-testid="sale-item-toggle"
          class="sales-pos-line-toggle"
          :aria-expanded="isOpen ? 'true' : 'false'"
          :aria-controls="detailId"
          :aria-label="rowLabel"
          @click="handleToggle"
          @keydown="handleDetailKeydown"
        >
          <span data-testid="sale-item-name" class="sales-pos-line-name sales-pos-cart-row-name">{{ item.productName }}</span>
        </button>
        <p v-else data-testid="sale-item-name" class="sales-pos-line-name sales-pos-cart-row-name">
          {{ item.productName }}
        </p>

        <div class="sales-pos-line-meta">
          <span data-testid="sale-item-unit" class="sales-pos-line-unit sales-pos-cart-row-unit">
            <s
              v-if="showPriceOrigin"
              data-testid="sale-item-unit-strike-original"
              class="line-through"
            >{{ formatCentsMXN(item.originalPriceCents ?? 0) }}</s>
            <s
              v-if="showDiscountOrigin"
              data-testid="sale-item-unit-strike-pre-discount"
              class="line-through"
            >{{ formatCentsMXN(item.prePriceCentsBeforeDiscount ?? 0) }}</s>
            <span class="sales-pos-cart-row-unit-current">{{ unitTimesQty }}</span>
          </span>
          <span v-if="item.variantName" data-testid="sale-item-detail" class="sales-pos-line-variant sales-pos-cart-row-detail">
            {{ item.variantName }}
          </span>
          <!-- Handoff 73 §9.2: the presentation of a package line and the amount of a line sold by amount. -->
          <span v-if="item.presentation" data-testid="sale-item-presentation" class="sales-pos-line-variant sales-pos-cart-row-detail">
            {{ item.presentation.name }}
          </span>
          <span v-if="requestedText" data-testid="sale-item-requested-amount" class="sales-pos-line-variant sales-pos-cart-row-detail">
            {{ requestedText }}
          </span>
          <SaleLinePetLabel v-if="item.pet" :pet="item.pet" class="sales-pos-line-pet" />

          <!-- Draft inline badges: price source, then the line discount (T4c) or, on drafts from
               before handoff 43, the phase 14b chips. -->
          <span
            v-if="isDraft && inlineHasAnyBadge"
            data-testid="sale-item-badge-group"
            class="flex flex-wrap items-center gap-1 sales-pos-line-badges sales-pos-cart-row-badges"
          >
            <StatusBadge
              v-if="inlinePriceSourceBadge"
              :tone="inlinePriceSourceBadge.tone"
              :label="inlinePriceSourceBadge.label"
              :aria-label="inlinePriceSourceBadge.label"
            />
            <!-- T4c: «Premios de temporada −$20.00», «Manual · Cortesía −$3.00», 🎁 «3 × 2 en latas −$46.00». -->
            <span
              v-if="lineDiscount && showLineDiscountBadge"
              data-testid="sale-item-discount-badge"
              :data-kind="lineDiscount.kind"
              class="sales-pos-line-discount"
              :class="`sales-pos-line-discount-${lineDiscount.kind}`"
              :title="lineDiscount.description"
            >
              <UIcon :name="LINE_DISCOUNT_ICON[lineDiscount.kind]" class="sales-pos-line-discount-icon" aria-hidden="true" />
              <span v-if="lineDiscount.kind === 'reward'" class="sr-only">Recompensa:</span>
              <span v-else-if="lineDiscount.kind === 'promotion'" class="sr-only">Promoción:</span>
              <span v-if="lineDiscount.kind === 'manual'" class="sales-pos-line-discount-kind">Manual ·</span>
              <span class="sales-pos-line-discount-title">{{ lineDiscount.title }}</span>
              <span class="tabular-nums">−{{ formatCentsMXN(lineDiscount.cents) }}</span>
            </span>
            <UButton
              v-if="lineDiscount && showLineDiscountBadge && lineDiscount.kind !== 'manual' && lineDiscount.promotionId && canRemoveLinePromotion"
              size="xs"
              color="neutral"
              variant="ghost"
              icon="i-lucide-x"
              :aria-label="`Quitar promoción ${lineDiscount.title}`"
              data-testid="sale-item-remove-promo"
              class="sales-pos-line-above sales-pos-line-discount-remove"
              @click.stop="handleRemoveLinePromotion"
            />
            <span
              v-if="showLegacyDiscountChips && item.promotionId"
              data-testid="sale-item-promo-badge"
              class="inline-flex items-center gap-0.5"
            >
              <UTooltip
                v-if="inlinePromotionTitle"
                :text="inlinePromotionTitle"
                :ui="portalClass ? { content: portalClass } : undefined"
              >
                <StatusBadge tone="info" :label="inlinePromotionTitle" :aria-label="inlinePromotionTitle" />
              </UTooltip>
              <StatusBadge v-else tone="info" label="Promoción" aria-label="Promoción" />
              <UButton
                v-if="canRemoveLegacyPromotion"
                size="xs"
                color="neutral"
                variant="ghost"
                icon="i-lucide-x"
                aria-label="Quitar promoción"
                data-testid="sale-item-remove-promo"
                class="sales-pos-line-above"
                @click.stop="handleInlineRemovePromo"
              />
            </span>
            <UTooltip
              v-if="showLegacyDiscountChips && item.discountType && item.discountTitle"
              :text="item.discountTitle"
              :ui="portalClass ? { content: portalClass } : undefined"
            >
              <StatusBadge tone="success" :label="inlineDiscountLabel ?? ''" :aria-label="inlineDiscountLabel ?? ''" />
            </UTooltip>
            <StatusBadge
              v-else-if="showLegacyDiscountChips && item.discountType"
              tone="success"
              :label="inlineDiscountLabel ?? ''"
              :aria-label="inlineDiscountLabel ?? ''"
            />
            <StatusBadge
              v-if="showLegacyDiscountChips && inlineRewardLabel != null"
              tone="success"
              :label="inlineRewardLabel"
              :aria-label="inlineRewardLabel"
              data-testid="sale-item-reward-badge"
            />
          </span>
        </div>

        <!-- T4c (handoff 43 §4): the list had no price; the line uses the default one. -->
        <span v-if="fallbackNote" data-testid="sale-item-price-fallback" class="sales-pos-line-note">
          <UIcon name="i-lucide-info" class="sales-pos-line-note-icon" aria-hidden="true" />{{ fallbackNote }}
        </span>

        <!-- Live audit M5: what the add-time stock warning said, kept on the line. -->
        <span
          v-if="stockNotice"
          data-testid="sale-item-stock-notice"
          role="status"
          class="sales-pos-line-note font-semibold text-(--hf-warning)"
        >
          <UIcon name="i-lucide-package-x" class="sales-pos-line-note-icon" aria-hidden="true" />{{ stockNotice }}
        </span>

        <!-- zero-price-lines S3/S6: a line without price and its two ways out. -->
        <div
          v-if="isDraft && zeroState.kind === 'unpriced'"
          data-testid="sale-item-unpriced"
          data-tone="warning"
          role="status"
          class="sales-pos-line-note sales-pos-line-above flex-wrap items-center text-(--hf-warning)"
        >
          <UIcon name="i-lucide-triangle-alert" class="sales-pos-line-note-icon" aria-hidden="true" />
          <span class="min-w-0 flex-1 font-medium">Sin precio en catálogo</span>
          <!-- Recheck N8: a held approval does not survive a reload (the PIN is never stored). -->
          <span
            v-if="zeroPrice?.approvalLost?.(saleId, item.id)"
            class="basis-full"
            role="status"
            data-testid="sale-item-approval-lost"
          >La autorización se perdió al recargar: pídela de nuevo.</span>
          <!-- UX audit 3.5 (system «Acciones de renglón»): one row, 44px on touch. -->
          <span class="hf-line-actions basis-full">
          <UButton
            v-if="zeroPrice"
            data-testid="sale-item-request-approval"
            size="xs"
            color="neutral"
            variant="outline"
            icon="i-lucide-shield-check"
            label="Pedir autorización"
            :disabled="isUpdating"
            :aria-label="`Pedir autorización para vender ${item.productName} en $0.00`"
            @click="requestZeroApproval"
          />
          <UButton
            data-testid="sale-item-unpriced-change-price"
            size="xs"
            color="neutral"
            variant="outline"
            icon="i-lucide-badge-dollar-sign"
            label="Cambiar precio"
            :disabled="isUpdating"
            :aria-label="`Cambiar precio de ${item.productName}`"
            @click="isPriceModalOpen = true"
          />
          </span>
        </div>
        <!-- S3/S4: who approved the $0.00 line; a held approval or a gift can be undone here. -->
        <div
          v-else-if="isDraft && zeroApprovalLabel"
          data-testid="sale-item-zero-approval"
          :data-kind="zeroState.kind"
          :data-tone="zeroApprovalTone"
          :role="zeroApprovalTone === 'warning' ? 'status' : undefined"
          class="sales-pos-line-note sales-pos-line-above flex-wrap"
        >
          <UIcon
            :name="isGift ? 'i-lucide-gift' : zeroApprovalTone === 'warning' ? 'i-lucide-shield-alert' : 'i-lucide-shield-check'"
            class="sales-pos-line-note-icon"
            aria-hidden="true"
          />
          <!-- Recheck R1: the text shrinks beside the icon; only the actions take a row of their own. -->
          <span class="min-w-0 flex-1" data-testid="sale-item-zero-approval-text">{{ zeroApprovalLabel }}</span>
          <span
            v-if="zeroState.kind === 'unpriced-held' || (isGift && zeroPrice?.removeGift)"
            class="hf-line-actions basis-full"
          >
          <UButton
            v-if="zeroState.kind === 'unpriced-held'"
            data-testid="sale-item-withdraw-approval"
            size="xs"
            color="neutral"
            variant="outline"
            label="Quitar autorización"
            :disabled="isUpdating"
            :aria-label="`Quitar la autorización de ${item.productName}`"
            @click="withdrawZeroApproval"
          />
          <UButton
            v-if="isGift && zeroPrice?.removeGift"
            data-testid="sale-item-remove-gift"
            size="xs"
            color="neutral"
            variant="outline"
            label="Quitar regalo"
            :disabled="isUpdating"
            :aria-label="`Quitar el regalo de ${item.productName}`"
            @click="removeGift"
          />
          </span>
        </div>
      </div>

      <span class="sales-pos-line-total">
        <s
          v-if="lineDisplay.showStruckGross"
          data-testid="sale-item-line-gross-strike"
          class="line-through tabular-nums"
        >{{ formatCentsMXN(lineDisplay.grossLine) }}</s>
        <strong
          data-testid="sale-item-line-net"
          class="sales-pos-cart-row-line tabular-nums"
        >{{ formatCentsMXN(lineDisplay.netLine) }}</strong>
      </span>
    </div>

    <!-- In-place detail (one open line at a time; Esc closes it). -->
    <div
      v-if="isDraft"
      v-show="isOpen"
      :id="detailId"
      data-testid="sale-item-expanded"
      class="sales-pos-line-detail"
      role="group"
      :aria-label="`Detalle de ${item.productName}`"
      @keydown="handleDetailKeydown"
    >
      <div v-if="isWeight" data-testid="sale-item-qty-row" class="sales-pos-line-field sales-pos-cart-row-qty">
        <span class="sales-pos-line-label">Cantidad</span>
        <span class="hf-figure" data-testid="sale-item-bulk-qty">{{ quantityText }}</span>
        <UButton
          data-testid="sale-item-bulk-change"
          color="neutral"
          variant="outline"
          size="sm"
          class="min-h-11"
          icon="i-lucide-scale"
          label="Cambiar cantidad"
          :disabled="isUpdating"
          :aria-label="`Cambiar la cantidad de ${item.productName}`"
          @click="bulkEditOpen = true"
        />
      </div>
      <div v-else data-testid="sale-item-qty-row" class="sales-pos-line-field sales-pos-cart-row-qty">
        <span class="sales-pos-line-label">Cantidad</span>
        <UInputNumber
          v-model="localQty"
          size="md"
          :min="1"
          :max="maxQty"
          :format-options="{ maximumFractionDigits: 0, useGrouping: false }"
          :disabled="isUpdating"
          :aria-label="`Cantidad de ${item.productName}`"
          :increment="{ 'aria-label': 'Agregar uno', class: 'size-11 justify-center' }"
          :decrement="{ 'aria-label': 'Quitar uno', class: 'size-11 justify-center' }"
          :ui="{ base: 'px-12', increment: 'pe-0', decrement: 'ps-0' }"
          class="sales-pos-line-stepper"
          @blur="handleQtyCommit"
          @change="handleQtyCommit"
        />
      </div>

      <!-- Handoff 27 §5–§6: the line pet picker. -->
      <div v-if="showPetPicker" data-testid="sale-item-pet-row" class="sales-pos-line-field">
        <span class="sales-pos-line-label">Mascota</span>
        <SaleLinePetPicker
          :pets="pets"
          :pet-id="item.pet?.id ?? null"
          :current-pet="item.pet"
          :disabled="isUpdating"
          :portal-class="portalClass"
          @select="handleSelectPet"
        />
      </div>

      <div class="sales-pos-line-actions hf-line-actions">
        <!-- UX audit 3.4: a gift is undone with «Quitar regalo», not repriced. -->
        <UButton
          v-if="!isGift"
          data-testid="sale-item-change-price"
          color="neutral"
          variant="outline"
          size="sm"
          icon="i-lucide-badge-dollar-sign"
          label="Cambiar precio"
          @click="isPriceModalOpen = true"
        />
        <UButton
          v-if="canGift"
          data-testid="sale-item-gift"
          color="neutral"
          variant="outline"
          size="sm"
          icon="i-lucide-gift"
          label="Regalar"
          :disabled="isUpdating"
          @click="requestGift"
        />
        <UButton
          v-if="!isGift && (hasDiscount || canAddDiscount)"
          data-testid="sale-item-discount"
          color="neutral"
          variant="outline"
          size="sm"
          :icon="hasDiscount ? 'i-lucide-percent-circle' : 'i-lucide-percent'"
          :label="hasDiscount ? 'Quitar descuento' : 'Descuento'"
          @click="handleDiscountAction"
        />
        <UButton
          data-testid="sale-item-details"
          color="neutral"
          variant="outline"
          size="sm"
          icon="i-lucide-info"
          label="Ver detalles"
          @click="isDetailModalOpen = true"
        />
        <UButton
          data-testid="sale-item-remove"
          color="error"
          variant="outline"
          size="sm"
          icon="i-lucide-trash-2"
          label="Quitar"
          :aria-label="`Quitar ${item.productName}`"
          class="sales-pos-line-remove"
          @click="void props.onRemoveItem?.(props.item.id)"
        />
      </div>
    </div>

    <!-- Non-draft (confirmed sale) — render SaleItemBadges as before -->
    <div v-if="!isDraft" class="flex items-center gap-3 mt-1">
      <div class="flex-1 min-w-0">
        <SaleItemBadges
          :portal-class="portalClass"
          :price-source="item.priceSource"
          :original-price-cents="item.originalPriceCents"
          :unit-price-cents="item.unitPriceCents"
          :discount-type="item.discountType"
          :discount-value="item.discountValue"
          :discount-amount-cents="item.discountAmountCents"
          :discount-title="item.discountTitle"
          :promotion-id="item.promotionId"
          :reward-kind="item.rewardKind"
          :reward-discount-percent="item.rewardDiscountPercent"
          :removable="false"
        />
      </div>
    </div>

    <PriceOverrideModal
      v-if="isPriceModalOpen"
      v-model:open="isPriceModalOpen"
      :sale-id="saleId"
      :item-id="item.id"
      :portal-class="portalClass"
      :on-submit="onSubmitPriceOverride"
      :product-name="item.productName"
      :quantity="isWeight ? undefined : item.quantity"
      :unit-label="isWeight ? item.displayUnit : null"
      :quantity-text="isWeight ? quantityText : null"
      :current-unit-price-cents="item.unitPriceCents"
    />

    <BulkQuantityDialog
      v-if="bulkEditOpen"
      v-model:open="bulkEditOpen"
      mode="edit"
      :target="bulkEditTarget"
      :initial-kg="item.requestedAmountCents == null ? (item.quantityDisplay ?? null) : null"
      :initial-amount-cents="item.requestedAmountCents ?? null"
      :portal-class="portalClass"
      :on-submit="submitBulkEdit"
    />

    <ItemDiscountModal
      v-if="isDiscountModalOpen"
      v-model:open="isDiscountModalOpen"
      :item="item"
      :portal-class="portalClass"
      :on-apply-discount="onApplyDiscount"
    />

    <ProductDetailModal
      v-if="isDetailModalOpen"
      v-model:open="isDetailModalOpen"
      :product-id="item.productId"
      :variant-id="item.variantId"
      :portal-class="portalClass"
    />
  </div>
</template>
