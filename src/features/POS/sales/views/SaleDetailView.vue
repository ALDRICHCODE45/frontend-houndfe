<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { AxiosError } from 'axios'
import { breakpointsTailwind, useBreakpoints } from '@vueuse/core'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { useSaleDetail } from '../composables/useSaleDetail'
import { useDebtPayment } from '../composables/useDebtPayment'
import { useSaleComments } from '../composables/useSaleComments'
import { useUpdatePaymentReference } from '../composables/useUpdatePaymentReference'
import { saleApi, SalePdfError, type SalePdfFormat } from '../api/sale.api'
import { formatCentsMXN } from '../utils/currency.utils'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import { saleApprovalEvents } from '../utils/zeroPrice.utils'
import { getDeliveryStatusBadge, getPaymentStatusBadge, saleBadgeTone } from '../utils/saleStatus.utils'
import { SALE_PAYMENT_STATUS, SALE_STATUS } from '../constants/sale.constants'
import { usedOtherBranchStoreCredit } from '../utils/saleCancelRefund.utils'
import SaleDetailItemsList from '../components/SaleDetailItemsList.vue'
import SaleDetailTotalsCard from '../components/SaleDetailTotalsCard.vue'
import SaleDetailSalesDataCard from '../components/SaleDetailSalesDataCard.vue'
import SaleDetailHistoryCard from '../components/SaleDetailHistoryCard.vue'
import PaymentsListSection from '../components/PaymentsListSection.vue'
import DebtPaymentModal from '../components/DebtPaymentModal.vue'
import AssignSellerSlideover from '../components/AssignSellerSlideover.vue'
import SaleDetailCancellationCard from '../components/SaleDetailCancellationCard.vue'
import SaleCancelDialog from '../components/SaleCancelDialog.vue'
import type { SaleCancellationReason, SaleCancellationResponse, SaleCancelRefundChoice } from '../interfaces/sale.types'
import {
  SALE_HOLD_EXPIRED_EXPLANATION,
  SALE_HOLD_EXPIRED_ICON,
  SALE_HOLD_EXPIRED_TAG,
  SALE_CANCELED_VIA_BOT_TAG,
  isSaleHoldExpiredCancel,
} from '../utils/saleCancellation.utils'
import SaleDetailRefundsCard from '../components/SaleDetailRefundsCard.vue'
import SaleDetailHoldCard from '../components/SaleDetailHoldCard.vue'
import SaleDetailStockSection from '../components/SaleDetailStockSection.vue'
import SaleDetailPickupCard, { isBotPickupAwaitingHandover } from '../components/SaleDetailPickupCard.vue'
import SaleHoldDeadlineDialog from '../components/SaleHoldDeadlineDialog.vue'
import {
  canExpireSaleHold,
  isSaleHoldLive,
  saleHoldExpireDescription,
  saleHoldExpireKeepsAttempt,
  saleHoldLine,
} from '../utils/saleHold.utils'
import SettleRefundSlideover from '@/features/POS/refunds/components/SettleRefundSlideover.vue'
// ODD pos-orders-shipping T4b: the «Pedido» block (only for orders; `order` is passed through).
import SaleOrderBlock from '@/features/shipping/orders/components/SaleOrderBlock.vue'
import type { PendingRefundListRow } from '@/features/POS/refunds/composables/usePendingRefundsList'
import ConfirmModal from '@/core/shared/components/ConfirmModal.vue'
import DetailPageFrame from '@/core/shared/components/DetailPageFrame.vue'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import RowActionsMenu, { type RowAction } from '@/core/shared/components/RowActionsMenu.vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { useSaleCancellation } from '../composables/useSaleCancellation'
import { useSaleHoldExpire } from '../composables/useSaleHoldExpire'
import { storeCreditBalanceOf } from '@/core/shared/payments/storeCredit'
// linked-customers T3b (handoff 76 §9.7): «Registrar pago» with store credit of linked branches.
import { mapLinkedStoreCredit } from '@/features/POS/customers/api/customer.api'
// ODD move-sale T2 (doc 79): «Mover a otra sucursal…»; the panel loads only when opened.
import SaleMovePanel, { type SaleMoveDone } from '../components/move/SaleMovePanel.vue'
// ODD move-sale T3 (doc 79 §7, §11; board 06): the trail, the result and the branch jump.
import SaleMoveTrailBanner from '../components/move/SaleMoveTrailBanner.vue'
import SaleBranchJumpNotice from '../components/move/SaleBranchJumpNotice.vue'
import { useOpenSaleInBranch } from '../composables/useOpenSaleInBranch'
import {
  SALE_MOVED_TEXT,
  SALE_MOVED_TITLE,
  moveDoneCopy,
  moveHistoryEvents,
  movedBadgeLabel,
  movedFromBanner,
  movedToBanner,
  readMoveDone,
  rememberMoveDone,
  type SaleMoveDoneRecord,
} from '../utils/saleMoveTrail.utils'
import '../styles/sales-detail-visual.css'

declare const useToast: () => {
  add: (options: {
    title: string
    description?: string
    color?: 'success' | 'error' | 'warning' | 'primary' | 'neutral'
  }) => void
}

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

const saleId = computed(() => String(route.params.id ?? ''))
const canReadSales = computed(() => authStore.userCan('read', 'Sale'))
const { sale, isLoading, isError, isNotFound, refetch } = useSaleDetail(saleId)
// ODD move-sale T3 (doc 79 §7): the origin of a move is MOVED and read-only.
const isMoved = computed(() => sale.value?.status === SALE_STATUS.MOVED)
// UX audit 4.3: the line authorizations (gift, sold without price) also go to the history; T3: and
// the move, on each side that knows it (`movedTo` / `movedFrom`). T4 (doc 79 §7.2): the server's
// timeline carries SALE_MOVED_OUT / SALE_MOVED_IN; then nothing is synthesized (never twice).
const timelineHasMoves = computed(() =>
  (sale.value?.timeline ?? []).some((event) => event.type === 'SALE_MOVED_OUT' || event.type === 'SALE_MOVED_IN'),
)
const approvalEvents = computed(() =>
  sale.value
    ? [
        ...saleApprovalEvents(sale.value.items, sale.value.confirmedAt),
        ...(timelineHasMoves.value ? [] : moveHistoryEvents(sale.value.movedTo ?? null, sale.value.movedFrom ?? null)),
      ]
    : [],
)
// Below md the one primary action moves to the sticky bottom bar.
const mobile = useBreakpoints(breakpointsTailwind).smaller('md')
const { addComment, updateComment, deleteComment, isPending: commentsPending, lastError } = useSaleComments(saleId)
const debtModalOpen = ref(false)
const sellerSlideoverOpen = ref(false)
const { isSubmitting } = useDebtPayment(saleId.value)
// PCA-3: full confirmed-sale cancellation. VENTAS-11: the dialog asks the reason and the view
// forwards the cashier's choice.
const cancelModalOpen = ref(false)
// ODD pos-orders-shipping T7 (handoff 39 §3): an order with an active carrier label is refused
// with 409 SHIPMENT_ACTIVE (nothing cancelled). The confirmation closes and a notice points at the
// order block's «Cancelar guía». Every other sale behaves exactly as before.
const shipmentGuard = ref<{ shipmentId: string | null } | null>(null)
const orderBlock = ref<{ revealCancelLabel: () => boolean } | null>(null)
// Handoff 74 §3 (T5): a cancel that created a refund keeps the dialog open on its summary.
const cancelResult = ref<SaleCancellationResponse | null>(null)
const {
  cancelSale,
  isPending: cancellationPending,
  refundError: cancelRefundError,
} = useSaleCancellation(saleId, {
  onShipmentActive: (shipmentId) => {
    cancelModalOpen.value = false
    shipmentGuard.value = { shipmentId }
  },
})
const guardCanReveal = ref(true)

function goToCancelLabel() {
  guardCanReveal.value = orderBlock.value?.revealCancelLabel() ?? false
}
const canCancelSale = computed(
  () => sale.value?.status === SALE_STATUS.CONFIRMED && authStore.userCan('delete', 'Sale'),
)
// ODD move-sale T2 (S7, doc 79 §8): move:Sale here AND a membership in another branch. A single-branch
// user (or one without the key) sees the exact main menu and the panel never mounts, so no request.
const canOfferMove = computed(
  () =>
    !!sale.value
    && sale.value.status !== SALE_STATUS.DRAFT
    // T3: a MOVED origin is read-only; its banner says why (doc 79 §7).
    && sale.value.status !== SALE_STATUS.MOVED
    && (authStore.memberships?.length ?? 0) > 1
    && authStore.userCan('move', 'Sale'),
)
const moveOpen = ref(false)
// Mounted on the first opening and kept, so closing still animates.
const moveMounted = ref(false)

// ── T3: after moving, the trail and the branch jump ──────────────────────────────────────────────
const tenantName = (tenantId: string | null | undefined) =>
  (authStore.memberships as Array<{ id: string; name: string }> | undefined)?.find((tenant) => tenant.id === tenantId)?.name ?? null
const hereName = computed(() => tenantName(authStore.currentTenantId))
const isMemberOf = (tenantId: string) => (authStore.memberships as Array<{ id: string }> | undefined)?.some((tenant) => tenant.id === tenantId) === true
/** What this tab just moved (kept in sessionStorage, so a reload still offers «Ver venta en …»). */
const moveDone = ref<SaleMoveDoneRecord | null>(null)
watch(
  [saleId, () => authStore.currentTenantId],
  () => {
    moveDone.value = authStore.currentTenantId ? readMoveDone(authStore.currentTenantId, saleId.value) : null
  },
  { immediate: true },
)

function onSaleMoved(done: SaleMoveDone) {
  const record: SaleMoveDoneRecord = {
    targetTenantId: done.targetTenantId,
    targetName: done.targetName,
    targetSaleId: done.targetSaleId,
    targetFolio: done.targetFolio,
    warnings: done.warnings,
    confirmedByRead: done.confirmedByRead,
  }
  moveDone.value = record
  if (authStore.currentTenantId) rememberMoveDone(authStore.currentTenantId, saleId.value, record)
  const copy = moveDoneCopy(record)
  useToast().add({ title: copy.title, description: copy.lines[0], color: 'success' })
  void refetch()
}

const trail = computed(() => {
  const current = sale.value
  if (!current) return null
  if (current.status === SALE_STATUS.MOVED) {
    const copy = movedToBanner(current.movedTo ?? null, moveDone.value, hereName.value)
    const fresh = moveDone.value
    // Right after moving, the button names the result (board 06 «Ver venta en Norte»).
    const open = copy.open && fresh && !current.movedTo ? { ...copy.open, label: copy.open.label.replace(/^Ver en /, 'Ver venta en ') } : copy.open
    // The result lines this tab knows and the banner does not say yet (no folio known → where to find it).
    // The first line says where it is; the rest are warnings (negative stock, images).
    const doneLines = fresh ? moveDoneCopy(fresh).lines : []
    const extra = doneLines
      .map((text, index) => ({ text, warning: index > 0 }))
      .filter((line) => !copy.lines.includes(line.text))
    return { copy: { ...copy, open }, extra }
  }
  if (current.movedFrom) return { copy: movedFromBanner(current.movedFrom), extra: [] as Array<{ text: string; warning: boolean }> }
  return null
})
// T4 (doc 79 §7.2): a sale that arrived moved and was moved again (chain middle) also says where it came from.
// Two «Ver en …» buttons can point at the same branch: each names its own folio then.
const arrivalTrail = computed(() => {
  const current = sale.value
  if (!current || current.status !== SALE_STATUS.MOVED || !current.movedFrom) return null
  const copy = movedFromBanner(current.movedFrom)
  const folio = current.movedFrom.folio
  return copy.open && folio ? { ...copy, open: { ...copy.open, label: copy.open.label.replace(/^Ver en /, `Ver ${folio} en `) } } : copy
})
const departureTrail = computed(() => {
  const value = trail.value
  const folio = sale.value?.movedTo?.folio
  if (!value || !arrivalTrail.value || !value.copy.open || !folio) return value
  return { ...value, copy: { ...value.copy, open: { ...value.copy.open, label: value.copy.open.label.replace(/^Ver (venta )?en /, `Ver ${folio} en `) } } }
})
function openArrival() {
  const target = arrivalTrail.value?.open
  if (target) void openSale.openInBranch({ tenantId: target.tenantId, saleId: target.saleId }, saleId.value)
}
const movedBadge = computed(() => (isMoved.value ? movedBadgeLabel(sale.value?.movedTo ?? null, moveDone.value) : null))
const openSale = useOpenSaleInBranch()
function openTrail() {
  const target = trail.value?.copy.open
  if (target) void openSale.openInBranch({ tenantId: target.tenantId, saleId: target.saleId }, saleId.value)
}

// «Ahora estás en …» after «Ver en …» (system.md «Branch-switch banner»).
const jumpFrom = computed(() => {
  const query = (route.query ?? {}) as Record<string, unknown>
  const from = typeof query.desde === 'string' ? query.desde : ''
  const fromSaleId = typeof query.desdeVenta === 'string' ? query.desdeVenta : ''
  if (!from || !fromSaleId || from === authStore.currentTenantId || !tenantName(from)) return null
  return { tenantId: from, saleId: fromSaleId, name: tenantName(from)! }
})
const jumpDismissed = ref(false)
watch(saleId, () => {
  jumpDismissed.value = false
})
const jumpBack = useOpenSaleInBranch()
function goBackToBranch() {
  const from = jumpFrom.value
  if (from) void jumpBack.openInBranch({ tenantId: from.tenantId, saleId: from.saleId })
}
// Handoff 74 §3.2: changing the expected deductions when cancelling needs its own permission.
const canEditCancelDeductions = computed(() => authStore.userCan('update', 'RefundDeduction'))
// §9.7: the sale customer's per-branch store credit (switch on + real group), for «Registrar pago».
// L15-M1 / L14 decision: shown whenever the server sends it (the business switch is the authority),
// also to a single-branch cashier.
const saleLinkedStoreCredit = computed(() => mapLinkedStoreCredit(sale.value?.customer?.linkedStoreCredit) ?? null)
// §9.7: a cancel returns each store-credit part to the branch it came from. L15-L4: said only when the
// sale used another branch's store credit AND the rows say where each part came from; otherwise the
// summary keeps the plain wording.
const cancelStoreCreditNote = computed(() =>
  usedOtherBranchStoreCredit(sale.value?.payments, authStore.currentTenantId),
)

function onCancelDialogOpen(open: boolean) {
  cancelModalOpen.value = open
  if (!open) cancelResult.value = null
}
// sales-pos-charge WU-B.7: PaymentsListSection emits `submit`; the view owns
// the mutation per design D6 so the section stays presentational and the
// slideover can be tested in isolation. The composable handles its own
// toast + cache invalidation, so this handler only needs to forward.
const { updateReference: updatePaymentReference, isPending: referencePending } = useUpdatePaymentReference(() => saleId.value)

async function handleReferenceSubmit(payload: { paymentId: string; reference: string | null }) {
  try {
    await updatePaymentReference({
      paymentId: payload.paymentId,
      payload: { reference: payload.reference },
    })
  } catch {
    // Toast already dispatched by the composable; swallow rejection so the
    // call site stays clean.
  }
}

// BE handoff 24 §3: POST /sales/:id/payments needs `update:Sale`, and ONLINE (bot) sales are
// chargeable at the counter like POS ones, so the channel plays no part here.
const canUpdateSale = computed(() => authStore.userCan('update', 'Sale'))
// ODD owner-decisions-permissions T6 (handoff 59 §1 row 7): comments follow read:SaleComment;
// writing one also needs create:SaleComment.
const canReadSaleComments = computed(() => authStore.userCan('read', 'SaleComment'))
const canCreateSaleComments = computed(
  () => canReadSaleComments.value && authStore.userCan('create', 'SaleComment'),
)
const canRegisterPayment = computed(
  () =>
    canUpdateSale.value
    && sale.value?.paymentStatus !== SALE_PAYMENT_STATUS.PAID
    && sale.value?.status === SALE_STATUS.CONFIRMED,
)
// One primary per surface: while a shortage blocks the sale and «Volver a apartar» is offered (same
// rule as SaleDetailStockCard), that action leads and «Registrar pago» drops to secondary.
const reReserveLeads = computed(
  () => sale.value?.hasStockShortage === true && canUpdateSale.value && sale.value?.status === SALE_STATUS.CONFIRMED,
)
const registerPaymentButton = computed(() =>
  reReserveLeads.value
    ? { color: 'neutral' as const, variant: 'outline' as const, class: 'sales-detail-primary-action' }
    : { class: 'hf-primary-control sales-detail-primary-action' },
)

// BE handoff 24 §1–§2: the live pay-in-store hold and its «Cambiar plazo» (`update:Sale`). Any
// payment or a cancellation ends it, and the refetched sale hides it.
const liveHold = computed(() => (sale.value && isSaleHoldLive(sale.value) ? sale.value.hold : null))
// The card shows whenever the hold has something to say, «Apartado vencido · revisar» included
// (a sale opened from the SALE_HOLD_REVIEW notice). «Cambiar plazo» only while the hold is
// editable (§2: CONFIRMED + CREDIT; a PARTIAL sale gets SALE_HOLD_NOT_EDITABLE).
// hold-expire-now T2 (§6): «Vencer apartado ahora» while CONFIRMED, stage < 2 and not fully paid,
// so a partly paid hold (no badge after a payment) still shows the card to whoever can expire it.
const canExpireHold = computed(() => !!sale.value && !isMoved.value && canExpireSaleHold(sale.value) && canUpdateSale.value)
const showHoldCard = computed(
  () => !isMoved.value && ((sale.value ? saleHoldLine(sale.value) !== null : false) || canExpireHold.value),
)
const canEditHold = computed(() => liveHold.value !== null && canUpdateSale.value)

// reserved-stock T1/T2 (handoff 70 §3, §8.3, §8.5): «Descuenta al entregar», «Falta stock» and
// «Volver a apartar» (`update:Sale`). The section mounts only when it has something to say.
const showStockCard = computed(
  () => !!sale.value && !isMoved.value && (sale.value.stockMode === 'AT_DELIVERY' || sale.value.hasStockShortage === true),
)
// Handoff 70 §8.6: a bot «recoger en tienda» order is handed over at the counter like a POS one.
const showPickupCard = computed(() => !!sale.value && !isMoved.value && isBotPickupAwaitingHandover(sale.value))
const holdDialogOpen = ref(false)

const { expireHold, resetAttempt: resetExpireAttempt, isPending: expirePending } = useSaleHoldExpire(saleId)
const expireModalOpen = ref(false)
const expireDescription = computed(() => (sale.value ? saleHoldExpireDescription(sale.value) : ''))

function openExpireModal() {
  resetExpireAttempt()
  expireModalOpen.value = true
}

// Success closes; a sale that changed under the user (reloaded) closes too, since the dialog no
// longer describes it. An uncertain failure stays open so «Vencer apartado» retries the same key.
async function handleConfirmExpire() {
  const version = sale.value?.hold?.version
  if (version === undefined) return
  const result = await expireHold(version)
  if (result.ok || (result.code !== 'PENDING' && !saleHoldExpireKeepsAttempt(result.code))) {
    expireModalOpen.value = false
  }
}

// T20: a cancelled sale opens read-only, with its cancellation and refunds.
const isCanceled = computed(() => sale.value?.status === SALE_STATUS.CANCELED)
const isHoldExpiredCancel = computed(() => !!sale.value && isSaleHoldExpiredCancel(sale.value))
// Handoff 74 §3: the customer cancelled it by WhatsApp; the card's «Canal» row says it in full.
const isBotCancel = computed(() => isCanceled.value && sale.value?.canceledVia === 'BOT')
// Handoff 36 §3: `order` is null for counter and bot sales; the block decodes the rest itself.
const isOrder = computed(() => (sale.value as { order?: unknown } | null | undefined)?.order != null)
const canSettleRefunds = computed(() => authStore.userCan('update', 'SaleRefund'))

// «Liquidar» reuses the refunds settle slideover. The row is rebuilt from the detail on every
// refetch (useSettleRefund invalidates it), so a partial return shows the new balance.
const settleOpen = ref(false)
const settleRefundId = ref<string | null>(null)
const settleRow = computed<PendingRefundListRow | null>(() => {
  const current = sale.value
  const refund = current?.refunds?.find((item) => item.id === settleRefundId.value)
  if (!current || !refund) return null
  return {
    ...refund,
    saleId: current.id,
    folioLabel: current.folio,
    customerLabel: current.customer?.name ?? 'Público general',
    saleFound: true,
  }
})

function openSettle(refundId: string) {
  if (!canSettleRefunds.value) return
  settleRefundId.value = refundId
  settleOpen.value = true
}

// Below lg the columns dissolve and each section takes its order; a cancelled sale leads
// with the cancellation and its refunds.
const sectionOrder = computed(() =>
  isCanceled.value
    ? { cancellation: 'order-1', refunds: 'order-2', items: 'order-3', totals: 'order-4', payments: 'order-5', data: 'order-6', history: 'order-7' }
    : { cancellation: '', refunds: '', items: 'order-1', totals: 'order-2', payments: 'order-3', data: 'order-4', history: 'order-5' },
)

// Header status badges: domain badge mapped to a StatusBadge tone.
const deliveryBadge = computed(() => {
  const badge = getDeliveryStatusBadge(sale.value?.deliveryStatus ?? '')
  return { label: badge.label, tone: saleBadgeTone(badge.color) }
})
const paymentBadge = computed(() => {
  if (!sale.value?.paymentStatus) return null
  const badge = getPaymentStatusBadge(sale.value.paymentStatus)
  return { label: badge.label, tone: saleBadgeTone(badge.color) }
})

// sales-pdf-download: tracks which PDF format is currently being fetched so
// only that dropdown row shows the loading spinner (R5). null when idle.
// Guard: if non-null, a fetch is already in-flight — reject concurrent clicks.
const generatingPdfFormat = ref<SalePdfFormat | null>(null)
const pdfAbortController = ref<AbortController | null>(null)

const actionItems = computed(() => {
  const status = sale.value?.status
  const isConfirmed = status === SALE_STATUS.CONFIRMED
  // R7: CANCELED sales MUST NOT display PDF format options at all.
  // DRAFT keeps them visible-but-disabled so the header can render the
  // "Solo disponible para ventas confirmadas" tooltip (R1).
  // ODD move-sale T3 (doc 79 §7): a MOVED origin keeps its receipts (marked «Movida a …» by the server).
  const isMovedSale = status === SALE_STATUS.MOVED
  const showPdfEntries = status === SALE_STATUS.CONFIRMED || status === SALE_STATUS.DRAFT || isMovedSale
  const generating = generatingPdfFormat.value

  const items: Array<RowAction & {
    loading?: boolean
    onSelect?: (event: Event) => void
  }> = []

  // The "…" marks the items that open something before acting. While one
  // receipt is being generated its row says so and the other is held (the
  // click handler already rejects a concurrent fetch).
  if (showPdfEntries) {
    items.push(
      {
        key: 'receipt-a4',
        label: generating === 'receipt-a4' ? 'Generando recibo A4…' : 'Recibo A4',
        icon: 'i-lucide-download',
        disabled: !(isConfirmed || isMovedSale) || generating !== null,
        loading: generating === 'receipt-a4',
        onSelect: () => void handlePreviewPdf('receipt-a4'),
      },
      {
        key: 'receipt-ticket',
        label: generating === 'receipt-ticket' ? 'Generando recibo ticket…' : 'Recibo ticket',
        icon: 'i-lucide-download',
        disabled: !(isConfirmed || isMovedSale) || generating !== null,
        loading: generating === 'receipt-ticket',
        onSelect: () => void handlePreviewPdf('receipt-ticket'),
      },
    )
  }

  // The seller assignment has no loose header button anymore: it lives here
  // (and in the DATOS card, which stays available for every status).
  // ROLES-07: changing the seller needs update:Sale (the seller PUT answers 403 otherwise).
  if (isConfirmed && canUpdateSale.value) {
    items.push({
      key: 'assign-seller',
      label: 'Asignar vendedor',
      icon: 'i-lucide-user-plus',
      disabled: false,
      onSelect: () => {
        sellerSlideoverOpen.value = true
      },
    })
  }

  // ODD move-sale T2 (board 02-b «Entrada»): before the separator; «Cancelar venta…» stays last.
  if (canOfferMove.value) {
    items.push({
      key: 'move-sale',
      label: 'Mover a otra sucursal…',
      icon: 'i-lucide-arrow-left-right',
      disabled: false,
      onSelect: () => {
        moveMounted.value = true
        moveOpen.value = true
      },
    })
  }

  // PCA-3: full-sale cancellation lives INSIDE this menu (not a wide header
  // button) so the mobile header never overflows. Rendered only for a
  // CONFIRMED sale AND the exact `delete:Sale` permission (backend guide §2.1).
  // Destructive, so last and with a confirmation.
  if (canCancelSale.value) {
    items.push({
      key: 'cancel-sale',
      label: 'Cancelar venta…',
      icon: 'i-lucide-x-circle',
      disabled: false,
      destructive: true,
      onSelect: () => {
        cancelModalOpen.value = true
      },
    })
  }

  return items
})

function onSaleAction(key: string) {
  actionItems.value.find((item) => item.key === key)?.onSelect?.(new Event('select'))
}

// PCA-3: success closes the modal; failure keeps it open so the user can
// recover (retry) or dismiss without losing context. The composable owns the
// success/error toasts and the cache invalidation.
async function handleConfirmCancellation(
  reason: SaleCancellationReason,
  cancelNote: string | null = null,
  refund?: SaleCancelRefundChoice,
) {
  shipmentGuard.value = null
  guardCanReveal.value = true
  // D8 (handoff 58): the optional note travels with the reason; handoff 74 §3.2 (T5): and the refund
  // choices when the dialog previewed the refund.
  const result = refund ? await cancelSale(reason, cancelNote, refund) : await cancelSale(reason, cancelNote)
  if (!result) return
  if (result.refund) cancelResult.value = result
  else cancelModalOpen.value = false
}

// sales-pdf-download: show the dropdown whenever there are items, regardless
// of enabled state — the user must see disabled PDF entries on DRAFT sales
// so the trigger tooltip can explain why they're unavailable (R1).
const hasAnyAction = computed(() => actionItems.value.length > 0)
// sales-pdf-download: only DRAFT has visible-but-disabled PDF entries, so
// that's the only status that needs the "Solo disponible para ventas
// confirmadas" tooltip on the trigger button. CONFIRMED → no tooltip.
const triggerTooltipText = computed(() =>
  sale.value?.status === SALE_STATUS.DRAFT ? 'Solo disponible para ventas confirmadas' : null,
)

// The loading skeleton follows the real layout and its mobile order.
const SKELETON_MAIN = [
  { section: 'items', rows: 4, order: 'order-1' },
  { section: 'data', rows: 3, order: 'order-4' },
  { section: 'history', rows: 3, order: 'order-5' },
]
const SKELETON_SIDE = [
  { section: 'totals', rows: 4, order: 'order-2' },
  { section: 'payments', rows: 2, order: 'order-3' },
]

// Loading shows the shaped skeleton; a not-found or failed request shows its own state.
const showSkeleton = computed(() => !sale.value && !isError.value && !isNotFound.value)
const showMobileBar = computed(() => mobile.value && Boolean(sale.value) && canRegisterPayment.value)

function goBack() {
  void router.push('/pos/ventas')
}

function mapCommentErrorMessage(code?: string | null): string {
  if (code === 'SALE_MOVED') return SALE_MOVED_TEXT
  if (code === 'COMMENT_AUTHOR_FORBIDDEN') return 'Solo el autor puede editar o eliminar este comentario'
  if (code === 'COMMENT_NOT_FOUND') return 'Comentario no encontrado'
  if (code === 'SALE_NOT_FOUND') return 'Venta no encontrada'
  return 'No se pudo guardar el comentario'
}

const MOVED_RECEIPT_FAILED = 'No se pudo generar el recibo de esta venta movida. Intenta de nuevo en un momento.'

// sales-pdf-download: error → toast mapping (R3). Centralised so the view
// handler stays focused on flow control.
function mapPdfError(err: unknown): { description: string; color: 'error' } {
  if (err instanceof SalePdfError) {
    if (err.code === 'INVALID_FORMAT') return { description: 'Formato de recibo no válido', color: 'error' }
    if (err.code === 'SALE_NOT_CONFIRMED')
      return {
        // T4 B4 (doc 79 §7.2): the server prints a moved sale; a refusal is still said in words.
        description: isMoved.value ? MOVED_RECEIPT_FAILED : 'Solo ventas confirmadas pueden descargar recibo',
        color: 'error',
      }
    if (err.code === 'PDF_GENERATION_FAILED')
      return { description: 'Error al generar el PDF. Intenta nuevamente', color: 'error' }
  }
  const status = (err as AxiosError)?.response?.status
  if (status === 401) return { description: 'Sesión expirada. Inicia sesión nuevamente', color: 'error' }
  if (status === 403) return { description: 'No tienes permiso para descargar este recibo', color: 'error' }
  if (status === 404) return { description: 'Venta no encontrada', color: 'error' }
  // T4 B4: a moved sale's receipt that fails is said in words (the server prints it since phase 4).
  if (isMoved.value && typeof status === 'number' && status >= 400 && status < 500)
    return { description: MOVED_RECEIPT_FAILED, color: 'error' }
  // Network failure (no HTTP response at all).
  if (!(err as AxiosError)?.response)
    return { description: 'Error de conexión. Verifica tu red', color: 'error' }
  return { description: 'No se pudo generar el PDF. Intenta nuevamente', color: 'error' }
}

// sales-pdf-download: fetch PDF blob → create object URL → window.open in a
// new tab. The object URL is revoked after a 1s grace period so the new
// tab has time to load before the source URL disappears (R6).
// Concurrency guard: rejects re-entry while a fetch is already in-flight.
// AbortController cancels in-flight requests on component unmount.
async function handlePreviewPdf(format: SalePdfFormat) {
  if (!sale.value || generatingPdfFormat.value !== null) return
  generatingPdfFormat.value = format
  let objectUrl: string | null = null
  const controller = new AbortController()
  pdfAbortController.value = controller
  try {
    const blob = await saleApi.getPdfBlob(sale.value.id, format, { signal: controller.signal })
    objectUrl = URL.createObjectURL(blob)
    const opened = window.open(objectUrl, '_blank')
    if (!opened) {
      // Popup blocked — fall back to a direct download via anchor click.
      // VENTAS-24 / CLIENTES-15: the server's file name when it sent one, else named after the folio.
      const link = document.createElement('a')
      link.href = objectUrl
      link.download = blob instanceof File && blob.name ? blob.name : `recibo-${sale.value.folio ?? sale.value.id}.pdf`
      link.click()
      useToast().add({
        title: 'Recibo descargado',
        description: 'Se descargó el recibo. Permite ventanas emergentes para previsualizar.',
        color: 'primary',
      })
    }
  } catch (error) {
    if ((error as { code?: string }).code === 'ERR_CANCELED') return
    const mapped = mapPdfError(error)
    useToast().add({ title: 'Error al generar el PDF', ...mapped })
  } finally {
    const urlToRevoke = objectUrl
    if (urlToRevoke) {
      setTimeout(() => URL.revokeObjectURL(urlToRevoke), 1_000)
    }
    generatingPdfFormat.value = null
    if (pdfAbortController.value === controller) {
      pdfAbortController.value = null
    }
  }
}

onUnmounted(() => {
  pdfAbortController.value?.abort()
})

watch(
  () => lastError.value,
  (error) => {
    if (!error) return
    if (error.code === 'SALE_MOVED') {
      // T3 (doc 79 §11): the sale was moved meanwhile; re-read it so the page shows it read-only.
      useToast().add({ title: SALE_MOVED_TITLE, description: SALE_MOVED_TEXT, color: 'warning' })
      void refetch()
      return
    }
    useToast().add({ title: 'Error', description: mapCommentErrorMessage(error.code), color: 'error' })
  },
)
</script>

<template>
  <DetailPageFrame
    v-if="canReadSales"
    class="sales-detail-visual hf-theme hf-ui"
    scroll-testid="sale-detail-layout"
  >
    <template #header>
      <!-- Compact header — identity + actions stay pinned above the scroll area. -->
      <header
        v-if="!isLoading && sale"
        class="sales-detail-sticky-header w-full border-b backdrop-blur-sm"
        data-testid="sale-detail-header"
      >
        <div class="mx-auto w-full max-w-7xl">
          <div class="flex items-center justify-between gap-4 px-4 py-3 sm:px-6">
            <!-- Identity: back + folio + status badges + date -->
            <div class="flex min-w-0 items-start gap-3 sm:items-center">
              <UButton
                icon="i-lucide-arrow-left"
                variant="ghost"
                color="neutral"
                size="sm"
                class="min-h-11 min-w-11 justify-center"
                aria-label="Volver"
                @click="goBack"
              />
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="sale-detail-title" data-testid="header-folio">
                    Venta {{ sale.folio }}
                  </span>
                  <!-- A cancellation is neutral (design-system.md, Status badge). -->
                  <StatusBadge
                    v-if="isCanceled"
                    :label="isHoldExpiredCancel ? 'Venta cancelada' : 'Cancelada'"
                    tone="neutral"
                    aria-prefix="Venta:"
                    data-testid="badge"
                  />
                  <!-- hold-expire-now S3: the deadline's cancel also says «Plazo vencido». -->
                  <StatusBadge
                    v-if="isHoldExpiredCancel"
                    :label="SALE_HOLD_EXPIRED_TAG"
                    tone="warning"
                    urgent
                    :icon="SALE_HOLD_EXPIRED_ICON"
                    :aria-label="SALE_HOLD_EXPIRED_EXPLANATION"
                    data-testid="badge-hold-expired"
                  />
                  <StatusBadge
                    v-if="isBotCancel"
                    :label="SALE_CANCELED_VIA_BOT_TAG"
                    tone="neutral"
                    aria-prefix="Canal:"
                    data-testid="badge-canceled-via-bot"
                  />
                  <!-- ODD move-sale T3: a moved origin is neutral, with where it went in words. -->
                  <StatusBadge
                    v-if="movedBadge"
                    :label="movedBadge"
                    tone="neutral"
                    aria-prefix="Venta:"
                    data-testid="badge-moved"
                  />
                  <StatusBadge
                    v-if="!isCanceled && !isMoved"
                    v-bind="deliveryBadge"
                    aria-prefix="Productos:"
                    data-testid="badge"
                  />
                  <StatusBadge
                    v-if="paymentBadge && !isCanceled && !isMoved"
                    v-bind="paymentBadge"
                    aria-prefix="Pago:"
                    data-testid="badge"
                  />
                  <!-- Live audit M3 (handoff 70 §8.3): «Falta stock» in the header too. -->
                  <StatusBadge
                    v-if="sale.hasStockShortage && !isCanceled && !isMoved"
                    label="Falta stock"
                    tone="warning"
                    icon="i-lucide-package-x"
                    aria-prefix="Inventario:"
                    data-testid="badge-stock-shortage"
                  />
                </div>
                <p class="sale-detail-meta" data-testid="header-date">
                  {{ formatShortDateTime(sale.confirmedAt) }}
                </p>
              </div>
            </div>

            <!-- Actions: total, the one primary, and the ⋮ menu for the rest -->
            <div class="flex shrink-0 items-center gap-3">
              <div class="hidden text-right sm:block">
                <p class="text-xs text-(--hf-muted)">Total</p>
                <p class="hf-figure text-xl font-semibold text-(--hf-heading)">{{ formatCentsMXN(sale.totalCents) }}</p>
              </div>

              <UButton
                v-if="canRegisterPayment && !mobile"
                icon="i-lucide-credit-card"
                size="sm"
                data-testid="register-payment-header"
                v-bind="registerPaymentButton"
                :disabled="isSubmitting"
                @click="debtModalOpen = true"
              >
                Registrar pago
              </UButton>

              <UTooltip
                v-if="hasAnyAction && triggerTooltipText"
                :text="triggerTooltipText"
                :ui="{ content: 'hf-theme hf-ui sales-detail-portal' }"
              >
                <RowActionsMenu
                  :actions="actionItems"
                  aria-label="Más acciones de la venta"
                  row-label="la venta"
                  portal-class="sales-detail-portal"
                  @select="onSaleAction"
                />
              </UTooltip>
              <RowActionsMenu
                v-else-if="hasAnyAction"
                :actions="actionItems"
                aria-label="Más acciones de la venta"
                row-label="la venta"
                portal-class="sales-detail-portal"
                @select="onSaleAction"
              />
            </div>
          </div>
        </div>
      </header>

      <!-- Loading: a header bar shaped like the real one, so the page does not
           jump when the sale arrives (also on mobile, where the header is the
           only identity the page has). -->
      <div
        v-else-if="showSkeleton"
        class="sales-detail-sticky-header w-full border-b"
        data-testid="sale-detail-header-skeleton"
        aria-hidden="true"
      >
        <div class="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div class="flex min-w-0 items-center gap-3">
            <USkeleton class="size-8 shrink-0 rounded-md" />
            <div class="space-y-2">
              <div class="flex items-center gap-2">
                <USkeleton class="h-5 w-28" />
                <USkeleton class="h-6 w-24 rounded-md" />
                <USkeleton class="hidden h-6 w-16 rounded-md sm:block" />
              </div>
              <USkeleton class="h-3.5 w-32" />
            </div>
          </div>
          <div class="flex shrink-0 items-center gap-3">
            <USkeleton class="hidden h-9 w-20 sm:block" />
            <USkeleton class="hidden h-9 w-28 rounded-md sm:block" />
            <USkeleton class="size-9 rounded-md" />
          </div>
        </div>
      </div>
    </template>

    <!-- Error state: the request failed and there is nothing to show. -->
    <div
      v-if="isError && !sale"
      class="mx-auto w-full max-w-3xl px-6 pb-6 pt-16"
      data-testid="sale-detail-error"
    >
      <EmptyState
        kind="error"
        title="No se pudo cargar la venta"
        description="Inténtalo de nuevo en un momento."
        action-label="Reintentar"
        action-test-id="sale-detail-retry"
        @action="refetch()"
      />
    </div>

    <!-- Not found: the record does not exist. An empty state with one way
         back, never an error and never a redirect. -->
    <div
      v-else-if="isNotFound && !sale"
      class="mx-auto w-full max-w-3xl px-6 pb-6 pt-16"
      data-testid="sale-detail-not-found"
    >
      <EmptyState
        kind="empty"
        title="No encontramos la venta"
        description="Puede que se haya eliminado o que el enlace no sea correcto."
        action-label="Volver a ventas"
        action-icon="i-lucide-arrow-left"
        action-test-id="sale-detail-back"
        @action="goBack"
      />
    </div>

    <!-- Loading skeleton: the two columns as titled cards with rows -->
    <div
      v-else-if="!sale"
      data-testid="sale-detail-skeleton"
      aria-busy="true"
      class="mx-auto w-full max-w-7xl px-4 pb-6 pt-6 sm:px-6"
    >
      <div class="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div class="contents lg:block lg:space-y-6">
          <div
            v-for="card in SKELETON_MAIN"
            :key="card.section"
            data-testid="sale-detail-skeleton-card"
            :data-section="card.section"
            :class="card.order"
            class="sale-detail-skeleton-card space-y-4 rounded-lg border p-4 lg:order-none"
          >
            <USkeleton class="h-5 w-36" />
            <USkeleton v-for="row in card.rows" :key="row" class="h-4 w-full" />
          </div>
        </div>
        <div class="contents lg:block lg:space-y-6">
          <div
            v-for="card in SKELETON_SIDE"
            :key="card.section"
            data-testid="sale-detail-skeleton-card"
            :data-section="card.section"
            :class="card.order"
            class="sale-detail-skeleton-card space-y-4 rounded-lg border p-4 lg:order-none"
          >
            <USkeleton class="h-5 w-28" />
            <USkeleton v-for="row in card.rows" :key="row" class="h-4 w-full" />
          </div>
        </div>
      </div>
    </div>

    <!-- Flat two-column body — replaces the previous UTabs workbench. -->
    <div v-else class="mx-auto w-full max-w-7xl px-4 pb-6 pt-6 sm:px-6">
      <SaleBranchJumpNotice
        v-if="jumpFrom && !jumpDismissed && hereName"
        class="mb-4"
        :here-name="hereName"
        :from-name="jumpFrom.name"
        :busy="jumpBack.switching.value !== null"
        @back="goBackToBranch"
        @dismiss="jumpDismissed = true"
      />
      <SaleMoveTrailBanner
        v-if="departureTrail"
        :copy="departureTrail.copy"
        :extra="departureTrail.extra"
        :can-open="!!departureTrail.copy.open && isMemberOf(departureTrail.copy.open.tenantId)"
        :busy="openSale.switching.value !== null"
        @open="openTrail"
      />
      <SaleMoveTrailBanner
        v-if="arrivalTrail"
        :copy="arrivalTrail"
        :can-open="!!arrivalTrail.open && isMemberOf(arrivalTrail.open.tenantId)"
        :busy="openSale.switching.value !== null"
        @open="openArrival"
      />
      <div
        class="grid gap-6 lg:grid-cols-[1fr_360px]"
        data-testid="sale-detail-layout-body"
      >
        <!-- Below lg the two columns dissolve (`contents`) and each section
             takes its `order-N`: Productos, Totales, Pagos, Datos, Historial.
             From lg the columns are back and the order is neutral. -->
        <div class="contents lg:block lg:space-y-6" data-testid="sale-detail-column-main">
          <!-- An order leads the page: what happens next (deliver, collect) is decided here. -->
          <div
            v-if="isOrder"
            class="order-first lg:order-none"
            data-testid="sale-detail-section-order"
          >
            <div
              v-if="shipmentGuard && !isCanceled"
              class="sale-detail-shipment-guard"
              role="alert"
              data-testid="sale-cancel-shipment-guard"
            >
              <UIcon name="i-lucide-triangle-alert" class="size-5 shrink-0" aria-hidden="true" />
              <div class="min-w-0 flex-1 space-y-2">
                <p class="font-semibold">Primero cancela la guía de este pedido</p>
                <p class="text-sm">
                  La venta tiene una guía de paquetería activa. Cuando la guía quede cancelada podrás cancelar la venta.
                </p>
                <p v-if="!guardCanReveal" class="text-xs" data-testid="sale-cancel-guard-no-action">
                  La guía no se puede cancelar desde aquí ahora (cancelación o compra en curso, o tu rol no puede). Revisa el bloque «Pedido».
                </p>
                <UButton
                  size="sm"
                  color="neutral"
                  variant="outline"
                  icon="i-lucide-arrow-down"
                  class="min-h-11"
                  data-testid="sale-cancel-go-to-cancel-label"
                  @click="goToCancelLabel"
                >
                  Ir a «Cancelar guía»
                </UButton>
              </div>
            </div>
            <SaleOrderBlock
              ref="orderBlock"
              :sale="sale"
              portal-class="hf-theme hf-ui hf-form-overlay sales-detail-portal"
              @collect-balance="debtModalOpen = true"
            />
          </div>
          <div
            v-if="isCanceled"
            :class="sectionOrder.cancellation"
            class="lg:order-none"
            data-testid="sale-detail-section-cancellation"
          >
            <SaleDetailCancellationCard :sale="sale" />
          </div>
          <div :class="sectionOrder.items" class="lg:order-none" data-testid="sale-detail-section-items">
            <SaleDetailItemsList
              :items="sale.items"
              portal-class="hf-theme hf-ui sales-detail-portal"
            />
          </div>
          <div :class="sectionOrder.data" class="lg:order-none" data-testid="sale-detail-section-data">
            <SaleDetailSalesDataCard
              :sale="sale"
              :locked="isCanceled || isMoved"
              :locked-reason="isMoved ? 'La venta se movió a otra sucursal.' : undefined"
              :can-assign-seller="canUpdateSale"
              @assign-seller="sellerSlideoverOpen = true"
              @open-quotation="(quotationId: string) => router.push(`/pos/cotizaciones/${quotationId}`)"
            />
          </div>
          <div :class="sectionOrder.history" class="lg:order-none" data-testid="sale-detail-section-history">
            <SaleDetailHistoryCard
              :timeline="sale.timeline"
              :approvals="approvalEvents"
              :current-user-id="authStore.user?.id ?? null"
              :comments-pending="commentsPending"
              :on-update-comment="isMoved ? undefined : updateComment"
              :on-delete-comment="isMoved ? undefined : deleteComment"
              :on-submit-comment="addComment"
              :can-read-comments="canReadSaleComments"
              :can-create-comments="canCreateSaleComments && !isMoved"
              :comments-locked-reason="isMoved ? 'Esta venta se movió: ya no admite comentarios.' : null"
              portal-class="hf-theme hf-ui hf-form-overlay sales-detail-portal"
            />
          </div>
        </div>
        <div class="contents lg:block lg:space-y-6" data-testid="sale-detail-column-side">
          <div
            v-if="isCanceled"
            :class="sectionOrder.refunds"
            class="lg:order-none"
            data-testid="sale-detail-section-refunds"
          >
            <SaleDetailRefundsCard
              :refunds="sale.refunds ?? []"
              :can-settle="canSettleRefunds"
              @settle="openSettle"
            />
          </div>
          <!-- The hold decides what happens next, so on mobile it leads the page. -->
          <div
            v-if="showHoldCard"
            class="order-first lg:order-none"
            data-testid="sale-detail-section-hold"
          >
            <SaleDetailHoldCard
              :sale="sale"
              :can-edit="canEditHold"
              :can-expire="canExpireHold"
              @edit="holdDialogOpen = true"
              @expire="openExpireModal"
            />
          </div>
          <div v-if="showPickupCard" class="order-first lg:order-none" data-testid="sale-detail-section-pickup">
            <SaleDetailPickupCard
              :sale="sale"
              :can-handover="canUpdateSale"
              portal-class="hf-theme hf-ui hf-form-overlay sales-detail-portal"
            />
          </div>
          <!-- A shortage blocks the delivery, so on mobile it leads the page too. -->
          <div
            v-if="showStockCard"
            :class="sale.hasStockShortage ? 'order-first lg:order-none' : sectionOrder.totals"
            class="lg:order-none"
            data-testid="sale-detail-section-stock"
          >
            <SaleDetailStockSection :sale="sale" :can-re-reserve="canUpdateSale" />
          </div>
          <div :class="sectionOrder.totals" class="lg:order-none" data-testid="sale-detail-section-totals">
            <SaleDetailTotalsCard
              :subtotal-cents="sale.subtotalCents"
              :discount-cents="sale.discountCents"
              :total-cents="sale.totalCents"
              :paid-cents="sale.paidCents"
              :debt-cents="sale.debtCents"
              :change-due-cents="sale.changeDueCents"
              :due-date="sale.dueDate"
            />
          </div>
          <div :class="sectionOrder.payments" class="lg:order-none" data-testid="sale-detail-section-payments">
            <PaymentsListSection
              :payments="sale.payments"
              :change-due-cents="sale.changeDueCents ?? 0"
              :loading="referencePending"
              :readonly="isCanceled || isMoved"
              data-testid="sale-detail-payments-list"
              portal-class="hf-theme hf-ui hf-form-overlay sales-detail-portal"
              @submit="handleReferenceSubmit"
            />
          </div>
        </div>
      </div>

      <DebtPaymentModal
        v-model:open="debtModalOpen"
        :sale-id="sale.id"
        :debt-cents="sale.debtCents"
        :store-credit-balance-cents="storeCreditBalanceOf(sale.customer)"
        :linked-store-credit="saleLinkedStoreCredit"
        :customer-id="sale.customer?.id ?? null"
        portal-class="hf-theme hf-ui hf-form-overlay sales-detail-portal"
        @success="debtModalOpen = false"
      />
      <SaleHoldDeadlineDialog
        v-if="liveHold && canEditHold"
        v-model:open="holdDialogOpen"
        :sale-id="sale.id"
        :hold="liveHold"
        portal-class="hf-theme hf-ui hf-form-overlay sales-detail-portal"
      />
      <AssignSellerSlideover
        v-model:open="sellerSlideoverOpen"
        :sale-id="sale.id"
        portal-class="hf-theme hf-ui hf-form-overlay sales-detail-portal"
      />
      <SaleMovePanel
        v-if="canOfferMove && moveMounted"
        v-model:open="moveOpen"
        :sale-id="sale.id"
        :folio="sale.folio ?? null"
        :total-cents="sale.totalCents"
        :confirmed-at="sale.confirmedAt ?? null"
        portal-class="sales-detail-portal"
        @moved="onSaleMoved"
      />
      <SaleCancelDialog
        :open="cancelModalOpen"
        :paid-cents="sale.paidCents ?? 0"
        :loading="cancellationPending"
        :sale-id="sale.id"
        :has-customer="Boolean(sale.customer)"
        :customer-name="sale.customer?.name ?? null"
        :can-edit-deductions="canEditCancelDeductions"
        :refund-error="cancelRefundError"
        :result="cancelResult"
        :store-credit-return-note="cancelStoreCreditNote"
        :ui="{ content: 'hf-theme hf-ui hf-form-overlay sales-detail-portal' }"
        @update:open="onCancelDialogOpen"
        @confirm="handleConfirmCancellation"
      />
      <ConfirmModal class="hf-dialog"
        :open="expireModalOpen"
        title="¿Vencer el apartado ahora?"
        :description="expireDescription"
        confirm-label="Vencer apartado"
        cancel-label="Volver"
        confirm-color="error"
        :loading="expirePending"
        :ui="{ content: 'hf-theme hf-ui hf-form-overlay sales-detail-portal' }"
        @update:open="expireModalOpen = $event"
        @confirm="handleConfirmExpire"
      />
      <!-- Mounted on the first «Liquidar», so reading a sale never loads cash sessions. -->
      <SettleRefundSlideover
        v-if="isCanceled && canSettleRefunds && settleRefundId"
        v-model:open="settleOpen"
        :refund="settleRow"
      />
    </div>

    <!-- Mobile: the one primary lives in the bottom bar. -->
    <template #footer>
      <div
        v-if="showMobileBar"
        class="sale-detail-mobile-bar"
        data-testid="sale-detail-mobile-bar"
      >
        <UButton
          block
          icon="i-lucide-credit-card"
          data-testid="register-payment-mobile"
          v-bind="registerPaymentButton"
          :disabled="isSubmitting"
          @click="debtModalOpen = true"
        >
          Registrar pago
        </UButton>
      </div>
    </template>
  </DetailPageFrame>

  <EmptyState
    v-else
    kind="forbidden"
    title="Tu rol no puede ver las ventas"
    description="Pide acceso a quien administra tu cuenta."
  />
</template>

<style scoped>
/* ODD pos-orders-shipping T7: notice of the sale-cancel guard (409 SHIPMENT_ACTIVE). */
.sale-detail-shipment-guard { display: flex; gap: 10px; align-items: flex-start; margin-bottom: 16px; padding: 12px 16px; border: 1px solid color-mix(in srgb, var(--hf-warning) 30%, var(--hf-warning-soft)); border-radius: var(--hf-radius-card); background: var(--hf-warning-soft); color: var(--hf-ink); font-size: 14px; }
.sale-detail-shipment-guard > :first-child, .sale-detail-shipment-guard .font-semibold { color: var(--hf-warning); }
</style>
