<script setup lang="ts">
import { hasSalesEntryToken } from '../utils/salesEntryPortal'
/**
 * PriceListSelector — pos-price-list-tiers
 *
 * Compact UInputMenu placed in the ActiveSalePanel actions bar that lets the
 * cashier pick a global price list for the active draft. The selector is a
 * pure presentational component: data + mutations live in `useSalesDrafts`
 * (`setPriceList`), this component only owns the dropdown + confirm-gate UX.
 *
 * Contract:
 *   Props ↓
 *     activeDraft: Sale | null   (drives current value + items count)
 *     isMutating:  boolean       (disables the dropdown while a mutation is in flight)
 *   Events ↑
 *     change-price-list:  [globalPriceListId: string | null]
 *         — fire when the sale has no items; the parent applies immediately.
 *     request-confirm:    [globalPriceListId: string | null]
 *         — fire when the sale has items; the parent shows a ConfirmModal.
 *
 * PUBLICO is the system-wide default price list. It is ALWAYS active —
 * there is no "no list" state. When the backend sees `globalPriceListId: null`,
 * it resolves to PUBLICO automatically. This component uses a sentinel value
 * for the PUBLICO menu option so UInputMenu can bind to it, then emits `null`
 * upstream (the backend contract is `null`, not a hardcoded UUID).
 *
 * Empty-sale contract (spec §"Price List Change on Empty Sale"):
 *   When `activeDraft.items.length === 0`, selecting a new list applies
 *   immediately — no confirmation dialog. We emit `change-price-list` directly.
 *
 * Non-empty-sale contract (spec §"Price List Change on Sale With Items"):
 *   When `activeDraft.items.length > 0`, we emit `request-confirm` so the
 *   parent can show its ConfirmModal. The actual `change-price-list` emit
 *   only fires after the parent confirms.
 *
 * Active-list display:
 *   The "Lista: <name>" badge with `i-lucide-tags` icon is ALWAYS visible
 *   because PUBLICO is always active. When `globalPriceListId` is null we
 *   render "Lista: PUBLICO" as the default.
 */
import { computed, onMounted, onUpdated, useTemplateRef } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { productApi } from '@/features/POS/products/api/product.api'
import { productQueryKeys } from '@/core/shared/constants/query-keys'
import type { GlobalPriceList } from '@/features/POS/products/interfaces/product.types'

interface PriceListDraft {
  globalPriceListId?: string | null
  items: readonly unknown[]
}

// Sentinel for the PUBLICO menu entry. UInputMenu needs a non-null value to
// bind the selected state, but the backend contract uses `null` for "default
// list". We map this sentinel → `null` in mapValueToEmit before emitting.
const PUBLICO_SENTINEL = '__publico__'
const PUBLICO_LABEL = 'PUBLICO'

const props = defineProps<{
  activeDraft: PriceListDraft | null
  isMutating: boolean
  /**
   * Optional teleport boundary marker forwarded to the installed menu content
   * root. Absent by default, which preserves every existing consumer's
   * original presentation and behavior.
   */
  portalClass?: string
  /**
   * T4a (POS cart header, one row): no visible «Lista:» caption, a narrower
   * field and an accessible name that carries the active list. Absent keeps the
   * previous presentation for every other caller (quotations).
   */
  compact?: boolean
}>()

const emit = defineEmits<{
  'change-price-list': [globalPriceListId: string | null]
  'request-confirm': [globalPriceListId: string | null]
}>()

// 5min staleTime avoids re-fetching on every tab switch.
const priceListsQuery = useQuery({
  queryKey: productQueryKeys.globalPriceLists(),
  queryFn: () => productApi.getGlobalPriceLists(),
  staleTime: 5 * 60 * 1000,
})

const priceLists = computed<GlobalPriceList[]>(
  () => priceListsQuery.data.value ?? [],
)

// Menu items: PUBLICO (default) first, then the custom lists.
// Filter out the real PUBLICO from the API response (isDefault === true)
// because we already have a sentinel entry for it — avoids a duplicate.
const menuItems = computed(() => [
  { label: PUBLICO_LABEL, value: PUBLICO_SENTINEL },
  ...priceLists.value
    .filter((list) => !list.isDefault)
    .map((list) => ({ label: list.name, value: list.id })),
])

// UInputMenu model binding. When globalPriceListId is null the draft is
// using PUBLICO (the system default), so we bind to the PUBLICO sentinel.
// T5 live check: after a reload the draft arrives before the lists, and UInputMenu then prints the raw id
// and keeps it. Bind only an id the menu knows (nothing while the lists load) and remount the field when
// they arrive, so it always reads the list name.
const modelValue = computed<string | null>(() => {
  const value = props.activeDraft?.globalPriceListId ?? PUBLICO_SENTINEL
  return menuItems.value.some((item) => item.value === value) ? value : null
})
const menuKey = computed(() => (priceListsQuery.data.value ? 'lists-ready' : 'lists-loading'))

const activeListLabel = computed(
  () => menuItems.value.find((item) => item.value === modelValue.value)?.label ?? PUBLICO_LABEL,
)

// T3: optional, inert unless the caller supplies the marker. The owned checkout
// marker is appended only for the sales opt-in, so the shared quotation caller
// keeps its listbox `ui` value byte-identical.
const menuUi = computed(() => {
  if (!props.portalClass) return undefined
  const content = hasSalesEntryToken(props.portalClass)
    ? `${props.portalClass} sales-pos-checkout`
    : props.portalClass
  return { content }
})

function mapValueToEmit(raw: unknown): string | null {
  // PUBLICO sentinel → null (backend default-list contract)
  if (raw === PUBLICO_SENTINEL) return null
  if (raw === null || raw === undefined) return null
  return String(raw)
}

function handleUpdate(raw: unknown) {
  const id = mapValueToEmit(raw)
  // Empty sale → apply immediately. Sale with items → ask parent to confirm.
  const itemCount = props.activeDraft?.items.length ?? 0
  if (itemCount === 0) {
    emit('change-price-list', id)
  } else {
    emit('request-confirm', id)
  }
}

// Integration smoke L7: UInputMenu's chevron is reka's ComboboxTrigger, hard-coded to aria-label «Show popup» with no
// prop or slot to rename it. Its vnode never patches that static attribute again, so naming the element after each
// render keeps the Spanish name.
const TRIGGER_LABEL = 'Abrir lista de precios'
const root = useTemplateRef<HTMLElement>('root')
function nameTrigger() {
  root.value?.querySelectorAll<HTMLElement>('button[aria-haspopup="listbox"]').forEach((trigger) => {
    if (trigger.getAttribute('aria-label') !== TRIGGER_LABEL) trigger.setAttribute('aria-label', TRIGGER_LABEL)
  })
}
onMounted(nameTrigger)
onUpdated(nameTrigger)

// Exposed for tests so the selection-flow contract can be driven without
// depending on the (unstubbable) UInputMenu popover mechanics. Not part of
// the public component surface — production callers go through the
// `change-price-list` / `request-confirm` events instead.
defineExpose({ handleUpdate })
</script>

<template>
  <div
    ref="root"
    class="flex items-center gap-2"
    :class="{ 'sales-pos-price-list-compact': compact }"
    data-testid="price-list-selector"
  >
    <!--
      Active-list badge: the label shows only "Lista:" — the active list
      NAME is rendered inside the dropdown itself (PUBLICO or custom list),
      so repeating it here would be redundant and add unnecessary width to
      the cart header.
    -->
    <div
      data-testid="price-list-active-label"
      class="flex items-center gap-1 text-xs text-muted shrink-0 whitespace-nowrap"
      :class="{ 'sr-only': compact }"
    >
      <UIcon name="i-lucide-tags" class="size-3.5" />
      <span>Lista:</span>
    </div>

    <!--
      Query-failure state: when the price-lists endpoint is unreachable
      the dropdown stays disabled so the cashier can't pick a list from
      stale/missing data. PUBLICO remains always reachable via the sentinel.
    -->
    <UInputMenu
      :key="menuKey"
      :model-value="modelValue"
      :items="menuItems"
      :placeholder="'Cambiar lista'"
      :disabled="isMutating || priceListsQuery.isFetching.value || priceListsQuery.isError.value"
      :loading="priceListsQuery.isFetching.value"
      value-key="value"
      :class="compact ? 'w-[7.25rem]' : 'w-[150px]'"
      :aria-label="compact ? `Lista de precios: ${activeListLabel}` : undefined"
      :title="compact ? 'Lista de precios' : undefined"
      :ui="menuUi"
      data-testid="price-list-menu"
      @update:model-value="handleUpdate"
    />
    <span
      v-if="priceListsQuery.isError.value && !priceListsQuery.isFetching.value"
      class="text-[11px] text-error"
    >
      Error al cargar listas
    </span>
  </div>
</template>