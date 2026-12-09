<script setup lang="ts">
import type { LineQuantityBody } from '../utils/bulkLine.utils'
import { ref, computed, useId } from 'vue'
import SaleItemRow from './SaleItemRow.vue'
import SaleTotalsFooter from './SaleTotalsFooter.vue'
import PromocionesDisponiblesAccordion from './PromocionesDisponiblesAccordion.vue'
import GlobalDiscountModal from './GlobalDiscountModal.vue'
import PriceListSelector from './PriceListSelector.vue' // sdd/pos-price-list-tiers
import '../styles/sales-pos-cart.css' // T11 (unit B): cart-only composition adapter.
import '../styles/sale-to-quotation.css' // T2 (quotation-sale-conversion): «Pasar a cotización» trigger.
import ConfirmModal from '@/core/shared/components/ConfirmModal.vue'
import type {
  ApplicablePromotion,
  ApplyItemDiscountPayload,
  ApplyGlobalDiscountPayload,
  OverrideItemPricePayload,
  Sale,
} from '../interfaces/sale.types'
import { SALE_STATUS } from '../constants/sale.constants' // sdd/magic-string-constants slice 3
import type { Pet } from '@/features/POS/customers/pets/pet.types'
import type { CustomerCreditBlock } from '@/features/POS/customers/interfaces/customer.types'
import CustomerCreditLine from './CustomerCreditLine.vue'
import { NO_PROMOTION_REMOVAL, type PromotionRemovalGate } from './discounts/promotionRemoval'

// ── Props ─────────────────────────────────────────────────────────────────────

const props = defineProps<{
  drafts: Sale[]
  activeDraft: Sale | null
  activeTabId: string | null
  isLoadingList: boolean
  isMutating: boolean
  isCustomerMutationPending?: boolean
  itemImageMap?: Record<string, string>
  onSubmitPriceOverride: (itemId: string, payload: OverrideItemPricePayload) => Promise<unknown>
  onApplyDiscount: (itemId: string, payload: ApplyItemDiscountPayload) => Promise<unknown>
  onRemoveDiscount: (itemId: string) => Promise<unknown>
  onRemoveItem: (itemId: string) => Promise<unknown>
  /** Verify L3: a weight line's Peso / Monto change, awaited by its dialog (inline errors). */
  onUpdateQuantity?: (itemId: string, body: LineQuantityBody) => Promise<unknown>
  onApplyGlobalDiscount: (payload: ApplyGlobalDiscountPayload) => Promise<unknown>
  onRemoveGlobalDiscount: () => Promise<unknown>
  // promotions-in-sale C.4: data for the manual-promo accordion. Kept
  // presentational — the query lives in SalesView, this panel just renders.
  applicablePromotions?: ApplicablePromotion[]
  isLoadingPromotions?: boolean
  appliedManualPromotionIds?: string[]
  /** Presentation-only density flag for the mobile bottom-sheet instance. */
  mobileSheet?: boolean
  /**
   * Teleport boundary marker (Venta passes the sales entry portal). Forwarded to
   * the owned row menus and dialogs and to the shared PriceListSelector.
   */
  portalClass?: string
  /**
   * T2 (quotation-sale-conversion): the user holds create:Quotation AND
   * delete:Sale. Absent/false hides «Pasar a cotización» (the backend guard
   * answers 403 otherwise); SalesView owns the check and the dialog.
   */
  canConvertToQuotation?: boolean
  /**
   * T3 (pos-orders-shipping): the user holds update:Sale. Absent/false hides
   * «Pasar a pedido»; SalesView owns the check and the order mode.
   */
  canConvertToOrder?: boolean
  /** Handoff 27 §5.2: ACTIVE pets of the draft customer and the line pet write (SalesView owns both). */
  customerPets?: Pet[]
  /** customer-credit T1 (handoff 72 §4): the picked customer's credit block (absent without access). */
  customerCredit?: CustomerCreditBlock | null
  /** read:Customer: the line pet picker needs it (archived-line-pet S2). */
  canReadPets?: boolean
  onSetItemPet?: (itemId: string, petId: string | null) => Promise<unknown>
  /**
   * T4i/T4g (handoff 44 §6.1): who may remove / re-apply automatic promotions (delete:SalePromotion).
   * SalesView owns the check; absent = no automatic removal (MANUAL ones keep their ✕ by `method`).
   */
  promotionRemoval?: PromotionRemovalGate
}>()

const promotionRemovalGate = computed<PromotionRemovalGate>(() => props.promotionRemoval ?? { ...NO_PROMOTION_REMOVAL })

// ── Emits ─────────────────────────────────────────────────────────────────────

// promotions-in-sale B.2: forward the order-promo remove event from
// SaleTotalsFooter up to SalesView (which routes it through the veto
// confirmation flow in work-unit C.5).
//
// C.4 adds the manual-promo apply/remove forwarding for the accordion.
//
// C.5 adds `remove-promo` — the per-line auto-promo veto coming from
// SaleItemRow's promo-badge remove control. Both `remove-order-promo`
// and `remove-promo` route through the SAME confirm+veto flow in
// SalesView (veto is permanent regardless of scope — spec §7a).
//
// pos-price-list-tiers adds `change-price-list` — the parent (SalesView)
// calls `setPriceList(activeDraftId, globalPriceListId)` to apply the
// price-list tier change. The confirm-gate lives HERE in the panel:
// PriceListSelector emits `request-confirm` when the sale has items, and
// we open a ConfirmModal that, on accept, re-emits `change-price-list`.
const emit = defineEmits<{
  'switch-tab': [saleId: string]
  'close-tab': [saleId: string]
  'create-tab': []
  'update-qty': [itemId: string, quantity: number | LineQuantityBody]
  'clear-items': []
  'charge-click': []
  'open-customer-assignment': []
  'unassign-customer': []
  'remove-order-promo': [promotionId: string]
  'remove-promo': [promotionId: string]
  /** T4i (§6.3): «Volver a aplicar» from the totals. */
  'restore-promotion': [promotionId: string]
  'apply-manual-promo': [promotionId: string]
  'remove-manual-promo': [promotionId: string]
  'change-price-list': [globalPriceListId: string | null]
  'convert-to-quotation': []
  'convert-to-order': []
}>()

// ── State ─────────────────────────────────────────────────────────────────────

const trashConfirmOpen = ref(false)
// T4a: one open line at a time (the row toggles, the panel decides).
const expandedItemId = ref<string | null>(null)

function handleRowToggle(itemId: string, open: boolean) {
  expandedItemId.value = open ? itemId : expandedItemId.value === itemId ? null : expandedItemId.value
}
const globalDiscountModalOpen = ref(false)
// pos-price-list-tiers: confirm modal state for price-list change. Holds
// the pending list id while the dialog is open so the confirm handler can
// forward it via `change-price-list`.
const priceListConfirmOpen = ref(false)
const pendingPriceListId = ref<string | null>(null)

// ── Computed ──────────────────────────────────────────────────────────────────

// A line pet must belong to the sale customer: without a customer no line offers pets.
const linePets = computed(() => (props.activeDraft?.customer ? (props.customerPets ?? []) : []))
const canReadLinePets = computed(() => !!props.activeDraft?.customer && props.canReadPets === true)

const hasGlobalDiscount = computed(() =>
  props.activeDraft?.items.some((item) => !!item.discountType) ?? false,
)

const customerFullName = computed(() => {
  const customer = props.activeDraft?.customer
  if (!customer) return ''
  return [customer.firstName, customer.lastName ?? ''].join(' ').trim()
})

const customerAddressSummary = computed(() => {
  const address = props.activeDraft?.shippingAddress
  if (!address) return null
  return [address.street, address.exteriorNumber ? `#${address.exteriorNumber}` : null, address.city]
    .filter(Boolean)
    .join(', ')
})

const customerInitials = computed(() => {
  const customer = props.activeDraft?.customer
  if (!customer) return ''
  return [customer.firstName, customer.lastName ?? '']
    .map((part) => part.trim().charAt(0))
    .join('')
    .toUpperCase()
})

// Pets (when readable) or the address under the customer name, one short line.
const customerSubline = computed(() => {
  if (!props.activeDraft?.customer) return ''
  const pets = linePets.value.map((pet) => pet.name)
  if (pets.length > 0) {
    const list = pets.length === 1 ? pets[0] : `${pets.slice(0, -1).join(', ')} y ${pets[pets.length - 1]}`
    return `${pets.length === 1 ? 'Mascota' : 'Mascotas'}: ${list}`
  }
  return customerAddressSummary.value ?? 'Sin dirección de envío'
})

// T4a (S5): the ⋯ sale menu gathers what was spread over the heading, the grey
// band and the totals. Confirm items end in «…»; the destructive one goes last.
const saleMenuItems = computed(() => {
  const empty = !props.activeDraft || props.activeDraft.items.length === 0
  const busy = props.isMutating
  type Item = {
    label: string
    icon: string
    color?: 'error'
    description?: string
    disabled?: boolean
    onSelect: () => void
  }
  const main: Item[] = []
  // T4g (L13): the phone sheet keeps one header row, so «Pedido» is the first ⋯ entry there.
  if (props.mobileSheet && props.canConvertToOrder) {
    main.push({
      label: 'Pasar a pedido…',
      icon: 'i-lucide-truck',
      ...(orderUnavailableReason.value ? { description: orderUnavailableReason.value } : {}),
      disabled: orderUnavailableReason.value !== null,
      onSelect: handleConvertToOrder,
    })
  }
  if (props.canConvertToQuotation) {
    main.push({
      label: 'Pasar a cotización…',
      icon: 'i-lucide-file-text',
      ...(quotationUnavailableReason.value ? { description: quotationUnavailableReason.value } : {}),
      disabled: quotationUnavailableReason.value !== null,
      onSelect: handleConvertToQuotation,
    })
  }
  main.push({
    label: 'Descuento a toda la venta…',
    icon: 'i-lucide-badge-percent',
    disabled: empty || busy,
    onSelect: () => {
      globalDiscountModalOpen.value = true
    },
  })
  if (hasGlobalDiscount.value) {
    main.push({
      label: 'Quitar descuentos',
      icon: 'i-lucide-percent-circle',
      disabled: busy,
      onSelect: () => {
        void props.onRemoveGlobalDiscount()
      },
    })
  }
  const danger: Item[] = [
    {
      label: 'Vaciar venta…',
      icon: 'i-lucide-trash-2',
      color: 'error',
      disabled: empty || busy,
      onSelect: handleTrashClick,
    },
  ]
  return [main, danger]
})

// ── Handlers ──────────────────────────────────────────────────────────────────

// T2 (quotation-sale-conversion): why «Pasar a cotización» is unavailable, or
// null when it can run. T4g: the ⋯ menu item shows it as its description (the
// old sr-only span had an id nothing referenced).
const quotationUnavailableReason = computed<string | null>(() => {
  if (!props.activeDraft || props.activeDraft.items.length === 0) {
    return 'Agrega productos para pasar la venta a cotización.'
  }
  if (props.isMutating) return 'Espera a que se guarde el cambio en la venta.'
  return null
})

function handleConvertToQuotation() {
  if (quotationUnavailableReason.value) return
  emit('convert-to-quotation')
}

// T3 (pos-orders-shipping): «Pasar a pedido», same gating style as the
// quotation trigger. An order also needs a customer (the backend answers
// 422 CUSTOMER_REQUIRED_FOR_ORDER otherwise).
const ORDER_REASON_ID = `sale-to-order-reason-${useId()}`
const orderUnavailableReason = computed<string | null>(() => {
  if (!props.activeDraft || props.activeDraft.items.length === 0) {
    return 'Agrega productos para pasar la venta a pedido.'
  }
  if (!props.activeDraft.customer) return 'Asigna un cliente para pasar la venta a pedido.'
  if (props.isMutating) return 'Espera a que se guarde el cambio en la venta.'
  return null
})

function handleConvertToOrder() {
  if (orderUnavailableReason.value) return
  emit('convert-to-order')
}

function handleTrashClick() {
  trashConfirmOpen.value = true
}

function handleConfirmTrash() {
  emit('clear-items')
  trashConfirmOpen.value = false
}

// pos-price-list-tiers: PriceListSelector hands the chosen id to the
// parent via two events. The selector itself decides which event to fire
// based on the item count; we just open the confirm modal on
// `request-confirm` and re-emit `change-price-list` on accept.
function handleRequestPriceListConfirm(globalPriceListId: string | null) {
  pendingPriceListId.value = globalPriceListId
  priceListConfirmOpen.value = true
}

// ODD global-search T3b: «Cambiar lista de precios» from the Ctrl K palette opens
// THIS selector (same confirm-gated flow as a click). Returns false when there is
// no selector to open (no sale, or the menu is disabled while loading).
const panelRootRef = ref<HTMLElement | null>(null)

function openPriceList(): boolean {
  const selector = panelRootRef.value?.querySelector<HTMLElement>('[data-testid="price-list-selector"]')
  const field = selector?.querySelector<HTMLInputElement>('[data-testid="price-list-menu"]')
  const trigger = selector?.querySelector<HTMLButtonElement>('button[aria-haspopup="listbox"]')
  if (!field || !trigger || trigger.disabled) return false
  field.focus()
  trigger.click()
  return true
}

defineExpose({ openPriceList })

function handleConfirmPriceListChange() {
  // Forward whatever the selector asked for. `null` is the "Sin lista"
  // sentinel — the parent's `setPriceList(saleId, null)` clears the
  // assignment.
  emit('change-price-list', pendingPriceListId.value)
  pendingPriceListId.value = null
  priceListConfirmOpen.value = false
}

</script>

<template>
  <div
    ref="panelRootRef"
    class="h-full flex flex-col min-w-0 sales-pos-cart-panel sales-pos-cart-composition"
    :class="{ 'sales-pos-cart-composition-sheet': mobileSheet }"
  >
    <!-- T4a (S5, board 01 · A): ONE header row — customer (tap to change, ✕ to
         remove), price list, «Pedido» and the ⋯ sale menu. It replaces the
         «Tu venta» heading, the grey action band and the customer slot that sat
         above the totals (186 px → 56 px). -->
    <header
      data-testid="cart-header"
      class="shrink-0 sales-pos-cart-bar sales-pos-cart-header"
    >
      <div class="sales-pos-cart-customer sales-pos-customer-state">
        <template v-if="!activeDraft?.customer">
          <button
            type="button"
            data-testid="assign-customer-trigger"
            class="sales-pos-cart-customer-button"
            :disabled="!activeDraft || isCustomerMutationPending"
            @click="emit('open-customer-assignment')"
          >
            <span class="sales-pos-cart-avatar sales-pos-cart-avatar-none" aria-hidden="true">
              <UIcon name="i-lucide-user-round" class="size-4" data-testid="customer-state-icon" />
            </span>
            <USkeleton v-if="isCustomerMutationPending" class="h-4 w-32" data-testid="customer-slot-loading" />
            <span v-else class="sales-pos-cart-customer-text">
              <b>Venta sin cliente</b>
              <span>Asignar cliente</span>
            </span>
          </button>
        </template>
        <template v-else>
          <button
            type="button"
            data-testid="change-customer-trigger"
            class="sales-pos-cart-customer-button sales-pos-customer-state-assigned"
            :aria-label="`Cliente: ${customerFullName}. Cambiar cliente`"
            :title="customerFullName"
            :disabled="isCustomerMutationPending"
            @click="emit('open-customer-assignment')"
          >
            <span class="sales-pos-cart-avatar" aria-hidden="true">{{ customerInitials }}</span>
            <USkeleton v-if="isCustomerMutationPending" class="h-4 w-40" data-testid="customer-slot-loading" />
            <span v-else class="sales-pos-cart-customer-text">
              <b class="sales-pos-customer-name">{{ customerFullName }}</b>
              <span
                class="sales-pos-customer-address"
                :class="{ 'sales-pos-customer-empty-address': !customerAddressSummary && linePets.length === 0 }"
                :data-testid="customerAddressSummary || linePets.length > 0 ? 'customer-subline' : 'customer-address-empty'"
              >{{ customerSubline }}</span>
            </span>
          </button>
          <UButton
            data-testid="unassign-customer-trigger"
            class="sales-pos-cart-icon-button"
            color="neutral"
            variant="ghost"
            icon="i-lucide-x"
            :aria-label="`Quitar cliente ${customerFullName}`"
            :title="`Quitar cliente ${customerFullName}`"
            :disabled="isCustomerMutationPending"
            @click="emit('unassign-customer')"
          />
        </template>
      </div>

      <PriceListSelector
        v-if="activeDraft"
        compact
        :active-draft="activeDraft"
        :is-mutating="isMutating"
        :portal-class="portalClass"
        @change-price-list="emit('change-price-list', $event)"
        @request-confirm="handleRequestPriceListConfirm"
      />

      <!-- T3 (pos-orders-shipping): «Pasar a pedido», now the «Pedido» entry. -->
      <template v-if="canConvertToOrder && !mobileSheet">
        <UButton
          data-testid="sale-to-order-trigger"
          class="sales-pos-quotation-trigger sales-pos-cart-order"
          color="neutral"
          variant="outline"
          icon="i-lucide-truck"
          label="Pedido"
          :aria-disabled="orderUnavailableReason ? 'true' : undefined"
          :aria-describedby="orderUnavailableReason ? ORDER_REASON_ID : undefined"
          :title="orderUnavailableReason ?? 'Pasar a pedido con entrega'"
          @click="handleConvertToOrder"
        />
        <span v-if="orderUnavailableReason" :id="ORDER_REASON_ID" class="sr-only">
          {{ orderUnavailableReason }}
        </span>
      </template>

      <UDropdownMenu
        :items="saleMenuItems"
        :content="{ align: 'end' }"
        :ui="portalClass ? { content: portalClass } : undefined"
      >
        <UButton
          data-testid="sale-options-trigger"
          class="sales-pos-cart-icon-button"
          color="neutral"
          variant="ghost"
          icon="i-lucide-ellipsis"
          aria-label="Más opciones de la venta"
          title="Más opciones de la venta"
        />
      </UDropdownMenu>
    </header>

    <!-- customer-credit T1 (handoff 72 §4): the picked customer's credit, one short line. -->
    <CustomerCreditLine
      v-if="activeDraft?.customer && customerCredit"
      :credit="customerCredit"
      test-id="cart-customer-credit"
      class="shrink-0 border-b border-(--hf-border) px-4 py-1.5"
    />

    <!-- cart-body — the only scrolling region: compact lines, then the
         available promotions. -->
    <section data-testid="cart-body" class="flex-1 min-h-0 overflow-y-auto sales-pos-cart-body">
      <!-- Empty state -->
      <div
        v-if="!activeDraft || activeDraft.items.length === 0"
        class="flex flex-col items-center justify-center h-full px-4 sales-pos-cart-empty"
      >
        <UIcon name="i-lucide-shopping-bag" class="h-10 w-10 mb-4 text-muted" />
        <p class="text-sm font-semibold text-highlighted mb-1">
          Tu venta está vacía
        </p>
        <p class="text-xs text-muted text-center max-w-[220px] leading-relaxed">
          Selecciona productos del catálogo para agregarlos a esta venta
        </p>
      </div>

      <!-- Items -->
      <div v-else class="sales-pos-lines" role="list" aria-label="Productos de la venta">
        <SaleItemRow
          v-for="item in activeDraft.items"
          :key="item.id"
          :sale-id="activeDraft.id"
          :is-draft="activeDraft.status === SALE_STATUS.DRAFT"
          :item="item"
          :image-url="itemImageMap?.[item.variantId ? `${item.productId}:${item.variantId}` : item.productId] ?? null"
          :is-updating="isMutating"
          :mobile-sheet="mobileSheet"
          :portal-class="portalClass"
          :expanded="expandedItemId === item.id"
          :on-submit-price-override="onSubmitPriceOverride"
          :on-apply-discount="onApplyDiscount"
          :on-remove-discount="onRemoveDiscount"
          :on-remove-item="onRemoveItem"
          :on-update-quantity="onUpdateQuantity"
          :pets="linePets"
          :can-read-pets="canReadLinePets"
          :on-set-pet="onSetItemPet"
          :promotion-removal="promotionRemovalGate"
          @toggle="handleRowToggle"
          @update-qty="(itemId, quantity) => emit('update-qty', itemId, quantity)"
          @remove-promo="(promotionId) => emit('remove-promo', promotionId)"
        />
      </div>

      <!-- Venta composition: eligible promotions scroll after the items. -->
      <PromocionesDisponiblesAccordion
        v-if="(applicablePromotions?.length ?? 0) > 0"
        :promotions="applicablePromotions ?? []"
        :loading="isLoadingPromotions ?? false"
        :applied-ids="appliedManualPromotionIds ?? []"
        @apply="(promotionId) => emit('apply-manual-promo', promotionId)"
        @remove="(promotionId) => emit('remove-manual-promo', promotionId)"
      />
    </section>

    <!-- cart-footer — totals and «Cobrar», pinned at the bottom. -->
    <section data-testid="cart-footer" class="shrink-0 flex flex-col sales-pos-cart-footer">
      <SaleTotalsFooter
        v-if="activeDraft"
        :sale="activeDraft"
        :is-charge-pending="isMutating"
        :portal-class="portalClass"
        :show-shortcut="!mobileSheet"
        :promotion-removal="promotionRemovalGate"
        @charge-click="emit('charge-click')"
        @remove-order-promo="(promotionId) => emit('remove-order-promo', promotionId)"
        @restore-promotion="(promotionId) => emit('restore-promotion', promotionId)"
      />
    </section>

    <!-- Global discount modal -->
    <GlobalDiscountModal
      v-if="globalDiscountModalOpen"
      v-model:open="globalDiscountModalOpen"
      :item-count="activeDraft?.items.length ?? 0"
      :has-existing-discounts="hasGlobalDiscount"
      :portal-class="portalClass"
      :on-apply-global-discount="onApplyGlobalDiscount"
    />

    <!-- Confirm modals -->
    <ConfirmModal class="hf-dialog"
      v-model:open="trashConfirmOpen"
      title="Quitar todos los productos"
      description="Vas a quitar todos los productos de esta venta. ¿Continuar?"
      confirm-label="Quitar todos"
      confirm-color="error"
      :ui="portalClass ? { content: portalClass } : undefined"
      @confirm="handleConfirmTrash"
    />

    <!-- pos-price-list-tiers: confirmation gate for changing the active
         price list when the sale has items. The backend will reprice all
         non-sticky lines on success — the seller gets one chance to back
         out. -->
    <ConfirmModal class="hf-dialog"
      v-model:open="priceListConfirmOpen"
      title="Cambiar lista de precios"
      description="Esto va a recalcular los precios de todos los ítems."
      confirm-label="Cambiar lista"
      confirm-color="primary"
      :ui="portalClass ? { content: portalClass } : undefined"
      @confirm="handleConfirmPriceListChange"
    />
  </div>
</template>
