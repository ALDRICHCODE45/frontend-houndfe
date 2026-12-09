<script setup lang="ts">
import { computed, ref } from 'vue'
import PromotionTargetSelectionModal from './PromotionTargetSelection/PromotionTargetSelectionModal.vue'
import type {
  PromotionTargetItemFormEntry,
  PromotionTargetType,
} from '../interfaces/promotion.types'
import { TARGET_TYPE_OPTIONS } from '../composables/usePromotionForm'
import { chipLabel } from '../utils/promotionChipLabel'
import {
  bareBulkEntries,
  packRequiredMessage,
  targetKey,
  withoutReplacedBareEntries,
  type PromotionPackMode,
} from '../utils/promotionPackTargets'
import {
  PROMOTION_TARGET_TYPE,
  TARGET_SIDE,
} from '../constants/promotion.constants'

// ── Props & emits (INV-4 — FROZEN external contract) ─────────────────────────

const props = withDefaults(
  defineProps<{
    targetType: PromotionTargetType
    selectedItems: PromotionTargetItemFormEntry[]
    side?: 'DEFAULT' | 'BUY' | 'GET'
    label?: string
    // REQ-1 MODIFIED (advanced-promotion-type WU-A): VARIANTS is now allowed
    // for PRODUCT_DISCOUNT, BUY_X_GET_Y AND ADVANCED (on both BUY and GET sides).
    // The parent opts in explicitly via this prop; the default keeps VARIANTS
    // hidden so other instances stay scoped to their promotion-type semantics.
    allowVariants?: boolean
    /**
     * Handoff 73 §9.5.1: «Lleva X paga Y» needs a pack of a bulk product (`required`), ADVANCED
     * may take one (`optional`, the bare product counts all its packs), discounts never (`none`).
     */
    packMode?: PromotionPackMode
  }>(),
  {
    side: TARGET_SIDE.DEFAULT,
    label: undefined,
    allowVariants: false,
    packMode: 'none',
  },
)

const emit = defineEmits<{
  'update:targetType': [type: PromotionTargetType]
  'update:selectedItems': [items: PromotionTargetItemFormEntry[]]
}>()

// ── Target type card metadata (Slice 1.5 visual polish) ─────────────────────
// Icon map is LOCAL to the section so we don't mutate the shared
// TARGET_TYPE_OPTIONS shape (a unit test asserts it stays {label,value}[]).
// Icons chosen to match the project's existing i-lucide-* conventions and
// verified against icon usage elsewhere in the codebase (see the visual-
// polish commit message for the source mappings).
const TARGET_TYPE_CARDS: Record<PromotionTargetType, { icon: string; noun: string }> = {
  CATEGORIES: { icon: 'i-lucide-layout-grid', noun: 'categorías' },
  BRANDS: { icon: 'i-lucide-tag', noun: 'marcas' },
  PRODUCTS: { icon: 'i-lucide-package', noun: 'productos' },
  VARIANTS: { icon: 'i-lucide-git-branch', noun: 'variantes' },
}

// ── Modal state ───────────────────────────────────────────────────────────────
// All four target types route through the same transactional modal (Slice 2
// retires the legacy ProductVariantSelector; VariantsPanel handles VARIANTS
// inside the modal).

const modalOpen = ref(false)

const targetTypeOptions = computed(() =>
  props.allowVariants
    ? TARGET_TYPE_OPTIONS
    : TARGET_TYPE_OPTIONS.filter((o) => o.value !== PROMOTION_TARGET_TYPE.VARIANTS),
)

// Dynamic "Agregar <tipo>" label (Slice 1.5 visual polish — full-width,
// prominent, type-aware). Reuses the same noun map as the empty-state so
// the wording stays consistent across the section.
const addButtonLabel = computed(() => {
  const noun = TARGET_TYPE_CARDS[props.targetType]?.noun ?? 'elementos'
  return `Agregar ${noun}`
})

// ── Handlers ─────────────────────────────────────────────────────────────────

function onTargetTypeChange(type: PromotionTargetType) {
  emit('update:targetType', type)
  emit('update:selectedItems', [])
}

function openModal() {
  modalOpen.value = true
}

function onModalConfirm(items: PromotionTargetItemFormEntry[]) {
  // Merge: existing chips + confirmed new items. The modal already dedupes
  // its staged set against itself; we additionally dedupe against the
  // existing selectedItems so a confirmed chip that was already in the form
  // doesn't produce a duplicate.
  // A pack shares its product's `targetId`, so entries are told apart by `targetKey`.
  //
  // Packs (handoff 73 §9.5.1, verify F2): the modal is seeded with every chosen entry and its pack
  // group shows ALL the packs of a chosen bulk product, so what it confirms for that product IS the
  // product's selection: an unticked pack goes away and a swap replaces. Products the modal
  // confirmed nothing for keep their entries. Plain products keep the REQ-2 merge (existing chips
  // + confirmed new ones; a chip leaves through its ✕), as the section contract and its tests say.
  const packProducts = new Set(
    items.filter((entry) => entry.presentationId || entry.soldInBulk).map((entry) => entry.targetId),
  )
  const kept = props.selectedItems.filter(
    (entry) => !((entry.presentationId || entry.soldInBulk) && packProducts.has(entry.targetId)),
  )
  const keptKeys = new Set(kept.map(targetKey))
  const merged = [...kept, ...items.filter((entry) => !keptKeys.has(targetKey(entry)))]
  emit('update:selectedItems', withoutReplacedBareEntries(merged))
}

function removeItem(key: string) {
  emit(
    'update:selectedItems',
    props.selectedItems.filter((i) => targetKey(i) !== key),
  )
}

// ── Packs (handoff 73 §9.5.1) ────────────────────────────────────────────────

const showsPacks = computed(() => props.packMode !== 'none' && props.targetType === PROMOTION_TARGET_TYPE.PRODUCTS)

/** Bulk products still without a pack. */
const bareBulk = computed(() => (showsPacks.value ? bareBulkEntries(props.selectedItems) : []))

// ── Empty state text ─────────────────────────────────────────────────────────

defineExpose({ openModal, removeItem, onTargetTypeChange, onModalConfirm })
</script>

<template>
  <div class="flex flex-col gap-4">
    <!-- Optional label -->
    <p v-if="label" class="text-sm font-medium text-toned">
      {{ label }}
    </p>

    <!-- Target type selector — compact segmented control (single-select).
         Replaces the previous four heavy icon-cards: the same four options now
         read as ONE control (single wrapping border + shared background)
         instead of four competing cards. This roughly halves the vertical
         footprint and de-clutters the ADVANCED layout, where this section
         renders TWICE at half width (BUY / GET columns). Semantics upgraded to
         a proper radiogroup with `aria-checked` + `focus-visible` ring — the
         old plain buttons carried no ARIA. The `data-testid`
         (`target-card-<value>`) and the emit contract are preserved, so
         behavior and the existing test suite are unchanged. -->
    <div
      role="radiogroup"
      aria-label="Tipo de objetivo de la promoción"
      class="grid w-full grid-cols-2 gap-1 rounded-lg border border-default bg-elevated/20 p-1 sm:grid-cols-4"
    >
      <button
        v-for="opt in targetTypeOptions"
        :key="opt.value"
        type="button"
        role="radio"
        :aria-checked="targetType === opt.value"
        :data-testid="`target-card-${opt.value}`"
        class="promotions-segment flex min-w-0 flex-1 cursor-pointer flex-col items-center gap-1 rounded-md px-1.5 py-2 text-center transition-colors duration-200"
        :class="
          targetType === opt.value
            ? 'text-highlighted'
            : 'text-toned hover:bg-elevated/60 hover:text-highlighted'
        "
        @click="onTargetTypeChange(opt.value)"
      >
        <UIcon :name="TARGET_TYPE_CARDS[opt.value]!.icon" class="h-4 w-4 shrink-0" />
        <span class="w-full text-xs font-medium">{{ opt.label }}</span>
      </button>
    </div>

    <!-- All four target types: prominent, full-width "Agregar <tipo>" button
         → modal. The modal routes internally to FlatChecklistPanel for the
         three flat types and to VariantsPanel for VARIANTS (Slice 2). -->
    <div class="flex">
      <UButton
        color="neutral"
        variant="outline"
        size="lg"
        icon="i-lucide-plus"
        block
        data-testid="open-target-modal"
        @click="openModal"
      >
        {{ addButtonLabel }}
      </UButton>
    </div>

    <!-- Selected items chips (all four types) -->
    <div
      v-if="selectedItems.length > 0"
      data-testid="selected-items"
      class="flex flex-wrap gap-2"
    >
      <span
        v-for="item in selectedItems"
        :key="targetKey(item)"
        class="promotions-chip"
      >
        {{ chipLabel(item, targetType) }}
        <button
          type="button"
          data-testid="remove-chip"
          :aria-label="`Quitar ${chipLabel(item, targetType)}`"
          class="cursor-pointer ml-1 rounded-full hover:bg-elevated transition-colors"
          @click="removeItem(targetKey(item))"
        >
          <UIcon name="i-lucide-x" class="h-3 w-3" />
        </button>
      </span>
    </div>

    <!-- Handoff 73 §9.5.1: a bulk product without a pack. «Lleva X paga Y» needs one (the save
         is refused until then); ADVANCED counts all its packs. -->
    <template v-if="bareBulk.length > 0">
      <p
        v-if="packMode === 'required'"
        data-testid="pack-required-hint"
        role="status"
        class="m-0 flex items-start gap-1.5 text-[13px] font-medium text-(--hf-warning)"
      >
        <UIcon name="i-lucide-package" class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>
          <template v-for="(item, index) in bareBulk" :key="item.targetId">
            {{ packRequiredMessage(item.name || item.targetId) }}<template v-if="index < bareBulk.length - 1"> </template>
          </template>
          Ábrelo en «{{ addButtonLabel }}».
        </span>
      </p>
      <p
        v-else
        data-testid="pack-all-note"
        class="m-0 flex items-start gap-1.5 text-[13px] text-muted"
      >
        <UIcon name="i-lucide-package" class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>
          Sin paquete elegido cuentan todos sus paquetes como piezas; lo vendido por peso o por monto no cuenta.
        </span>
      </p>
    </template>

    <!-- Transactional selection modal — handles ALL four target types via
         FlatChecklistPanel (CATEGORIES|BRANDS|PRODUCTS) + VariantsPanel
         (VARIANTS). Cancel/Esc/backdrop never emits `confirm`. -->
    <PromotionTargetSelectionModal
      :open="modalOpen"
      :type="targetType"
      :selected-items="selectedItems"
      :allow-variants="allowVariants"
      :pack-mode="packMode"
      @update:open="(v: boolean) => (modalOpen = v)"
      @confirm="onModalConfirm"
    />
  </div>
</template>