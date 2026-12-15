<script setup lang="ts">
/**
 * CustomerDetailView — `/pos/customers/:id` (customers-module T4, S4 «A · Ficha con pestañas»,
 * artboard 02 + 05 direction A).
 *
 * Header (crumb, meta line with «De confianza», 22px name, contact, one primary + ⋮), a KPI strip
 * from `GET /customers/:id/sales-summary` (T5, handoff 32 §5), and URL-synced tabs (`?tab=`) that
 * mount — and so load — only when opened: Resumen · Ventas · Cobros y recibos · Mascotas ·
 * Cotizaciones · Datos y direcciones. Money writes are the existing ones («Cobrar todo» sheet, the
 * row «Cobrar» inside the history), unchanged; the summary and the payments feed live under the
 * customer history key, so the refresh those flows already do covers them.
 */
import { computed, ref, shallowRef, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { breakpointsTailwind, useBreakpoints } from '@vueuse/core'
import DetailPageFrame from '@/core/shared/components/DetailPageFrame.vue'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import EntityAvatar from '@/core/shared/components/EntityAvatar.vue'
import ConfirmModal from '@/core/shared/components/ConfirmModal.vue'
import RowActionsMenu, { type RowAction } from '@/core/shared/components/RowActionsMenu.vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { customerQueryKeys, productQueryKeys } from '@/core/shared/constants/query-keys'
import { useConfirm } from '@/core/shared/composables/useConfirm'
import { confirmLeave } from '@/core/shared/composables/useLeaveGuard'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { productApi } from '@/features/POS/products/api/product.api'
import { useCustomerSalesHistory } from '@/features/POS/sales/composables/useCustomerSalesHistory'
import { useStartSaleForCustomer } from '@/features/POS/sales/composables/useStartSaleForCustomer'
import { formatCentsMXN } from '@/features/POS/sales/utils/currency.utils'
import CustomerCollectionSlideover from '../components/CustomerCollectionSlideover.vue'
import CustomerPetsSection from '../components/CustomerPetsSection.vue'
import CustomerSalesHistoryBody from '../components/CustomerSalesHistoryBody.vue'
import CustomerSalesHistoryPager from '../components/CustomerSalesHistoryPager.vue'
import CustomerStatementDownload from '../components/CustomerStatementDownload.vue'
import CustomerUpsertSlideover from '../components/CustomerUpsertSlideover.vue'
import CustomerCreditCard from '../components/detail/CustomerCreditCard.vue'
import CustomerStoreCreditCard from '../components/detail/CustomerStoreCreditCard.vue'
import CustomerDataTab from '../components/detail/CustomerDataTab.vue'
import CustomerKpiStrip from '../components/detail/CustomerKpiStrip.vue'
import CustomerPaymentsTab from '../components/detail/CustomerPaymentsTab.vue'
import CustomerQuotationsTab from '../components/detail/CustomerQuotationsTab.vue'
import CustomerSummaryTab from '../components/detail/CustomerSummaryTab.vue'
import CustomerCopyToBranchesDialog from '../components/linked/CustomerCopyToBranchesDialog.vue'
import CustomerLinkDecisionsDialog from '../components/linked/CustomerLinkDecisionsDialog.vue'
import CustomerLinkedBranchesBadge from '../components/linked/CustomerLinkedBranchesBadge.vue'
import CustomerLinkedJumpNotice from '../components/linked/CustomerLinkedJumpNotice.vue'
import CustomerLinkedLines from '../components/linked/CustomerLinkedLines.vue'
import CustomerLinkedPrefillDialog from '../components/linked/CustomerLinkedPrefillDialog.vue'
import CustomerLinkedApplyDialog from '../components/linked/CustomerLinkedApplyDialog.vue'
import CustomerLinkedPreferenceDialog from '../components/linked/CustomerLinkedPreferenceDialog.vue'
import CustomerLinkedPanelFooter from '../components/linked/CustomerLinkedPanelFooter.vue'
import CustomerLinkHistory from '../components/linked/CustomerLinkHistory.vue'
// ODD move-user-customer T4 (doc 80 §4): «Mover a otra sucursal…» and what a move leaves behind.
import CustomerMovePanel, { type CustomerMoveDone } from '../components/move/CustomerMovePanel.vue'
import CustomerMovedBanner from '../components/move/CustomerMovedBanner.vue'
import CustomerLinkedBranchSales from '../components/move/CustomerLinkedBranchSales.vue'
import { moveDoneCopy } from '../utils/customerMove.utils'
import { customerLinksApi, linkErrorCode } from '../api/customer-links.api'
import { useCustomerLinkDecisions, type LinkDecisionOutcome } from '../composables/useCustomerLinkDecisions'
import { provideCustomerLinkedApply, useCustomerLinkedApply } from '../composables/useCustomerLinkedApply'
import { useCustomerLinkHistory } from '../composables/useCustomerLinkHistory'
import { useLinkedCustomers } from '../composables/useLinkedCustomers'
import { useOpenCustomerInBranch } from '../composables/useOpenCustomerInBranch'
import type { CustomerPairDecision, LinkedCustomerBranch, LinkedDecisionDraft } from '../interfaces/customer-links.types'
import { joinNames, worksInSeveralBranches } from '../utils/linkedCustomers'
import { useCustomerArchive } from '../composables/useCustomerArchive'
import { useCustomerCreditAccess } from '../composables/useCustomerCreditEditor'
import { useCustomerDelete } from '../composables/useCustomerDelete'
import { formatListingInstant } from '../config/customersListingFormat'
import { useCustomerDetail } from '../composables/useCustomerDetail'
import { useCustomerEditor } from '../composables/useCustomerEditor'
import { useCustomerSalesHistoryView } from '../composables/useCustomerSalesHistoryView'
import { useCustomerSalesSummary } from '../composables/useCustomerSalesSummary'
import { CUSTOMER_TABS, useCustomerTab, type CustomerTab } from '../composables/useCustomerTab'
import { buildCustomerKpis } from '../utils/customerKpis'
import {
  customerPhoneLink,
  customerWhatsAppHref,
  formatCustomerSince,
} from '../utils/customerHeader.utils'
import '../styles/clients-visual.css'
import '../styles/customer-detail.css'

const CUSTOMERS_ROUTE = { name: 'pos-customers' } as const

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const canUpdate = computed(() => authStore.userCan('update', 'Customer'))
const canDelete = computed(() => authStore.userCan('delete', 'Customer'))
const canReadSales = computed(() => authStore.userCan('read', 'Sale'))
const canCollect = computed(() => authStore.userCan('update', 'Sale'))
const canReadQuotations = computed(() => authStore.userCan('read', 'Quotation'))
const isPhone = useBreakpoints(breakpointsTailwind).smaller('md')
// Handoff 72 §3: the credit fields need update:CustomerCredit (the block itself comes with read:Sale
// or read:CustomerCredit, decided by the server).
const creditAccess = useCustomerCreditAccess()

const customerId = computed(() => String(route.params.id ?? ''))
const { canRead, customer, isError, isNotFound, refetch } = useCustomerDetail(customerId)

// ── Tabs (URL-synced) ─────────────────────────────────────────────────────────
const TAB_LABELS: Record<CustomerTab, string> = {
  resumen: 'Resumen',
  ventas: 'Ventas',
  cobros: 'Cobros y recibos',
  mascotas: 'Mascotas',
  cotizaciones: 'Cotizaciones',
  datos: 'Datos y direcciones',
}
const availableTabs = computed<CustomerTab[]>(() =>
  CUSTOMER_TABS.filter((tab) => {
    if (tab === 'ventas' || tab === 'cobros') return canReadSales.value
    if (tab === 'cotizaciones') return canReadQuotations.value
    return true
  }),
)
const { activeTab, setTab } = useCustomerTab(availableTabs)

// ── Sales: customer-wide summary/counts and the newest sales (page 1, no filters) ──
// Same query key as the «Ventas» tab's first page, so both share one request.
const overview = useCustomerSalesHistory({
  customerId,
  page: 1,
  open: () => canReadSales.value && !!customer.value,
})
const overviewSales = computed(() => overview.response.value?.data)

// KPI strip: `GET /customers/:id/sales-summary` (handoff 32 §5); 403/404 hide it.
const salesSummary = useCustomerSalesSummary({
  customerId,
  enabled: () => canReadSales.value && !!customer.value,
})
const kpis = computed(() => {
  const metrics = salesSummary.metrics.value
  // Handoff 76 §9.6: with the debt of linked branches on the credit card, the strip names its scope.
  return metrics ? buildCustomerKpis(metrics, { sharedCredit: !!customer.value?.credit?.shared }) : null
})
const showKpis = computed(
  () => canReadSales.value && !salesSummary.isHidden.value &&
    (!!kpis.value || salesSummary.isLoading.value || salesSummary.isFailed.value),
)
const debtCents = computed(
  () => salesSummary.metrics.value?.openDebtCents ?? overview.customerSummary.value?.outstandingDebtCents ?? 0,
)

// The «Ventas» tab: the same history the slideover shows, at full width.
const salesHistory = useCustomerSalesHistoryView({
  customer: () => customer.value ?? null,
  active: () => canReadSales.value && activeTab.value === 'ventas' && !!customer.value,
})

// The pets section reports its live ACTIVE count; until then the detail's `activePetsCount`.
const activePetsCount = shallowRef<number | null>(null)
watch(customerId, () => {
  activePetsCount.value = null
})
const tabCounts = computed<Partial<Record<CustomerTab, number>>>(() => ({
  ventas: overview.customerCounts.value?.all,
  mascotas: activePetsCount.value ?? customer.value?.activePetsCount,
}))

// ── Header ────────────────────────────────────────────────────────────────────
const phone = computed(() => customerPhoneLink(customer.value))
const whatsAppHref = computed(() => customerWhatsAppHref(customer.value))
const customerSince = computed(() => formatCustomerSince(customer.value?.createdAt))
const metaParts = computed(() => [
  customerSince.value ? `Cliente desde ${customerSince.value}` : null,
  customer.value?.globalPriceListName ? `Lista ${customer.value.globalPriceListName}` : null,
].filter((part): part is string => !!part))

// «Cobrar todo» (handoff 30 §1): same gating as the history — update:Sale and open debt. An
// unresolved collection stays reachable through the history's own label.
const collectionOpen = shallowRef(false)
const showCollect = computed(
  () => canCollect.value && !!customer.value &&
    (debtCents.value > 0 || salesHistory.collectionUnresolved.value),
)
const collectLabel = computed(() =>
  salesHistory.collectionUnresolved.value
    ? 'Cobro sin confirmar'
    : `Cobrar todo ${formatCentsMXN(debtCents.value)}`,
)
watch(customerId, () => {
  collectionOpen.value = false
})

// «Nueva venta» (owner-ideas-batch T4, S2): a POS draft with this customer already assigned. Needs
// read+create+update:Sale (POST /sales/drafts + PUT …/customer). It is the page's one solid primary
// (artboard 02); «Cobrar todo» then turns secondary outline. On a phone the sticky bar keeps
// «Cobrar todo» while there is debt («Nueva venta» becomes a compact header icon button), and
// offers «Nueva venta» otherwise.
// ODD move-user-customer T4 (doc 80 §4.4, board 07): the archived origin of a move is read only and
// cannot sell; the destination shows where it came from.
const movedTo = computed(() => customer.value?.movedTo ?? null)
const movedFrom = computed(() => customer.value?.movedFrom ?? null)
const movedAway = computed(() => !!movedTo.value)
const canEditHere = computed(() => canUpdate.value && !movedAway.value)
const canStartSale = computed(
  () => canReadSales.value && canCollect.value && authStore.userCan('create', 'Sale') && !movedAway.value,
)
const startSale = useStartSaleForCustomer()
const isStartingSale = startSale.isPending
function startNewSale() {
  if (customer.value) void startSale.start(customer.value.id)
}
const newSaleInMobileBar = computed(() => canStartSale.value && !showCollect.value)

// ── linked-customers T2 (board 03 minus money; handoff 76 §3.3, §5.3–§5.5) ──────────────────
// Only a user with more than one membership reads /linked (S1): a single-branch user's page is
// exactly as before, without any cross-branch request.
declare const useToast: () => {
  add: (options: { title: string; description?: string; color?: 'success' | 'error' | 'warning' | 'primary' | 'neutral' }) => void
}
const toast = useToast()
const queryClient = useQueryClient()
const multiBranch = computed(() => worksInSeveralBranches(authStore.memberships))
const tenantId = computed(() => authStore.currentTenantId ?? '')
const tenantName = (id: string) => authStore.memberships?.find((tenant: { id: string }) => tenant.id === id)?.name ?? ''
const currentBranchName = computed(() => tenantName(tenantId.value) || 'esta sucursal')
const linkedEnabled = computed(() => multiBranch.value && canRead.value && !!customer.value)
const linkedQuery = useLinkedCustomers(customerId, linkedEnabled)
const linkedBranches = computed<LinkedCustomerBranch[]>(() => (linkedEnabled.value ? (linkedQuery.data.value?.branches ?? []) : []))
const linkedDecisions = computed<CustomerPairDecision[]>(() => (linkedEnabled.value ? (linkedQuery.data.value?.decisions ?? []) : []))
const isLinked = computed(() => linkedBranches.value.length > 0)

// ── linked-customers T4 (board 05, handoff 76 §6, §7.1) ─────────────────────────────────────
// «¿Aplicar también en…?»: whether this customer is linked comes from /linked; while it loads, a
// save waits for it (bounded), and a failed read saves here only and says so.
function linkedState(): boolean | Promise<boolean | null> {
  if (linkedQuery.data.value) return linkedQuery.data.value.branches.length > 0
  if (linkedQuery.isError.value) return Promise.resolve(null)
  return new Promise((resolve) => {
    const stop = watch(
      () => [linkedQuery.data.value, linkedQuery.isError.value] as const,
      ([data, failed]) => {
        if (!data && !failed) return
        stop()
        resolve(data ? data.branches.length > 0 : null)
      },
    )
  })
}
const linkedApply = useCustomerLinkedApply({
  isLinked: (id) => (id === customerId.value ? linkedState() : Promise.resolve(null)),
  currentBranchName: () => currentBranchName.value,
  context: () => linkedContext,
  onApplied: () => void Promise.all([refetch(), invalidateLinked()]),
})
const linkedRunner = multiBranch.value ? linkedApply : undefined
if (linkedRunner) provideCustomerLinkedApply(linkedRunner)
const preferenceOpen = ref(false)

// «Historial de sucursales» (§7.1): from the panel when linked; for an unlinked customer a header link
// only once /linked answered «not linked» and the history has events (never a flash while it loads).
const historyOpen = ref(false)
const linkedSettled = computed(() => linkedEnabled.value && !!linkedQuery.data.value)
const historyProbe = useCustomerLinkHistory(customerId, computed(() => linkedSettled.value && !isLinked.value))
const showHistoryLink = computed(() => linkedSettled.value && !isLinked.value && historyProbe.events.value.length > 0)
watch(customerId, () => {
  historyOpen.value = false
})
const canCopyToBranches = computed(() => multiBranch.value)
async function invalidateLinked() {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: customerQueryKeys.linkedAll(tenantId.value) }),
    queryClient.invalidateQueries({ queryKey: customerQueryKeys.paginated(tenantId.value) }),
  ])
}
const linkedContext = {
  priceListName: (id: string) => globalPriceLists.value?.find((list) => list.id === id)?.name ?? null,
}

// «Deshacer» a «Distinto de …» (§5.4): the pair may be asked again.
const undoingId = ref<string | null>(null)
async function undoDecision(decision: CustomerPairDecision) {
  if (undoingId.value) return
  undoingId.value = decision.id
  try {
    await customerLinksApi.undoDecision(decision.id)
    toast.add({
      title: 'Se deshizo «Es otro cliente»',
      description: `Si ${decision.other.customerName} (${decision.other.name}) vuelve a coincidir, se te preguntará otra vez.`,
      color: 'success',
    })
  } catch (error) {
    toast.add({
      title: 'No se pudo deshacer',
      description: linkErrorCode(error) === 'DECISION_NOT_FOUND' ? 'Ya se había deshecho.' : 'Inténtalo de nuevo en un momento.',
      color: 'error',
    })
  } finally {
    undoingId.value = null
    await invalidateLinked()
  }
}

// «Copiar a sucursales…» (board 04). T4 move: COPY_AND_LINK opens it with that branch chosen.
const copyOpen = ref(false)
const copyPreselect = ref<string[]>([])
watch(copyOpen, (isOpen) => {
  if (!isOpen) copyPreselect.value = []
})

// ── ODD move-user-customer T4 (S6, doc 80 §2): move:Customer here AND another membership; the
// destination permission is checked by the eligibility. The panel mounts on the first opening only.
const canOfferMove = computed(
  () => multiBranch.value && authStore.userCan('move', 'Customer') && !!customer.value && !isArchived.value && !movedAway.value,
)
const moveOpen = ref(false)
const moveMounted = ref(false)
const moveQuotationsLine = ref<string | null>(null)
watch(customerId, () => {
  moveOpen.value = false
  moveQuotationsLine.value = null
})
function onCustomerMoved(done: CustomerMoveDone) {
  const name = customer.value?.fullName ?? 'El cliente'
  const copy = moveDoneCopy({ customerName: name, targetName: done.targetName, moved: done.quotationsMoved, kept: done.quotationsKept })
  // Only when quotations passed or stayed: the banner already says the sales stay (live 2026-12-15).
  moveQuotationsLine.value = done.confirmedByRead || done.quotationsMoved + done.quotationsKept === 0 ? null : copy.description
  toast.add({ title: copy.title, description: copy.description, color: 'success' })
  void Promise.all([refetch(), invalidateLinked()])
}
function onMoveCopy(targetTenantId: string) {
  moveOpen.value = false
  copyPreselect.value = [targetTenantId]
  copyOpen.value = true
}
const movedJump = useOpenCustomerInBranch()
const canOpenMovedTo = computed(() => {
  const link = movedTo.value
  return !!link?.customerId && !!link.tenantId && !!tenantName(link.tenantId)
})
function openMovedTo() {
  const link = movedTo.value
  if (!link?.customerId || !link.tenantId) return
  void movedJump.openInBranch({ tenantId: link.tenantId, customerId: link.customerId }, { fromCustomerId: customerId.value })
}

// «Desvincular de las demás sucursales…» (§5.5): asks first and says nothing is deleted.
const { confirm } = useConfirm()
const unlinking = ref(false)
async function unlinkCustomer() {
  const current = customer.value
  if (!current || unlinking.value) return
  const others = joinNames(linkedBranches.value.map((branch) => branch.name))
  const go = await confirm({
    title: '¿Desvincular de las demás sucursales?',
    description: `${current.fullName} deja de estar vinculado con ${others}. No se borra nada: este cliente y los de las otras sucursales siguen con sus datos, ventas y saldos.`,
    confirmLabel: 'Desvincular',
    cancelLabel: 'Cancelar',
    dialogClass: 'hf-dialog',
  })
  if (!go) return
  unlinking.value = true
  try {
    await customerLinksApi.unlink(current.id)
    toast.add({ title: 'Cliente desvinculado', description: `Ya no está vinculado con ${others}. No se borró nada.`, color: 'success' })
  } catch (error) {
    toast.add({
      title: 'No se pudo desvincular',
      description: linkErrorCode(error) === 'CUSTOMER_NOT_LINKED' ? 'Ya no estaba vinculado.' : 'Inténtalo de nuevo en un momento.',
      color: 'error',
    })
  } finally {
    unlinking.value = false
    await invalidateLinked()
  }
}

// «Traer sus datos» (§5.3) from the panel or after an answer saved in the editor.
const prefillTarget = shallowRef<{ tenantId: string; branchName: string; otherName: string } | null>(null)
const prefillOpen = ref(false)
function bringFrom(branch: { tenantId: string; name: string; customerName: string }) {
  prefillTarget.value = { tenantId: branch.tenantId, branchName: branch.name, otherName: branch.customerName }
  prefillOpen.value = true
}
async function onPrefillSaved() {
  await Promise.all([refetch(), invalidateLinked()])
}

// The answers to the duplicate check of an edit (board 01), sent after saving.
const linkDecisions = useCustomerLinkDecisions({ toast, onChanged: () => void invalidateLinked() })
function bringFromDecision(outcome: LinkDecisionOutcome) {
  linkDecisions.open.value = false
  bringFrom({ tenantId: outcome.draft.match.tenantId, name: outcome.draft.match.branchName, customerName: outcome.draft.match.customerName })
}

// «Abrir en …» and «Volver a …» (system.md «Branch-switch banner»): unsaved edits are lost on switch.
async function confirmBranchSwitch(): Promise<boolean> {
  if (!editor.isEditOpen.value) return true
  return confirmLeave({
    title: '¿Cambiar de sucursal sin guardar?',
    description: 'Tienes el editor del cliente abierto. Si cambias de sucursal, los cambios sin guardar se pierden.',
    confirmLabel: 'Cambiar sin guardar',
  })
}
const jumpFrom = computed(() => {
  const query = route.query ?? {}
  const from = typeof query.desde === 'string' ? query.desde : ''
  const fromCustomerId = typeof query.desdeCliente === 'string' ? query.desdeCliente : ''
  if (!multiBranch.value || !from || !fromCustomerId || from === tenantId.value || !tenantName(from)) return null
  return { tenantId: from, customerId: fromCustomerId, name: tenantName(from) }
})
const jumpDismissed = ref(false)
watch(customerId, () => {
  jumpDismissed.value = false
})
const jumpBack = useOpenCustomerInBranch()
function goBackToBranch() {
  const from = jumpFrom.value
  if (!from) return
  void jumpBack.openInBranch({ tenantId: from.tenantId, customerId: from.customerId }, { beforeSwitch: confirmBranchSwitch })
}

// ── ⋮ menu: Editar, WhatsApp, Eliminar… ──────────────────────────────────────
const editor = useCustomerEditor({
  onLinkedSaved: (id, linked: LinkedDecisionDraft[], values) =>
    void linkDecisions.send(id, linked, customer.value?.fullName, {
      phoneCountryCode: values.phoneCountryCode ?? '',
      phone: values.phone ?? '',
      email: values.email ?? '',
    }),
  ...(linkedRunner ? { linkedApply: linkedRunner } : {}),
})
const { isEditOpen, selectedCustomer, formErrors } = editor
const { data: globalPriceLists } = useQuery({
  queryKey: productQueryKeys.globalPriceLists(),
  queryFn: productApi.getGlobalPriceLists,
  refetchOnWindowFocus: false,
  // linked-customers T2: also to name a differing price list («Varía por sucursal», «Traer sus datos»).
  enabled: computed(() => isEditOpen.value || prefillOpen.value || (isLinked.value && activeTab.value === 'datos')),
})
// Handoff 49 §1 (D14): «Archivar» / «Restaurar» (update:Customer); the answer refreshes the page.
// T4 (§6.1): archiving or restoring a linked customer then asks whether to do it in the other branches.
const customerArchive = useCustomerArchive({
  onDone: (kind, saved) => {
    if (!linkedRunner) return
    void linkedRunner.run({
      customerId: saved.id,
      changes: [kind === 'archive' ? 'archiveCustomer' : 'restoreCustomer'],
      title: kind === 'archive' ? '¿Archivar también en otras sucursales?' : '¿Restaurar también en otras sucursales?',
      applyVerb: kind === 'archive' ? 'Archivar en' : 'Restaurar en',
    })
  },
})
const { isRestoring } = customerArchive
const isArchived = computed(() => !!customer.value?.archivedAt)
// «Archivado el 5 dic 2026», plus «por ti» when it was this user (`archivedBy` is a user id: another
// user's id is never shown).
const archivedLine = computed(() => {
  const current = customer.value
  if (!current?.archivedAt) return ''
  const byMe = !!current.archivedBy && current.archivedBy === authStore.user?.id
  return `Archivado el ${formatListingInstant(current.archivedAt)}${byMe ? ' por ti' : ''}`
})
function restoreCustomer() {
  if (customer.value) customerArchive.restore(customer.value)
}

// CLIENTES-01 / D14: while the customer owes money the dialog refuses and offers «Archivar»; without
// update:Customer, «Cobrar todo».
const customerDelete = useCustomerDelete({
  onDeleted: () => void router.push(CUSTOMERS_ROUTE),
  blockedAction: () =>
    showCollect.value ? { label: 'Cobrar deuda', run: () => (collectionOpen.value = true) } : null,
  archive: {
    canArchive: () => customerArchive.canArchive.value && !isArchived.value,
    run: (target) => customerArchive.archive(target),
  },
})
const { confirmState, isDeleting } = customerDelete

const menuActions = computed<RowAction[]>(() => movedAway.value
  // T4 (board 07): a moved customer is read only here; only contact stays.
  ? (whatsAppHref.value ? [{ key: 'whatsapp', label: 'Escribir por WhatsApp', icon: 'i-lucide-message-circle' }] : [])
  : [
  ...(canUpdate.value ? [{ key: 'edit', label: 'Editar', icon: 'i-lucide-pencil' }] : []),
  ...(whatsAppHref.value
    ? [{ key: 'whatsapp', label: 'Escribir por WhatsApp', icon: 'i-lucide-message-circle' }]
    : []),
  ...(canCopyToBranches.value
    ? [{ key: 'copy', label: 'Copiar a sucursales…', icon: 'i-lucide-copy' }]
    : []),
  // Board 05: after «Copiar» and before «Archivar».
  ...(canOfferMove.value
    ? [{ key: 'move', label: 'Mover a otra sucursal…', icon: 'i-lucide-arrow-left-right' }]
    : []),
  ...(customerArchive.canArchive.value
    ? [
        isArchived.value
          ? { key: 'restore', label: 'Restaurar', icon: 'i-lucide-archive-restore' }
          : { key: 'archive', label: 'Archivar', icon: 'i-lucide-archive' },
      ]
    : []),
  ...(isLinked.value && canUpdate.value
    ? [{ key: 'unlink', label: 'Desvincular de las demás sucursales…', icon: 'i-lucide-unlink', destructive: true }]
    : []),
  ...(canDelete.value
    ? [{ key: 'delete', label: 'Eliminar…', icon: 'i-lucide-trash-2', destructive: true }]
    : []),
])

function openEditor() {
  if (customer.value) void editor.openEdit(customer.value.id)
}

function onMenu(key: string) {
  const current = customer.value
  if (!current) return
  if (key === 'edit') openEditor()
  else if (key === 'whatsapp' && whatsAppHref.value) window.open(whatsAppHref.value, '_blank', 'noopener')
  else if (key === 'archive') customerArchive.archive(current)
  else if (key === 'restore') customerArchive.restore(current)
  else if (key === 'copy') copyOpen.value = true
  else if (key === 'move') {
    moveMounted.value = true
    moveOpen.value = true
  }
  else if (key === 'unlink') void unlinkCustomer()
  else if (key === 'delete') {
    customerDelete.requestDelete({
      id: current.id,
      fullName: current.fullName,
      openDebtCents: canReadSales.value ? debtCents.value : null,
    })
  }
}

// ── Page state ────────────────────────────────────────────────────────────────
type PageState = 'forbidden' | 'loading' | 'not-found' | 'error' | 'content'
const pageState = computed<PageState>(() => {
  if (!canRead.value) return 'forbidden'
  if (customer.value) return 'content'
  if (isNotFound.value) return 'not-found'
  if (isError.value) return 'error'
  return 'loading'
})

const goToList = () => void router.push(CUSTOMERS_ROUTE)
const showMobileBar = computed(
  () => pageState.value === 'content' && isPhone.value && (showCollect.value || newSaleInMobileBar.value),
)
</script>

<template>
  <DetailPageFrame class="hf-theme hf-ui clients-visual" scroll-testid="customer-detail-scroll">
    <template #header>
      <header class="customer-detail-header" data-testid="customer-detail-header">
        <div class="mx-auto grid w-full max-w-7xl gap-1 px-4 py-3 sm:px-6">
          <nav class="customer-detail-crumb" aria-label="Ruta" data-testid="customer-detail-crumb">
            <UIcon name="i-lucide-arrow-left" class="size-3.5 md:hidden" aria-hidden="true" />
            <RouterLink to="/pos/customers">Clientes</RouterLink>
            <template v-if="customer">
              <UIcon name="i-lucide-chevron-right" class="size-3.5" aria-hidden="true" />
              <span aria-current="page" class="min-w-0 truncate">{{ customer.fullName }}</span>
            </template>
          </nav>

          <CustomerLinkedJumpNotice
            v-if="jumpFrom && !jumpDismissed && customer"
            class="mb-2"
            :here-name="currentBranchName"
            :from-name="jumpFrom.name"
            :customer-name="customer.fullName"
            :busy="jumpBack.switching.value !== null"
            @back="goBackToBranch"
            @dismiss="jumpDismissed = true"
          />
          <div v-if="pageState === 'content' && customer" class="flex min-w-0 items-start gap-3">
            <EntityAvatar :name="customer.fullName" size="lg" class="hidden sm:inline-flex" aria-hidden="true" />
            <div class="grid min-w-0 flex-1 gap-0.5">
              <p
                v-if="metaParts.length || customer.isTrusted === true || isLinked"
                class="customer-detail-meta flex flex-wrap items-center gap-x-2 gap-y-1"
                data-testid="customer-detail-meta"
              >
                <!-- linked-customers T2: «En N sucursales» and its panel (board 03). -->
                <CustomerLinkedBranchesBadge
                  v-if="isLinked"
                  :customer-id="customer.id"
                  :customer-name="customer.fullName"
                  :linked-branch-count="linkedBranches.length"
                  :current-branch-name="currentBranchName"
                  :before-switch="confirmBranchSwitch"
                  :can-bring="canEditHere"
                  @bring="bringFrom"
                >
                  <template #footer="{ close }">
                    <CustomerLinkedPanelFooter
                      :can-update="canEditHere"
                      :can-copy="!movedAway"
                      @preference="close(); preferenceOpen = true"
                      @history="close(); historyOpen = true"
                      @copy="close(); copyOpen = true"
                      @unlink="close(); unlinkCustomer()"
                    />
                  </template>
                </CustomerLinkedBranchesBadge>
                <StatusBadge
                  v-if="customer.isTrusted === true"
                  label="De confianza"
                  tone="info"
                  aria-prefix="Cliente:"
                  data-testid="customer-detail-trusted"
                />
                <span v-if="metaParts.length">{{ metaParts.join(' · ') }}</span>
              </p>
              <h1 class="customer-detail-title" data-testid="customer-detail-name">{{ customer.fullName }}</h1>
              <p class="customer-detail-contact flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <a
                  v-if="phone"
                  :href="phone.href"
                  class="inline-flex items-center gap-1"
                  data-testid="customer-detail-phone"
                >
                  <UIcon name="i-lucide-phone" class="size-3.5" aria-hidden="true" />
                  <span class="hf-figure">{{ phone.label }}</span>
                </a>
                <span v-if="phone && customer.email" aria-hidden="true">·</span>
                <span v-if="customer.email" class="min-w-0 truncate">{{ customer.email }}</span>
              </p>
              <CustomerLinkedLines
                v-if="linkedEnabled"
                :branches="linkedBranches"
                :decisions="linkedDecisions"
                :can-undo="canEditHere"
                :undoing-id="undoingId"
                @undo="undoDecision"
              />
              <!-- T4: an unlinked customer with history (§7.1); never while /linked loads. -->
              <p v-if="showHistoryLink" class="customer-linked-history-line">
                <UIcon name="i-lucide-history" class="customer-linked-history-line__icon" aria-hidden="true" />
                <button type="button" class="customer-linked-history-line__link" data-testid="customer-history-link" @click="historyOpen = true">
                  Historial de sucursales
                </button>
              </p>
            </div>
            <div class="flex shrink-0 items-center gap-2">
              <UButton
                v-if="showCollect && !isPhone"
                data-testid="customer-detail-collect"
                icon="i-lucide-hand-coins"
                :color="canStartSale ? 'neutral' : undefined"
                :variant="canStartSale ? 'outline' : undefined"
                :class="canStartSale ? 'min-h-11' : 'hf-primary-control'"
                @click="collectionOpen = true"
              >
                <span class="hf-figure">{{ collectLabel }}</span>
              </UButton>
              <UButton
                v-if="canStartSale && !isPhone"
                data-testid="customer-detail-new-sale"
                icon="i-lucide-shopping-cart"
                class="hf-primary-control"
                :loading="isStartingSale"
                :aria-busy="isStartingSale ? 'true' : undefined"
                @click="startNewSale"
              >
                Nueva venta
              </UButton>
              <UButton
                v-else-if="canStartSale && !newSaleInMobileBar"
                data-testid="customer-detail-new-sale"
                icon="i-lucide-shopping-cart"
                color="neutral"
                variant="outline"
                class="min-h-11 min-w-11 shrink-0 justify-center"
                aria-label="Nueva venta"
                :loading="isStartingSale"
                :aria-busy="isStartingSale ? 'true' : undefined"
                @click="startNewSale"
              />
              <CustomerStatementDownload
                v-if="canReadSales"
                :key="customer.id"
                :customer-id="customer.id"
              />
              <RowActionsMenu
                v-if="menuActions.length"
                :actions="menuActions"
                aria-label="Más acciones del cliente"
                :row-label="customer.fullName"
                portal-class="clients-list-portal"
                @select="onMenu"
              />
            </div>
          </div>
          <div v-else-if="pageState === 'loading'" class="grid gap-2 py-1" aria-hidden="true">
            <USkeleton class="h-3.5 w-48 !rounded" />
            <USkeleton class="h-6 w-64 !rounded" />
          </div>
        </div>
      </header>
    </template>

    <div class="mx-auto grid w-full min-w-0 max-w-7xl gap-4 px-4 py-4 sm:px-6 sm:py-6">
      <div v-if="pageState === 'loading'" class="grid gap-4" aria-busy="true">
        <span class="sr-only" role="status">Cargando el cliente…</span>
        <CustomerKpiStrip :kpis="null" loading />
        <USkeleton class="h-11 w-full !rounded" />
        <USkeleton v-for="index in 3" :key="index" class="h-16 w-full !rounded" />
      </div>

      <EmptyState
        v-else-if="pageState === 'forbidden'"
        kind="forbidden"
        title="Tu rol no puede ver clientes"
        description="Pide acceso a quien administra tu cuenta."
      />

      <div v-else-if="pageState === 'not-found'" data-testid="customer-detail-not-found">
        <EmptyState
          title="Cliente no encontrado"
          description="Puede que se haya eliminado o que el enlace no sea correcto."
          action-label="Volver a clientes"
          action-icon="i-lucide-arrow-left"
          @action="goToList"
        />
      </div>

      <div v-else-if="pageState === 'error'" data-testid="customer-detail-error">
        <EmptyState
          kind="error"
          title="No se pudo cargar el cliente"
          description="Puede ser un problema temporal de conexión."
          action-label="Reintentar"
          @action="refetch()"
        />
      </div>

      <template v-else-if="customer">
        <CustomerMovedBanner
          v-if="movedTo"
          :moved-to="movedTo"
          :can-open="canOpenMovedTo"
          :opening="movedJump.switching.value !== null"
          :quotations-line="moveQuotationsLine"
          @open="openMovedTo"
        />
        <div
          v-else-if="isArchived"
          class="customer-archived-banner"
          role="status"
          data-testid="customer-detail-archived"
        >
          <UIcon name="i-lucide-archive" class="size-5 shrink-0" aria-hidden="true" />
          <div class="grid min-w-0 flex-1 gap-0.5">
            <p class="customer-archived-banner-title">{{ archivedLine }}</p>
            <p class="customer-archived-banner-text">
              No aparece en la lista de clientes ni al vender. Su deuda, sus ventas y sus cobros siguen aquí.
            </p>
          </div>
          <UButton
            v-if="customerArchive.canArchive.value"
            data-testid="customer-detail-restore"
            icon="i-lucide-archive-restore"
            color="neutral"
            variant="outline"
            class="min-h-11 shrink-0"
            :loading="isRestoring"
            @click="restoreCustomer"
          >
            Restaurar
          </UButton>
        </div>

        <CustomerKpiStrip
          v-if="showKpis"
          :kpis="kpis"
          :loading="salesSummary.isLoading.value"
          :failed="salesSummary.isFailed.value"
          @retry="salesSummary.refetch()"
        />

        <CustomerCreditCard
          v-if="customer.credit"
          :customer="customer"
          :can-edit="creditAccess.canEdit.value && !movedAway"
        />

        <!-- Handoff 74 §7–§8 (T6): «Saldo a favor»; renders nothing at 0 without movements. -->
        <CustomerStoreCreditCard :key="customer.id" :customer="customer" :read-only="movedAway" />

        <!-- T4 (doc 80 §4.4, board 07): the sales that stayed in the origin, read only. -->
        <CustomerLinkedBranchSales
          v-if="movedFrom?.tenantId"
          :key="`${customer.id}-${movedFrom.tenantId}`"
          :customer-id="customer.id"
          :tenant-id="movedFrom.tenantId"
          :branch-name="movedFrom.tenantName ?? 'la otra sucursal'"
          :moved-at="movedFrom.movedAt"
        />

        <div class="customer-page-tabs-scroll">
          <div class="customer-page-tabs" role="tablist" aria-label="Secciones del cliente">
            <button
              v-for="tab in availableTabs"
              :id="`customer-tab-${tab}-trigger`"
              :key="tab"
              type="button"
              role="tab"
              class="customer-tab"
              :aria-selected="activeTab === tab"
              :aria-controls="`customer-tab-${tab}-panel`"
              :tabindex="activeTab === tab ? 0 : -1"
              @click="setTab(tab)"
            >
              {{ TAB_LABELS[tab] }}
              <span
                v-if="typeof tabCounts[tab] === 'number'"
                class="hf-figure customer-tab-count"
              >{{ tabCounts[tab] }}</span>
            </button>
          </div>
        </div>

        <div
          :id="`customer-tab-${activeTab}-panel`"
          role="tabpanel"
          class="min-w-0"
          :aria-labelledby="`customer-tab-${activeTab}-trigger`"
        >
          <CustomerSummaryTab
            v-if="activeTab === 'resumen'"
            :customer="customer"
            :can-read-sales="canReadSales"
            :summary="overview.customerSummary.value"
            :counts="overview.customerCounts.value"
            :sales="overviewSales"
            :sales-loading="overview.isLoading.value"
            @go="setTab"
          />

          <div v-else-if="activeTab === 'ventas'" class="grid gap-3" data-testid="customer-tab-ventas">
            <CustomerSalesHistoryBody
              :history="salesHistory"
              :show-metrics="false"
              :store-credit-balance-cents="customer.storeCreditBalanceCents ?? 0"
              :linked-store-credit="customer.linkedStoreCredit ?? null"
              @collect="collectionOpen = true"
            />
            <CustomerSalesHistoryPager :history="salesHistory" variant="page" />
          </div>

          <CustomerPaymentsTab
            v-else-if="activeTab === 'cobros'"
            :customer-id="customer.id"
            :phone="isPhone"
          />

          <CustomerPetsSection
            v-else-if="activeTab === 'mascotas'"
            :customer-id="customer.id"
            :active-pets-count="activePetsCount ?? customer.activePetsCount ?? null"
            :read-only="movedAway"
            @update:active-count="activePetsCount = $event"
          />

          <CustomerQuotationsTab v-else-if="activeTab === 'cotizaciones'" :customer-id="customer.id" />

          <CustomerDataTab
            v-else-if="activeTab === 'datos'"
            :customer="customer"
            :can-edit="canEditHere"
            :linked-branches="linkedBranches"
            :linked-context="linkedContext"
            @edit="openEditor"
          />
        </div>
      </template>
    </div>

    <template #footer>
      <div v-if="showMobileBar" class="customer-detail-mobile-bar" data-testid="customer-detail-mobile-bar">
        <UButton
          v-if="showCollect"
          block
          icon="i-lucide-hand-coins"
          class="hf-primary-control"
          data-testid="customer-detail-collect-mobile"
          @click="collectionOpen = true"
        >
          <span class="hf-figure">{{ collectLabel }}</span>
        </UButton>
        <UButton
          v-else
          block
          icon="i-lucide-shopping-cart"
          class="hf-primary-control"
          data-testid="customer-detail-new-sale-mobile"
          :loading="isStartingSale"
          :aria-busy="isStartingSale ? 'true' : undefined"
          @click="startNewSale"
        >
          Nueva venta
        </UButton>
      </div>
    </template>

    <CustomerCollectionSlideover
      v-if="collectionOpen && customer"
      :key="customer.id"
      v-model:open="collectionOpen"
      :customer-id="customer.id"
      :customer-name="customer.fullName"
      :store-credit-balance-cents="customer.storeCreditBalanceCents ?? 0"
      :linked-store-credit="customer.linkedStoreCredit ?? null"
    />

    <CustomerUpsertSlideover
      v-model:open="isEditOpen"
      mode="edit"
      :global-price-lists="globalPriceLists ?? []"
      :loading="editor.isPending.value"
      :errors="formErrors"
      :customer="selectedCustomer"
      :show-pets="true"
      :linked-checks="multiBranch && canUpdate"
      :linked-answers="multiBranch && canUpdate"
      @edit="editor.submitEdit"
      @create-address="editor.createAddress"
      @update-address="editor.updateAddress"
      @remove-address="editor.removeAddress"
      @close="editor.onClosed()"
    />

    <template v-if="multiBranch && customer">
      <CustomerCopyToBranchesDialog
        v-if="copyOpen"
        v-model:open="copyOpen"
        :customers="[{ id: customer.id, fullName: customer.fullName }]"
        :current-branch-name="currentBranchName"
        :preselect="copyPreselect"
        @copied="invalidateLinked"
      />
      <CustomerMovePanel
        v-if="moveMounted"
        v-model:open="moveOpen"
        :customer-id="customer.id"
        :customer-name="customer.fullName"
        :meta="[phone?.label, `cliente de ${currentBranchName}${customerSince ? ` desde ${customerSince}` : ''}`].filter(Boolean).join(' · ')"
        :linked-branches="linkedBranches"
        portal-class="clients-list-portal"
        @moved="onCustomerMoved"
        @copy="onMoveCopy"
      />
      <CustomerLinkedPrefillDialog
        v-if="prefillTarget && prefillOpen"
        v-model:open="prefillOpen"
        :customer-id="customer.id"
        :tenant-id="prefillTarget.tenantId"
        :branch-name="prefillTarget.branchName"
        :other-name="prefillTarget.otherName"
        :context="linkedContext"
        @saved="onPrefillSaved"
      />
      <CustomerLinkDecisionsDialog
        v-model:open="linkDecisions.open.value"
        :customer-name="linkDecisions.customerName.value"
        :branch-name="currentBranchName"
        :outcomes="linkDecisions.outcomes.value"
        :summary="linkDecisions.summary.value"
        @retry="linkDecisions.retry"
        @recheck="linkDecisions.recheck"
        @answer="linkDecisions.answer"
        @bring="bringFromDecision"
      />
      <CustomerLinkedApplyDialog :flow="linkedApply" />
      <CustomerLinkedPreferenceDialog v-if="preferenceOpen" v-model:open="preferenceOpen" />
      <CustomerLinkHistory v-if="historyOpen" v-model:open="historyOpen" :customer-id="customer.id" :customer-name="customer.fullName" />
    </template>

    <ConfirmModal
      :open="confirmState.open"
      :title="confirmState.title"
      :description="confirmState.description"
      :confirm-label="confirmState.confirmLabel"
      :cancel-label="confirmState.cancelLabel"
      :confirm-color="confirmState.confirmColor"
      :loading="isDeleting"
      :ui="{ content: 'hf-theme hf-ui hf-form-overlay clients-form-portal' }"
      @update:open="customerDelete.setConfirmOpen"
      @confirm="customerDelete.confirm"
    />
  </DetailPageFrame>
</template>
