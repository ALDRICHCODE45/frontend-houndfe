<script setup lang="ts">
import { computed, onUnmounted, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { breakpointsTailwind, useBreakpoints } from '@vueuse/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
// T3 / S3-S4 — owned visual adapter for the shared creation/detail workspace.
// Imported only here so the list workspace and unmigrated screens keep their
// current presentation.
import '../styles/quotations-workspace-visual.css'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import DetailPageFrame from '@/core/shared/components/DetailPageFrame.vue'
import RowActionsMenu, { type RowAction } from '@/core/shared/components/RowActionsMenu.vue'
import AssignCustomerSlideover from '@/features/POS/sales/components/AssignCustomerSlideover.vue'
import { customerMovedMessage, readCustomerMoved } from '@/features/POS/sales/utils/customerMovedError'
import PriceListSelector from '@/features/POS/sales/components/PriceListSelector.vue'
import ProductSearchPanel from '@/features/POS/sales/components/ProductSearchPanel.vue'
import BulkQuantityDialog from '@/features/POS/sales/components/bulk/BulkQuantityDialog.vue'
import { nonPublicPriceListName } from '@/features/POS/sales/utils/salePriceList'
import type { BulkAddTarget } from '@/features/POS/sales/components/bulk/bulkTarget'
import type { BulkQuantityChoice, LineQuantityBody } from '@/features/POS/sales/utils/bulkLine.utils'
import ConfirmModal from '@/core/shared/components/ConfirmModal.vue'
import { CANCEL_REASON_LABEL } from '../constants/quotation.constants'
import { quotationApi, QuotationPdfError } from '../api/quotation.api'
import { useQuotationDetail } from '../composables/useQuotationDetail'
import { useQuotationDraft } from '../composables/useQuotationDraft'
import { useAvailablePromotions } from '../composables/useAvailablePromotions'
import { quotationQueryKeys, usersQueryKeys } from '@/core/shared/constants/query-keys'
import { productQueryKeys } from '@/core/shared/constants/query-keys'
import { productApi } from '@/features/POS/products/api/product.api'
import { usersApi } from '@/features/POS/users/api/user.api'
import type { QuotationResponseDto } from '../interfaces/quotation.types'
import { PROMOTION_TYPE_LABELS } from '@/features/POS/promotions/interfaces/promotion.types'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import QuotationItemRow from '../components/QuotationItemRow.vue'
import QuotationPriceOverrideModal from '../components/QuotationPriceOverrideModal.vue'
import QuotationExpiryPicker from '../components/QuotationExpiryPicker.vue'
import QuotationTotalsFooter from '../components/QuotationTotalsFooter.vue'
import QuotationSendDialog from '../components/QuotationSendDialog.vue'
import QuotationCancelDialog from '../components/QuotationCancelDialog.vue'
import QuotationProgressStepper from '../components/QuotationProgressStepper.vue'
import QuotationCustomerCard from '../components/QuotationCustomerCard.vue'
import QuotationPromotionCard from '../components/QuotationPromotionCard.vue'
import QuotationConvertDialog from '../components/QuotationConvertDialog.vue'
import ManagerApprovalDialog from '@/features/POS/sales/components/approval/ManagerApprovalDialog.vue'
import { readApprovalRequired } from '@/features/POS/sales/components/approval/managerApproval'
import type {
  ApprovalRequiredDetails,
  ManualPriceApprovalFields,
} from '@/features/POS/sales/interfaces/approval.types'
import {
  canConvertQuotation,
  useConvertQuotationToSale,
} from '../composables/useConvertQuotationToSale'
import {
  hasSaleLink,
  useOpenQuotationSale,
  type OpenQuotationSaleTarget,
} from '../composables/useOpenQuotationSale'
import {
  appliedPromotionTitle,
  isDeletable,
  promotionNoticeMessage,
  isPartialPromotionNotice,
  quotationDisplayStatus,
  quotationFolioOrNull,
  quotationPdfFileName,
  statusToLabel,
  statusToTone,
} from '../utils/quotation.utils'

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
const queryClient = useQueryClient()
const tenantId = computed(() => authStore.currentTenantId)
const isAssignCustomerOpen = ref(false)
const isCreating = ref(false)
const createError = ref<unknown>(null)

const canUpdateQuotation = computed(() => authStore.userCan('update', 'Quotation'))
const canDeleteQuotation = computed(() => authStore.userCan('delete', 'Quotation'))
// Handoff 23 §2: converting needs both permissions (403 otherwise → hide the action).
const canConvertPermission = computed(
  () => authStore.userCan('create', 'Sale') && authStore.userCan('update', 'Quotation'),
)

const isCreateRoute = computed(() => route.path === '/pos/cotizaciones/nueva')
/**
 * D19 / ROLES-15: «Nueva cotización» creates nothing until the first save (the
 * first product or customer). That save creates the draft — the folio is
 * assigned then — and its id drives the editor right away, before the route
 * replace lands.
 */
const createdQuotationId = ref<string | null>(null)
const quotationId = computed(() => {
  if (createdQuotationId.value) return createdQuotationId.value
  if (isCreateRoute.value) return null
  const value = route.params.id
  return typeof value === 'string' && value ? value : null
})
/** The unsaved «Nueva cotización» start (nothing created yet). */
const isUnsavedNew = computed(() => isCreateRoute.value && !createdQuotationId.value)
// Once the route catches up (replace to /:id) or moves elsewhere, the route is
// the source of truth again; back on /nueva the start is unsaved again.
watch(
  () => route.fullPath,
  () => {
    createdQuotationId.value = null
  },
)

const {
  quotation,
  isLoading,
  isError,
  error,
  refetch,
  createDraft,
  assignCustomer,
  changePriceList,
} = useQuotationDetail(quotationId)

// `useQuotationDraft` is only safe to instantiate when we have a real
// quotation id. `createDraft` lives on `useQuotationDetail` because it
// drives the route replace; the other 15 mutations live here (S5).
const draft = useQuotationDraft(quotationId)

/**
 * COT-03: the status a person sees — the API's effectiveStatus plus the local
 * expiry. A draft past its expiry is EXPIRED: read-only, not sendable.
 */
const displayStatus = computed(() =>
  quotation.value ? quotationDisplayStatus(quotation.value) : null,
)
/** Editable and sendable: a draft still in time. */
const isDraft = computed(() => displayStatus.value === 'DRAFT')
/** Stored as DRAFT, even if expired: the API still lets it be deleted. */
const isStoredDraft = computed(() => quotation.value?.status === 'DRAFT')

/** A 404 on the detail route is an empty state with a way back, not an error. */
const isNotFound = computed(() => {
  if (isCreateRoute.value || !isError.value) return false
  return (error.value as { response?: { status?: number } } | null)?.response?.status === 404
})

/**
 * The mobile bar sits in the frame's footer, outside the state chain, so it repeats the chain's
 * gate: only a loaded draft the user can edit.
 */
const showMobileActionBar = computed(
  () =>
    !isCreating.value &&
    !isLoading.value &&
    !isNotFound.value &&
    !isError.value &&
    !createError.value &&
    !!quotation.value &&
    isDraft.value &&
    canUpdateQuotation.value,
)

// The notes counter shows from 90% of the limit (text diet).
const NOTES_MAX = 280
const NOTES_COUNTER_FROM = 252

/** The record's name: its folio (handoff 46), like «Venta #45» on a sale; the customer has its card. */
const title = computed(() => {
  const q = quotation.value
  if (!q) return isUnsavedNew.value || isCreating.value ? 'Nueva cotización' : 'Cotización'
  const folio = quotationFolioOrNull(q)
  return folio ? `Cotización ${folio}` : 'Cotización sin folio'
})

// Read-only price-list display (SENT / EXPIRED / CANCELLED). Same query
// key as PriceListSelector, so both surfaces share one TanStack cache
// slot and the resolved names stay consistent. 5min staleTime avoids
// refetching on every navigation into a sent quotation.
const priceListsQuery = useQuery({
  queryKey: productQueryKeys.globalPriceLists(),
  queryFn: () => productApi.getGlobalPriceLists(),
  staleTime: 5 * 60 * 1000,
})

/**
 * Resolved name of the quotation's global price list, or 'PUBLICO' when no
 * custom list is assigned (null). Mirrors PriceListSelector's resolution:
 * look the id up in the global price lists, fall back to the raw id only
 * while the query hasn't hydrated yet. REQ fix: non-DRAFT never shows the
 * raw UUID.
 */
const priceListLabel = computed<string>(() => {
  const id = quotation.value?.globalPriceListId
  if (!id) return 'PUBLICO'
  return priceListsQuery.data.value?.find((list) => list.id === id)?.name ?? '—'
})

/**
 * T5 (handoff 73 §9.6): the quotation's list when it is not PUBLICO. The bulk dialog then hides the
 * PUBLICO figures of computed packs; the quotation line shows the price of its list.
 */
const quotationNonPublicPriceListName = computed<string | null>(() =>
  nonPublicPriceListName(quotation.value?.globalPriceListId ?? null, priceListsQuery.data.value),
)

// ── REQ-QTN-016: seller assignment (backend §3.13d) ───────────────────────────
// The backend exposes `PUT /quotations/drafts/:id/seller` and the cache
// already carries the resolved `seller` reference plus the raw `sellerUserId`.
// Only DRAFT quotations allow assignment — SENT/EXPIRED/CANCELLED render
// the resolved name as a read-only field. The query is gated on `isDraft`
// so we never fetch assignable users for read-only surfaces.
const assignableUsersQuery = useQuery({
  queryKey: usersQueryKeys.assignable(),
  queryFn: () => usersApi.listAssignable(),
  enabled: computed(() => isDraft.value),
  staleTime: 30_000,
})

/** USelectMenu items shape: `{ value, label }`. The view passes these as
 *  the `items` prop and uses `value-key="value"` to drive the v-model. */
const sellerOptions = computed(() => {
  const users = assignableUsersQuery.data.value ?? []
  return users.map((user) => ({ label: user.name, value: user.id }))
})

/** Wrapper around `draft.setSeller` that the USelectMenu's
 *  `update:model-value` calls. Defense-in-depth: even though the
 *  USelectMenu is gated on `isDraft` in the template, we re-check the
 *  effectiveStatus here so a stale UI can't bypass the DRAFT guard. */
async function handleSellerChange(value: string | null): Promise<void> {
  if (!value || !quotation.value) return
  if (quotation.value.effectiveStatus !== 'DRAFT') return
  try {
    await draft.setSeller(value)
    useToast().add({ title: 'Vendedor asignado', color: 'success' })
  } catch {
    // Composable already toasted via toastError — swallow here so we
    // don't double-toast the cashier.
  }
}

// ── S8: lazy EXPIRED detection (REQ-QTN-008 / backend §7.4) ────────────────
// The backend only flips SENT → EXPIRED on the next read. Until the cache
// catches up, the view can mirror that transition locally. DRAFT is never
// lazy-expired (the cashier can still edit it). The transition is purely
// visual — we never persist it.
const isLazyExpired = computed(() => displayStatus.value === 'EXPIRED')

/** Status badge tone/label from the displayed status (COT-03). */
const headerStatus = computed(() => {
  const status = displayStatus.value
  if (!status) return null
  return { tone: statusToTone(status), label: statusToLabel(status) }
})

/**
 * COT-16: whether the quotation was ever sent. Handoff 58: a stored `sentAt` answers it (the stepper
 * reads it directly). Without one, only drafts can be cancelled and an expired one still stored as
 * DRAFT was never sent.
 */
const wasSent = computed(() => {
  const q = quotation.value
  if (!q) return true
  if (q.sentAt) return true
  if (q.status === 'CANCELLED') return false
  if (q.status === 'DRAFT') return false
  return true
})
const sentAt = computed<string | null | undefined>(() => quotation.value?.sentAt)

const cancelReasonLabel = computed<string | null>(() => {
  const reason = quotation.value?.cancelReason
  if (!reason) return null
  return CANCEL_REASON_LABEL[reason] ?? null
})

// ODD move-user-customer T4 (backend 95b46574): «Movida a Norte — C-…»; blank or absent = no line.
const cancelNote = computed<string | null>(() => quotation.value?.cancelNote?.trim() || null)

const canceledAtFormatted = computed<string | null>(() => {
  const at = quotation.value?.canceledAt
  if (!at) return null
  return formatDate(at)
})

// COT-04: dates read in the branch zone, whatever the browser's zone.
const dateFormatter = new Intl.DateTimeFormat('es-MX', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'America/Mexico_City',
})

/** COT-05: an unreadable value never throws (RangeError) — it reads «—». */
function formatDate(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : dateFormatter.format(date)
}

function goBack(): void {
  void router.push('/pos/cotizaciones')
}

async function handleCustomerSelected(customerId: string): Promise<void> {
  if (isUnsavedNew.value) {
    // D19: the first save — create the draft with this customer.
    isAssignCustomerOpen.value = false
    await saveNewQuotation(customerId)
    return
  }
  if (!isDraft.value) return // defense-in-depth — UI also hides the button
  try {
    await assignCustomer(customerId)
  } catch (caught) {
    // ODD move-user-customer T4 (doc 80 §4.4): said in words; every other failure is as before.
    if (!toastCustomerMoved(caught)) throw caught
    return
  }
  isAssignCustomerOpen.value = false
}

/** 409 CUSTOMER_MOVED → a toast; `false` for any other failure (left to its own path). */
function toastCustomerMoved(caught: unknown): boolean {
  const moved = readCustomerMoved(caught)
  if (!moved) return false
  useToast().add({ title: 'No se pudo asignar el cliente', description: customerMovedMessage(moved), color: 'error' })
  return true
}

async function handlePriceListChange(globalPriceListId: string | null): Promise<void> {
  if (!isDraft.value) return
  await changePriceList(globalPriceListId)
}

// ── S5: item management ──────────────────────────────────────────────────────

const items = computed(() => quotation.value?.items ?? [])

const isProductSearchOpen = ref(false)

// T-UI-21/22 / REQ-UI-010 — customer notes. The backend now exposes
// `customerNotes` on the `QuotationResponseDto` and a PATCH
// `/quotations/drafts/:id/notes` endpoint. The textarea bootstraps
// from the cached quotation and saves back to the server on every
// keystroke after a 300ms debounce so the cashier never loses work
// mid-edit. The mutation returns the full updated quotation, which
// we splice into the detail + list caches so the rest of the app
// (totals, lists, exports) sees the latest value.

const NOTES_MAX_LENGTH = 280
const NOTES_SAVE_DEBOUNCE_MS = 300

const customerNotes = ref('')
const lastSavedNotes = ref('')

const updateNotesMutation = useMutation<
  QuotationResponseDto,
  Error,
  string | null,
  { previous: QuotationResponseDto | undefined }
>({
  mutationFn: (next) => {
    const id = quotationId.value
    if (!id) throw new Error('Cannot update notes on a non-existent quotation')
    return quotationApi.updateNotes(id, next)
  },
  onSuccess: (updated) => {
    // Replace the cached detail head with the server's full response so
    // the rest of the UI (list, totals, etc.) sees the new notes too.
    const detailKey = quotationQueryKeys.detail(tenantId.value, updated.id)
    queryClient.setQueryData(detailKey, updated)
    queryClient.invalidateQueries({ queryKey: detailKey })
  },
  onError: (error) => {
    const err = error as { response?: { data?: { message?: string } }; message?: string }
    const message = err.response?.data?.message ?? err.message ?? 'No se pudieron guardar las notas'
    useToast().add({
      title: 'Error al guardar las notas',
      description: message,
      color: 'error',
    })
  },
})

let notesSaveTimer: ReturnType<typeof setTimeout> | null = null

function scheduleNotesSave(value: string): void {
  if (!isDraft.value) return
  if (notesSaveTimer !== null) clearTimeout(notesSaveTimer)
  notesSaveTimer = setTimeout(() => {
    notesSaveTimer = null
    if (value === lastSavedNotes.value) return
    updateNotesMutation.mutate(value)
  }, NOTES_SAVE_DEBOUNCE_MS)
}

function handleNotesInput(value: string): void {
  // Defensive clamp: the textarea already enforces `maxlength`, but a
  // paste event with > 280 chars could land us at 281. Slice so the
  // counter always reads "N / 280" where N ≤ 280.
  const clamped = value.length > NOTES_MAX_LENGTH ? value.slice(0, NOTES_MAX_LENGTH) : value
  customerNotes.value = clamped
  if (isDraft.value) scheduleNotesSave(clamped)
}

// Seed the local ref whenever the quotation loads or route changes.
// The backend's `customerNotes` is the authoritative source — local
// state, debounced saves, and the textarea all derive from it.
function syncNotesFromQuotation(): void {
  const next = quotation.value?.customerNotes ?? ''
  customerNotes.value = next
  lastSavedNotes.value = next
}

watch(
  () => quotationId.value,
  () => {
    syncNotesFromQuotation()
  },
  { immediate: true },
)

watch(
  () => quotation.value?.customerNotes,
  (next) => {
    if (next === null || next === undefined) return
    // Only sync from the backend when the value actually differs from
    // what we have on screen — skips feedback loops from our own
    // mutation success and keeps the user's in-flight text intact.
    if (next !== customerNotes.value) {
      customerNotes.value = next
      lastSavedNotes.value = next
    }
  },
)

async function handleAddProduct(productId: string, variantId: string | null): Promise<void> {
  if (isUnsavedNew.value) {
    // D19: the first product saves the quotation, then lands on it.
    const created = await saveNewQuotation(queryCustomerId())
    if (!created) {
      isProductSearchOpen.value = false
      return
    }
    await draft.addItem(productId, 1, variantId ?? undefined)
    return
  }
  if (!isDraft.value) return // defense-in-depth
  // COT-22: the search stays open so several products go in a row.
  await draft.addItem(productId, 1, variantId ?? undefined)
}

async function handleUpdateQuantity(itemId: string, quantity: number | LineQuantityBody): Promise<void> {
  if (!isDraft.value) return
  await draft.updateQuantity(itemId, quantity)
}

// ── bulk-selling T2 (handoff 73 §9.1, §9.6): Peso / Monto / Presentación ──────
const bulkAddTarget = shallowRef<BulkAddTarget | null>(null)
const bulkAddOpen = ref(false)

function handleAddBulkProduct(target: BulkAddTarget): void {
  if (!isUnsavedNew.value && !isDraft.value) return
  bulkAddTarget.value = target
  bulkAddOpen.value = true
}

/** Same order as a unit product: a new quotation is saved first, then the line goes in. */
async function addBulkLine(productId: string, variantId: string | null, choice: BulkQuantityChoice): Promise<void> {
  if (isUnsavedNew.value) {
    const created = await saveNewQuotation(queryCustomerId())
    if (!created) {
      isProductSearchOpen.value = false
      return
    }
  } else if (!isDraft.value) {
    return
  }
  await draft.addBulkItem(productId, variantId, choice)
}

async function submitBulkAdd(choice: BulkQuantityChoice): Promise<void> {
  const target = bulkAddTarget.value
  if (!target) return
  await addBulkLine(target.productId, target.variantId, choice)
}

async function handleAddPresentation(productId: string, variantId: string | null, presentationId: string) {
  try {
    await addBulkLine(productId, variantId, { mode: 'presentation', presentationId, packages: 1 })
  } catch (error) {
    // Verify L5: the draft no longer toasts bulk refusals (the dialog shows them inline); a scan has
    // no dialog, so it says it here, once.
    useToast().add({
      title: 'No se agregó el paquete',
      description: error instanceof Error ? error.message : 'No se pudo agregar el paquete.',
      color: 'error',
    })
  }
}

/** Verify L3: the weight-line dialog waits for this and shows a refusal inline. */
async function handleUpdateBulkQuantity(itemId: string, body: LineQuantityBody): Promise<void> {
  if (!isDraft.value) return
  await draft.updateBulkQuantity(itemId, body)
}

// ── Remove confirmation flow ─────────────────────────────────────────────────
// The row never deletes state directly — it emits `request-remove`, we
// pop the ConfirmModal, and only after the user confirms do we hit the
// backend (`quotationApi.removeItem` returns the updated quotation; the
// composable mutates the cache).

const pendingRemoveItemId = ref<string | null>(null)
const isRemoveConfirmOpen = computed(() => pendingRemoveItemId.value !== null)

function handleRequestRemove(itemId: string): void {
  pendingRemoveItemId.value = itemId
}

function handleRemoveCancel(): void {
  pendingRemoveItemId.value = null
}

async function handleRemoveConfirm(): Promise<void> {
  if (!isDraft.value) {
    pendingRemoveItemId.value = null
    return
  }
  const itemId = pendingRemoveItemId.value
  pendingRemoveItemId.value = null
  if (!itemId) return
  await draft.removeItem(itemId)
}

// ── Price override flow ───────────────────────────────────────────────────────
// The row never commits anything on its own — it emits `request-price-override`
// with just the item id, we pop the QuotationPriceOverrideModal, and only after
// the cashier types a value and confirms do we hit the backend
// (`draft.overridePrice`).

const pendingOverrideItemId = ref<string | null>(null)
const isPriceOverrideOpen = computed(() => pendingOverrideItemId.value !== null)
const pendingOverrideItem = computed(
  () => items.value.find((i) => i.id === pendingOverrideItemId.value) ?? null,
)

function handleRequestPriceOverride(itemId: string): void {
  if (!isDraft.value) return
  pendingOverrideItemId.value = itemId
}

function handlePriceOverrideCancel(): void {
  pendingOverrideItemId.value = null
}

/**
 * D17 / COT-07 (handoff 56 §9): a cut beyond the sucursal threshold answers 422 APPROVAL_REQUIRED.
 * The price modal closes and the manager step (same ManagerApprovalDialog as the POS) re-sends the
 * same price once with `reason` + `approval`. Approval errors stay inside that dialog.
 */
const priceApproval = shallowRef<{
  itemId: string
  details: ApprovalRequiredDetails
  body: { unitPriceCents: number }
} | null>(null)

async function handlePriceOverrideSubmit(itemId: string, unitPriceCents: number): Promise<void> {
  if (!isDraft.value) return
  try {
    await draft.overridePrice(itemId, unitPriceCents)
  } catch (error) {
    const details = readApprovalRequired(error)
    if (!details) throw error
    priceApproval.value = { itemId, details, body: { unitPriceCents } }
  }
  pendingOverrideItemId.value = null
}

async function sendPriceApproval(body: object): Promise<void> {
  const request = priceApproval.value
  if (!request) throw new Error('No price waiting for approval')
  const { reason, approval } = body as ManualPriceApprovalFields
  await draft.overridePrice(request.itemId, request.body.unitPriceCents, { reason, approval })
  priceApproval.value = null
}

function onPriceApprovalOpen(open: boolean): void {
  if (!open) priceApproval.value = null
}

// ── COT-14 / D16 / D18 (handoff 56 §7-§8): what changed or is left out ────────
/**
 * Reading an open draft can re-price it (`pricingRefreshed: true`, only on that GET). The next read
 * answers `false` (the new prices are already saved), so the notice is kept for this quotation until
 * the seller dismisses it or opens another one.
 */
const pricingRefreshedFor = ref<string | null>(null)
watch(
  () => [quotation.value?.id, quotation.value?.pricingRefreshed] as const,
  ([id, refreshed]) => {
    if (id && refreshed === true) pricingRefreshedFor.value = id
  },
  { immediate: true },
)
const showPricingRefreshed = computed(
  () => isDraft.value && !!quotation.value && pricingRefreshedFor.value === quotation.value.id,
)
function dismissPricingRefreshed(): void {
  pricingRefreshedFor.value = null
}

/** Every notice of the draft in plain words (handoff 56 §8 / §12.2). */
const allPromotionNotices = computed(() =>
  isDraft.value
    ? (quotation.value?.promotionNotices ?? []).map((notice) => ({
        key: `${notice.code}-${notice.promotionId}`,
        partial: isPartialPromotionNotice(notice),
        message: promotionNoticeMessage(notice),
      }))
    : [],
)
/** Promotions left out of this draft (not in its totals nor its PDF): capacity exhausted. */
const promotionNotices = computed(() => allPromotionNotices.value.filter((notice) => !notice.partial))
/** D18: promotions applied up to their capacity (they ARE in the totals, on fewer units). */
const promotionCapacityNotices = computed(() => allPromotionNotices.value.filter((notice) => notice.partial))

// ── S6: promotions + expiry + totals footer ───────────────────────────────────

const appliedPromotions = computed(() => quotation.value?.appliedPromotions ?? [])

/** Applied promotions enriched with resolved titles. The backend may send
 *  `title: null` when `discountTitle` on the item is null, so we resolve
 *  via `promotionLookup` (active promotions API) before passing to the card. */
const resolvedAppliedPromotions = computed(() =>
  appliedPromotions.value.map((p) => ({
    ...p,
    title: resolvePromotionTitle(p.promotionId, p.title),
  })),
)

const vetoedPromotionIds = computed(() => quotation.value?.vetoedPromotionIds ?? [])

/**
 * COT-06: what each promotion really saves on this quotation. Since handoff 56
 * §5 `appliedPromotions[].discountCents` already IS the whole saving over its
 * lines (the lines then carry `lineDiscountCents`): return `null` so the card
 * shows that amount as-is (multiplying again would double it). An older payload
 * sent the discount of ONE unit: derive per-unit discount × quantity from the
 * lines. `null` too when no line carries the promotion (an order discount).
 */
function promotionSavingsCents(promotionId: string): number | null {
  if (items.value.some((item) => typeof item.lineDiscountCents === 'number')) return null
  const lines = items.value.filter((item) => item.promotionId === promotionId)
  if (lines.length === 0) return null
  return lines.reduce((sum, item) => sum + item.discountAmountCents * item.quantity, 0)
}

/** Two-way binding shim for the expiry picker — the picker emits ISO/null,
 *  the composable owns the cache invalidation + toast. */
function handleExpiryUpdate(value: string | null): void {
  if (!isDraft.value) return
  if (value === null) {
    void draft.clearExpiry()
    return
  }
  void draft.setExpiry(value)
}

/** Remove an applied promotion from the quotation. MANUAL promotions are
 *  removed via the manual opt-in endpoint; AUTOMATIC promotions are removed
 *  by vetoing them (the backend re-evaluates totals and moves the promo to
 *  the vetoed set). */
async function handleRemoveAppliedPromotion(promotionId: string): Promise<void> {
  if (!isDraft.value) return
  const isManual = quotation.value?.optedInManualPromotionIds.includes(promotionId) ?? false
  if (isManual) {
    await draft.removeManualPromotion(promotionId)
  } else {
    await draft.vetoPromotion(promotionId)
  }
}

async function handleUnvetoPromotion(promotionId: string): Promise<void> {
  if (!isDraft.value) return
  await draft.unvetoPromotion(promotionId)
}

// The manual apply picker (USelectMenu) over ACTIVE promotions — the cashier
// never types a raw UUID. Options apply immediately on selection (the backend
// still validates the ID + type server-side).
const { promotions: manualPromotions, isLoading: isLoadingManualPromos } = useAvailablePromotions(
  tenantId,
  'MANUAL',
)
const { promotions: automaticPromotions, isLoading: isLoadingAutomaticPromos } =
  useAvailablePromotions(tenantId, 'AUTOMATIC')

const promotionLookup = computed(() => {
  const map = new Map<string, { title: string; type: string; method: string }>()
  for (const p of manualPromotions.value) {
    map.set(p.id, { title: p.title, type: p.type, method: p.method })
  }
  for (const p of automaticPromotions.value) {
    map.set(p.id, { title: p.title, type: p.type, method: p.method })
  }
  return map
})

const vetoedPromotions = computed(() =>
  vetoedPromotionIds.value.map((id) => {
    const info = promotionLookup.value.get(id)
    return {
      promotionId: id,
      title: info?.title ?? 'Promoción desconocida',
      type: info?.type ?? null,
      method: info?.method ?? null,
    }
  }),
)

function appliedMethod(promotionId: string): string {
  if (quotation.value?.optedInManualPromotionIds.includes(promotionId)) {
    return 'Manual'
  }
  return 'Automática'
}

/** Resolve a promotion title for display. The active-promotions API is the
 *  authoritative source (same data as the dropdown picker). Falls back to the
 *  backend-provided title from appliedPromotions (derived from item.discountTitle,
 *  which can be null). Uses the raw ID only as a last resort. */
function resolvePromotionTitle(promotionId: string, backendTitle?: string | null): string {
  // COT-06 (handoff 56 §5): the API sends the promotion name; never show the id.
  return appliedPromotionTitle(promotionId, backendTitle, promotionLookup.value.get(promotionId)?.title)
}

const isLoadingAllPromos = computed(
  () => isLoadingManualPromos.value || isLoadingAutomaticPromos.value,
)

const allPromoItems = computed(() => {
  const appliedIds = new Set(appliedPromotions.value.map((p) => p.promotionId))
  const vetoedIds = new Set(vetoedPromotionIds.value)
  // COT-10: an automatic promotion applies by itself when the quotation meets
  // its conditions; picking one that is neither applied nor set aside did
  // nothing. Only what the picker can change is offered.
  const automaticChangeable = automaticPromotions.value.filter(
    (p) => appliedIds.has(p.id) || vetoedIds.has(p.id),
  )
  const all = [...manualPromotions.value, ...automaticChangeable]
  return all.map((p) => {
    const isApplied = appliedIds.has(p.id)
    const typeLabel = PROMOTION_TYPE_LABELS[p.type] ?? p.type
    const methodLabel = p.method === 'MANUAL' ? 'Manual' : 'Automática'
    return {
      value: p.id,
      label: p.title,
      description: isApplied
        ? `(Aplicada) · ${typeLabel} · ${methodLabel}`
        : `${typeLabel} · ${methodLabel}`,
    }
  })
})

const selectedPromotion = ref<string | null>(null)

/** Select → apply. Re-select an already-applied promo → remove it (toggle).
 *  Routes by promotion method: MANUAL promos use the manual-opt-in endpoint;
 *  AUTOMATIC promos use the veto opt-in (DELETE /veto) so the engine
 *  re-evaluates and applies them when conditions match. */
async function handleSelectPromotion(selected: string | null): Promise<void> {
  if (!isDraft.value || !selected) return
  const isApplied = appliedPromotions.value.some((p) => p.promotionId === selected)
  if (isApplied) {
    await handleRemoveAppliedPromotion(selected)
  } else {
    const promo = promotionLookup.value.get(selected)
    if (promo?.method === 'AUTOMATIC') {
      await draft.unvetoPromotion(selected)
    } else {
      await draft.applyManualPromotion(selected)
    }
  }
  selectedPromotion.value = null
}

// ── S7: PDF preview + send dialog + cancel dialog ────────────────────────────

/** Tracks which fetch is currently in flight so the button can't be clicked
 *  twice in parallel (R2 mirror of SaleDetailView's PDF download). */
const isPdfLoading = ref(false)
const pdfAbortController = ref<AbortController | null>(null)

async function handlePreviewPdf(): Promise<void> {
  if (!quotation.value || isPdfLoading.value) return
  isPdfLoading.value = true
  let objectUrl: string | null = null
  const controller = new AbortController()
  pdfAbortController.value = controller
  try {
    const blob = await quotationApi.getPdfBlob(quotation.value.id, {
      signal: controller.signal,
    })
    objectUrl = URL.createObjectURL(blob)
    const opened = window.open(objectUrl, '_blank')
    if (!opened) {
      // Popup blocked — fall back to a direct download via anchor click.
      const link = document.createElement('a')
      link.href = objectUrl
      link.download = quotationPdfFileName(quotation.value)
      link.click()
      useToast().add({
        title: 'Cotización descargada',
        description: 'Permite ventanas emergentes para previsualizar en el navegador.',
        color: 'primary',
      })
    }
  } catch (error) {
    if ((error as { code?: string }).code === 'ERR_CANCELED') return
    if (error instanceof QuotationPdfError) {
      if (error.code === 'INVALID_FORMAT') {
        useToast().add({ title: 'Formato no soportado', color: 'error' })
        return
      }
      if (error.code === 'QUOTATION_NOT_FOUND') {
        useToast().add({ title: 'Cotización no encontrada', color: 'error' })
        return
      }
      if (error.code === 'PDF_GENERATION_FAILED') {
        useToast().add({
          title: 'Error al generar el PDF',
          description: 'Intenta nuevamente',
          color: 'error',
        })
        return
      }
    }
    const status = (error as { response?: { status?: number } })?.response?.status
    if (status === 401) {
      useToast().add({ title: 'Sesión expirada. Inicia sesión nuevamente', color: 'error' })
      return
    }
    if (status === 403) {
      useToast().add({ title: 'No tienes permiso para ver este PDF', color: 'error' })
      return
    }
    if (status === 404) {
      useToast().add({ title: 'Cotización no encontrada', color: 'error' })
      return
    }
    if (!status) {
      useToast().add({
        title: 'Error de conexión',
        description: 'Verifica tu red e intenta nuevamente',
        color: 'error',
      })
      return
    }
    useToast().add({ title: 'No se pudo generar el PDF', color: 'error' })
  } finally {
    const urlToRevoke = objectUrl
    if (urlToRevoke) {
      setTimeout(() => URL.revokeObjectURL(urlToRevoke), 1_000)
    }
    isPdfLoading.value = false
    if (pdfAbortController.value === controller) {
      pdfAbortController.value = null
    }
  }
}

const isSendDialogOpen = ref(false)
const isCancelDialogOpen = ref(false)

function openSendDialog(): void {
  if (!isDraft.value) return
  isSendDialogOpen.value = true
}

function openCancelDialog(): void {
  if (!isDraft.value) return
  isCancelDialogOpen.value = true
}

function handleSendDialogClose(): void {
  isSendDialogOpen.value = false
}

function handleCancelDialogClose(): void {
  isCancelDialogOpen.value = false
}

async function handleSend(email: boolean): Promise<void> {
  if (!isDraft.value) return
  await draft.sendQuotation(email)
}

/** T-UI-23 — sidebar "Guardar borrador" CTA. The view already saves
 *  the draft on every mutation (the composable patches the cache and
 *  the backend persists the changes), so this handler is a no-op
 *  acknowledgement: it confirms to the cashier that their latest
 *  edits are persisted. The toast mirrors the UX pattern in other
 *  POS surfaces so the button feels responsive. */
function handleSaveDraftFromSidebar(): void {
  if (!isDraft.value) return
  useToast().add({
    title: 'Borrador guardado',
    description: 'Los cambios ya están guardados en el servidor.',
    color: 'success',
  })
}

async function handleCancel(reason: Parameters<typeof draft.cancelQuotation>[0]): Promise<void> {
  if (!isDraft.value) return
  await draft.cancelQuotation(reason)
}

// ── Delete confirmation flow (REQ-QTN-013 / backend §3.16) ─────────────────
// DELETE /quotations/:id only accepts DRAFT or CANCELLED quotations
// (409 QUOTATION_CANNOT_DELETE otherwise), but the UI gate keeps it to
// DRAFT to mirror the read-only invariant: a CANCELLED quotation in the
// detail view is terminal, so the cashier can already see why it ended
// via the cancel reason banner. Deletion is the "I never sent this,
// just nuke it" affordance for abandoned drafts.

const isDeleteConfirmOpen = ref(false)

const deleteMutation = useMutation({
  mutationFn: () => quotationApi.deleteQuotation(quotationId.value!),
  onSuccess: async () => {
    isDeleteConfirmOpen.value = false
    useToast().add({ title: 'Cotización eliminada', color: 'success' })
    await router.push('/pos/cotizaciones')
  },
  onError: (error) => {
    const err = error as { response?: { data?: { message?: string } }; message?: string }
    const message =
      err.response?.data?.message ?? err.message ?? 'No se pudo eliminar la cotización'
    useToast().add({ title: 'Error', description: message, color: 'error' })
  },
})

onUnmounted(() => {
  pdfAbortController.value?.abort()
  // Flush the debounced notes save before teardown so the latest
  // keystroke isn't dropped if the cashier navigates away.
  if (notesSaveTimer !== null) {
    clearTimeout(notesSaveTimer)
    notesSaveTimer = null
    if (isDraft.value && customerNotes.value !== lastSavedNotes.value) {
      updateNotesMutation.mutate(customerNotes.value)
    }
  }
})

/** The customer the «Crear cotización» shortcut opened «Nueva cotización» with. */
function queryCustomerId(): string | undefined {
  const raw = route.query.customerId
  return typeof raw === 'string' && raw ? raw : undefined
}

/**
 * D19 / ROLES-15: the first save of «Nueva cotización». Creates the draft (the
 * folio is assigned here, never on open) and switches the editor to it.
 * Returns the created quotation, or null when the save failed (shown with
 * Reintentar).
 */
async function saveNewQuotation(customerId?: string): Promise<QuotationResponseDto | null> {
  isCreating.value = true
  createError.value = null
  try {
    const created = await createDraft(customerId)
    createdQuotationId.value = created.id
    return created
  } catch (caught) {
    // T4 move: a moved customer creates nothing and keeps the unsaved start (no error page).
    if (!toastCustomerMoved(caught)) createError.value = caught
    return null
  } finally {
    isCreating.value = false
  }
}

/** Reintentar: back to the unsaved start on the create route, else refetch the record. */
function retryLoad(): void {
  if (isUnsavedNew.value) createError.value = null
  else void refetch()
}

// ── odd T3 / S4-S5: quotation → POS sale draft ──────────────────────────────
const conversion = useConvertQuotationToSale()
const isConvertDialogOpen = ref(false)

const isConverted = computed(() => quotation.value?.status === 'CONVERTED_TO_SALE')

const canConvert = computed(
  () => !!quotation.value && canConvertPermission.value && canConvertQuotation(quotation.value),
)
const convertLabel = 'Convertir en venta'
/** DRAFT keeps «Enviar cotización» as its one primary, so there the action lives in the ⋮ menu. */
const showConvertButton = computed(() => canConvert.value && !isDraft.value)

const convertedAtFormatted = computed<string | null>(() => {
  const at = quotation.value?.convertedAt
  return at ? formatDate(at) : null
})

function openConvertDialog(): void {
  if (!canConvert.value) return
  conversion.reset()
  isConvertDialogOpen.value = true
}

function closeConvertDialog(): void {
  if (conversion.isPending.value) return
  // S2: cancelling the expired-promotions choice sends nothing more.
  conversion.cancelExpiredPromotions()
  isConvertDialogOpen.value = false
}

async function handleConvertConfirm(): Promise<void> {
  const id = quotation.value?.id
  if (!id) return
  const ok = await conversion.convert(id)
  if (ok) isConvertDialogOpen.value = false
}

// T4h2 (handoff 44 §4.2): lines over the manager threshold answer 422 APPROVAL_REQUIRED; the manager
// step re-sends once with the same Idempotency-Key. Errors stay inside the dialog; nothing retries.
async function sendConvertApproval(body: object): Promise<boolean> {
  const ok = await conversion.convertWithApproval(body)
  if (ok) isConvertDialogOpen.value = false
  return ok
}

// S2 (handoff 60): 409 EXPIRED_PROMOTIONS → the user respects the quoted price or drops the expired
// promotions; one retry with that flag and a new Idempotency-Key. A failure or the manager step keeps
// the dialog open.
async function handleExpiredPromotionsChoice(honor: boolean): Promise<void> {
  const ok = await conversion.resolveExpiredPromotions(honor)
  if (ok) isConvertDialogOpen.value = false
}

function onConvertApprovalOpen(open: boolean): void {
  if (!open) conversion.cancelApproval()
}

// odd T3b — «Ver venta» by the sale's live status (DRAFT → POS if it is mine, else a notice).
const saleOpener = useOpenQuotationSale()
const showSaleLink = computed(() => !!quotation.value && hasSaleLink(quotation.value))

async function goToSale(target: OpenQuotationSaleTarget): Promise<void> {
  isConvertDialogOpen.value = false
  const opened = await saleOpener.open(target)
  const notice = saleOpener.notice.value
  if (!opened && notice) useToast().add({ title: notice, color: 'warning' })
}

function viewConvertedSale(): void {
  const current = quotation.value
  if (!current?.saleId) return
  void goToSale({ saleId: current.saleId, saleStatus: current.saleStatus, quotationId: current.id })
}

/** QUOTATION_ALREADY_CONVERTED carries only the saleId: the status is read from the quotation. */
function viewRejectedSale(saleId: string): void {
  void goToSale({ saleId, quotationId: quotation.value?.id })
}

// ── Header actions (⋮ menu: convert and cancel first, destructive last) ─────
/** Below sm the pinned header keeps only the title and ⋮ (owner, detail-page-frame T5): the
 *  stepper scrolls with the page and «Previsualizar PDF» moves into the ⋮ menu. */
const isMobile = useBreakpoints(breakpointsTailwind).smaller('sm')

const headerActions = computed<RowAction[]>(() => [
  ...(isMobile.value && quotation.value
    ? [{ key: 'pdf', label: 'Previsualizar PDF', icon: 'i-lucide-file-text' }]
    : []),
  ...(canConvert.value && isDraft.value
    ? [{ key: 'convert', label: 'Convertir en venta…', icon: 'i-lucide-shopping-cart' }]
    : []),
  ...(isDraft.value && canUpdateQuotation.value
    ? [{ key: 'cancel', label: 'Cancelar cotización…', icon: 'i-lucide-ban' }]
    : []),
  // COT-18: the API deletes DRAFT (even expired) and CANCELLED quotations.
  ...(quotation.value && isDeletable(quotation.value.status) && canDeleteQuotation.value
    ? [{ key: 'delete', label: 'Eliminar…', icon: 'i-lucide-trash-2', destructive: true }]
    : []),
])

function onHeaderAction(key: string): void {
  if (key === 'pdf') void handlePreviewPdf()
  else if (key === 'convert') openConvertDialog()
  else if (key === 'cancel') openCancelDialog()
  else if (key === 'delete') isDeleteConfirmOpen.value = true
}
</script>

<template>
  <!-- Detail page frame: the header stays pinned while the full-width area below scrolls. The
       outer px-4 sm:px-6 stands in for the dashboard body's padding the frame cancels. -->
  <DetailPageFrame
    class="quotation-detail-view hf-theme hf-ui quotations-workspace-visual"
    data-testid="quotation-detail-view"
  >
    <template #header>
      <header class="border-b border-default bg-default px-4 sm:px-6">
        <div class="flex flex-col gap-4 px-4 py-3 sm:px-8 lg:px-10">
          <div class="flex items-center justify-between gap-3">
            <button
              type="button"
              class="inline-flex w-fit items-center gap-2 text-sm font-medium text-muted hover:text-highlighted"
              data-testid="back-button"
              @click="goBack"
            >
              <span aria-hidden="true">←</span>
              Cotizaciones
            </button>
            <!-- Mobile: ⋮ shares the back row so the status line and title keep the full width. -->
            <RowActionsMenu
              v-if="quotation && isMobile"
              class="-my-3"
              :actions="headerActions"
              row-label="la cotización"
              aria-label="Más acciones de la cotización"
              portal-class="quotations-workspace-portal"
              @select="onHeaderAction"
            />
          </div>

          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="min-w-0 flex-1">
              <div
                v-if="isLoading || isCreating"
                class="quotation-skeleton-bar animate-pulse h-3.5 w-48"
                data-skeleton="meta"
              />
              <div
                v-else-if="quotation"
                class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted"
                data-testid="quotation-header-meta"
              >
                <StatusBadge
                  v-if="headerStatus"
                  :label="headerStatus.label"
                  :tone="headerStatus.tone"
                  data-testid="status-badge"
                />
                <!-- The expiry is said once: a draft sets it in the Expira field below; once sent,
                     this line is where it is read. -->
                <template v-if="!isDraft">
                  <span v-if="quotation.expiresAt">Expira {{ formatDate(quotation.expiresAt) }}</span>
                  <span v-else>Sin fecha de expiración</span>
                </template>
                <span>Creada {{ formatDate(quotation.createdAt) }}</span>
              </div>
              <h1 class="quotation-detail-title" :class="{ 'mt-2': quotation || isLoading || isCreating }">
                {{ title }}
              </h1>
            </div>

            <!-- One outline action (PDF) and the ⋮ menu for the rest; the single
                 primary, "Enviar cotización", lives in the summary (sticky bar on mobile). -->
            <div
              v-if="quotation && (!isMobile || showConvertButton)"
              class="flex flex-wrap items-center gap-2"
              data-testid="detail-header-actions"
            >
              <button
                v-if="!isMobile"
                type="button"
                class="quotation-outline-action"
                :disabled="isPdfLoading"
                data-testid="preview-pdf-button"
                @click="handlePreviewPdf"
              >
                <UIcon name="i-lucide-file-text" class="h-4 w-4" />
                <span>{{ isPdfLoading ? 'Generando…' : 'Previsualizar PDF' }}</span>
              </button>
              <button
                v-if="showConvertButton"
                type="button"
                class="quotation-header-primary"
                data-testid="convert-to-sale-button"
                @click="openConvertDialog"
              >
                <UIcon name="i-lucide-shopping-cart" class="h-4 w-4" />
                <span>{{ convertLabel }}</span>
              </button>
              <RowActionsMenu
                v-if="!isMobile"
                :actions="headerActions"
                row-label="la cotización"
                aria-label="Más acciones de la cotización"
                portal-class="quotations-workspace-portal"
                @select="onHeaderAction"
              />
            </div>
          </div>

          <!-- REQ-UI-003: 3-state progress stepper placed below the status
               metadata so it reads as a secondary detail, not the primary
               visual anchor. Compact presentation — smaller nodes and text. -->
          <QuotationProgressStepper v-if="quotation && !isMobile" :status="displayStatus ?? quotation.status" :sent="wasSent" :sent-at="sentAt" compact />
        </div>
      </header>
    </template>

    <div class="px-4 sm:px-6">
      <div class="flex flex-col gap-6 px-4 py-6 sm:px-8 lg:px-10">
        <!-- Mobile: the stepper scrolls with the page instead of growing the pinned header. -->
        <QuotationProgressStepper v-if="quotation && isMobile" :status="displayStatus ?? quotation.status" :sent="wasSent" :sent-at="sentAt" compact />
        <div
          v-if="isCreating || isLoading"
          class="quotation-skeleton"
          aria-busy="true"
          :data-testid="isCreating ? 'create-loading' : 'detail-loading'"
        >
          <span class="sr-only">{{ isCreating ? 'Creando cotización…' : 'Cargando cotización…' }}</span>
          <div class="quotation-skeleton-main">
            <div class="quotation-skeleton-settings">
              <div v-for="n in 3" :key="n" class="quotation-skeleton-card" data-skeleton="setting">
                <div class="quotation-skeleton-bar animate-pulse h-3.5 w-1/3" />
                <div class="quotation-skeleton-bar animate-pulse h-9 w-full" />
              </div>
            </div>
            <div class="quotation-skeleton-card" data-skeleton="expiry">
              <div class="quotation-skeleton-bar animate-pulse h-3.5 w-1/4" />
              <div class="quotation-skeleton-bar animate-pulse h-9 w-1/2" />
            </div>
            <div class="quotation-skeleton-card" data-skeleton="items">
              <div class="quotation-skeleton-bar animate-pulse h-3.5 w-1/4" />
              <div v-for="n in 3" :key="n" class="quotation-skeleton-bar animate-pulse h-14 w-full" />
            </div>
          </div>
          <div class="quotation-skeleton-card" data-skeleton="summary">
            <div class="quotation-skeleton-bar animate-pulse h-3.5 w-1/3" />
            <div class="quotation-skeleton-bar animate-pulse h-3.5 w-full" />
            <div class="quotation-skeleton-bar animate-pulse h-3.5 w-full" />
            <div class="quotation-skeleton-bar animate-pulse h-8 w-1/2" />
            <div class="quotation-skeleton-bar animate-pulse h-11 w-full" />
          </div>
        </div>

        <div v-else-if="isNotFound" data-testid="detail-not-found">
          <EmptyState
            title="No encontramos la cotización"
            description="Pudo haberse eliminado o el enlace no es correcto."
            action-label="Volver a cotizaciones"
            action-icon="i-lucide-arrow-left"
            action-test-id="detail-not-found-back"
            @action="goBack"
          />
        </div>

        <div v-else-if="isError || createError" data-testid="detail-error">
          <EmptyState
            kind="error"
            title="No se pudo cargar la cotización"
            description="Inténtalo de nuevo en un momento."
            action-label="Reintentar"
            action-test-id="detail-error-retry"
            @action="retryLoad"
          />
        </div>

        <!-- D19 / ROLES-15: «Nueva cotización» creates nothing on open. The first product or
             customer saves it (the folio is assigned then) and the editor takes over. -->
        <section
          v-else-if="isUnsavedNew"
          class="min-w-0 flex flex-col gap-4 rounded-xl border border-default bg-default p-5"
          data-testid="new-quotation-start"
        >
          <div>
            <h2 class="text-base font-semibold text-highlighted">Empieza la cotización</h2>
            <p class="mt-1 text-sm text-muted">
              Agrega el primer producto o asigna un cliente. El folio se asigna al guardar; si
              sales sin agregar nada, no se crea ninguna cotización.
            </p>
          </div>
          <div v-if="canUpdateQuotation" class="flex flex-wrap gap-2">
            <button
              type="button"
              class="quotation-header-primary"
              data-testid="new-quotation-add-product"
              @click="isProductSearchOpen = true"
            >
              <UIcon name="i-lucide-plus" class="h-4 w-4" />
              Agregar producto
            </button>
            <button
              v-if="!queryCustomerId()"
              type="button"
              class="quotation-outline-action"
              data-testid="new-quotation-assign-customer"
              @click="isAssignCustomerOpen = true"
            >
              <UIcon name="i-lucide-user" class="h-4 w-4" />
              Asignar cliente
            </button>
          </div>
          <p v-else class="text-sm text-muted" data-testid="new-quotation-no-permission">
            No tienes permiso para crear cotizaciones.
          </p>

          <AssignCustomerSlideover
            v-model:open="isAssignCustomerOpen"
            portal-class="hf-theme hf-ui hf-form-overlay quotations-workspace-portal"
            @customer-selected="handleCustomerSelected"
          />
          <USlideover
            v-if="isProductSearchOpen"
            :open="isProductSearchOpen"
            side="right"
            inset
            :ui="{ content: 'hf-theme hf-ui hf-form-overlay quotations-workspace-portal !max-w-xl' }"
            @update:open="
              (value: boolean) => {
                if (!value) isProductSearchOpen = false
              }
            "
          >
            <template #title>Buscar productos</template>
            <template #body>
              <ProductSearchPanel
                class="h-full product-search-panel--two-cols quotations-product-search"
                data-testid="product-search-panel"
                portal-class="hf-theme hf-ui hf-form-overlay quotations-workspace-portal"
                @add-product="handleAddProduct"
                @add-bulk-product="handleAddBulkProduct"
                @add-presentation="handleAddPresentation"
              />
            </template>
          </USlideover>
        </section>

        <template v-else-if="quotation">
          <!-- T-UI-03 — REQ-UI-002: 2-column Coco layout. The grid splits at the
               lg breakpoint into a left col-span-2 (main sections) and a right
               col-span-1 sticky sidebar (summary). Below lg, everything stacks
               into a single column and the sticky behavior is dropped.
               odd D3: `grid-cols-1` (minmax(0,1fr)) + `min-w-0` on every column and
               section, else the auto track grows to nowrap min-content (overflow at 390). -->
          <div class="grid grid-cols-1 gap-4 lg:grid-cols-3" data-testid="quotation-detail-layout">
            <div class="flex min-w-0 flex-col gap-4 lg:col-span-2" data-testid="quotation-detail-main">
              <div class="grid grid-cols-1 gap-4 lg:grid-cols-3" data-testid="quotation-detail-settings">
                <!-- T-UI-16 — REQ-UI-005 customer card. Extracted into
                     QuotationCustomerCard so the avatar / email / phone /
                     "Cambiar cliente" affordance lives in one place. The card
                     is editable only in DRAFT (read-only otherwise). The
                     change-customer event opens the same AssignCustomerSlideover
                     that handled the old "Asignar cliente" button. -->
                <section class="min-w-0 rounded-xl border border-default bg-default p-5">
                  <p class="mb-3 text-sm font-medium text-muted">Cliente</p>
                  <QuotationCustomerCard
                    v-if="quotation.customer"
                    :customer="quotation.customer"
                    :editable="isDraft"
                    @change-customer="isAssignCustomerOpen = true"
                  />
                  <p
                    v-else-if="!isDraft"
                    class="text-sm text-muted"
                    data-testid="customer-empty-readonly"
                  >
                    Sin cliente
                  </p>
                  <QuotationCustomerCard
                    v-else
                    :customer="null"
                    :editable="true"
                    @change-customer="isAssignCustomerOpen = true"
                  />
                </section>

                <section
                  class="min-w-0 rounded-xl border border-default bg-default p-5"
                  data-testid="price-list-section"
                >
                  <p class="text-sm font-medium text-muted">Lista de precios</p>
                  <PriceListSelector
                    v-if="isDraft"
                    class="mt-3"
                    :active-draft="quotation"
                    :is-mutating="false"
                    portal-class="hf-theme hf-ui quotations-workspace-portal"
                    @change-price-list="handlePriceListChange"
                    @request-confirm="handlePriceListChange"
                  />
                  <p
                    v-else
                    class="mt-2 text-sm font-medium text-highlighted"
                    data-testid="price-list-name"
                  >
                    {{ priceListLabel }}
                  </p>
                </section>

                <!-- REQ-QTN-016 — seller assignment (backend §3.13d). Inline
                     picker so the cashier never opens a slideover for a
                     1-tap change. DRAFT: editable USelectMenu; any other
                     status: read-only resolved name. Mirrors the visual
                     language of the price-list-section above. Lives in the
                     same 3-col grid as Cliente + Lista so the three settings
                     share the row instead of stacking. -->
                <section
                  class="min-w-0 rounded-xl border border-default bg-default p-5"
                  data-testid="seller-section"
                >
                  <p class="text-sm font-medium text-muted">Vendedor</p>
                  <div v-if="isDraft" class="mt-3">
                    <div
                      v-if="assignableUsersQuery.isLoading.value && !assignableUsersQuery.data.value"
                      class="h-9 w-full animate-pulse rounded-md bg-elevated"
                      data-testid="seller-loading"
                    />
                    <USelectMenu
                      v-else
                      :model-value="quotation.sellerUserId || null"
                      :items="sellerOptions"
                      value-key="value"
                      label-key="label"
                      :loading="assignableUsersQuery.isFetching.value"
                      :disabled="draft.isMutating.value"
                      placeholder="Buscar vendedor..."
                      class="w-full"
                      :ui="{ content: 'hf-theme hf-ui quotations-workspace-portal' }"
                      data-testid="seller-select"
                      @update:model-value="handleSellerChange"
                    >
                      <template #leading>
                        <UIcon name="i-lucide-user" class="size-4 text-muted" />
                      </template>
                      <template #item-label="{ item }">
                        <span class="truncate">{{ item.label }}</span>
                      </template>
                      <template #empty>
                        <span class="text-sm text-muted">No hay vendedores disponibles</span>
                      </template>
                    </USelectMenu>
                  </div>
                  <p
                    v-else
                    class="mt-2 text-sm font-medium text-highlighted"
                    data-testid="seller-readonly"
                  >
                    {{ quotation.seller?.name ?? 'Sin asignar' }}
                  </p>
                </section>
              </div>

              <!-- S6 — expiry picker. The picker itself owns the input + clear
                   button; the view just plumbs the value through setExpiry /
                   clearExpiry on the composable. -->
              <section
                v-if="isDraft"
                class="min-w-0 rounded-xl border border-default bg-default p-5"
                data-testid="expiry-section"
              >
                <QuotationExpiryPicker
                  :expires-at="quotation.expiresAt"
                  :readonly="false"
                  portal-class="hf-theme hf-ui quotations-workspace-portal"
                  @update:expires-at="handleExpiryUpdate"
                />
              </section>

              <!-- COT-14 (handoff 56 §7): opening the draft re-priced it. -->
              <section
                v-if="showPricingRefreshed"
                class="min-w-0 quotation-banner quotation-banner--warning flex items-start justify-between gap-3"
                role="status"
                data-testid="pricing-refreshed-notice"
              >
                <div>
                  <p class="font-semibold">Actualizamos precios y promociones de esta cotización</p>
                  <p class="mt-1 text-muted">
                    Algún precio o promoción cambió desde la última vez. Revisa el total antes de
                    enviarla.
                  </p>
                </div>
                <button
                  type="button"
                  class="quotation-inline-link shrink-0"
                  data-testid="pricing-refreshed-dismiss"
                  @click="dismissPricingRefreshed"
                >
                  Entendido
                </button>
              </section>

              <!-- D18 (handoff 56 §12.2): applied up to the capacity, with a notice. -->
              <section
                v-if="promotionCapacityNotices.length > 0"
                class="min-w-0 quotation-banner quotation-banner--warning"
                role="status"
                data-testid="promotion-capacity-notices"
              >
                <p class="font-semibold">Promociones con cupo parcial</p>
                <ul class="mt-1 flex list-disc flex-col gap-1 pl-5 text-muted">
                  <li v-for="notice in promotionCapacityNotices" :key="notice.key">{{ notice.message }}</li>
                </ul>
              </section>

              <!-- Handoff 56 §8: promotions this quotation (and its PDF) leaves out (no capacity left).
                   D16: quotations now apply every promotion like the POS, so NOT_QUOTABLE no longer
                   comes; an old payload still reads harmlessly here. -->
              <section
                v-if="promotionNotices.length > 0"
                class="min-w-0 quotation-banner quotation-banner--warning"
                role="status"
                data-testid="promotion-notices"
              >
                <p class="font-semibold">Promociones que no entran en esta cotización</p>
                <ul class="mt-1 flex list-disc flex-col gap-1 pl-5 text-muted">
                  <li v-for="notice in promotionNotices" :key="notice.key">{{ notice.message }}</li>
                </ul>
              </section>

              <!-- Items section — always visible. The list + add-product affordance
                   in DRAFT; read-only list for every other status. Product search
                   opens in a dedicated slideover (not inline) so the items list is
                   always visible and never hidden behind the search panel. -->
              <section
                class="min-w-0 flex flex-col gap-4 rounded-xl border border-default bg-default p-5"
                data-testid="items-section"
              >
                <div class="flex items-center justify-between">
                  <div>
                    <h2 class="text-base font-semibold text-highlighted">Productos</h2>
                    <p class="mt-0.5 text-xs text-muted">
                      {{ items.length }} {{ items.length === 1 ? 'producto' : 'productos' }}
                    </p>
                  </div>
                  <button
                    v-if="isDraft"
                    type="button"
                    class="quotation-outline-action"
                    data-testid="add-product-button"
                    @click="isProductSearchOpen = true"
                  >
                    <UIcon name="i-lucide-plus" class="h-4 w-4" />
                    Agregar producto
                  </button>
                </div>

                <EmptyState
                  v-if="items.length === 0"
                  title="Aún no hay productos"
                  data-testid="items-empty-state"
                />

                <ul v-else class="flex flex-col gap-2" data-testid="items-list">
                  <li v-for="item in items" :key="item.id">
                    <QuotationItemRow
                      :item="item"
                      :readonly="!isDraft"
                      :on-update-quantity="handleUpdateBulkQuantity"
                      @update-quantity="handleUpdateQuantity"
                      @request-price-override="handleRequestPriceOverride"
                      @request-remove="handleRequestRemove"
                    />
                  </li>
                </ul>
              </section>

              <!-- S6 — promotions section. Only visible in DRAFT (mutations are
                   blocked server-side for any other status). Three sub-blocks:
                     1. Applied promotions (manual + auto) with "Quitar"/"No aplicar".
                     2. Set-aside auto promotions with "Volver a aplicar" (COT-20).
                     3. One picker (USelectMenu) over the ACTIVE manual promotions —
                        the cashier picks a promotion instead of typing its ID, and it
                        applies immediately on selection. The backend validates the type. -->
              <section
                v-if="isDraft"
                class="min-w-0 flex flex-col gap-4 rounded-xl border border-default bg-default p-5"
              >
                <h2 class="text-base font-semibold text-highlighted">Promociones</h2>

                <div
                  v-if="appliedPromotions.length > 0"
                  class="flex flex-col gap-2"
                  data-testid="applied-promotions-list"
                >
                  <p class="text-sm font-medium text-muted">Aplicadas</p>
                  <ul class="flex flex-col gap-2">
                    <!-- T-UI-20 — REQ-UI-008 promotion cards. Extracted to
                         QuotationPromotionCard so the border-l-4 accent
                         treatment + outlined badge + blue discount live in
                         one place. The parent routes MANUAL removes via
                         removeManualPromotion and AUTOMATIC ones via
                         vetoPromotion — the card itself never calls the
                         API directly. -->
                    <li v-for="promo in resolvedAppliedPromotions" :key="promo.promotionId">
                      <QuotationPromotionCard
                        :promotion="promo"
                        :savings-cents="promotionSavingsCents(promo.promotionId)"
                        :method="appliedMethod(promo.promotionId) === 'Manual' ? 'MANUAL' : 'AUTOMATIC'"
                        @remove="handleRemoveAppliedPromotion"
                        @veto="handleRemoveAppliedPromotion"
                      />
                    </li>
                  </ul>
                </div>

                <div
                  v-if="vetoedPromotionIds.length > 0"
                  class="flex flex-col gap-2"
                  data-testid="vetoed-promotions-list"
                >
                  <p class="text-sm font-medium text-muted">No aplicadas</p>
                  <ul class="flex flex-col gap-2">
                    <li
                      v-for="promo in vetoedPromotions"
                      :key="promo.promotionId"
                      class="flex items-center justify-between gap-2 rounded-lg border border-default px-3 py-2"
                      :data-testid="`vetoed-promo-${promo.promotionId}`"
                    >
                      <div class="flex-1 min-w-0">
                        <p class="text-sm font-medium text-highlighted truncate">{{ promo.title }}</p>
                        <StatusBadge class="mt-1" label="Automática" tone="info" aria-label="Promoción automática" />
                      </div>
                      <button
                        type="button"
                        class="inline-flex items-center gap-1 rounded-lg border border-default px-3 py-1.5 text-xs font-medium hover:bg-elevated"
                        :data-testid="`unveto-promo-${promo.promotionId}`"
                        @click="handleUnvetoPromotion(promo.promotionId)"
                      >
                        <UIcon name="i-lucide-rotate-ccw" class="h-3.5 w-3.5" />
                        Volver a aplicar
                      </button>
                    </li>
                  </ul>
                </div>

                <div class="flex flex-col gap-2" data-testid="apply-manual-promo-select">
                  <p class="text-sm font-medium text-muted">Agregar promoción</p>
                  <USelectMenu
                    v-model="selectedPromotion"
                    value-key="value"
                    :items="allPromoItems"
                    :loading="isLoadingAllPromos"
                    placeholder="Selecciona una promoción…"
                    :search-input="{ icon: 'i-lucide-search' }"
                    class="w-full"
                    :ui="{ content: 'hf-theme hf-ui quotations-workspace-portal' }"
                    data-testid="manual-promo-select"
                    @update:model-value="handleSelectPromotion"
                  >
                    <template #empty>
                      <span v-if="isLoadingAllPromos">Cargando promociones…</span>
                      <span v-else>No hay promociones activas</span>
                    </template>
                  </USelectMenu>
                </div>
              </section>

              <!-- odd T3 / S5 — converted to sale: when, and the way to the sale. A discarded sale
                   draft sends the quotation back to «Enviada» (handoff 23 §3). -->
              <section
                v-if="isConverted"
                class="min-w-0 quotation-banner"
                data-testid="converted-banner"
              >
                <p class="font-semibold">
                  Convertida en venta<template v-if="convertedAtFormatted">
                    el {{ convertedAtFormatted }}</template>
                </p>
                <button
                  v-if="showSaleLink"
                  type="button"
                  class="quotation-inline-link mt-1"
                  data-testid="converted-view-sale"
                  :disabled="saleOpener.isPending.value"
                  @click="viewConvertedSale"
                >Ver venta</button>
                <p
                  v-if="saleOpener.notice.value"
                  class="mt-1 text-muted"
                  data-testid="converted-sale-notice"
                >{{ saleOpener.notice.value }}</p>
              </section>

              <!-- S8 — CANCELLED detail banner (REQ-QTN-012). The backend stamps the
                   cancel reason; we surface it as a permanent notice so any saved
                   PDF copy / later access makes the cancellation traceable. -->
              <section
                v-if="quotation?.status === 'CANCELLED' && cancelReasonLabel"
                class="min-w-0 quotation-banner quotation-banner--danger"
                data-testid="cancel-reason-banner"
              >
                <p class="font-semibold">Cotización cancelada</p>
                <p class="mt-1 text-muted">
                  {{ cancelReasonLabel
                  }}<span v-if="canceledAtFormatted"> · {{ canceledAtFormatted }}</span>
                </p>
                <p v-if="cancelNote" class="mt-1" data-testid="cancel-note">{{ cancelNote }}</p>
              </section>

              <!-- S8 — lazy EXPIRED banner (REQ-QTN-008 / backend §7.4). Shown when
                   the cached status is still SENT but `expiresAt < now`. We never
                   persist this — the next GET will return status=EXPIRED for real. -->
              <section
                v-if="isLazyExpired"
                class="min-w-0 quotation-banner quotation-banner--warning"
                data-testid="lazy-expired-notice"
              >
                <p class="font-semibold">Cotización expirada</p>
                <p class="mt-1 text-muted">
                  Pasó su fecha límite: ya no se puede editar, enviar ni convertir en venta. Para
                  retomarla, crea una nueva cotización.
                </p>
              </section>

              <!-- S8 — generic read-only banner. Placed BELOW the more specific
                   EXPIRED / CANCELLED banners so the cashier sees the *reason* the
                   view is read-only first, and the generic notice second. -->
              <section
                v-if="!isDraft"
                class="min-w-0 rounded-xl border border-default bg-elevated p-5 text-sm text-muted"
                data-testid="read-only-notice"
              >
                Solo lectura. Esta cotización ya no admite cambios.
              </section>
            </div>

            <!-- T-UI-03 — right sticky sidebar. REQ-UI-002 reads the summary
                 MUST stay visible while the cashier scrolls the long product
                 list. `lg:sticky` is no-op below lg so the sidebar flows on
                 mobile. -->
            <div
              class="flex min-w-0 flex-col gap-4 lg:col-span-1 lg:sticky lg:top-4 lg:self-start"
              data-testid="quotation-detail-sidebar"
            >
              <!-- T-UI-22/23 — REQ-UI-009 summary sidebar. Pass
                   `editable=isDraft` so the CTAs only render in DRAFT,
                   and wire `send`
                   / `save-draft` to the existing dialog + composable
                   actions. `priceListName` is optional and not yet
                   exposed by the backend, so we leave it null.
                   T4 / S6 — no IVA override: the footer only shows the
                   IVA included from `ivaBreakdown` (PATCH /tax-rate is
                   deprecated, docs/quotations-frontend.md §3.18). -->
              <QuotationTotalsFooter
                :quotation="quotation"
                :editable="isDraft && canUpdateQuotation"
                @send="openSendDialog"
                @save-draft="handleSaveDraftFromSidebar"
              />

              <!-- T-UI-21/22 / REQ-UI-010 — customer notes. The textarea is
                   seeded from `quotation.customerNotes` and saved back to the
                   backend via PATCH /quotations/drafts/:id/notes (debounced
                   300ms). Read-only when the quotation is not DRAFT. -->
              <section
                class="min-w-0 flex flex-col gap-2 rounded-xl border border-default bg-default p-5"
                data-testid="customer-notes-section"
              >
                <div class="flex items-center justify-between">
                  <label for="customer-notes" class="text-sm font-medium text-muted">
                    Notas
                  </label>
                  <span
                    v-if="customerNotes.length >= NOTES_COUNTER_FROM"
                    class="quotation-notes-counter"
                    :class="{ 'is-limit': customerNotes.length >= NOTES_MAX }"
                    aria-live="polite"
                    data-testid="notes-char-counter"
                  >
                    {{ customerNotes.length }} / {{ NOTES_MAX }}
                  </span>
                </div>
                <textarea
                  id="customer-notes"
                  :value="customerNotes"
                  rows="4"
                  :maxlength="NOTES_MAX"
                  :readonly="!isDraft"
                  :class="[
                    'w-full resize-none rounded-lg border border-default bg-default p-2 text-sm text-highlighted focus:outline-none focus:ring-1 focus:ring-primary',
                    !isDraft && 'cursor-not-allowed bg-elevated text-muted',
                  ]"
                  placeholder="Condiciones de entrega, referencias de pago..."
                  data-testid="customer-notes-textarea"
                  @input="handleNotesInput(($event.target as HTMLTextAreaElement).value)"
                />
              </section>
            </div>
          </div>

          <AssignCustomerSlideover
            v-model:open="isAssignCustomerOpen"
            portal-class="hf-theme hf-ui hf-form-overlay quotations-workspace-portal"
            @customer-selected="handleCustomerSelected"
          />

          <ConfirmModal
            :open="isRemoveConfirmOpen"
            title="Quitar producto"
            description="¿Quitar este producto de la cotización? Esta acción no se puede deshacer."
            confirm-label="Quitar"
            confirm-color="error"
            :ui="{ content: 'hf-theme hf-ui hf-form-overlay quotations-workspace-portal' }"
            @update:open="
              (value) => {
                if (!value) handleRemoveCancel()
              }
            "
            @confirm="handleRemoveConfirm"
          />

          <!-- REQ-QTN-013 — Delete quotation confirmation. Separate from the
               remove-item modal so the two destructive flows don't share state.
               `loading` is bound to the mutation's pending flag so the confirm
               button stays disabled while DELETE /quotations/:id is in-flight. -->
          <ConfirmModal
            :open="isDeleteConfirmOpen"
            title="¿Eliminar esta cotización?"
            description="Esta acción no se puede deshacer."
            confirm-label="Eliminar"
            confirm-color="error"
            :loading="deleteMutation.isPending.value"
            :ui="{ content: 'hf-theme hf-ui hf-form-overlay quotations-workspace-portal' }"
            @update:open="
              (val) => {
                if (!val) isDeleteConfirmOpen = false
              }
            "
            @confirm="deleteMutation.mutate()"
          />

          <QuotationPriceOverrideModal
            v-if="pendingOverrideItem"
            :open="isPriceOverrideOpen"
            :item="pendingOverrideItem"
            :on-submit="handlePriceOverrideSubmit"
            @update:open="
              (value: boolean) => {
                if (!value) handlePriceOverrideCancel()
              }
            "
          />

          <!-- S7 — send dialog. Only mount in DRAFT (the button that opens it is
               also gated, but mounting only-when-DRAFT keeps the modal far from
               SENT/EXPIRED/CANCELLED render paths.) -->
          <QuotationSendDialog
            v-if="quotation"
            :open="isSendDialogOpen"
            :quotation="quotation"
            :send="handleSend"
            @close="handleSendDialogClose"
            @sent="handleSendDialogClose"
          />

          <!-- S7 — cancel dialog. Same DRAFT-only mounting. -->
          <QuotationCancelDialog
            v-if="quotation"
            :open="isCancelDialogOpen"
            :quotation="quotation"
            :cancel="handleCancel"
            @close="handleCancelDialogClose"
            @cancelled="handleCancelDialogClose"
          />

          <!-- odd T3 / S4 — convert to sale: confirm with the pricing rule, then the
               rejection (if any) in Spanish. -->
          <QuotationConvertDialog
            :open="isConvertDialogOpen"
            :pending="conversion.isPending.value"
            :failure="conversion.failure.value"
            :expired-promotions="conversion.expiredPromotions.value"
            :confirm-label="convertLabel"
            portal-class="quotations-workspace-portal"
            @confirm="handleConvertConfirm"
            @close="closeConvertDialog"
            @view-sale="viewRejectedSale"
            @honor-expired="handleExpiredPromotionsChoice(true)"
            @drop-expired="handleExpiredPromotionsChoice(false)"
          />

          <!-- D17 (handoff 56 §9): manager approval of a manual price while quoting. -->
          <ManagerApprovalDialog
            v-if="priceApproval"
            :open="true"
            :details="priceApproval.details"
            :body="priceApproval.body"
            :send="sendPriceApproval"
            portal-class="quotations-workspace-portal"
            @update:open="onPriceApprovalOpen"
          />

          <!-- T4h2 (handoff 44 §4.2): manager approval of the conversion. -->
          <ManagerApprovalDialog
            v-if="conversion.approvalRequest.value"
            :open="true"
            :details="conversion.approvalRequest.value.details"
            :body="conversion.approvalRequest.value.body"
            :send="sendConvertApproval"
            portal-class="quotations-workspace-portal"
            @update:open="onConvertApprovalOpen"
          />

          <!-- Product search slideover — opens from the right, contains the
               ProductSearchPanel so it never covers the items list. Gated with
               v-if (not just :open) to prevent the backdrop from leaking when
               the slideover is closed (known Nuxt UI 4 behavior). -->
          <USlideover
            v-if="isProductSearchOpen && isDraft"
            :open="isProductSearchOpen"
            side="right"
            inset
            :ui="{ content: 'hf-theme hf-ui hf-form-overlay quotations-workspace-portal !max-w-xl' }"
            @update:open="
              (value: boolean) => {
                if (!value) isProductSearchOpen = false
              }
            "
          >
            <template #title>Buscar productos</template>
            <template #body>
              <ProductSearchPanel
                class="h-full product-search-panel--two-cols quotations-product-search"
                data-testid="product-search-panel"
                portal-class="hf-theme hf-ui hf-form-overlay quotations-workspace-portal"
                @add-product="handleAddProduct"
                @add-bulk-product="handleAddBulkProduct"
                @add-presentation="handleAddPresentation"
              />
            </template>
          </USlideover>
        </template>
        <!-- bulk-selling T2: how much of a bulk product (Peso / Monto / Presentación), for a new
             quotation and a saved draft alike. -->
        <BulkQuantityDialog
          v-if="bulkAddOpen"
          v-model:open="bulkAddOpen"
          :target="bulkAddTarget"
          portal-class="quotations-workspace-portal"
          :price-list-name="quotationNonPublicPriceListName"
          :on-submit="submitBulkAdd"
        />
      </div>
    </div>

    <template v-if="showMobileActionBar" #footer>
      <!-- Mobile: the single primary lives in the bottom bar (the frame's footer, below the
           scroller); the summary hides its own actions below lg. -->
      <div
        class="quotation-action-bar lg:hidden"
        data-testid="mobile-action-bar"
      >
        <button
          type="button"
          class="quotation-outline-action justify-center"
          data-testid="mobile-save-draft-btn"
          @click="handleSaveDraftFromSidebar"
        >
          Guardar borrador
        </button>
        <button
          type="button"
          class="quotation-bar-primary"
          data-testid="mobile-send-btn"
          @click="openSendDialog"
        >
          <UIcon name="i-lucide-send" class="h-4 w-4" />
          Enviar
        </button>
      </div>
    </template>
  </DetailPageFrame>
</template>

<style scoped>
/* Force 2-column grid inside the product search slideover so cards
   don't crowd each other on the narrower panel (the base grid uses
   4 cols on md+ which is too cramped). */
.product-search-panel--two-cols :deep(.grid) {
  grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
}

.quotation-detail-title {
  margin: 0;
  display: -webkit-box;
  overflow: hidden;
  color: var(--hf-heading);
  font-size: 22px;
  font-weight: 600;
  letter-spacing: -0.02em;
  line-height: 1.25;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

@media (max-width: 767px) {
  .quotation-detail-title { font-size: 17px; }
}

.quotation-outline-action {
  display: inline-flex;
  min-height: var(--hf-control-height);
  align-items: center;
  gap: 6px;
  border: 1px solid var(--hf-border);
  border-radius: var(--hf-radius-control);
  background: var(--hf-surface);
  padding: 0 14px;
  color: var(--hf-heading);
  font-size: 14px;
  font-weight: 500;
}
.quotation-outline-action:hover:not(:disabled) { background: var(--hf-surface-muted); }
.quotation-outline-action:disabled { cursor: not-allowed; opacity: 0.5; }

.quotation-skeleton { display: grid; gap: 16px; }
@media (min-width: 1024px) { .quotation-skeleton { grid-template-columns: 2fr 1fr; } }
.quotation-skeleton-main { display: grid; gap: 16px; }
.quotation-skeleton-settings { display: grid; gap: 16px; }
@media (min-width: 1024px) { .quotation-skeleton-settings { grid-template-columns: repeat(3, 1fr); } }
.quotation-skeleton-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  border: 1px solid var(--hf-border);
  border-radius: var(--hf-radius-card);
  background: var(--hf-surface);
  padding: 20px;
}
.quotation-skeleton-bar {
  border-radius: var(--hf-radius-control);
  background: var(--hf-surface-muted);
}

/* Mobile detail: the primary rides in the bottom bar (design system: Sticky mobile action bar),
 * pinned by the frame's footer below the scroller, two equal columns with centered labels. */
.quotation-action-bar {
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  gap: 8px;
  border-top: 1px solid var(--hf-border);
  background: var(--hf-surface);
  padding: 12px 16px max(12px, env(safe-area-inset-bottom));
}
/* `display` lives in the media query: a scoped `display: grid` would beat
 * `lg:hidden` and paint the mobile bar beside the desktop summary. */
@media (max-width: 1023px) {
  .quotation-action-bar { display: grid; }
}
.quotation-action-bar > button { min-height: var(--hf-control-height); }
.quotation-bar-primary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border-radius: var(--hf-radius-control);
  background: var(--hf-action);
  padding: 0 16px;
  color: var(--hf-on-action);
  font-size: 14px;
  font-weight: 600;
}
.quotation-bar-primary:hover { filter: brightness(1.1); }

.quotation-banner {
  border: 1px solid var(--hf-border);
  border-radius: var(--hf-radius-card);
  padding: 16px;
  font-size: 14px;
}
.quotation-banner--danger {
  border-color: var(--hf-danger-border);
  background: var(--hf-danger-soft);
}
.quotation-banner--danger > p:first-child { color: var(--hf-danger); }
.quotation-banner--warning { background: var(--hf-warning-soft); }
.quotation-banner--warning > p:first-child { color: var(--hf-warning); }

.quotation-header-primary {
  display: inline-flex;
  min-height: var(--hf-control-height);
  align-items: center;
  gap: 8px;
  border-radius: var(--hf-radius-control);
  background: var(--hf-action);
  padding: 0 16px;
  color: var(--hf-on-action);
  font-size: 14px;
  font-weight: 600;
}
.quotation-header-primary:hover { filter: brightness(1.1); }
.quotation-header-primary:focus-visible { outline: 2px solid var(--hf-focus); outline-offset: 2px; }

.quotation-inline-link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--hf-action);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}
.quotation-inline-link:focus-visible { outline: 2px solid var(--hf-focus); outline-offset: 2px; }

.quotation-notes-counter {
  color: var(--hf-warning);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}
.quotation-notes-counter.is-limit { color: var(--hf-danger); }
</style>
