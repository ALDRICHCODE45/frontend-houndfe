<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, provide, ref, shallowRef, watch } from 'vue'
import type { AxiosError } from 'axios'
import { useQueryClient } from '@tanstack/vue-query'
import { useRouter } from 'vue-router'
import { breakpointsTailwind, useBreakpoints } from '@vueuse/core'
import { useSalesDrafts } from '../composables/useSalesDrafts'
import { useSaleTabLabels } from '../composables/useSaleTabLabels'
import { SHELL_NAVBAR_SLOT_KEY } from '@/app/layouts/shellNavbarSlot'
import { useApplicablePromotions } from '../composables/useApplicablePromotions'
import { saleApi } from '../api/sale.api'
import { newIdempotencyKey } from '../utils/idempotency.utils'
import ProductSearchPanel from '../components/ProductSearchPanel.vue'
import ActiveSalePanel from '../components/ActiveSalePanel.vue'
import VariantPickerModal from '../components/VariantPickerModal.vue'
import SalesTabsStrip from '../components/SalesTabsStrip.vue'
import PaymentModal from '../components/PaymentModal.vue'
import PromotionCapacityRequoteModal from '../components/PromotionCapacityRequoteModal.vue'
import PaymentSuccessModal from '../components/PaymentSuccessModal.vue'
import AssignCustomerSlideover from '../components/AssignCustomerSlideover.vue'
import SaleCustomerMovedDialog from '../components/SaleCustomerMovedDialog.vue'
import SaleToQuotationModal from '../components/SaleToQuotationModal.vue'
import { useSaleToQuotationPermission } from '../composables/useSaleToQuotation'
import type { CreateQuotationFromSaleResponse } from '@/features/POS/quotations/interfaces/quotation.types'
import { quotationCreatedTitle } from '@/features/POS/quotations/utils/quotation.utils'
import OrderWorkspace from '../components/order/OrderWorkspace.vue'
import OrderSummaryPanel from '../components/order/OrderSummaryPanel.vue'
import { usePosOrder } from '@/features/shipping/pos-order/composables/usePosOrder'
import { usePosOrderPermissions } from '@/features/shipping/pos-order/composables/usePosOrderPermissions'
import {
  orderChargeErrorMessage,
  readOrderError,
} from '@/features/shipping/pos-order/utils/posOrderErrors'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import ConfirmModal from '@/core/shared/components/ConfirmModal.vue'
import ManagerApprovalDialog from '../components/approval/ManagerApprovalDialog.vue'
import BulkQuantityDialog from '../components/bulk/BulkQuantityDialog.vue'
import { bulkTargetOf, type BulkAddTarget } from '../components/bulk/bulkTarget'
import { nonPublicPriceListName } from '../utils/salePriceList'
import { LOOKUP_FAILED_MESSAGE, lookupPosProduct } from '../utils/posProductLookup'
import {
  bulkLineErrorMessage,
  lineGrossCents,
  lineStockUnit,
  lineUnitCount,
  stockRefusalText,
  type BulkQuantityChoice,
  type LineQuantityBody,
} from '../utils/bulkLine.utils'
import {
  ApprovalDialogError,
  approvalErrorMessage,
  isApprovalFlowError,
  readApprovalError,
  readApprovalRequired,
  readApprovalTarget,
  scrubApprovalRequest,
  type ApprovalTarget,
} from '../components/approval/managerApproval'
import { SALE_LINE_ZERO_PRICE_KEY } from '../components/zeroPrice/saleLineZeroPrice'
import {
  RESERVED_STOCK_APPROVED_MESSAGE,
  RESERVED_STOCK_BLOCKED_HINT,
  readReservedForDeferredSale,
  reservedForDeferredSaleMessage,
  type ReservedForDeferredSale,
} from '../utils/saleStock.utils'
import { invalidateStockReadings } from '@/features/POS/inventory/utils/stockRefresh'
import { useUnpricedLineApprovals } from '../composables/useUnpricedLineApprovals'
import { useLineStockNotices } from '../composables/useLineStockNotices'
import { SALE_LINE_STOCK_NOTICE_KEY } from '../components/saleLineStockNotice'
import { useChargeApprovalChain, withoutChargeApprovals } from '../composables/useChargeApprovalChain'
import { useDraftCustomerCredit } from '../composables/useDraftCustomerCredit'
import { usePosStockRules } from '../composables/useReservedStockPolicy'
import { RESERVED_STOCK_POLICY_KEY } from '../components/reservedStockPolicy'
import {
  CONCURRENT_UPDATE_CONFLICT_MESSAGE,
  creditRefusalMessage,
  creditWarningMessage,
  dueDateWarningMessage,
  isConcurrentUpdateConflict,
  readCreditChargeError,
  type CreditRefusal,
} from '../utils/creditCharge.utils'
import { useSaleLineGiftPermission } from '../composables/useSaleLineGiftPermission'
import { saleLineLabel } from '../utils/zeroPrice.utils'
import {
  ASK_LINE_APPROVALS_AGAIN,
  ambiguousApprovalMessage,
  scrubUnpricedLineApprovals,
  sharedPinDroppedMessage,
} from '../utils/zeroPriceChargeErrors.utils'
import {
  giftNotApplicableMessage,
  giftQuantityLockedMessage,
  isGiftQuantityLocked,
  readGiftNotApplicable,
} from '../utils/saleLineGift.utils'
import { lineCents } from '../utils/currency.utils'
import PromotionRemovalDialog from '../components/discounts/PromotionRemovalDialog.vue'
import { promotionRemovalFlow, promotionRestoreErrorMessage } from '../components/discounts/promotionRemoval'
import {
  UNTITLED_PROMOTION,
  isPromotionApplied,
  promotionMethodOf,
  readLineDiscount,
  readOrderPromotion,
} from '../components/discounts/saleDiscounts'
import { usePromotionRemovalPermission } from '../composables/usePromotionRemoval'
import type { ApprovalRequiredDetails, ManagerApproval } from '../interfaces/approval.types'
import AppResponsiveDrawer from '@/core/shared/components/AppResponsiveDrawer.vue'
import GlobalDiscountModal from '../components/GlobalDiscountModal.vue'
import { useGlobalSearchContext } from '@/features/global-search/context/searchContext'
import type { SearchContextAction, SearchSaleHandlers } from '@/features/global-search/types'
import { pendingSaleIntent, takeSaleIntent } from '@/features/global-search/context/saleIntent'
import type { GlobalPriceList } from '@/features/POS/products/interfaces/product.types'
import '../styles/sales-entry-visual.css' // T3: feature-owned Sales-entry presentation boundary.
import '../styles/sales-pos-workspace.css' // T2: workspace/catalog/cart composition boundary.
import '../styles/sales-pos-toast.css' // UX audit 3.7: toasts never cover «Cobrar» or the total.
import '../styles/sales-pos-topbar.css' // T4a: open-sale tabs in the dashboard top bar.
import type {
  ApplyItemDiscountPayload,
  ApplyGlobalDiscountPayload,
  ChargeSalePayload,
  ChargeSaleResponse,
  ChargeDomainErrorCode,
  GiftSaleItemPayload,
  OverrideItemPricePayload,
  PosProductDetail,
  Sale,
  UpdateQtyPayload,
} from '../interfaces/sale.types'
import { useDraftCustomerAssignment } from '../composables/useDraftCustomerAssignment'
import { mapCustomerAssignmentErrorMessage } from '../utils/customerAssignmentErrors'
import { readCustomerMoved } from '../utils/customerMovedError'
import { useDraftLinePets } from '../composables/useDraftLinePets'
import { normalizeApiError, type DomainApiError } from '@/core/shared/utils/error.utils'
import { interBranchQueryKeys, productQueryKeys, promotionQueryKeys, saleQueryKeys } from '@/core/shared/constants/query-keys'
import { useSafeTenantId } from '@/features/auth/composables/useSafeTenantId'
import { getSalePaymentErrorAction } from '../utils/salePaymentErrors.utils'
import {
  reservedForBackorderChargeMessage,
  stockWarningNoticesOf,
} from '../utils/stockReservation.utils'
import { applyCatalogChargeErrorAction } from '../utils/paymentMethodChargeErrors.utils' // sdd custom-payment-methods S5A
import {
  collectExcludedPromotionLabels,
  parsePromotionCapacityChargeError,
  readDraftServerTotals,
  type ExcludedPromotionLabel,
  type PromotionCapacityReQuoteError,
} from '../utils/promotionCapacityChargeErrors.utils' // PCA-2 capacity-safe charge
import { refreshStoreCreditReadings, usesStoreCredit } from '@/features/POS/customers/utils/storeCreditReadings'
import {
  readStoreCreditError,
  storeCreditBalanceOf,
  storeCreditErrorMessage,
} from '@/core/shared/payments/storeCredit'
// linked-customers T3b (handoff 76 §9.7): store credit of linked branches in the charge.
import { mapLinkedStoreCredit } from '@/features/POS/customers/api/customer.api'
import {
  readLinkedStoreCreditError,
  storeCreditPartLabel,
  storeCreditSourcesOf,
  usesOtherBranchStoreCredit,
  type StoreCreditSource,
} from '@/core/shared/components/payments/linkedStoreCredit'
import { POS_ACTIVE_TAB_STORAGE_KEY } from '../constants/sale.constants' // sdd/magic-string-constants slice 3: the ONLY raw localStorage key left in the project.

declare const useToast: () => {
  add: (options: {
    title: string
    description?: string
    color?: 'success' | 'error' | 'warning' | 'primary' | 'neutral'
    actions?: Array<{ label: string; onClick?: () => void }>
  }) => void
}

// T3 (sales visual adaptation): the entry workspace opts into the shared
// foundation in-page, and every teleported entry surface repeats the boundary
// on its own native content root through an optional marker. Omitting it keeps
// each shared component's native defaults and prior geometry untouched.
const ENTRY_PORTAL_CLASS = 'hf-theme hf-ui sales-entry-portal'

// T2 (workspace/catalog/cart composition): two owned presentation markers are
// APPENDED to the entry marker on the teleport roots the workspace reaches.
// The entry marker itself stays byte-exact, so every other caller and its
// native defaults are unchanged.
const MOBILE_CART_PORTAL_CLASS = `${ENTRY_PORTAL_CLASS} sales-pos-cart`
const CUSTOMER_PORTAL_CLASS = `${ENTRY_PORTAL_CLASS} sales-pos-customer`

// ── Composables ───────────────────────────────────────────────────────────────

const toast = useToast()
const queryClient = useQueryClient()
const tenantId = useSafeTenantId()
const router = useRouter()

// T4a (S1): the open-sale tabs go to the dashboard top bar when the layout lends
// its slot; without it (tests, other layouts) they stay at the top of the view.
const navbarSlot = inject(SHELL_NAVBAR_SLOT_KEY, ref<HTMLElement | null>(null))

const {
  drafts,
  activeDraft,
  activeTabId,
  isLoadingList,
  isListError,
  isMutating,
  openNewTab,
  closeTab,
  switchTab,
  addItem,
  addBulkItem,
  updateQty,
  clearItems,
  updateItemPrice,
  applyItemDiscount,
  removeItemDiscount,
  removeItem,
  applyGlobalDiscount,
  removeGlobalDiscount,
  chargeDraft,
  // PCA-2 (capacity re-quote): forced re-read of the drafts list so the
  // recalculated server totals become authoritative before reconfirmation.
  refetchDrafts,
  // promotions-in-sale C.5: drives the auto-promo veto confirmation flow
  // (ConfirmModal → vetoAutoPromotion → toast). Both order-level
  // `remove-order-promo` and per-line `remove-promo` route here.
  vetoAutoPromotion,
  // T4i (handoff 44 §6.3): «Volver a aplicar» a removed promotion.
  restorePromotion,
  // promotions-in-sale C.4: manual-promo apply/remove handlers consumed by
  // the "Promociones disponibles" accordion. No toast yet — C.5 adds toasts.
  applyManualPromotion,
  removeManualPromotion,
  // pos-price-list-tiers: tier-assignment mutation. Routed from
  // ActiveSalePanel's `change-price-list` emit, which is itself fed by
  // PriceListSelector (after the confirm-gate for non-empty carts).
  setPriceList,
  // zero-price-lines T3 (handoff 67 S4): «Regalar» / «Quitar regalo».
  giftItem,
  removeGift,
} = useSalesDrafts()

// customer-credit T1 (handoff 72 §4, §6): the picked customer's credit block and where the default
// due date comes from, for the cart and the payment sheet.
const draftCustomerCredit = useDraftCustomerCredit(() => activeDraft.value?.customer?.id ?? null)
// Handoff 74 §7: «Saldo a favor» of the draft's customer (absent = 0), for the charge sheet.
const draftStoreCreditCents = computed(() => storeCreditBalanceOf(activeDraft.value?.customer))
// linked-customers T3b (§9.7): the draft customer's per-branch store credit (switch on + real group);
// absent → the sheet keeps main's tender. L15-M1 / L14 decision: the business switch is the authority
// (the server sends the block only with it on), so a single-branch cashier sees the rows too.
const draftLinkedStoreCredit = computed(() => mapLinkedStoreCredit(activeDraft.value?.customer?.linkedStoreCredit) ?? null)
/** The store-credit sources of a draft's customer, `null` without `linkedStoreCredit`. */
function linkedSourcesOf(saleId: string): StoreCreditSource[] | null {
  return storeCreditSourcesOf(mapLinkedStoreCredit(drafts.value.find((draft) => draft.id === saleId)?.customer?.linkedStoreCredit))
}
/** §9.7: what the receipt says of each store-credit part, only when one came from another branch. */
const latestChargeStoreCreditParts = ref<string[]>([])
/**
 * L15-L3: the branch whose available the last 422 STORE_CREDIT_INSUFFICIENT said, handed to the sheet so
 * it lowers that branch at once (like «Registrar pago» and «Cobrar todo») until fresh drafts arrive.
 */
const chargeStoreCreditRefusal = shallowRef<{ tenantId: string; availableCents: number } | null>(null)

// Live audit H1 (handoff 70 §2, §8.1): the catalog cards may add units held by deferred sales when the
// branch allows them with a manager PIN (the charge asks for it).
const posStockRules = usePosStockRules()
provide(RESERVED_STOCK_POLICY_KEY, posStockRules.policy)

// T4a (audit #2): stable tab names — the customer, otherwise «Venta N» given once.
const tabLabels = useSaleTabLabels(drafts, tenantId)
// The tabs keep their creation order too: the drafts list does not come back in
// a fixed order, so after a reload the tabs used to change places.
const tabDrafts = computed(() =>
  [...drafts.value].sort((a, b) => {
    const diff = Date.parse(a.createdAt) - Date.parse(b.createdAt)
    return Number.isFinite(diff) && diff !== 0 ? diff : a.id.localeCompare(b.id)
  }),
)

// promotions-in-sale C.4: applicable-promo list for the active draft.
// Adapts to MaybeRefOrGetter via toValue inside the composable, so passing
// the computed getter keeps the query reactive as the seller switches tabs.
const applicablePromotionsQuery = useApplicablePromotions(() => activeTabId.value ?? undefined)
const applicablePromotions = computed(() => applicablePromotionsQuery.data.value?.promotions ?? [])
const isLoadingPromotions = computed(
  () => applicablePromotionsQuery.isPending.value || applicablePromotionsQuery.isFetching.value,
)

const paymentModalOpen = ref(false)
const assignCustomerSlideoverOpen = ref(false)
const successModalOpen = ref(false)
const latestChargeSuccess = ref<ChargeSaleResponse | null>(null)
const inlineAmountError = ref<string | null>(null)
const inFlightUntil = ref<number>(0)

// sdd custom-payment-methods S4B (design §8.3 / REQ-CAT-007): the clear-
// selection signal handed to PaymentModal. Incrementing it makes the modal
// drop every entry carrying a `paymentMethodId` (custom tiles). The
// error → increment dispatch lands in S5A; this slice only wires the prop.
const catalogClearSignal = ref(0)

// ── PCA-2 — capacity-safe charge re-quote state ───────────────────────────
//
// On `PROMO_CAPACITY_RE_QUOTE` the charge did NOT happen. We refetch the draft
// and show a dedicated acceptance modal with the recalculated server totals.
// Confirming only bumps `requoteAcceptSignal` (mints a fresh idempotency key
// in PaymentModal) — it never auto-charges; the cashier must click the charge
// action again. The draft/payment modal stays open throughout.
const requoteModalOpen = ref(false)
const requoteAcceptSignal = ref(0)
// Backend handoff 52 §2: bumped after a 422 charge error so the sheet mints a NEW Idempotency-Key.
const freshKeySignal = ref(0)
const requoteSnapshot = ref<{
  subtotalCents: number
  discountCents: number
  totalCents: number
  excludedPromotions: ExcludedPromotionLabel[]
  /** D18: promotions the charge capped harder than the preview (still applied, fewer units). */
  cappedPromotions: ExcludedPromotionLabel[]
} | null>(null)

// Spanish, cashier-facing copy. Kept as constants so tests and the two
// recovery paths cannot drift apart.
const REQUOTE_TOTALS_UNAVAILABLE_MESSAGE =
  'No pudimos actualizar los totales de la venta. Revisa el carrito y vuelve a intentar el cobro.'
const CAPACITY_RACE_MESSAGE =
  'La capacidad de una promoción cambió durante el cobro. Actualizamos la venta; revisa los pagos y confirma el cobro de nuevo.'

// ── Mobile cart drawer (responsive UX, not functionality) ──────────────────
// Below the lg breakpoint the cart panel moves out of the split layout and
// into a bottom-anchored slideover triggered by a floating action button.
// This mirrors the DataTableFilters pattern: same component on both
// layouts, only the surrounding chrome changes. No emits, no state, no
// callbacks differ from the desktop split — this is purely UX.
const cartDrawerOpen = ref(false)
/** Recheck N15: the charge was asked from the phone cart sheet, so a fixable failure reopens it. */
const chargeStartedFromSheet = ref(false)
const pendingCartCharge = ref(false)
const isMobileViewport = useBreakpoints(breakpointsTailwind).smaller('lg')

const activeDraftItemsCount = computed(() => activeDraft.value?.items.length ?? 0)
const activeDraftTotalCents = computed(() => activeDraft.value?.totalCents ?? 0)

// Mirror of formatCurrency used in ActiveSalePanel footer — kept inline so
// the FAB badge stays self-contained.
function formatCents(cents: number): string {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(cents / 100)
}

function openCartDrawer() {
  pendingCartCharge.value = false
  pendingCartQuotation.value = false
  cartDrawerOpen.value = true
}

function handleCartAfterLeave() {
  if (pendingCartQuotation.value) {
    pendingCartQuotation.value = false
    quotationDialogOpen.value = true
    return
  }
  if (!pendingCartCharge.value) return
  pendingCartCharge.value = false
  startCounterCharge()
}

// ── T2 (quotation-sale-conversion, S1 + S3): sale draft → quotation ────────
// One dialog for both cart instances. The sale id is captured when it opens,
// so the dialog survives the tab closing on success. Inside the mobile cart
// the sheet closes first (no stacked overlays), like the charge flow.
const canConvertToQuotation = useSaleToQuotationPermission()
const quotationDialogOpen = ref(false)
const quotationDialogSaleId = ref<string | null>(null)
const quotationDialogItemCount = ref(0)
const pendingCartQuotation = ref(false)

function openSaleToQuotation() {
  const draft = activeDraft.value
  if (!canConvertToQuotation.value || !draft || draft.items.length === 0 || isMutating.value) return
  quotationDialogSaleId.value = draft.id
  quotationDialogItemCount.value = draft.items.length
  if (cartDrawerOpen.value) {
    pendingCartCharge.value = false
    pendingCartQuotation.value = true
    cartDrawerOpen.value = false
    return
  }
  quotationDialogOpen.value = true
}

function openQuotation(quotationId: string) {
  void router.push({ name: 'pos-quotation-detail', params: { id: quotationId } })
}

// The draft no longer exists (the composable already dropped it from the
// drafts cache): close its tab the way a discarded draft closes. When the
// cashier stays in the POS (a dropped-adjustments summary is showing) and no
// sale is left, open a fresh one; when the quotation opens right away, the
// POS creates it on the next visit.
async function handleQuotationCreated(result: CreateQuotationFromSaleResponse) {
  const remaining = drafts.value.filter((draft) => draft.id !== result.discardedSaleId)
  if (activeTabId.value === result.discardedSaleId) {
    activeTabId.value = remaining[0]?.id ?? null
  }
  const staying = result.droppedAdjustments.length > 0
  toast.add({
    title: quotationCreatedTitle(result.quotation),
    description: 'La venta se guardó como cotización.',
    color: 'success',
    ...(staying
      ? { actions: [{ label: 'Abrir cotización', onClick: () => openQuotation(result.quotation.id) }] }
      : {}),
  })
  if (staying && remaining.length === 0) await handleCreateTab()
}

// ── T3 (pos-orders-shipping, direction B): «Pasar a pedido» ────────────────
// Order mode is per draft: the catalog area becomes the order workspace and the
// cart its summary. Nothing reaches the server until a method is chosen, and a
// counter sale never sees any of it (both panes render exactly as before).
const {
  canUseOrders,
  canAdjustCharge: canAdjustShippingCharge,
  canReadShipment,
  canEditCustomerAddress,
} = usePosOrderPermissions()
const posOrder = usePosOrder({
  draft: () => activeDraft.value,
  onDraftChanged: () => void queryClient.invalidateQueries({ queryKey: saleQueryKeys.drafts(tenantId.value) }),
})
const orderModeActive = computed(() => !!activeDraft.value && posOrder.active)

function openSaleToOrder() {
  const draft = activeDraft.value
  if (!canUseOrders.value || !draft || draft.items.length === 0 || !draft.customer || isMutating.value) return
  if (cartDrawerOpen.value) {
    pendingCartCharge.value = false
    pendingCartQuotation.value = false
    cartDrawerOpen.value = false
  }
  posOrder.enter()
}

// ── T4a (pos-orders-shipping slice 3, handoff 36 §1): «Cobrar pedido» ──────
// The order is charged through the SAME payment sheet and POST /sales/drafts/:id/charge
// as a counter sale; only the total (merchandise + shipping), the sheet title and
// the hidden legacy delivery toggle differ. A counter sale passes exactly what it
// passed before (draft total, no order method).
const paymentOrderMethod = computed(() => (orderModeActive.value ? posOrder.method : null))
const paymentTotalCents = computed(() =>
  orderModeActive.value ? posOrder.totalCents : (activeDraft.value?.totalCents ?? 0),
)

function openOrderPayment() {
  if (!orderModeActive.value || !posOrder.canCharge) return
  if (isMutating.value || isChargeTemporarilyBlocked.value) return
  paymentModalOpen.value = true
}

function openShippingOrigin() {
  void router.push({ name: 'sistema-shipping', query: { tab: 'origen' } })
}

/** A charged order: leave order mode and link to the sale detail (labels arrive with slice 4). */
function notifyOrderCharged(saleId: string, response: ChargeSaleResponse) {
  posOrder.forget(saleId)
  const id = response.saleId ?? saleId
  const balance = response.debtCents > 0 ? ` · Saldo pendiente ${formatCents(response.debtCents)}` : ''
  toast.add({
    title: 'Pedido creado',
    description: `Folio ${response.folio}${balance}.`,
    color: 'success',
    actions: [{ label: 'Ver pedido', onClick: () => void router.push({ name: 'pos-sale-detail', params: { id } }) }],
  })
}

/**
 * The errors only an order charge answers (handoff 36 §1 checks, nothing was
 * written). A missing / expired / stale selection closes the sheet, quotes again
 * and selects again before the next charge; a total out of range or the legacy
 * delivery flag stay in the sheet. Every other code keeps the counter handling.
 */
function handleOrderChargeError(saleId: string, code: string, message: string) {
  if (code === 'TOTAL_OUT_OF_RANGE' || code === 'DELIVERY_FLAG_CONFLICT') {
    inlineAmountError.value = message
    return
  }
  paymentModalOpen.value = false
  if (code === 'CUSTOMER_REQUIRED_FOR_ORDER') {
    void queryClient.invalidateQueries({ queryKey: saleQueryKeys.drafts(tenantId.value) })
    toast.add({
      title: 'Cobro no completado',
      description: message,
      color: 'error',
      actions: [{ label: 'Asignar cliente', onClick: handleOpenCustomerAssignment }],
    })
    return
  }
  if (posOrder.active && posOrder.saleId === saleId) posOrder.recoverFromCharge(code, message)
  toast.add({ title: 'Cobro no completado', description: message, color: 'warning' })
}

const isChargeTemporarilyBlocked = computed(() => Date.now() < inFlightUntil.value)
const activeDraftId = computed(() => activeDraft.value?.id ?? '')
const {
  assignCustomer,
  unassignCustomer,
  clearShippingAddress,
  isPending: isCustomerMutationPending,
} = useDraftCustomerAssignment(activeDraftId)

// Handoff 27 §5.2: ACTIVE pets of the draft customer for the line pet picker, and its write.
const { pets: customerPets, canReadPets, setLinePet } = useDraftLinePets(
  activeDraftId,
  () => activeDraft.value?.customer?.id ?? null,
)

// ── Lifecycle ─────────────────────────────────────────────────────────────────

let initDone = false

// ── Image map (client-side, keyed by productId or productId:variantId) ─────

const itemImageMap = ref<Record<string, string>>({})

// odd D6: the tab another screen asked for («Convertir en venta», «Ver venta» write the draft id
// to `POS_ACTIVE_TAB_STORAGE_KEY` and open this route). Read once, when this view starts without a
// tab. Rule: the requested id wins as soon as it is in the drafts list; while it is not, nothing
// else is selected (a stale cached list must not open another draft) and the list is reread once;
// only when that fresh read confirms it is absent does the normal fallback (first draft) apply.
let requestedTabId: string | null = activeTabId.value
  ? null
  : localStorage.getItem(POS_ACTIVE_TAB_STORAGE_KEY)
let requestedTabCheck: 'idle' | 'reading' | 'done' = 'idle'

async function confirmRequestedTab() {
  requestedTabCheck = 'reading'
  try {
    await refetchDrafts()
  } catch {
    // A failed read cannot confirm the draft: fall back below like an absent one.
  }
  requestedTabCheck = 'done'
  await syncActiveTab(drafts.value)
}

// Restore active tab and hydrate images whenever drafts become available
// This handles: initial load, page refresh, AND navigating back to this route
async function syncActiveTab(currentDrafts: Sale[]) {
  // Skip while still loading
  if (isLoadingList.value) return

  if (requestedTabId) {
    if (currentDrafts.some((d) => d.id === requestedTabId)) {
      activeTabId.value = requestedTabId
      requestedTabId = null
    } else if (requestedTabCheck !== 'done') {
      if (requestedTabCheck === 'idle') void confirmRequestedTab()
      return
    } else {
      requestedTabId = null
    }
  }

  if (currentDrafts.length === 0 && !initDone) {
    initDone = true
    try {
      await openNewTab()
    } catch (error) {
      const err = error as AxiosError<DomainApiError>
      const message = normalizeApiError(err, 'No se pudo crear la venta inicial').message
      toast.add({ title: 'Error', description: message, color: 'error' })
    }
    return
  }

  // Restore active tab from localStorage (or pick first)
  if (!activeTabId.value || !currentDrafts.some((d) => d.id === activeTabId.value)) {
    const storedTabId = localStorage.getItem(POS_ACTIVE_TAB_STORAGE_KEY)
    const validStoredTab = storedTabId && currentDrafts.some((d) => d.id === storedTabId)
    activeTabId.value = validStoredTab ? storedTabId : (currentDrafts[0]?.id ?? null)
  }

  initDone = true

  // Hydrate images for cart items that don't have one
  if (currentDrafts.length > 0) {
    void hydrateItemImages(currentDrafts)
  }
}

watch(drafts, syncActiveTab, { immediate: true })

// Watch activeTabId and persist to localStorage
watch(activeTabId, (id) => {
  if (id) {
    localStorage.setItem(POS_ACTIVE_TAB_STORAGE_KEY, id)
  }
})

function getImageKey(productId: string, variantId: string | null): string {
  return variantId ? `${productId}:${variantId}` : productId
}

function setImage(key: string, url: string) {
  itemImageMap.value = { ...itemImageMap.value, [key]: url }
}

/** Hydrate images for cart items that don't have one in the map (e.g. after page refresh) */
async function hydrateItemImages(allDrafts: Sale[]) {
  // Collect unique productIds that need image lookup
  const needsLookup = new Set<string>()
  for (const draft of allDrafts) {
    for (const item of draft.items) {
      const key = getImageKey(item.productId, item.variantId)
      if (!itemImageMap.value[key]) {
        needsLookup.add(item.productId)
      }
    }
  }

  if (needsLookup.size === 0) return

  // Fetch product details in parallel to get images
  const collected: Record<string, string> = {}

  const lookups = Array.from(needsLookup).map(async (productId) => {
    try {
      const detail = await saleApi.getProductDetail(productId)

      // Map product-level image
      if (detail.mainImage) {
        collected[productId] = detail.mainImage
      }

      // Map variant-level images
      for (const variant of detail.variants) {
        const varKey = `${productId}:${variant.id}`
        const img = variant.mainImage ?? detail.mainImage
        if (img) {
          collected[varKey] = img
        }
      }
    } catch {
      // Silently skip — product may have been deleted or user lacks permission
    }
  })

  await Promise.allSettled(lookups)

  // Batch update — triggers single re-render
  if (Object.keys(collected).length > 0) {
    itemImageMap.value = { ...itemImageMap.value, ...collected }
  }
}

// ── Handlers ──────────────────────────────────────────────────────────────────

const PRODUCT_ARCHIVED_MESSAGE = 'Este producto está archivado y ya no se puede vender.'

/**
 * Parse "Available: 5, Requested: 10" → "Stock insuficiente. Disponible: 5". Live bulk audit A3: the
 * figures of a bulk product are base units, so they read kg («Solo hay 5.000 kg disponibles; esta
 * venta pediría 10.750 kg.»), never grams.
 */
function parseStockError(message: string, bulk: { scale: number; unit: 'kg' | 'l' } | null = null): string {
  return stockRefusalText(message, bulk)
}

// Restock backorders: the add-item / PATCH response may flag the touched line. Advisory only (the line is
// saved), so a warning toast, never an error and never «sin stock». Not stored anywhere.
// Live audit M5: the warning also stays on its cart line (the toast alone covered «Cobrar»).
const lineStockNotices = useLineStockNotices(drafts)
provide(SALE_LINE_STOCK_NOTICE_KEY, lineStockNotices.noticeOf)

function notifyStockWarnings(sale: Sale | undefined, touchedItemId?: string): void {
  if (!sale) return
  lineStockNotices.record(sale, touchedItemId)
  // Handoff 70 §8.1: also the deferred-sale notice (same union, by `code`).
  for (const notice of stockWarningNoticesOf(sale)) {
    toast.add({ title: notice.title, description: notice.description, color: 'warning' })
  }
}

async function handleAddProduct(
  productId: string,
  variantId: string | null,
  imageUrl: string | null = null,
) {
  // Store image for rendering in sale items
  if (imageUrl) {
    setImage(getImageKey(productId, variantId), imageUrl)
  }

  try {
    notifyStockWarnings(await addItem(productId, variantId, 1))
  } catch (error) {
    // T4h2 (handoff 44 §4.1): adding units onto a custom-priced / manually discounted line can need
    // a manager, and POST …/items takes no approval. Never retried: the quantity PATCH carries it.
    if (readApprovalRequired(error)) {
      toast.add({ title: 'Necesita autorización', description: ADD_UNITS_NEEDS_APPROVAL, color: 'warning' })
      return
    }
    toast.add({ title: addItemErrorTitle(error), description: addItemErrorMessage(error), color: 'error' })
  }
}

/**
 * UX audit 3.7 (system «Toast en POS»): a refused add (stock, bulk code) says what happened in its
 * title, never a bare «Error»; an archived product and an unknown failure keep their own message.
 */
function addItemErrorTitle(error: unknown): string {
  const err = error as AxiosError<DomainApiError>
  if (err.response?.status === 422 && err.response.data?.error !== 'PRODUCT_ARCHIVED') return 'No se pudo agregar el producto'
  return 'Error'
}

/** The add-item refusal in clear Spanish: bulk codes (handoff 73 §9.4), archived product, stock. */
function addItemErrorMessage(error: unknown, displayUnit: BulkAddTarget['displayUnit'] | null = null): string {
  const bulk = bulkLineErrorMessage(error, displayUnit)
  if (bulk) return bulk
  if (readApprovalRequired(error)) return ADD_UNITS_NEEDS_APPROVAL
  {
    const err = error as AxiosError<DomainApiError>
    // PRODUCTOS-08 (handoff 58): a new line for an archived product.
    if (err.response?.status === 422 && err.response.data?.error === 'PRODUCT_ARCHIVED') return PRODUCT_ARCHIVED_MESSAGE
    if (err.response?.status === 422) {
      return parseStockError(err.response?.data?.message ?? 'Stock insuficiente', displayUnit ? { scale: 1000, unit: displayUnit } : null)
    }
    return normalizeApiError(err, 'No se pudo agregar el producto').message
  }
}

// ── bulk-selling T2 (handoff 73 §9.1): Peso / Monto / Presentación ──────────
const bulkAddTarget = shallowRef<BulkAddTarget | null>(null)
const bulkAddOpen = ref(false)
/** T5 (handoff 73 §9.3): the sale's list when it is not PUBLICO, read when the dialog opens. */
const bulkAddPriceListName = ref<string | null>(null)

/** The active sale's list name when it is not PUBLICO (the catalog and the search only know PUBLICO). */
function activeNonPublicPriceListName(): string | null {
  const lists = queryClient.getQueryData?.<GlobalPriceList[]>(productQueryKeys.globalPriceLists()) ?? []
  return nonPublicPriceListName(activeDraft.value?.globalPriceListId ?? null, lists)
}

function handleAddBulkProduct(target: BulkAddTarget) {
  if (target.imageUrl) setImage(getImageKey(target.productId, target.variantId), target.imageUrl)
  bulkAddTarget.value = target
  bulkAddPriceListName.value = activeNonPublicPriceListName()
  bulkAddOpen.value = true
}

/** The dialog's one request; a refusal comes back as its message and the dialog stays open. */
async function submitBulkAdd(choice: BulkQuantityChoice): Promise<void> {
  const target = bulkAddTarget.value
  if (!target) return
  try {
    notifyStockWarnings(await addBulkItem(target.productId, target.variantId, choice))
  } catch (error) {
    throw new Error(addItemErrorMessage(error, target.displayUnit))
  }
}

// Entry points that only know ids («Vender ahora», global search): the POS product (posProductLookup:
// cached briefly, dropped on a conversion) says whether it is bulk. A failed lookup never adds (a unit
// add of a bulk product is 1 gram): it says so, and the next try asks again.
async function addProductResolvingBulk(productId: string, variantId: string | null) {
  const lookup = await lookupPosProduct(productId)
  if (!lookup.ok) {
    toast.add({ title: 'No se agregó el producto', description: LOOKUP_FAILED_MESSAGE, color: 'error' })
    return
  }
  const bulk = bulkTargetOf(lookup.item, variantId)
  if (bulk) handleAddBulkProduct(bulk)
  else await handleAddProduct(productId, variantId)
}

/** A scanned presentation code adds one package of it. */
async function handleAddPresentation(productId: string, variantId: string | null, presentationId: string) {
  try {
    const sale = await addBulkItem(productId, variantId, { mode: 'presentation', presentationId, packages: 1 })
    notifyStockWarnings(sale)
    // Live bulk audit B2: the pack often merges into its line; say what was added.
    const line = sale?.items.find((item) => item.presentation?.id === presentationId)
    if (line?.presentation) toast.add({ title: `+1 ${line.presentation.name}`, color: 'success' })
  } catch (error) {
    toast.add({ title: addItemErrorTitle(error), description: addItemErrorMessage(error), color: 'error' })
  }
}

async function handleUpdateQty(itemId: string, quantity: number | LineQuantityBody) {
  try {
    notifyStockWarnings(await updateQty(itemId, quantity), itemId)
  } catch (error) {
    // T4h2 (handoff 44 §4.1): the line has a manual price or discount over the threshold at the
    // new quantity. The manager step re-sends the same body once; the stepper keeps the server value.
    // Handoff 73 §9.1: a bulk line re-sends its own `quantityKg` / `amountCents` body.
    const details = readApprovalRequired(error)
    if (details) {
      qtyApproval.value = { itemId, details, body: typeof quantity === 'number' ? { quantity } : quantity }
      qtyApprovalOpen.value = true
      return
    }
    // zero-price-lines T3 (handoff 67 S4): a gift covers only its pieces; raising them is refused.
    if (isGiftQuantityLocked(error)) {
      const item = activeDraft.value?.items.find((line) => line.id === itemId)
      toast.add({
        title: 'No se pudo cambiar la cantidad',
        description: giftQuantityLockedMessage(item ? saleLineLabel(item) : 'Este producto'),
        color: 'warning',
      })
      return
    }
    const item = activeDraft.value?.items.find((line) => line.id === itemId)
    const bulkMessage = bulkLineErrorMessage(error, item?.displayUnit ?? null)
    const err = error as AxiosError<DomainApiError>
    if (bulkMessage) {
      toast.add({ title: 'No se pudo cambiar la cantidad', description: bulkMessage, color: 'error' })
    } else if (err.response?.status === 422) {
      const message = err.response?.data?.message ?? 'Stock insuficiente'
      toast.add({
        title: 'No se pudo cambiar la cantidad',
        description: parseStockError(message, item ? lineStockUnit(item) : null),
        color: 'error',
      })
    } else {
      const message = normalizeApiError(err, 'No se pudo actualizar la cantidad').message
      toast.add({ title: 'Error', description: message, color: 'error' })
    }
    // No re-throw: an emit handler's rejection goes nowhere (SaleItemRow cannot await it) and only
    // surfaced as an unhandled error. SaleItemRow falls back to the server quantity on its own
    // once the cart stops updating (T4h2).
  }
}

/**
 * Verify L3: a weight line's Peso / Monto change, awaited by its dialog. A refusal comes back as the
 * clear message (shown inline, the dialog stays open); a change that needs a manager hands over to the
 * approval dialog (the same one the stepper uses) and closes the Peso / Monto dialog.
 */
async function submitLineQuantity(itemId: string, body: LineQuantityBody): Promise<void> {
  try {
    // Live audit M5: the touched line's notice clears when it comes back without a warning.
    notifyStockWarnings(await updateQty(itemId, body), itemId)
  } catch (error) {
    const details = readApprovalRequired(error)
    if (details) {
      qtyApproval.value = { itemId, details, body }
      qtyApprovalOpen.value = true
      return
    }
    const item = activeDraft.value?.items.find((line) => line.id === itemId)
    if (isGiftQuantityLocked(error)) {
      throw new Error(giftQuantityLockedMessage(item ? saleLineLabel(item) : 'Este producto'))
    }
    const bulkMessage = bulkLineErrorMessage(error, item?.displayUnit ?? null)
    if (bulkMessage) throw new Error(bulkMessage)
    const err = error as AxiosError<DomainApiError>
    if (err.response?.status === 422) {
      throw new Error(parseStockError(err.response?.data?.message ?? 'Stock insuficiente', item ? lineStockUnit(item) : null))
    }
    throw new Error(normalizeApiError(err, 'No se pudo actualizar la cantidad').message)
  }
}

// ── T4h2 (handoff 44 §4.1): manager approval of a quantity change ──────────
const ADD_UNITS_NEEDS_APPROVAL =
  'Este producto ya está en la venta con precio manual o descuento. Para agregar más, cambia la cantidad en su línea y pide la autorización del gerente.'

const qtyApproval = shallowRef<{
  itemId: string
  details: ApprovalRequiredDetails
  body: UpdateQtyPayload
} | null>(null)
const qtyApprovalOpen = ref(false)

/** The dialog's one re-send: the same `{ quantity }` plus `reason` + `approval` (PIN never stored here). */
async function sendQtyApproval(body: object): Promise<unknown> {
  const pending = qtyApproval.value
  if (!pending) throw new Error('No pending quantity approval')
  // Handoff 73 §9.1: the quantity part may be `quantity`, `quantityKg` or `amountCents`.
  const { reason, approval, ...quantityBody } = body as UpdateQtyPayload
  const quantity = 'quantity' in quantityBody ? quantityBody.quantity : (quantityBody as LineQuantityBody)
  const sale = await updateQty(pending.itemId, quantity, { reason, approval })
  // Live audit M5: the approved line's notice follows it (cleared when it comes back without a warning).
  notifyStockWarnings(sale, pending.itemId)
  return sale
}

function onQtyApprovalOpen(open: boolean) {
  qtyApprovalOpen.value = open
  if (!open) qtyApproval.value = null
}

// The pending line belongs to the active sale: switching sales drops the request.
watch(activeTabId, () => onQtyApprovalOpen(false))

async function handleClearItems() {
  try {
    await clearItems()
    toast.add({ title: 'Venta vaciada', color: 'success' })
  } catch (error) {
    const err = error as AxiosError<DomainApiError>
    const message = normalizeApiError(err, 'No se pudo vaciar la venta').message
    toast.add({ title: 'Error', description: message, color: 'error' })
  }
}

async function handleSubmitPriceOverride(itemId: string, payload: OverrideItemPricePayload) {
  try {
    await updateItemPrice(itemId, payload)
  } catch (error) {
    // T4h1: the manager dialog explains approval errors inline; no raw-code toast over it.
    if (isApprovalFlowError(error)) throw error
    const err = error as AxiosError<DomainApiError>
    // Verify L4 (handoff 73 §9.3): a price list on a presentation line is explained, never a raw code.
    const message = bulkLineErrorMessage(error) ?? normalizeApiError(err, 'No se pudo aplicar el cambio de precio').message
    toast.add({ title: 'Error', description: message, color: 'error' })
    throw error
  }
}

async function handleApplyDiscount(itemId: string, payload: ApplyItemDiscountPayload) {
  try {
    await applyItemDiscount(itemId, payload)
  } catch (error) {
    // T4h1: the manager dialog explains approval errors inline; no raw-code toast over it.
    if (isApprovalFlowError(error)) throw error
    const err = error as AxiosError<DomainApiError>
    const message = normalizeApiError(err, 'No se pudo aplicar el descuento').message
    toast.add({ title: 'Error', description: message, color: 'error' })
    throw error
  }
}

async function handleRemoveDiscount(itemId: string) {
  try {
    await removeItemDiscount(itemId)
  } catch (error) {
    const err = error as AxiosError<DomainApiError>
    const message = normalizeApiError(err, 'No se pudo quitar el descuento').message
    toast.add({ title: 'Error', description: message, color: 'error' })
    throw error
  }
}

async function handleRemoveItem(itemId: string) {
  try {
    await removeItem(itemId)
  } catch (error) {
    const err = error as AxiosError<DomainApiError>
    const message = normalizeApiError(err, 'No se pudo eliminar el producto').message
    toast.add({ title: 'Error', description: message, color: 'error' })
    throw error
  }
}

async function handleApplyGlobalDiscount(payload: ApplyGlobalDiscountPayload) {
  try {
    const result = await applyGlobalDiscount(payload)
    if (result.skippedItems.length > 0) {
      const alreadyDiscounted = result.skippedItems.filter(
        (s) => s.reason === 'ALREADY_DISCOUNTED',
      ).length
      const amountInvalid = result.skippedItems.filter(
        (s) => s.reason === 'DISCOUNT_AMOUNT_INVALID',
      ).length
      // Handoff 67 S4: a gifted line is skipped by the global discount (`reason: "GIFT"`).
      const gifts = result.skippedItems.filter((s) => s.reason === 'GIFT').length
      const parts: string[] = []
      if (alreadyDiscounted > 0) parts.push(`${alreadyDiscounted} ya tenían descuento`)
      if (amountInvalid > 0) parts.push(`${amountInvalid} con precio inferior al monto`)
      if (gifts > 0) parts.push(`${gifts} ${gifts === 1 ? 'es regalo' : 'son regalo'}`)
      toast.add({
        title: 'Descuento aplicado parcialmente',
        description: `${result.skippedItems.length} producto(s) omitidos: ${parts.join(', ')}.`,
        color: 'warning',
      })
    } else {
      toast.add({ title: 'Descuento global aplicado', color: 'success' })
    }
  } catch (error) {
    // T4h1: the manager dialog explains approval errors inline; no raw-code toast over it.
    if (isApprovalFlowError(error)) throw error
    const err = error as AxiosError<DomainApiError>
    const message = normalizeApiError(err, 'No se pudo aplicar el descuento global').message
    toast.add({ title: 'Error', description: message, color: 'error' })
    throw error
  }
}

async function handleRemoveGlobalDiscount() {
  try {
    await removeGlobalDiscount()
    toast.add({ title: 'Descuentos eliminados', color: 'success' })
  } catch (error) {
    const err = error as AxiosError<DomainApiError>
    const message = normalizeApiError(err, 'No se pudo quitar los descuentos').message
    toast.add({ title: 'Error', description: message, color: 'error' })
  }
}

// VENTAS-02 (handoff 52 §5): discarding a draft needs update:Sale and only its owner may do it; the
// raw «Insufficient permissions» is replaced by what the cashier can do.
const CLOSE_TAB_FORBIDDEN_MESSAGE =
  'Solo quien abrió esta venta puede descartarla, y tu rol necesita permiso para editar ventas.'

async function handleCloseTab(saleId: string) {
  try {
    await closeTab(saleId)
  } catch (error) {
    const err = error as AxiosError<DomainApiError>
    const description =
      err.response?.status === 403
        ? CLOSE_TAB_FORBIDDEN_MESSAGE
        : normalizeApiError(error, 'Intenta de nuevo en unos segundos.').message
    toast.add({ title: 'No se pudo cerrar la venta', description, color: 'error' })
  }
}

// ── T4a (audit #2): closing a sale tab with content asks first ─────────────
// An empty sale closes at once. A sale with products, a customer or an order
// opens a dialog that says what is lost and offers three ways out: discard
// (danger), save it as a quotation (when allowed and it has products) or keep it.
const closeDialogSaleId = ref<string | null>(null)
const closeDialogOpen = computed({
  get: () => closeDialogSaleId.value !== null,
  set: (open: boolean) => {
    if (!open) closeDialogSaleId.value = null
  },
})
const closeDialogDraft = computed(
  () => drafts.value.find((draft) => draft.id === closeDialogSaleId.value) ?? null,
)

function draftCustomerName(draft: Sale): string {
  const customer = draft.customer
  return customer ? [customer.firstName, customer.lastName ?? ''].join(' ').trim() : ''
}

function hasSaleContent(draft: Sale): boolean {
  return draft.items.length > 0 || !!draft.customer || !!draft.deliveryMethod
}

const closeDialogTitle = computed(() => {
  const draft = closeDialogDraft.value
  if (!draft) return 'Cerrar venta'
  const customer = draftCustomerName(draft)
  return customer ? `¿Cerrar la venta de ${customer}?` : `¿Cerrar ${tabLabels.value[draft.id] ?? 'la venta'}?`
})

const closeDialogDescription = computed(() => {
  const draft = closeDialogDraft.value
  if (!draft) return ''
  const parts: string[] = []
  const count = draft.items.length
  if (count > 0) {
    parts.push(
      `${count} ${count === 1 ? 'producto' : 'productos'} (${formatCents(draft.totalCents ?? 0)})`,
    )
  }
  const customer = draftCustomerName(draft)
  if (customer && count > 0) parts.push(`el cliente ${customer}`)
  if (draft.deliveryMethod) parts.push('un pedido sin cobrar')
  const content = parts.length > 0 ? `Tiene ${parts.join(', ')}.` : `Tiene asignado al cliente ${customer}.`
  return `${content} Si la cierras se descarta y no se puede recuperar.`
})

const canQuoteClosingSale = computed(
  () => canConvertToQuotation.value && (closeDialogDraft.value?.items.length ?? 0) > 0,
)

function requestCloseTab(saleId: string) {
  const draft = drafts.value.find((d) => d.id === saleId)
  if (!draft || !hasSaleContent(draft)) {
    void handleCloseTab(saleId)
    return
  }
  closeDialogSaleId.value = saleId
}

function confirmDiscardClosingSale() {
  const saleId = closeDialogSaleId.value
  closeDialogSaleId.value = null
  if (saleId) void handleCloseTab(saleId)
}

function quoteClosingSale() {
  // T4g (L13): same guard as openSaleToQuotation — wait for the pending change to land.
  if (isMutating.value) return
  const draft = closeDialogDraft.value
  closeDialogSaleId.value = null
  if (!draft || !canConvertToQuotation.value || draft.items.length === 0) return
  quotationDialogSaleId.value = draft.id
  quotationDialogItemCount.value = draft.items.length
  quotationDialogOpen.value = true
}

/** Opens a new sale tab; resolves true only when it was created (a failure is toasted here). */
async function createTab(): Promise<boolean> {
  try {
    await openNewTab()
    return true
  } catch (error) {
    const err = error as AxiosError<DomainApiError>
    const message = normalizeApiError(err, 'No se pudo crear una nueva venta').message
    toast.add({ title: 'Error', description: message, color: 'error' })
    return false
  }
}

async function handleCreateTab() {
  await createTab()
}

// ── zero-price-lines (handoff 67): per-line manager approvals ──────────────
// T2 (S3): «Pedir autorización» on a line without price holds the approval for the next charge.
// T3 (S4): «Regalar» posts the gift with the approval; «Quitar regalo» needs no PIN.
// One manager dialog serves both; the rows reach it through SALE_LINE_ZERO_PRICE_KEY.
const unpricedLineApprovals = useUnpricedLineApprovals(drafts)
const canGiftLines = useSaleLineGiftPermission()

interface LineApprovalRequest {
  saleId: string
  itemId: string
  kind: 'unpriced' | 'gift'
  productLabel: string
  amountCents: number
}
const lineApproval = shallowRef<LineApprovalRequest | null>(null)
const lineApprovalOpen = ref(false)
const lineApprovalLine = computed(() => {
  const pending = lineApproval.value
  return pending ? { kind: pending.kind, productLabel: pending.productLabel, amountCents: pending.amountCents } : undefined
})

function openLineApproval(request: LineApprovalRequest) {
  lineApproval.value = request
  lineApprovalOpen.value = true
}

function onLineApprovalOpen(open: boolean) {
  lineApprovalOpen.value = open
  if (!open) lineApproval.value = null
}

watch(activeTabId, () => onLineApprovalOpen(false))

/** The dialog's one send. S3 only holds the approval (a fresh copy); S4 posts the gift. */
async function sendLineApproval(body: object, context?: { approverName: string }): Promise<unknown> {
  const pending = lineApproval.value
  if (!pending) throw new Error('No pending line approval')
  const { approval, reason } = body as { approval: ManagerApproval; reason?: string }
  if (pending.kind === 'unpriced') {
    unpricedLineApprovals.hold(pending.saleId, pending.itemId, approval, context?.approverName ?? '', reason)
    return null
  }
  try {
    const sale = await giftItem(pending.saleId, pending.itemId, body as GiftSaleItemPayload)
    toast.add({ title: 'Regalo aplicado', description: `«${pending.productLabel}» va como regalo.`, color: 'success' })
    return sale
  } catch (error) {
    // Approval errors go back to the dialog, which drops the serialized request itself. Any other
    // failure ends here: the axios error (kept as the mutation error) loses its PIN now (risk item 2).
    if (isApprovalFlowError(error)) throw error
    scrubApprovalRequest(body as GiftSaleItemPayload, error)
    onLineApprovalOpen(false)
    const cause = readGiftNotApplicable(error)
    if (cause === 'ALREADY_GIFTED') {
      await queryClient.invalidateQueries({ queryKey: saleQueryKeys.drafts(tenantId.value) })
    }
    toast.add({
      title: 'No se pudo regalar',
      description: cause
        ? giftNotApplicableMessage(cause, pending.productLabel)
        : normalizeApiError(error, 'Intenta de nuevo en unos segundos.').message,
      color: cause ? 'warning' : 'error',
    })
    return null
  }
}

async function handleRemoveGift(saleId: string, itemId: string) {
  try {
    await removeGift(saleId, itemId)
  } catch (error) {
    toast.add({
      title: 'No se pudo quitar el regalo',
      description: normalizeApiError(error, 'Intenta de nuevo en unos segundos.').message,
      color: 'error',
    })
  }
}

provide(SALE_LINE_ZERO_PRICE_KEY, {
  lineState: unpricedLineApprovals.lineState,
  requestApproval: (saleId, item) =>
    openLineApproval({ saleId, itemId: item.id, kind: 'unpriced', productLabel: saleLineLabel(item), amountCents: 0 }),
  withdrawApproval: unpricedLineApprovals.withdraw,
  canGift: () => canGiftLines.value,
  requestGift: (saleId, item) =>
    openLineApproval({
      saleId,
      itemId: item.id,
      kind: 'gift',
      productLabel: saleLineLabel(item),
      // Handoff 73 §2: a weight line's amount is per kg, rounded half up (never price × grams).
      amountCents: lineGrossCents(item.prePriceCentsBeforeDiscount ?? item.unitPriceCents, item),
    }),
  removeGift: (saleId, itemId) => void handleRemoveGift(saleId, itemId),
  approvalLost: unpricedLineApprovals.approvalLost,
})

// D9 (backend handoff 52 §2): a $0.00 total is charged only with a manager approval
// (`reason` + `approval`). The dialog re-sends the same charge body with them, under a new key.
const zeroTotalApproval = shallowRef<{ saleId: string; body: ChargeSalePayload; error?: string } | null>(null)
const zeroTotalApprovalOpen = ref(false)

function openZeroTotalApproval(saleId: string, payload: ChargeSalePayload, error?: string) {
  zeroTotalApproval.value = { saleId, body: withoutChargeApprovals(payload) as ChargeSalePayload, error }
  zeroTotalApprovalOpen.value = true
}

function onZeroTotalApprovalOpen(open: boolean) {
  zeroTotalApprovalOpen.value = open
  const saleId = zeroTotalApproval.value?.saleId
  if (!open) zeroTotalApproval.value = null
  if (!open && saleId) forgetChargeApprovalsUnlessPending(saleId)
}

// reserved-stock T2 (handoff 70 §8.1–§8.2): a counter charge answered 409
// STOCK_RESERVED_FOR_DEFERRED_SALE. With BLOCK it only explains the figures; with ALLOW_WITH_PIN a
// manager may approve, and the dialog re-sends the SAME charge body plus `reservedStockApproval`
// under a new key. The PIN lives only in the body built by the dialog; it is blanked (and the axios
// request dropped) once the request ends, success or failure.
const reservedStockApproval = shallowRef<{
  saleId: string
  body: ChargeSalePayload
  figures: ReservedForDeferredSale
  error?: string
} | null>(null)
const reservedStockApprovalOpen = ref(false)

function onReservedStockApprovalOpen(open: boolean) {
  reservedStockApprovalOpen.value = open
  const saleId = reservedStockApproval.value?.saleId
  if (!open) reservedStockApproval.value = null
  if (!open && saleId) forgetChargeApprovalsUnlessPending(saleId)
}

function reservedStockBlocked(figures: ReservedForDeferredSale, title = 'Stock apartado') {
  paymentModalOpen.value = false
  void queryClient.invalidateQueries({ queryKey: saleQueryKeys.drafts(tenantId.value) })
  toast.add({
    title,
    description: `${reservedForDeferredSaleMessage(figures)} ${RESERVED_STOCK_BLOCKED_HINT}`,
    color: 'warning',
  })
}

function handleReservedStockConflict(
  saleId: string,
  payload: ChargeSalePayload,
  figures: ReservedForDeferredSale,
  error?: string,
) {
  freshKeySignal.value += 1
  if (!figures.pinOverrideAllowed) {
    forgetCharge(saleId)
    reservedStockBlocked(figures)
    return
  }
  stepOf(saleId).reservedStock = figures
  // The dialog gets the sheet's own body: never a PIN (every approval is added again at send time).
  reservedStockApproval.value = { saleId, body: withoutChargeApprovals(payload) as ChargeSalePayload, figures, error }
  reservedStockApprovalOpen.value = true
}

// customer-credit T1 (handoff 72 §5.2–§5.3): a charge that leaves debt answered 422 CREDIT_DISABLED /
// CREDIT_LIMIT_EXCEEDED / CREDIT_OVERDUE. Without `pinOverrideAllowed` the sheet explains it and stays
// open (charge more, or in full); with it a manager may approve and the dialog re-sends the SAME
// charge body plus `creditApproval` under a new key. Same PIN hygiene as reserved stock.
const creditApprovalRequest = shallowRef<{
  saleId: string
  body: ChargeSalePayload
  figures: CreditRefusal
  error?: string
} | null>(null)
const creditApprovalOpen = ref(false)

function onCreditApprovalOpen(open: boolean) {
  creditApprovalOpen.value = open
  const saleId = creditApprovalRequest.value?.saleId
  if (!open) creditApprovalRequest.value = null
  if (!open && saleId) forgetChargeApprovalsUnlessPending(saleId)
}

function handleCreditRefusal(saleId: string, payload: ChargeSalePayload, refusal: CreditRefusal, error?: string) {
  // Handoff 52 §2: after a 422 the next attempt carries a NEW Idempotency-Key.
  freshKeySignal.value += 1
  if (!refusal.pinOverrideAllowed) {
    forgetCharge(saleId)
    paymentModalOpen.value = true
    inlineAmountError.value = creditRefusalMessage(refusal)
    return
  }
  stepOf(saleId).credit = refusal
  creditApprovalRequest.value = { saleId, body: withoutChargeApprovals(payload) as ChargeSalePayload, figures: refusal, error }
  creditApprovalOpen.value = true
}

// Combined approvals (handoff 52 §2 + 70 §8.2 + 72 §5.2): one charge may need the $0.00 total, the
// reserved stock and the credit approvals. The ones already granted are kept (non-reactive, see the
// composable) while the next is asked, and are forgotten once the charge ends or the cashier cancels.
const chargeApprovals = useChargeApprovalChain()

/**
 * What a charge step needs to be asked again (handoff 72 §14): the 409/422 figures and who approved
 * each step. No secret here (the PINs live only in the chain).
 */
interface ChargeStepInfo {
  reservedStock?: ReservedForDeferredSale
  credit?: CreditRefusal
  approvers: Partial<Record<ChargeApprovalKind, string>>
}
const chargeSteps = new Map<string, ChargeStepInfo>()

function stepOf(saleId: string): ChargeStepInfo {
  let info = chargeSteps.get(saleId)
  if (!info) {
    info = { approvers: {} }
    chargeSteps.set(saleId, info)
  }
  return info
}

/** Forget everything kept for a charge of this sale: the held approvals and their step info. */
function forgetCharge(saleId: string) {
  chargeApprovals.drop(saleId)
  chargeSteps.delete(saleId)
}

// Verify L2 (MEDIUM): a tab switch (or a drafts refetch that moves the active tab) ends the charge
// in progress: its approval steps close and every approval kept for it is forgotten.
watch(activeTabId, (_current, previous) => {
  closeChargeApproval('zeroTotal')
  closeChargeApproval('reservedStock')
  closeChargeApproval('credit')
  if (previous) forgetCharge(previous)
})

function chargeApprovalPending(saleId: string): boolean {
  return [zeroTotalApproval.value, reservedStockApproval.value, creditApprovalRequest.value].some(
    (pending) => pending?.saleId === saleId,
  )
}

/** A dialog closed: unless another approval step of the same charge just opened, forget the chain. */
function forgetChargeApprovalsUnlessPending(saleId: string) {
  if (!chargeApprovalPending(saleId)) forgetCharge(saleId)
}

type ChargeApprovalKind = 'zeroTotal' | 'reservedStock' | 'credit'

/** Close a step. `keepChain`: the kept approvals stay for the next charge (handoff 72 §14, LINE). */
function closeChargeApproval(kind: ChargeApprovalKind, keepChain = false) {
  if (keepChain) {
    if (kind === 'zeroTotal') { zeroTotalApprovalOpen.value = false; zeroTotalApproval.value = null }
    else if (kind === 'reservedStock') { reservedStockApprovalOpen.value = false; reservedStockApproval.value = null }
    else { creditApprovalOpen.value = false; creditApprovalRequest.value = null }
    return
  }
  if (kind === 'zeroTotal') onZeroTotalApprovalOpen(false)
  else if (kind === 'reservedStock') onReservedStockApprovalOpen(false)
  else onCreditApprovalOpen(false)
}

const KIND_OF_TARGET: Record<Exclude<ApprovalTarget, 'LINE'>, ChargeApprovalKind> = {
  ZERO_TOTAL: 'zeroTotal',
  RESERVED_STOCK: 'reservedStock',
  CREDIT_LIMIT: 'credit',
}
const FIELD_OF_KIND = { zeroTotal: 'approval', reservedStock: 'reservedStockApproval', credit: 'creditApproval' } as const
const PURPOSE_OF_KIND = { zeroTotal: 'PRICE_OVERRIDE', reservedStock: 'RESERVED_STOCK', credit: 'CREDIT_LIMIT' } as const

/**
 * Handoff 72 §14: a PIN failure of an approval KEPT for the charge (not the one just typed). Only that
 * approval is dropped, the others stay, and its step opens again with the specific message. Returns
 * false when the step cannot be asked again (its figures are unknown).
 */
function reopenFailedStep(saleId: string, failing: ChargeApprovalKind, base: ChargeSalePayload, error: unknown): boolean {
  const parsed = readApprovalError(error)
  const info = stepOf(saleId)
  chargeApprovals.forget(saleId, FIELD_OF_KIND[failing])
  const message = parsed
    ? approvalErrorMessage(parsed, { approverName: info.approvers[failing], purpose: PURPOSE_OF_KIND[failing] })
    : undefined
  if (failing === 'zeroTotal') {
    openZeroTotalApproval(saleId, base, message)
    return true
  }
  if (failing === 'reservedStock' && info.reservedStock) {
    handleReservedStockConflict(saleId, base, { ...info.reservedStock, pinOverrideAllowed: true }, message)
    return true
  }
  if (failing === 'credit' && info.credit) {
    handleCreditRefusal(saleId, base, { ...info.credit, pinOverrideAllowed: true }, message)
    return true
  }
  return false
}

function pendingChargeApproval(kind: ChargeApprovalKind): { saleId: string } | null {
  if (kind === 'zeroTotal') return zeroTotalApproval.value
  if (kind === 'reservedStock') return reservedStockApproval.value
  return creditApprovalRequest.value
}

/** The approval typed in the dialog of this kind (the one an approval error is first about). */
function dialogApprovalOf(kind: ChargeApprovalKind, sent: ChargeSalePayload): ManagerApproval | undefined {
  if (kind === 'zeroTotal') return sent.approval
  if (kind === 'reservedStock') return sent.reservedStockApproval
  return sent.creditApproval
}

/** Drop every held approval of the charge: line approvals (handoff 67) and the chain. */
function dropAllChargeApprovals(saleId: string) {
  unpricedLineApprovals.withdrawAll(saleId)
  forgetCharge(saleId)
}

/**
 * The one re-send of a charge approval dialog ($0.00 total, reserved stock, credit). Every approval
 * held for the charge (line approvals and the chain) goes with it as fresh copies; their PINs and the
 * axios request are dropped once it ends. Approval errors go back to the dialog unless the verdict
 * shows a held PIN is involved; a refusal that needs ANOTHER approval keeps the granted ones and opens
 * the next step; any other outcome is handled by the charge error path.
 */
async function sendChargeApproval(
  kind: ChargeApprovalKind,
  body: object,
  context?: { approverName: string },
): Promise<unknown> {
  const pending = pendingChargeApproval(kind)
  if (!pending) throw new Error('No pending charge approval')
  const saleId = pending.saleId
  if (context?.approverName) stepOf(saleId).approvers[kind] = context.approverName
  const chargingOrder = posOrder.active && posOrder.saleId === saleId
  // Handoff 67 S5: line PINs are added here, never to the dialog's props.
  const sent = chargeApprovals.attach(
    saleId,
    unpricedLineApprovals.withLineApprovals(saleId, body as ChargeSalePayload),
  ) as ChargeSalePayload
  let failure: unknown
  try {
    const storeCreditCustomer = storeCreditCustomerOf(saleId, sent)
    const response = await chargeDraft(saleId, sent, newIdempotencyKey())
    forgetCharge(saleId)
    await applyChargeSuccess(saleId, response, chargingOrder, storeCreditCustomer)
    if (sent.reservedStockApproval) {
      // Another deferred sale lost units: its «Falta stock» and every stock reading changed.
      void queryClient.invalidateQueries({ queryKey: saleQueryKeys.confirmedPrefix(tenantId.value) })
      invalidateStockReadings(queryClient, tenantId.value)
      toast.add({ title: 'Stock apartado vendido', description: RESERVED_STOCK_APPROVED_MESSAGE, color: 'warning' })
    }
    return response
  } catch (error) {
    failure = error
    const base = withoutChargeApprovals(sent) as ChargeSalePayload
    // Handoff 72 §14: the server names the failing approval; attribute the error to exactly it.
    const target = readApprovalTarget(error)
    if (target?.target === 'LINE') {
      // Lines are checked first, so the approvals of this charge stay for the next attempt; only the
      // reported lines are dropped (the cashier asks for them again in the cart).
      chargeApprovals.keep(saleId, sent)
      closeChargeApproval(kind, true)
      await handleChargeError(saleId, error, sent)
      return null
    }
    if (target && KIND_OF_TARGET[target.target] !== kind) {
      chargeApprovals.keep(saleId, sent)
      const reopened = reopenFailedStep(saleId, KIND_OF_TARGET[target.target], base, error)
      if (!reopened) {
        dropAllChargeApprovals(saleId)
        toast.add({ title: 'Autorización no válida', description: APPROVAL_ASK_AGAIN, color: 'warning' })
      }
      freshKeySignal.value += 1
      closeChargeApproval(kind)
      return null
    }
    // The dialog's own approval failed: it explains it and keeps every other approval.
    if (target) throw error
    if (isApprovalFlowError(error)) {
      const verdict = lineApprovalVerdict(sent, error, dialogApprovalOf(kind, sent))
      // Same approver + PIN everywhere: every held PIN is known wrong. They are dropped (never
      // re-sent, so no attempts are burnt on retries) and the cashier asks for them again.
      if (verdict.kind === 'shared') {
        dropAllChargeApprovals(saleId)
        closeChargeApproval(kind)
        paymentModalOpen.value = false
        freshKeySignal.value += 1
        toast.add({ title: 'Autorización no válida', description: verdict.message, color: 'warning' })
        return null
      }
      // The failing PIN cannot be named: neutral message, nothing dropped, and a way out that drops
      // the held approvals (asked again) instead of re-sending them blindly.
      if (verdict.kind === 'ambiguous') {
        throw new ApprovalDialogError(verdict.message, {
          label: verdict.actionLabel,
          run: () => dropAllChargeApprovals(saleId),
        })
      }
      // Every other approval error stays in the dialog (retry without closing).
      throw error
    }
    // Another approval is needed for the same charge: keep what was granted (before the PINs are
    // blanked below) and ask the next one. Never «ajusta las cantidades» when a PIN can solve it.
    // Doc 72 §13 / verify L2 LOW-2: the $0.00 step can appear after another step's re-send.
    if (kind !== 'zeroTotal' && readChargeCode(error) === 'ZERO_TOTAL_APPROVAL_REQUIRED') {
      chargeApprovals.keep(saleId, sent)
      freshKeySignal.value += 1
      openZeroTotalApproval(saleId, base)
      closeChargeApproval(kind)
      return null
    }
    const reserved = readReservedForDeferredSale(error)
    const credit = readCreditChargeError(error)
    if (reserved && sent.reservedStockApproval) {
      // Already authorized, yet the deferred sales no longer cover it (§8.2): nothing changed.
      forgetCharge(saleId)
      closeChargeApproval(kind)
      freshKeySignal.value += 1
      reservedStockBlocked(reserved, 'Ya no alcanza el stock apartado')
      return null
    }
    if (reserved || credit) {
      // An already authorized credit refused again cannot be fixed with another PIN.
      const refusal = credit && sent.creditApproval ? { ...credit, pinOverrideAllowed: false } : credit
      const asksPin = reserved ? reserved.pinOverrideAllowed : !!refusal?.pinOverrideAllowed
      if (asksPin) chargeApprovals.keep(saleId, sent)
      // The next step opens BEFORE this dialog closes, so closing it does not forget the chain.
      if (reserved) handleReservedStockConflict(saleId, base, reserved)
      else if (refusal) handleCreditRefusal(saleId, base, refusal)
      closeChargeApproval(kind)
      return null
    }
    forgetCharge(saleId)
    closeChargeApproval(kind)
    await handleChargeError(saleId, error, sent)
    return null
  } finally {
    // The dialog blanks its own approval; the held copies, the line PINs and the serialized request
    // of the axios error are dropped here (verify D2).
    scrubApprovalRequest(sent, failure)
    scrubUnpricedLineApprovals(sent, failure)
  }
}

const APPROVAL_ASK_AGAIN = 'Una de las autorizaciones ya no es válida. Vuelve a cobrar para pedirla de nuevo.'

type DialogContext = { approverName: string }
const sendZeroTotalApproval = (body: object, context?: DialogContext) => sendChargeApproval('zeroTotal', body, context)
const sendReservedStockApproval = (body: object, context?: DialogContext) =>
  sendChargeApproval('reservedStock', body, context)
const sendCreditApproval = (body: object, context?: DialogContext) => sendChargeApproval('credit', body, context)

/**
 * Fallback for a charge PIN failure WITHOUT `approvalTarget` (a backend before handoff 72 §14; with
 * it the error is attributed to exactly one approval, see sendChargeApproval). In a charge whose
 * re-send carries more than one credential (held line approvals, approvals kept for the same charge):
 * - `shared`: every credential uses the dialog's approver + PIN, so the one checked is wrong for all;
 * - `ambiguous`: other credentials are involved, the failing PIN is unknown;
 * - `none`: only the dialog's credential, or a code that is not about a PIN (the dialog explains it).
 * Must be called before the PINs are blanked.
 */
type LineApprovalVerdict =
  | { kind: 'none' }
  | { kind: 'shared' | 'ambiguous'; message: string; actionLabel: string }

const ASK_CHARGE_APPROVALS_AGAIN = 'Pedir de nuevo las autorizaciones'

function lineApprovalVerdict(
  sent: ChargeSalePayload,
  error: unknown,
  current: ManagerApproval | undefined,
): LineApprovalVerdict {
  const parsed = readApprovalError(error)
  if (!parsed || parsed.code === 'APPROVAL_REQUIRED' || parsed.code === 'APPROVAL_REASON_REQUIRED') return { kind: 'none' }
  const lines = (sent.unpricedLineApprovals ?? []).map((entry) => entry.approval)
  const kept = [sent.approval, sent.reservedStockApproval, sent.creditApproval].filter(
    (approval): approval is ManagerApproval => !!approval && approval !== current,
  )
  const others = [...lines, ...kept]
  if (others.length === 0) return { kind: 'none' }
  const withLines = lines.length > 0
  const shared = others.every(
    (approval) => approval.approverUserId === current?.approverUserId && approval.pin === current?.pin,
  )
  if (!shared) {
    return {
      kind: 'ambiguous',
      message: ambiguousApprovalMessage(parsed.code),
      actionLabel: withLines ? ASK_LINE_APPROVALS_AGAIN : ASK_CHARGE_APPROVALS_AGAIN,
    }
  }
  const base = approvalErrorMessage(parsed)
  return {
    kind: 'shared',
    message: withLines ? sharedPinDroppedMessage(base) : `${base} Vuelve a cobrar para pedir las autorizaciones de nuevo.`,
    actionLabel: ASK_CHARGE_APPROVALS_AGAIN,
  }
}

/** The total the sheet charges is known to be exactly $0.00 (an unknown total never asks). */
function isKnownZeroTotal(saleId: string): boolean {
  if (posOrder.active && posOrder.saleId === saleId) return posOrder.totalCents === 0
  const draft = drafts.value.find((candidate) => candidate.id === saleId)
  return draft?.totalCents === 0
}

/**
 * T11 verify finding 1: the customer whose store credit a charge spends (read before the charge: the
 * charged draft leaves the cache), or `null` when the charge does not use store credit.
 */
function storeCreditCustomerOf(
  saleId: string,
  payload: ChargeSalePayload,
): { id: string | null; otherBranches?: boolean; parts?: string[] } | null {
  const spends = payload.method === 'store_credit' || usesStoreCredit(payload.payments)
  if (!spends) return null
  const id = drafts.value.find((draft) => draft.id === saleId)?.customer?.id ?? null
  // linked-customers T3b (§9.7): a part from another branch names every part on the receipt.
  if (!usesOtherBranchStoreCredit(payload.payments)) return { id }
  const sources = linkedSourcesOf(saleId) ?? []
  const nameOf = (tenantId: string | undefined) =>
    sources.find((source) => (tenantId ? source.tenantId === tenantId : source.current))?.name ??
    (tenantId ? 'otra sucursal' : 'esta sucursal')
  const parts = (payload.payments ?? [])
    .filter((payment) => payment.method === 'store_credit')
    .map((payment) => storeCreditPartLabel(nameOf((payment as { sourceTenantId?: string }).sourceTenantId), payment.amountCents))
  return { id, otherBranches: true, parts }
}

async function applyChargeSuccess(
  saleId: string,
  response: ChargeSaleResponse,
  chargingOrder: boolean,
  storeCreditCustomer: { id: string | null; otherBranches?: boolean; parts?: string[] } | null = null,
) {
  unpricedLineApprovals.forgetSale(saleId)
  lineStockNotices.forgetSale(saleId)
  forgetCharge(saleId)
  paymentModalOpen.value = false
  latestChargeSuccess.value = response
  latestChargeStoreCreditParts.value = storeCreditCustomer?.parts ?? []
  successModalOpen.value = true
  // customer-credit T1 (handoff 72 §5.1, §6): the WARN policy and a due day past the credit term.
  if (response.creditWarning) {
    toast.add({ title: 'Crédito del cliente', description: creditWarningMessage(response.creditWarning), color: 'warning' })
  }
  if (response.dueDateWarning) {
    toast.add({ title: 'Fecha de vencimiento', description: dueDateWarningMessage(response.dueDateWarning), color: 'warning' })
  }
  // The customer's debt (and so the credit block) changed.
  if (response.debtCents > 0) {
    void queryClient.invalidateQueries({ queryKey: ['customers', tenantId.value, 'detail'] })
  }
  // The charge spent store credit: the customer's balance and movements changed (and the next sheet
  // of that customer reads them).
  if (storeCreditCustomer) refreshStoreCreditReadings(queryClient, tenantId.value, storeCreditCustomer.id)
  // §9.7: another branch's balance moved too (its customer page, every linked balance) and the
  // inter-branch account changed («Centro le debe a Norte»).
  if (storeCreditCustomer?.otherBranches) {
    void queryClient.invalidateQueries({ queryKey: ['customers'] })
    void queryClient.invalidateQueries({ queryKey: interBranchQueryKeys.all(tenantId.value) })
  }
  if (chargingOrder || response.deliveryMethod) notifyOrderCharged(saleId, response)

  // The charged draft is already evicted from cache by useSalesDrafts. Close local tab state too.
  if (activeDraft.value?.id === saleId) {
    activeTabId.value = drafts.value[0]?.id ?? null
  }
  if (drafts.value.length === 0) {
    // Creation errors must not turn a completed charge into a payment failure.
    await handleCreateTab()
  }
}

async function handleChargeDraft(
  saleId: string,
  payload: ChargeSalePayload,
  idempotencyKey: string,
) {
  inlineAmountError.value = null
  chargeStoreCreditRefusal.value = null
  // Handoff 67 order: LINE_PRICE_MISSING is checked before the $0.00 total, so with a line still
  // without approval the charge goes out as is (no manager PIN asked for nothing). S5 (owner decision
  // 2026-12-09): when every line is a gift or an approved line without price, no total PIN either.
  if (
    isKnownZeroTotal(saleId) &&
    !('approval' in payload) &&
    !chargeApprovals.holds(saleId, 'approval') &&
    !unpricedLineApprovals.hasUnapproved(saleId) &&
    !unpricedLineApprovals.allLinesApproved(saleId)
  ) {
    openZeroTotalApproval(saleId, payload)
    return
  }
  const chargingOrder = posOrder.active && posOrder.saleId === saleId
  // Handoff 67 S3: the held line approvals go as fresh copies; so do the approvals kept for this
  // charge (handoff 72 §14: kept when only a line PIN failed). Every PIN is blanked once it ends.
  const sent = chargeApprovals.attach(saleId, unpricedLineApprovals.withLineApprovals(saleId, payload)) as ChargeSalePayload
  let failure: unknown
  try {
    const storeCreditCustomer = storeCreditCustomerOf(saleId, sent)
    const response = await chargeDraft(saleId, sent, idempotencyKey)
    await applyChargeSuccess(saleId, response, chargingOrder, storeCreditCustomer)
  } catch (error) {
    failure = error
    if ((error as AxiosError | null)?.response?.data && readChargeCode(error) === 'ZERO_TOTAL_APPROVAL_REQUIRED') {
      freshKeySignal.value += 1
      openZeroTotalApproval(saleId, payload)
      return
    }
    // Handoff 72 §14: a kept approval of this charge failed; only it is asked again.
    const target = readApprovalTarget(error)
    if (target && target.target !== 'LINE') {
      freshKeySignal.value += 1
      if (!reopenFailedStep(saleId, KIND_OF_TARGET[target.target], payload, error)) {
        forgetCharge(saleId)
        toast.add({ title: 'Autorización no válida', description: APPROVAL_ASK_AGAIN, color: 'warning' })
      }
      return
    }
    const reservedStock = readReservedForDeferredSale(error)
    if (reservedStock) {
      handleReservedStockConflict(saleId, payload, reservedStock)
      return
    }
    const creditRefusal = readCreditChargeError(error)
    if (creditRefusal) {
      handleCreditRefusal(saleId, payload, creditRefusal)
      return
    }
    await handleChargeError(saleId, error, sent)
  } finally {
    scrubApprovalRequest(sent, failure)
    scrubUnpricedLineApprovals(sent, failure)
  }
}

function readChargeCode(error: unknown): string | undefined {
  const code = (error as AxiosError<{ error?: unknown }> | null)?.response?.data?.error
  return typeof code === 'string' ? code : undefined
}

async function handleChargeError(saleId: string, error: unknown, sentBody?: object) {
  // Backend handoff 52 §2: after a 422 the next attempt must carry a NEW Idempotency-Key.
  if ((error as AxiosError | null)?.response?.status === 422) freshKeySignal.value += 1
  // ODD move-user-customer T4 (doc 80 §4.4): the draft's customer moved to another branch. Nothing was
  // charged; the sheet closes and the notice offers «Cambiar cliente» / «Quitar cliente» on this
  // draft. The next charge carries another customer, so it goes with a NEW key.
  const moved = readCustomerMoved(error)
  if (moved) {
    freshKeySignal.value += 1
    forgetCharge(saleId)
    paymentModalOpen.value = false
    const customer = drafts.value.find((draft) => draft.id === saleId)?.customer
    customerMoved.value = {
      saleId,
      branchName: moved.branchName,
      customerName: customer ? [customer.firstName, customer.lastName].filter(Boolean).join(' ') : null,
    }
    return
  }
  // customer-credit T1 (handoff 72 §10): the charge collided with another operation on the same
  // customer. Nothing was saved: the sheet stays open and the next attempt goes with a NEW key.
  // linked-customers T3b (§9.7): with linked store credit, every refusal is said in the open sheet,
  // the drafts reload (fresh per-branch balances) and the next confirm goes with a new key. Nothing is
  // re-sent here: the cashier adjusts and confirms again.
  const sentPayload = sentBody as ChargeSalePayload | undefined
  const spentStoreCredit = sentPayload?.method === 'store_credit' || usesStoreCredit(sentPayload?.payments)
  const linkedSources = spentStoreCredit ? linkedSourcesOf(saleId) : null
  const linkedRefusal = linkedSources ? readLinkedStoreCreditError(error, linkedSources) : null
  if (linkedRefusal) {
    freshKeySignal.value += 1
    inlineAmountError.value = linkedRefusal.message
    if (linkedRefusal.code === 'STORE_CREDIT_INSUFFICIENT' && linkedRefusal.tenantId && linkedRefusal.availableCents !== undefined) {
      chargeStoreCreditRefusal.value = { tenantId: linkedRefusal.tenantId, availableCents: linkedRefusal.availableCents }
    }
    await queryClient.invalidateQueries({ queryKey: saleQueryKeys.drafts(tenantId.value) })
    return
  }
  if (isConcurrentUpdateConflict(error)) {
    freshKeySignal.value += 1
    toast.add({ title: 'Cobro no completado', description: CONCURRENT_UPDATE_CONFLICT_MESSAGE, color: 'warning' })
    return
  }
  // zero-price-lines T2 (handoff 67 S6): a line without price is fixed in the cart («Pedir
  // autorización» / «Cambiar precio»), so the sheet closes and the message names the product.
  // LINE_PRICE_MISSING never reloads the draft (a reload cannot fix it: no loop).
  const zeroPriceOutcome = unpricedLineApprovals.handleChargeError(saleId, error, sentBody)
  // The approvals kept for the charge stay only while a line still has to be fixed in the cart.
  if (!zeroPriceOutcome) forgetCharge(saleId)
  if (zeroPriceOutcome) {
    paymentModalOpen.value = false
    // Recheck N15: back to the lines to fix, not the catalog, when the charge came from the sheet.
    if (chargeStartedFromSheet.value && isMobileViewport.value) {
      chargeStartedFromSheet.value = false
      cartDrawerOpen.value = true
    }
    if (zeroPriceOutcome.reloadDrafts) {
      await queryClient.invalidateQueries({ queryKey: saleQueryKeys.drafts(tenantId.value) })
    }
    toast.add({ title: zeroPriceOutcome.title, description: zeroPriceOutcome.description, color: 'warning' })
    return
  }
  // Handoff 74 §8.4, §11: a store-credit refusal (balance read under lock at charge time, or no
  // customer). Nothing was charged: the sheet stays open with the message, the next attempt goes with
  // a new key (422 above) and the drafts reload so the tile shows the real balance.
  const storeCreditError = readStoreCreditError(error)
  if (storeCreditError) {
    inlineAmountError.value = storeCreditErrorMessage(storeCreditError)
    await queryClient.invalidateQueries({ queryKey: saleQueryKeys.drafts(tenantId.value) })
    return
  }
  {
    const err = error as AxiosError<
      DomainApiError & { error?: ChargeDomainErrorCode; available?: number; reserved?: number }
    >

    // T4a: the order charge codes resolve first (they never come from a counter sale).
    const orderError = readOrderError(error)
    const orderMessage = orderChargeErrorMessage(orderError)
    if (orderMessage && orderError.code) {
      handleOrderChargeError(saleId, orderError.code, orderMessage)
      return
    }

    // sdd custom-payment-methods S5A (REQ-CAT-011): catalog charge errors
    // resolve FIRST — clear/refetch/toast per design §8.2 — and
    // short-circuit BEFORE the legacy getSalePaymentErrorAction dispatch.
    if (
      applyCatalogChargeErrorAction(err, { queryClient, tenantId, toast, catalogClearSignal })
        .handled
    ) {
      return
    }

    // PCA-2: the three distinct capacity envelopes are handled BEFORE the
    // legacy `getSalePaymentErrorAction` map. `PROMO_RE_QUOTE` stays a
    // different, unrelated contract and is intentionally not matched here.
    const capacityError = parsePromotionCapacityChargeError(err)
    if (capacityError) {
      if (capacityError.kind === 're-quote') {
        await handleCapacityReQuote(saleId, capacityError)
      } else {
        handleCapacityRaceError(saleId)
      }
      return
    }

    const code = err.response?.data?.error

    if (code) {
      const action = getSalePaymentErrorAction(code)

      // sdd custom-payment-methods S5A TRIANGULATE: a code outside the legacy
      // map yields undefined here — surface the generic error toast instead of
      // crashing on action.type.
      if (!action) {
        const message = normalizeApiError(err, 'No se pudo cobrar la venta.').message
        toast.add({ title: 'Error', description: message, color: 'error' })
        return
      }

      if (action.type === 'inline') {
        inlineAmountError.value = action.message
        return
      }

      if (action.type === 'generic') {
        toast.add({ title: 'Error', description: action.message, color: 'error' })
        return
      }

      if (action.type === 'new-key') {
        toast.add({ title: 'Advertencia', description: action.message, color: 'warning' })
        return
      }

      if (action.type === 'retry') {
        inFlightUntil.value = Date.now() + 2000
        toast.add({ title: 'Cobro en proceso.', description: action.message, color: 'warning' })
        return
      }

      if (action.type === 'refetch') {
        paymentModalOpen.value = false
        await queryClient.invalidateQueries({ queryKey: saleQueryKeys.drafts(tenantId.value) })

        if (code === 'SALE_ALREADY_CONFIRMED' || code === 'SALE_NOT_FOUND') {
          if (activeDraft.value?.id === saleId) {
            activeTabId.value = drafts.value.find((draft) => draft.id !== saleId)?.id ?? null
          }
        }

        toast.add({
          title: code === 'STOCK_INSUFFICIENT_AT_CONFIRM' ? 'Error' : 'Advertencia',
          description:
            code === 'STOCK_RESERVED_FOR_BACKORDER'
              ? reservedForBackorderChargeMessage(
                  err.response?.data?.available,
                  err.response?.data?.reserved,
                )
              : action.message,
          color: code === 'STOCK_INSUFFICIENT_AT_CONFIRM' ? 'error' : 'warning',
        })
      }
      return
    }

    const message = normalizeApiError(err, 'No se pudo cobrar la venta.').message
    toast.add({ title: 'Error', description: message, color: 'error' })
  }
}

// PCA-2 — race guards (`PROMOTION_CAPACITY_EXCEEDED` /
// `PROMOTION_CAPACITY_CLAIM_MISMATCH`). Never a success: keep the draft and
// payment modal open, refresh the affected server state, and preserve the
// current logical-attempt key (payments were not touched). The cashier gets
// actionable retry copy.
function handleCapacityRaceError(saleId: string): void {
  queryClient.invalidateQueries({ queryKey: saleQueryKeys.drafts(tenantId.value) })
  queryClient.invalidateQueries({
    queryKey: saleQueryKeys.applicablePromotions(tenantId.value, saleId),
  })
  queryClient.invalidateQueries({ queryKey: promotionQueryKeys.all(tenantId.value) })

  toast.add({
    title: 'Cobro no completado',
    description: CAPACITY_RACE_MESSAGE,
    color: 'warning',
  })
}

// PCA-2 — `PROMO_CAPACITY_RE_QUOTE`. Never auto-retries: captures the excluded
// promotion labels from the pre-refetch snapshot, re-reads the draft, and only
// opens the acceptance modal when the refetched draft carries authoritative
// subtotal/discount/total. Otherwise it keeps the payment modal open and shows
// an actionable error without creating a new attempt.
async function handleCapacityReQuote(
  saleId: string,
  error: PromotionCapacityReQuoteError,
): Promise<void> {
  const excludedPromotions = collectExcludedPromotionLabels(
    error.excludedPromotionIds,
    activeDraft.value,
    applicablePromotions.value,
  )
  // D18 (handoff 56 §12.2): «El cupo de la promoción cambió; revisa el total antes de cobrar».
  const cappedPromotions = collectExcludedPromotionLabels(
    error.cappedPromotionIds,
    activeDraft.value,
    applicablePromotions.value,
  )

  let refreshed: Sale[]
  try {
    refreshed = await refetchDrafts()
  } catch {
    inlineAmountError.value = REQUOTE_TOTALS_UNAVAILABLE_MESSAGE
    return
  }

  const totals = readDraftServerTotals(refreshed.find((draft) => draft.id === saleId))
  if (!totals) {
    inlineAmountError.value = REQUOTE_TOTALS_UNAVAILABLE_MESSAGE
    return
  }

  requoteSnapshot.value = {
    subtotalCents: totals.subtotalCents,
    discountCents: totals.discountCents,
    totalCents: totals.totalCents,
    excludedPromotions,
    cappedPromotions,
  }
  requoteModalOpen.value = true
}

// Accepting the refreshed quote ONLY mints a fresh idempotency key in
// PaymentModal (via the nonce prop). It never charges — the cashier reviews
// the payments and clicks the existing charge action again.
function handleAcceptRequote(): void {
  requoteModalOpen.value = false
  requoteSnapshot.value = null
  requoteAcceptSignal.value += 1
}

// Closing the payment modal always drops any pending re-quote acceptance.
watch(paymentModalOpen, (open) => {
  if (open) return
  requoteModalOpen.value = false
  requoteSnapshot.value = null
})

// VENTAS-20: «Recibo ticket» right after the charge (same PDF as the sale detail's ⋮ menu).
async function handlePrintTicket(saleId: string) {
  let objectUrl: string | null = null
  try {
    const blob = await saleApi.getPdfBlob(saleId, 'receipt-ticket')
    objectUrl = URL.createObjectURL(blob)
    if (!window.open(objectUrl, '_blank')) {
      const link = document.createElement('a')
      link.href = objectUrl
      // CLIENTES-15: the server's file name when it sent one, else named after the folio.
      link.download = blob instanceof File && blob.name ? blob.name : `recibo-${latestChargeSuccess.value?.folio ?? saleId}.pdf`
      link.click()
    }
  } catch {
    toast.add({
      title: 'No se pudo generar el recibo',
      description: 'Intenta de nuevo o descárgalo desde el detalle de la venta.',
      color: 'error',
    })
  } finally {
    const url = objectUrl
    if (url) setTimeout(() => URL.revokeObjectURL(url), 1_000)
  }
}

// S5 (handoff 52 §2 / 67, live check of 1142cdc6): a counter sale whose total is known to be $0.00 has
// nothing to collect. «Cobrar» charges at once when every line is already approved (gifts, lines
// without price; owner decision 2026-12-09); otherwise it goes to the $0.00 manager approval (PIN + reason) with one
// $0.00 tender — the body the backend checks — instead of a method picker stacked under the dialog,
// where the live sheet closed before the approval could open. With a line still without approval the
// charge goes out as is and the server answers LINE_PRICE_MISSING first (handleChargeDraft).
const ZERO_TOTAL_CHARGE: ChargeSalePayload = { method: 'cash', amountCents: 0 }

function startCounterCharge() {
  const draft = activeDraft.value
  if (draft && !orderModeActive.value && isKnownZeroTotal(draft.id)) {
    void handleChargeDraft(draft.id, { ...ZERO_TOTAL_CHARGE }, newIdempotencyKey())
    return
  }
  paymentModalOpen.value = true
}

function openPaymentModal() {
  if (!activeDraft.value || activeDraft.value.items.length === 0) return
  // An order is charged from its summary («Cobrar pedido»), never through the counter entry points.
  if (orderModeActive.value) return
  if (isMutating.value || isChargeTemporarilyBlocked.value) return
  if (cartDrawerOpen.value) {
    pendingCartCharge.value = true
    chargeStartedFromSheet.value = true
    cartDrawerOpen.value = false
    return
  }
  pendingCartCharge.value = false
  chargeStartedFromSheet.value = false
  startCounterCharge()
}

function handleF8(event: KeyboardEvent) {
  if (event.key !== 'F8') return
  event.preventDefault()
  openPaymentModal()
}

// T4a / owner S7: the page Ctrl K → product-search shortcut is gone (the global
// page palette owned Ctrl K, so it never worked: «si no sirve hay que quitarlo»).
onMounted(() => {
  window.addEventListener('keydown', handleF8)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleF8)
})

function handleSwitchTab(saleId: string) {
  switchTab(saleId)
}

function handleOpenCustomerAssignment() {
  if (!activeDraft.value) return
  assignCustomerSlideoverOpen.value = true
}

// ── ODD move-user-customer T4: the notice after a 409 CUSTOMER_MOVED on charge ───────────────────
const customerMoved = ref<{ saleId: string; branchName: string | null; customerName: string | null } | null>(null)
const customerMovedOpen = computed(() => !!customerMoved.value && customerMoved.value.saleId === activeDraft.value?.id)
const removingMovedCustomer = ref(false)
function closeCustomerMoved(open: boolean) {
  if (!open && !removingMovedCustomer.value) customerMoved.value = null
}
function changeMovedCustomer() {
  customerMoved.value = null
  handleOpenCustomerAssignment()
}
async function removeMovedCustomer() {
  if (removingMovedCustomer.value) return
  removingMovedCustomer.value = true
  try {
    await handleUnassignCustomer()
  } finally {
    removingMovedCustomer.value = false
    customerMoved.value = null
  }
}

function handleRequestAssignCustomerFromPayment() {
  paymentModalOpen.value = false
  handleOpenCustomerAssignment()
}

async function handleUnassignCustomer() {
  if (!activeDraft.value) return

  try {
    await unassignCustomer()
    await clearShippingAddress()
  } catch (error) {
    toast.add({
      title: 'Error',
      description: mapCustomerAssignmentErrorMessage(error),
      color: 'error',
    })
  }
}

// promotions-in-sale C.5: auto-promo veto confirmation flow.
//
// Both the order-level `remove-order-promo` (from SaleTotalsFooter) and the
// per-line `remove-promo` (from SaleItemRow's badge remove control) MUST
// route through the same confirmation + veto + toast UX. Since T4g the
// confirm serves only MANUAL promotions (an opt-out: the promotion goes back
// to «Promociones disponibles»), so its copy no longer says «permanente».
//
// One ConfirmModal instance serves both kinds — we only need to know which
// promotionId is being vetoed (kind is irrelevant: both call vetoAutoPromotion).
const vetoConfirmOpen = ref(false)
const promoToVeto = ref<string | null>(null)

// T4i/T4g (pos-sale-ux-redesign S11, L20, handoff 44 §6.2): the draft's `method` decides the flow.
// MANUAL (the cashier opted it in) → the confirm-only opt-out above, empty-body DELETE, no permission.
// AUTOMATIC — or a draft from before the field — → delete:SalePromotion and a reason
// (PromotionRemovalDialog). null is a cashier discount / deleted promotion: no promotion ✕.
const canRemoveAutomaticPromotions = usePromotionRemovalPermission()
const promotionRemovalGate = computed(() => ({ canRemoveAutomatic: canRemoveAutomaticPromotions.value }))

/** The title the cashier sees on the ✕: the order promotion or the line badge. */
function promotionTitleOf(promotionId: string): string {
  const draft = activeDraft.value
  const order = readOrderPromotion(draft)
  if (order?.promotionId === promotionId) return order.title
  for (const item of draft?.items ?? []) {
    const discount = readLineDiscount(item)
    if (discount?.promotionId === promotionId) return discount.title
    if (discount === undefined && item.promotionId === promotionId) return item.discountTitle || UNTITLED_PROMOTION
  }
  return UNTITLED_PROMOTION
}

const promotionRemoval = shallowRef<{ promotionId: string; title: string } | null>(null)
const promotionRemovalOpen = ref(false)

function handleVetoRequest(promotionId: string) {
  if (promotionRemovalFlow(promotionMethodOf(activeDraft.value, promotionId)) === 'exclusion') {
    promotionRemoval.value = { promotionId, title: promotionTitleOf(promotionId) }
    promotionRemovalOpen.value = true
    return
  }
  promoToVeto.value = promotionId
  vetoConfirmOpen.value = true
}

/** The dialog's one DELETE with the reason (errors are explained inside the dialog). */
function sendPromotionRemoval(reason: string): Promise<unknown> {
  const pending = promotionRemoval.value
  if (!pending) return Promise.reject(new Error('No pending promotion removal'))
  return vetoAutoPromotion(pending.promotionId, reason)
}

function onPromotionRemovalOpen(open: boolean) {
  promotionRemovalOpen.value = open
  if (!open) promotionRemoval.value = null
}

function handlePromotionRemoved() {
  toast.add({ title: 'Promoción quitada', color: 'success' })
}

// §6.3: the promotion comes back only if it is still eligible; say which one happened.
async function handleRestorePromotion(promotionId: string) {
  try {
    const sale = await restorePromotion(promotionId)
    if (isPromotionApplied(sale, promotionId)) {
      toast.add({ title: 'Promoción aplicada de nuevo', color: 'success' })
    } else {
      toast.add({
        title: 'La promoción ya no aplica',
        description: 'Se quitó de la lista de promociones quitadas, pero esta venta ya no cumple sus condiciones.',
        color: 'warning',
      })
    }
  } catch (error) {
    toast.add({ title: 'Error', description: promotionRestoreErrorMessage(error), color: 'error' })
  }
}

async function handleConfirmVeto() {
  const id = promoToVeto.value
  if (!id) return
  // Close the modal FIRST so the seller sees it disappear immediately; then
  // run the mutation. If it fails we still surface an error toast — but the
  // pending state is cleared so a follow-up request can open the modal again.
  vetoConfirmOpen.value = false
  promoToVeto.value = null
  try {
    await vetoAutoPromotion(id)
    toast.add({ title: 'Promoción quitada', color: 'success' })
  } catch (error) {
    const err = error as AxiosError<DomainApiError>
    const message = normalizeApiError(err, 'No se pudo quitar la promoción').message
    toast.add({ title: 'Error', description: message, color: 'error' })
  }
}

// promotions-in-sale C.4 + C.5 — manual-promo handlers for the accordion.
//
// `appliedManualPromotionIds` is intentionally passed as [] from SalesView
// to the accordion: there is no clean per-promo "this manual promo is
// currently applied" signal on the backend response (item.promotionId
// conflates auto + manual line discounts; appliedOrderPromotion is the
// order-level only). The accordion's Remove affordance therefore stays
// dormant for now — the seller always sees "Aplicar", never "Quitar",
// inside this accordion. When the backend exposes a manual-applied list
// (per spec §4, deferred), wire it here.
//
// C.5 adds success toasts; the error-toast catch was already wired in C.4.
async function handleApplyManualPromo(promotionId: string) {
  try {
    await applyManualPromotion(promotionId)
    toast.add({ title: 'Promoción aplicada', color: 'success' })
  } catch (error) {
    const err = error as AxiosError<DomainApiError>
    const message = normalizeApiError(err, 'No se pudo aplicar la promoción').message
    toast.add({ title: 'Error', description: message, color: 'error' })
  }
}

async function handleRemoveManualPromo(promotionId: string) {
  try {
    await removeManualPromotion(promotionId)
    toast.add({ title: 'Promoción quitada', color: 'success' })
  } catch (error) {
    const err = error as AxiosError<DomainApiError>
    const message = normalizeApiError(err, 'No se pudo quitar la promoción').message
    toast.add({ title: 'Error', description: message, color: 'error' })
  }
}

// pos-price-list-tiers: ActiveSalePanel forwards the chosen price list id
// here. We call setPriceList(activeDraftId, globalPriceListId) which
// triggers the PUT /sales/drafts/:id/price-list mutation; on success the
// draft cache is replaced and isMutating flips back to false (so the
// selector re-enables). On error we surface the backend message (or a
// generic fallback) — the selector's UI naturally reverts because the
// modelValue is bound directly to activeDraft.globalPriceListId (no local
// optimistic state). Follows the same pattern as handleClearItems and
// handleAddProduct for consistent error observability.
async function handleChangePriceList(globalPriceListId: string | null) {
  if (!activeDraftId.value) return
  try {
    await setPriceList(activeDraftId.value, globalPriceListId)
  } catch (error) {
    const err = error as AxiosError<DomainApiError>
    const message = normalizeApiError(err, 'No se pudo cambiar la lista de precios').message
    toast.add({
      title: 'Error',
      description: message,
      color: 'error',
    })
  }
}

// ── ODD global-search T3a (S2 (3)): «En esta venta» in the shell palette ───────
// With an empty field on this screen the palette lists these first. Each one runs
// the handler this screen already uses; what cannot run right now is left out
// (never disabled). Permissions (the palette enforces them, never a role):
// update:Sale (the sidebar «Nueva venta» grant) for changes to the sale, plus
// read:Customer for the customer picker and record. «Cambiar lista de precios»
// is not offered: its selector and confirm step live inside the cart panel.
const paletteDiscountOpen = ref(false)
const activeDraftHasDiscounts = computed(
  () => activeDraft.value?.items.some((item) => !!item.discountType) ?? false,
)

function saleSearchActions(): SearchContextAction[] {
  const draft = activeDraft.value
  if (!draft) return []
  const hasItems = draft.items.length > 0
  const customer = draft.customer ?? null
  const counterSale = !orderModeActive.value
  const idle = !isMutating.value
  const actions: SearchContextAction[] = []

  if (customer) {
    const name = [customer.firstName, customer.lastName ?? ''].join(' ').trim()
    actions.push(
      {
        id: 'change-customer',
        title: 'Cambiar cliente',
        context: `Ahora: ${name}`,
        icon: 'i-lucide-user-round',
        requires: [
          ['update', 'Sale'],
          ['read', 'Customer'],
        ],
        run: handleOpenCustomerAssignment,
      },
      {
        id: 'customer-record',
        title: `Ver ficha de ${customer.firstName}`,
        context: 'Clientes · abre su ficha',
        icon: 'i-lucide-external-link',
        requires: [['read', 'Customer']],
        run: () => void router.push(`/pos/customers/${customer.id}`),
      },
    )
  } else {
    actions.push({
      id: 'assign-customer',
      title: 'Asignar cliente',
      context: 'Busca por nombre, teléfono o mascota',
      icon: 'i-lucide-user-round',
      requires: [
        ['update', 'Sale'],
        ['read', 'Customer'],
      ],
      run: handleOpenCustomerAssignment,
    })
  }

  if (canUseOrders.value && hasItems && customer && counterSale && idle) {
    actions.push({
      id: 'to-order',
      title: 'Pasar a pedido',
      context: 'Paquetería, reparto propio o recoger en tienda',
      icon: 'i-lucide-truck',
      requires: [['update', 'Sale']],
      run: openSaleToOrder,
    })
  }

  // T3b: the cart's own price-list selector (confirm-gated when the sale has items).
  if (counterSale && idle) {
    actions.push({
      id: 'price-list',
      title: 'Cambiar lista de precios',
      context: `Ahora: ${activePriceListName()}`,
      icon: 'i-lucide-tags',
      requires: [['update', 'Sale']],
      run: openPriceListFromSearch,
    })
  }

  if (hasItems && counterSale && idle) {
    const units = draft.items.reduce((sum, item) => sum + lineUnitCount(item), 0)
    actions.push(
      {
        id: 'global-discount',
        title: 'Descuento a toda la venta',
        context: 'Porcentaje o monto, con motivo',
        icon: 'i-lucide-badge-percent',
        requires: [['update', 'Sale']],
        run: () => {
          paletteDiscountOpen.value = true
        },
      },
      {
        id: 'charge',
        title: `Cobrar ${formatCents(activeDraftTotalCents.value)}`,
        context: `${units} ${units === 1 ? 'unidad' : 'unidades'}`,
        icon: 'i-lucide-wallet',
        shortcut: ['F8'],
        requires: [['update', 'Sale']],
        run: openPaymentModal,
      },
    )
  }

  return actions
}

// ── Global search results act on this sale (ODD global-search T3b) ───────────
// Every handler below is the screen's existing one: add-to-sale, the variant
// picker, the draft customer assignment, the cart price-list selector and the
// new-tab flow. The palette holds no sale logic (risk item 3).

const desktopSalePanelRef = ref<{ openPriceList: () => boolean } | null>(null)
const mobileSalePanelRef = ref<{ openPriceList: () => boolean } | null>(null)

/** Name of the active list: PUBLICO when none (the backend default), else the cached list name. */
function activePriceListName(): string {
  const id = activeDraft.value?.globalPriceListId ?? null
  if (!id) return 'PUBLICO'
  const lists = queryClient.getQueryData?.<GlobalPriceList[]>(productQueryKeys.globalPriceLists()) ?? []
  return lists.find((list) => list.id === id)?.name ?? 'lista de la venta'
}

async function waitForPanel(panel: typeof mobileSalePanelRef, frames = 30) {
  for (let i = 0; i < frames && !panel.value; i++) {
    await nextTick()
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
  }
  return panel.value
}

async function openPriceListFromSearch() {
  if (isMobileViewport.value) {
    openCartDrawer()
    const panel = await waitForPanel(mobileSalePanelRef)
    // Let the sheet settle its own focus first, then open the selector.
    await new Promise((resolve) => setTimeout(resolve, 250))
    panel?.openPriceList()
    return
  }
  desktopSalePanelRef.value?.openPriceList()
}

// Variant picker for a parent product hit (hasVariants, variantId null): the same
// modal the catalog uses, fed by the POS product detail.
const searchVariantOpen = ref(false)
const searchVariantProduct = shallowRef<PosProductDetail | null>(null)

async function openVariantPickerFromSearch(productId: string) {
  try {
    searchVariantProduct.value = await saleApi.getProductDetail(productId)
    searchVariantOpen.value = true
  } catch {
    toast.add({ title: 'Error', description: 'No se pudo abrir el producto para elegir la variante.', color: 'error' })
  }
}

async function handleAddSearchVariant(productId: string, variantId: string) {
  const product = searchVariantProduct.value
  const variant = product?.variants.find((v) => v.id === variantId)
  searchVariantOpen.value = false
  const bulk = product ? bulkTargetOf(product, variantId) : null
  if (bulk) {
    handleAddBulkProduct(bulk)
    return
  }
  await handleAddProduct(productId, variantId, variant?.mainImage ?? product?.mainImage ?? null)
}

async function handleAssignCustomerFromSearch(customerId: string) {
  try {
    await assignCustomer({ customerId })
  } catch (error) {
    toast.add({ title: 'Error', description: mapCustomerAssignmentErrorMessage(error), color: 'error' })
  }
}

const searchSaleHandlers: SearchSaleHandlers = {
  requires: [['update', 'Sale']],
  addProduct: (productId, variantId) => addProductResolvingBulk(productId, variantId),
  // Handoff 73 §5.2: a PRESENTATION hit adds one pack through the scan's own pack add.
  addPresentation: (productId, variantId, presentationId) => handleAddPresentation(productId, variantId, presentationId),
  // T5 (handoff 73 §9.3): with another list, a computed pack is charged at it, not at the PUBLICO search price.
  packPriceListName: activeNonPublicPriceListName,
  pickVariant: openVariantPickerFromSearch,
  assignCustomer: handleAssignCustomerFromSearch,
}

// «Vender ahora» from another screen: once the drafts are ready, reuse an empty
// open sale or open a new tab (existing flow), then add the product (existing handler).
let consumingSaleIntent = false
async function consumeSaleIntent() {
  if (consumingSaleIntent || isLoadingList.value || !activeDraft.value || !pendingSaleIntent.value) return
  const intent = takeSaleIntent()
  if (!intent) return
  consumingSaleIntent = true
  try {
    const draft = activeDraft.value
    if (hasSaleContent(draft)) {
      // Add only to the tab that was really created and is now active; never to the
      // sale that already had content (the failure toast is the only feedback).
      const created = await createTab()
      const active = activeDraft.value
      if (!created || !active || active.id === draft.id) return
    }
    if (intent.presentationId) await handleAddPresentation(intent.productId, intent.variantId, intent.presentationId)
    else await addProductResolvingBulk(intent.productId, intent.variantId)
  } finally {
    consumingSaleIntent = false
  }
}

watch([isLoadingList, activeDraft, pendingSaleIntent], () => void consumeSaleIntent(), { immediate: true })

useGlobalSearchContext({
  id: 'sale',
  label: () => (activeDraft.value ? (tabLabels.value[activeDraft.value.id] ?? 'Venta') : 'Venta'),
  actions: saleSearchActions,
  createSale: handleCreateTab,
  handlers: searchSaleHandlers,
})
</script>

<template>
  <div
    class="h-full flex bg-default hf-theme hf-ui sales-entry-visual sales-pos-workspace"
    :class="{ 'sales-pos-order-page': orderModeActive && isMobileViewport }"
  >
    <!-- Loading skeleton.
         S6: the loading composition mirrors the loaded geometry — the same
         bounded, centered `.sales-pos-split` row, the same pane hooks (so the
         rail is bounded while loading too), the same `sales-entry-panel` card
         and the same catalog grid/cards as `ProductSearchResults` (mobile
         single-column horizontal cards, vertical from `sm`). Nothing jumps
         when the drafts arrive. -->
    <div
      v-if="isLoadingList"
      class="h-full w-full flex flex-col lg:flex-row min-h-0 sales-pos-split"
      data-testid="sales-loading-skeleton"
      aria-busy="true"
    >
      <!-- Left skeleton panel: full-width on mobile, 60% lg / 75% xl. -->
      <div
        class="sales-pos-catalog-pane lg:w-[60%] xl:w-[75%] flex flex-col min-w-0 px-3 lg:px-4 pt-1.5 lg:pt-2 pb-3 lg:pb-4"
      >
        <div class="h-full sales-entry-panel sales-pos-catalog-shell">
          <div class="h-full flex flex-col">
            <div class="px-3 sm:px-5 py-4 space-y-3.5 sales-pos-catalog-controls">
              <USkeleton class="h-10 w-full rounded-lg" />
              <div class="flex gap-2 sales-pos-categories">
                <USkeleton v-for="i in 4" :key="i" class="h-8 w-24 rounded-full" />
              </div>
            </div>
            <div class="flex-1 min-h-0 overflow-y-auto px-3 sm:px-5 py-3 sm:py-4 sales-pos-results">
              <div
                class="grid grid-cols-1 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-4 gap-4 sales-pos-product-grid"
              >
                <div
                  v-for="i in 8"
                  :key="i"
                  class="rounded-2xl border border-default bg-default overflow-hidden flex sm:flex-col sales-pos-product-card"
                >
                  <USkeleton
                    class="w-[43%] min-h-28 sm:h-32 sm:w-full shrink-0 sales-pos-product-media"
                  />
                  <div
                    class="flex-1 min-w-0 px-3 py-2.5 space-y-1.5 sm:border-t sm:border-default/50 sales-pos-product-body"
                  >
                    <USkeleton class="h-2.5 w-16 sales-pos-product-brand" />
                    <USkeleton class="h-3 w-full sales-pos-product-name" />
                    <USkeleton class="h-3.5 w-20 mt-1 sales-pos-product-price" />
                    <USkeleton
                      class="h-8 w-full mt-2 rounded-xl sm:hidden sales-pos-product-add"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Right skeleton panel: hidden on mobile, same bounded rail as loaded. -->
      <div
        class="sales-pos-cart-pane hidden lg:block lg:w-[40%] xl:w-[25%] shrink-0 px-3 lg:px-4 pt-1.5 lg:pt-2 pb-3 lg:pb-4"
      >
        <div
          class="h-full w-full sales-entry-panel sales-pos-cart-shell"
        >
          <div class="h-full flex flex-col p-4 space-y-3 sales-pos-cart-panel">
            <USkeleton class="h-10 w-48" />
            <USkeleton class="h-10 w-full" />
            <div class="flex-1 flex items-center justify-center">
              <div class="text-center space-y-3">
                <USkeleton class="h-10 w-10 rounded-full mx-auto" />
                <USkeleton class="h-3.5 w-32 mx-auto" />
                <USkeleton class="h-3 w-48 mx-auto" />
              </div>
            </div>
            <USkeleton class="h-40 w-full rounded-lg" />
          </div>
        </div>
      </div>
    </div>

    <!-- Error: the drafts list did not load and there is nothing to show. -->
    <div
      v-else-if="isListError && drafts.length === 0"
      class="h-full w-full flex items-center justify-center px-4 bg-(--hf-page)"
    >
      <EmptyState
        kind="error"
        title="No se pudo cargar la venta"
        action-label="Reintentar"
        action-test-id="sales-error-retry"
        data-testid="sales-error-state"
        class="max-w-sm"
        @action="void refetchDrafts()"
      />
    </div>

    <!-- Main split view.
         Two-phase responsive split so the cart is usable on medium screens
         (tablets / laptops) without being cramped:
           lg (1024px+): catalog 60% / cart 40%  — wider cart for laptops
           xl (1280px+): catalog 75% / cart 25%  — tighter split for monitors
         Mobile/tablet (<lg): catalog full-width, cart in bottom slideover
         triggered by a FAB pinned bottom-right.

         Tab strip is mounted here at view level (sibling of the split)
         so BOTH the desktop right-panel ActiveSalePanel instance AND the
         mobile slideover ActiveSalePanel instance reflect the same
         active tab — single source of truth, no desync risk. -->
    <div
      v-else
      class="h-full w-full flex flex-col bg-(--hf-page) sales-entry-page"
    >
      <!-- T4a (S1, board 01 · A): no visible page title — the screen gives its
           height to the work. The page keeps one (screen-reader) h1. -->
      <h1 class="sr-only">Nueva venta</h1>

      <!-- View-level tab strip (single source of truth for both cart
           instances). T4a: it lives in the dashboard top bar when the layout
           lends its slot; phones get the «Ventas abiertas» switcher. Closing
           a sale with content asks first (requestCloseTab). -->
      <Teleport :to="navbarSlot" :disabled="!navbarSlot">
        <div
          class="hf-theme hf-ui sales-pos-topbar"
          :class="{ 'sales-pos-topbar-inline': !navbarSlot }"
          data-testid="sales-topbar"
        >
          <SalesTabsStrip
            :drafts="tabDrafts"
            :active-tab-id="activeTabId"
            :labels="tabLabels"
            :variant="isMobileViewport ? 'switcher' : 'tabs'"
            :portal-class="ENTRY_PORTAL_CLASS"
            @switch="handleSwitchTab"
            @close="requestCloseTab"
            @create="handleCreateTab"
          />
        </div>
      </Teleport>

      <div class="flex-1 flex flex-col lg:flex-row w-full min-h-0 sales-pos-split">
        <!-- Left panel: Product catalog (60% lg, 75% xl, full-width on mobile). -->
        <div
          class="sales-pos-catalog-pane lg:w-[60%] xl:w-[75%] flex flex-col min-w-0 px-3 lg:px-4 pt-1.5 lg:pt-2 pb-3 lg:pb-4"
        >
          <div class="h-full sales-entry-panel sales-pos-catalog-shell">
            <ProductSearchPanel
              v-show="!orderModeActive"
              class="sales-entry-product-search sales-pos-catalog"
              :portal-class="ENTRY_PORTAL_CLASS"
              @add-product="handleAddProduct"
              @add-bulk-product="handleAddBulkProduct"
              @add-presentation="handleAddPresentation"
            />
            <!-- T3: «Pasar a pedido» — the catalog area becomes the order workspace.
                 Phone: the summary follows it in the same scroll (07 «página completa»). -->
            <template v-if="orderModeActive && activeDraft">
              <div v-if="isMobileViewport" class="sales-pos-order-mobile">
                <OrderWorkspace
                  :order="posOrder"
                  :draft="activeDraft"
                  :can-adjust-charge="canAdjustShippingCharge"
                  :can-read-shipment="canReadShipment"
                  :can-edit-customer-address="canEditCustomerAddress"
                  @open-shipping-origin="openShippingOrigin"
                />
                <OrderSummaryPanel
                  :order="posOrder"
                  :draft="activeDraft"
                  :can-adjust-charge="canAdjustShippingCharge"
                  :stock-mode="posStockRules.mode.value"
                  compact
                  @charge="openOrderPayment"
                />
              </div>
              <OrderWorkspace
                v-else
                :order="posOrder"
                :draft="activeDraft"
                :can-adjust-charge="canAdjustShippingCharge"
                :can-read-shipment="canReadShipment"
                :can-edit-customer-address="canEditCustomerAddress"
                @open-shipping-origin="openShippingOrigin"
              />
            </template>
          </div>
        </div>

        <!-- Right panel: Active sale cart (40% lg, 25% xl. Hidden on mobile
           where the cart lives inside the USlideover below). -->
        <div
          class="sales-pos-cart-pane hidden lg:block lg:w-[40%] xl:w-[25%] shrink-0 px-3 lg:px-4 pt-1.5 lg:pt-2 pb-3 lg:pb-4"
        >
          <div class="h-full w-full sales-entry-panel sales-pos-cart-shell">
            <OrderSummaryPanel
              v-if="orderModeActive && activeDraft && !isMobileViewport"
              :order="posOrder"
              :draft="activeDraft"
              :can-adjust-charge="canAdjustShippingCharge"
              :stock-mode="posStockRules.mode.value"
              @charge="openOrderPayment"
            />
            <ActiveSalePanel
              v-else
              ref="desktopSalePanelRef"
              :drafts="drafts"
              :active-draft="activeDraft"
              :customer-credit="draftCustomerCredit.credit.value"
              :active-tab-id="activeTabId"
              :is-loading-list="isLoadingList"
              :is-mutating="isMutating"
              :is-customer-mutation-pending="isCustomerMutationPending"
              :item-image-map="itemImageMap"
              :applicable-promotions="applicablePromotions"
              :is-loading-promotions="isLoadingPromotions"
              :applied-manual-promotion-ids="[]"
              :portal-class="ENTRY_PORTAL_CLASS"
              :on-submit-price-override="handleSubmitPriceOverride"
              :on-apply-discount="handleApplyDiscount"
              :on-remove-discount="handleRemoveDiscount"
              :on-remove-item="handleRemoveItem"
              :on-update-quantity="submitLineQuantity"
              :customer-pets="customerPets"
              :can-read-pets="canReadPets"
              :on-set-item-pet="setLinePet"
              :on-apply-global-discount="handleApplyGlobalDiscount"
              :on-remove-global-discount="handleRemoveGlobalDiscount"
              :can-convert-to-quotation="canConvertToQuotation"
              :can-convert-to-order="canUseOrders"
              :promotion-removal="promotionRemovalGate"
              @charge-click="openPaymentModal"
              @convert-to-quotation="openSaleToQuotation"
              @convert-to-order="openSaleToOrder"
              @open-customer-assignment="handleOpenCustomerAssignment"
              @unassign-customer="handleUnassignCustomer"
              @remove-order-promo="handleVetoRequest"
              @remove-promo="handleVetoRequest"
              @restore-promotion="handleRestorePromotion"
              @apply-manual-promo="handleApplyManualPromo"
              @remove-manual-promo="handleRemoveManualPromo"
              @change-price-list="handleChangePriceList"
              @switch-tab="handleSwitchTab"
              @close-tab="handleCloseTab"
              @create-tab="handleCreateTab"
              @update-qty="handleUpdateQty"
              @clear-items="handleClearItems"
            />
          </div>
        </div>

        <!-- Mobile-only cart CTA and bottom slideover. The slideover stays
           mounted below lg so its after:leave event can sequence payment. -->
        <button
          v-if="isMobileViewport && !orderModeActive"
          type="button"
          class="sales-pos-cart-fab fixed z-30 left-3 right-3 bottom-0 flex items-center justify-between gap-3 bg-primary text-(--hf-on-action) shadow-lg rounded-t-2xl px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] min-h-[48px] font-semibold text-sm active:scale-[0.99] transition-transform"
          data-testid="mobile-cart-fab"
          aria-label="Abrir carrito de venta"
          @click="openCartDrawer"
        >
          <span class="flex items-center gap-2 min-w-0">
            <UIcon name="i-lucide-shopping-bag" class="h-5 w-5 shrink-0" />
            <span class="tabular-nums">{{ formatCents(activeDraftTotalCents) }}</span>
            <span
              v-if="activeDraftItemsCount > 0"
              class="sales-pos-cart-fab-count inline-flex items-center justify-center min-w-[22px] h-[22px] px-1.5 rounded-full bg-(--hf-on-action)/20 text-(--hf-on-action) text-xs font-semibold tabular-nums"
              data-testid="mobile-cart-fab-count"
            >
              {{ activeDraftItemsCount }}
            </span>
          </span>
          <span class="flex items-center gap-1 shrink-0">
            Ver carrito
            <UIcon
              name="i-lucide-chevron-right"
              class="h-4 w-4"
              data-testid="mobile-cart-chevron"
            />
          </span>
        </button>

        <AppResponsiveDrawer
          v-if="isMobileViewport"
          :open="cartDrawerOpen"
          title="Carrito"
          :description="`${activeDraftItemsCount} ${activeDraftItemsCount === 1 ? 'producto' : 'productos'} · ${formatCents(activeDraftTotalCents)}`"
          close-aria-label="Cerrar carrito"
          mobile-body-class="overflow-hidden"
          data-testid="mobile-cart-drawer"
          :portal-class="MOBILE_CART_PORTAL_CLASS"
          @update:open="cartDrawerOpen = $event"
          @after:leave="handleCartAfterLeave"
        >
          <!-- T4g (L13): one line, so the sheet gives its height to the cart lines. -->
          <template #title>
            <p data-testid="mobile-cart-title" class="flex min-w-0 items-baseline gap-1.5 truncate">
              <span class="text-base font-semibold leading-tight text-highlighted">Carrito</span>
              <span class="truncate text-xs tabular-nums text-muted">
                · {{ activeDraftItemsCount }}
                {{ activeDraftItemsCount === 1 ? 'producto' : 'productos' }} ·
                {{ formatCents(activeDraftTotalCents) }}
              </span>
            </p>
          </template>
          <template #body>
            <ActiveSalePanel
              ref="mobileSalePanelRef"
              :drafts="drafts"
              :active-draft="activeDraft"
              :customer-credit="draftCustomerCredit.credit.value"
              :active-tab-id="activeTabId"
              :is-loading-list="isLoadingList"
              :is-mutating="isMutating"
              :is-customer-mutation-pending="isCustomerMutationPending"
              :item-image-map="itemImageMap"
              :applicable-promotions="applicablePromotions"
              :is-loading-promotions="isLoadingPromotions"
              :applied-manual-promotion-ids="[]"
              :mobile-sheet="true"
              :portal-class="ENTRY_PORTAL_CLASS"
              :on-submit-price-override="handleSubmitPriceOverride"
              :on-apply-discount="handleApplyDiscount"
              :on-remove-discount="handleRemoveDiscount"
              :on-remove-item="handleRemoveItem"
              :on-update-quantity="submitLineQuantity"
              :customer-pets="customerPets"
              :can-read-pets="canReadPets"
              :on-set-item-pet="setLinePet"
              :on-apply-global-discount="handleApplyGlobalDiscount"
              :on-remove-global-discount="handleRemoveGlobalDiscount"
              :can-convert-to-quotation="canConvertToQuotation"
              :can-convert-to-order="canUseOrders"
              :promotion-removal="promotionRemovalGate"
              @charge-click="openPaymentModal"
              @convert-to-quotation="openSaleToQuotation"
              @convert-to-order="openSaleToOrder"
              @open-customer-assignment="handleOpenCustomerAssignment"
              @unassign-customer="handleUnassignCustomer"
              @remove-order-promo="handleVetoRequest"
              @remove-promo="handleVetoRequest"
              @restore-promotion="handleRestorePromotion"
              @apply-manual-promo="handleApplyManualPromo"
              @remove-manual-promo="handleRemoveManualPromo"
              @change-price-list="handleChangePriceList"
              @switch-tab="handleSwitchTab"
              @close-tab="handleCloseTab"
              @create-tab="handleCreateTab"
              @update-qty="handleUpdateQty"
              @clear-items="handleClearItems"
            />
          </template>
        </AppResponsiveDrawer>
      </div>
    </div>

    <!-- ODD global-search T3b: a parent product hit opens the catalog's variant picker. -->
    <VariantPickerModal
      v-model:open="searchVariantOpen"
      :product-id="searchVariantProduct?.id ?? null"
      :product-name="searchVariantProduct?.name ?? ''"
      :variants="searchVariantProduct?.variants ?? []"
      :display-unit="searchVariantProduct?.soldInBulk ? (searchVariantProduct.displayUnit ?? 'kg') : null"
      :quantity-scale="searchVariantProduct?.quantityScale ?? null"
      :portal-class="ENTRY_PORTAL_CLASS"
      @add-variant="handleAddSearchVariant"
    />

    <AssignCustomerSlideover
      v-if="activeDraft?.id && assignCustomerSlideoverOpen"
      v-model:open="assignCustomerSlideoverOpen"
      :sale-id="activeDraft.id"
      :portal-class="CUSTOMER_PORTAL_CLASS"
    />

    <SaleCustomerMovedDialog
      :open="customerMovedOpen"
      :customer-name="customerMoved?.customerName ?? null"
      :branch-name="customerMoved?.branchName ?? null"
      :busy="removingMovedCustomer"
      @update:open="closeCustomerMoved"
      @change="changeMovedCustomer"
      @remove="removeMovedCustomer"
    />

    <PaymentModal
      v-if="activeDraft?.id"
      v-model:open="paymentModalOpen"
      :sale-id="activeDraft.id"
      :customer="activeDraft.customer ?? null"
      :customer-credit="draftCustomerCredit.credit.value"
      :credit-days-source="draftCustomerCredit.daysSource.value"
      :store-credit-balance-cents="draftStoreCreditCents"
      :linked-store-credit="draftLinkedStoreCredit"
      :store-credit-refusal="chargeStoreCreditRefusal"
      :shipping-address="activeDraft.shippingAddress ?? null"
      :total-cents="paymentTotalCents"
      :order-method="paymentOrderMethod"
      :is-submitting="isMutating || isChargeTemporarilyBlocked"
      :external-error="inlineAmountError"
      :catalog-clear-signal="catalogClearSignal"
      :requote-accept-signal="requoteAcceptSignal"
      :fresh-key-signal="freshKeySignal"
      :portal-class="ENTRY_PORTAL_CLASS"
      @submit="
        ({ saleId, payload, idempotencyKey }) =>
          void handleChargeDraft(saleId, payload, idempotencyKey)
      "
      @request-assign-customer="handleRequestAssignCustomerFromPayment"
    />

    <!-- PCA-2 (backend guide §3.2): dedicated acceptance modal for a
         `PROMO_CAPACITY_RE_QUOTE`. The payment draft stays open beneath it;
         confirming only mints a fresh key and returns the cashier to the
         payment state (no auto-charge). -->
    <PromotionCapacityRequoteModal
      v-if="requoteSnapshot"
      :open="requoteModalOpen"
      :subtotal-cents="requoteSnapshot.subtotalCents"
      :discount-cents="requoteSnapshot.discountCents"
      :total-cents="requoteSnapshot.totalCents"
      :excluded-promotions="requoteSnapshot.excludedPromotions"
      :capped-promotions="requoteSnapshot.cappedPromotions"
      :portal-class="ENTRY_PORTAL_CLASS"
      @accept="handleAcceptRequote"
    />

    <PaymentSuccessModal
      v-if="latestChargeSuccess"
      v-model:open="successModalOpen"
      :folio="latestChargeSuccess.folio"
      :total-cents="latestChargeSuccess.totalCents"
      :paid-cents="latestChargeSuccess.paidCents"
      :change-due-cents="latestChargeSuccess.changeDueCents"
      :debt-cents="latestChargeSuccess.debtCents"
      :payment-status="latestChargeSuccess.paymentStatus"
      :confirmed-at="latestChargeSuccess.confirmedAt"
      :sale-id="latestChargeSuccess.saleId"
      :store-credit-parts="latestChargeStoreCreditParts"
      @print-ticket="handlePrintTicket"
      :portal-class="ENTRY_PORTAL_CLASS"
    />

    <!-- T2 (quotation-sale-conversion): «Pasar a cotización». One instance
         for the desktop and mobile carts; it keeps the captured sale id. -->
    <SaleToQuotationModal
      v-model:open="quotationDialogOpen"
      :sale-id="quotationDialogSaleId"
      :item-count="quotationDialogItemCount"
      :portal-class="ENTRY_PORTAL_CLASS"
      @converted="(result) => void handleQuotationCreated(result)"
      @open-quotation="openQuotation"
    />

    <!-- T4a (audit #2, board 08): closing a sale with content. -->
    <UModal class="hf-dialog"
      v-model:open="closeDialogOpen"
      :content="{ class: 'sm:max-w-2xl' }"
      :title="closeDialogTitle"
      :close="{ 'aria-label': 'Seguir con la venta', class: 'size-11 justify-center' }"
      :ui="{ content: ENTRY_PORTAL_CLASS }"
    >
      <!-- Live bulk audit B7: the body says it once (no second, hidden description read again). -->
      <template #body>
        <div data-testid="close-sale-dialog" class="sales-pos-close-dialog">
          <p data-testid="close-sale-description" class="text-sm text-(--hf-ink)">
            {{ closeDialogDescription }}
          </p>
        </div>
      </template>
      <template #footer>
        <div class="sales-pos-close-actions">
          <UButton
            data-testid="close-sale-keep"
            class="min-h-11"
            color="neutral"
            variant="outline"
            icon="i-lucide-arrow-left"
            label="Seguir con la venta"
            @click="closeDialogOpen = false"
          />
          <UButton
            v-if="canQuoteClosingSale"
            data-testid="close-sale-quote"
            class="min-h-11"
            color="neutral"
            variant="outline"
            icon="i-lucide-file-text"
            label="Guardar como cotización"
            :disabled="isMutating"
            @click="quoteClosingSale"
          />
          <UButton
            data-testid="close-sale-discard"
            class="min-h-11"
            color="error"
            icon="i-lucide-trash-2"
            label="Cerrar y descartar"
            @click="confirmDiscardClosingSale"
          />
        </div>
      </template>
    </UModal>

    <!-- promotions-in-sale C.5: auto-promo veto confirmation.
         Serves BOTH the order-level `remove-order-promo` and the per-line
         `remove-promo` (kind is irrelevant — both call vetoAutoPromotion). -->
    <ConfirmModal class="hf-dialog"
      v-model:open="vetoConfirmOpen"
      title="Quitar promoción"
      description="La promoción vuelve a «Promociones disponibles»; puedes aplicarla de nuevo."
      confirm-label="Quitar promoción"
      confirm-color="error"
      :ui="{ content: ENTRY_PORTAL_CLASS }"
      @confirm="handleConfirmVeto"
    />

    <!-- T4i (handoff 44 §6.2): removing an AUTOMATIC promotion asks for a reason. -->
    <PromotionRemovalDialog
      v-if="promotionRemoval"
      :open="promotionRemovalOpen"
      :promotion-title="promotionRemoval.title"
      :send="sendPromotionRemoval"
      :portal-class="ENTRY_PORTAL_CLASS"
      @update:open="onPromotionRemovalOpen"
      @removed="handlePromotionRemoved"
    />

    <!-- D9 (handoff 52 §2): charging a $0.00 total needs a manager. -->
    <!-- bulk-selling T2: how much of a bulk product (Peso / Monto / Paquete). -->
    <BulkQuantityDialog
      v-if="bulkAddOpen"
      v-model:open="bulkAddOpen"
      :target="bulkAddTarget"
      :portal-class="ENTRY_PORTAL_CLASS"
      :price-list-name="bulkAddPriceListName"
      :on-submit="submitBulkAdd"
    />

    <ManagerApprovalDialog
      v-if="zeroTotalApproval"
      :open="zeroTotalApprovalOpen"
      :zero-total="true"
      :initial-error="zeroTotalApproval.error"
      :body="zeroTotalApproval.body"
      :send="sendZeroTotalApproval"
      :portal-class="ENTRY_PORTAL_CLASS"
      @update:open="onZeroTotalApprovalOpen"
    />

    <!-- reserved-stock T2 (handoff 70 §8.2): selling stock held by deferred sales needs a manager. -->
    <ManagerApprovalDialog
      v-if="reservedStockApproval"
      :open="reservedStockApprovalOpen"
      :reserved-stock="reservedStockApproval.figures"
      :initial-error="reservedStockApproval.error"
      :body="reservedStockApproval.body"
      :send="sendReservedStockApproval"
      :portal-class="ENTRY_PORTAL_CLASS"
      @update:open="onReservedStockApprovalOpen"
    />

    <!-- customer-credit T1 (handoff 72 §5.2): a debt over the credit limit or with overdue debt. -->
    <ManagerApprovalDialog
      v-if="creditApprovalRequest"
      :open="creditApprovalOpen"
      :credit="creditApprovalRequest.figures"
      :initial-error="creditApprovalRequest.error"
      :body="creditApprovalRequest.body"
      :send="sendCreditApproval"
      :portal-class="ENTRY_PORTAL_CLASS"
      @update:open="onCreditApprovalOpen"
    />

    <!-- zero-price-lines (handoff 67): sell a line without price at $0.00 (S3) or gift it (S4). -->
    <ManagerApprovalDialog
      v-if="lineApproval"
      :open="lineApprovalOpen"
      :line="lineApprovalLine"
      :body="{}"
      :send="sendLineApproval"
      :portal-class="ENTRY_PORTAL_CLASS"
      @update:open="onLineApprovalOpen"
    />

    <!-- T4h2 (handoff 44 §4.1): a quantity change on a manual line over the threshold. -->
    <ManagerApprovalDialog
      v-if="qtyApproval"
      :open="qtyApprovalOpen"
      :details="qtyApproval.details"
      :body="qtyApproval.body"
      :send="sendQtyApproval"
      :portal-class="ENTRY_PORTAL_CLASS"
      @update:open="onQtyApprovalOpen"
    />

    <!-- ODD global-search T3a: «Descuento a toda la venta» from the palette — the cart menu's dialog and handler. -->
    <GlobalDiscountModal
      v-if="paletteDiscountOpen && activeDraft"
      v-model:open="paletteDiscountOpen"
      :item-count="activeDraft.items.length"
      :has-existing-discounts="activeDraftHasDiscounts"
      :portal-class="ENTRY_PORTAL_CLASS"
      :on-apply-global-discount="handleApplyGlobalDiscount"
    />
  </div>
</template>
