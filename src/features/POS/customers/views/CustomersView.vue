<script setup lang="ts">
import { computed, ref, shallowRef, useId, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { breakpointsTailwind, useBreakpoints } from '@vueuse/core'
import { AppDataTable, DataTableViews, SortableHeader } from '@/core/shared/components/DataTable'
import SelectColumn from '@/core/shared/components/DataTable/SelectColumn.vue'
import {
  DataTableFilters,
  useDataTableFilters,
  useFiltersUrlAdapter,
  type FilterOption,
} from '@/core/shared/data-table-filters'
import { customerQueryKeys, productQueryKeys } from '@/core/shared/constants/query-keys'
import type { BulkAction, TableColumnTotal, TableMobileField } from '@/core/shared/types/table.types'
import '../styles/clients-visual.css'
import ConfirmModal from '@/core/shared/components/ConfirmModal.vue'
import EntityAvatar from '@/core/shared/components/EntityAvatar.vue'
import RowActionsMenu, { type RowAction } from '@/core/shared/components/RowActionsMenu.vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { productApi } from '@/features/POS/products/api/product.api'
import { formatCentsMXN } from '@/features/POS/sales/utils/currency.utils'
import { customerApi } from '../api/customer.api'
import CustomerBulkDownloadDialog from '../components/CustomerBulkDownloadDialog.vue'
import { canBulkStatements, canExportCustomers } from '../authorization/customer-bulk-access'
import { buildBulkSelectionFilter, bulkCapReason, type CustomerBulkKind } from '../bulk/customerBulkSelection'
import { useCustomerBulkSelection } from '../bulk/useCustomerBulkSelection'
import { useCustomerBulkDownload } from '../bulk/useCustomerBulkDownload'
import type { CustomerStatementRange } from '../statement/customerStatementPeriod'
import CustomerPetsSlideover from '../components/CustomerPetsSlideover.vue'
import CustomerUpsertSlideover from '../components/CustomerUpsertSlideover.vue'
import CustomerCopyToBranchesDialog from '../components/linked/CustomerCopyToBranchesDialog.vue'
import CustomerLinkDecisionsDialog from '../components/linked/CustomerLinkDecisionsDialog.vue'
import CustomerLinkedBranchesBadge from '../components/linked/CustomerLinkedBranchesBadge.vue'
import CustomerLinkedPrefillDialog from '../components/linked/CustomerLinkedPrefillDialog.vue'
import CustomerLinkedApplyDialog from '../components/linked/CustomerLinkedApplyDialog.vue'
import { customerLinksApi } from '../api/customer-links.api'
import { useCustomerLinkDecisions, type LinkDecisionContact, type LinkDecisionOutcome } from '../composables/useCustomerLinkDecisions'
import { provideCustomerLinkedApply, useCustomerLinkedApply } from '../composables/useCustomerLinkedApply'
import { worksInSeveralBranches } from '../utils/linkedCustomers'
import type { LinkedDecisionDraft } from '../interfaces/customer-links.types'
import { createCustomersFiltersSchema } from '../config/customersFiltersSchema'
import { formatListingDay, formatListingInstant } from '../config/customersListingFormat'
import { formatPetMatchHint, useCustomerColumns } from '../composables/useCustomerColumns'
import { creditListingText } from '../utils/customerCredit'
import { mapCustomersSort, useCustomersListing } from '../composables/useCustomersListing'
import { useCustomersViews } from '../composables/useCustomersViews'
import { useCustomerEditor } from '../composables/useCustomerEditor'
import { useCustomerArchive } from '../composables/useCustomerArchive'
import { useCustomerDelete } from '../composables/useCustomerDelete'
import { FISCAL_REGIMES } from '../composables/useCustomerForm'
import { mapCustomerDomainError } from '../utils/customerFormError'
import { formatCustomerPhone } from '../utils/customerPhone.utils'
import type {
  CreateCustomerPayload,
  Customer,
  UpdateCustomerPayload,
} from '../interfaces/customer.types'
import type {
  CustomerListingOption,
  CustomerListingOptionField,
  CustomerListingPetSpecies,
  CustomerListingRow,
} from '../interfaces/customer-listing.types'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'

declare const useToast: () => {
  add: (options: {
    title: string
    description?: string
    color?: 'success' | 'error' | 'warning' | 'primary' | 'neutral'
  }) => void
}

const queryClient = useQueryClient()
const toast = useToast()
const router = useRouter()
const authStore = useAuthStore()
const tenantId = computed(() => authStore.currentTenantId)

// ── Permission helpers ────────────────────────────────────────────────────────
const canCreate = computed(() => authStore.userCan('create', 'Customer'))
const canUpdate = computed(() => authStore.userCan('update', 'Customer'))
const canDelete = computed(() => authStore.userCan('delete', 'Customer'))
const canReadCustomer = computed(() => authStore.userCan('read', 'Customer'))
const canReadSales = computed(() => authStore.userCan('read', 'Sale'))
// customers-module T6: without read:Sale the rows have no `metrics`, so the money columns, filters,
// sorts and views are not built at all (handoff 32 §2.6). Read once: the table is built from it.
const moneyAccess = canReadSales.value

// customers-bulk-actions (risk item 2): «Exportar CSV» only with read:Customer + the explicit
// export:Customer code; «Estados de cuenta PDF» with read:Sale + read:Customer. Reactive, so a
// permission refresh hides an action at once; without any action there is no selection at all.
const canBulkStatementsAccess = computed(() => canBulkStatements((action, subject) => authStore.userCan(action, subject)))
const canExportCsv = computed(() =>
  canExportCustomers({
    codes: authStore.permissionCodes,
    isSuperAdmin: authStore.isSuperAdmin,
    userCan: (action, subject) => authStore.userCan(action, subject),
  }),
)
const bulkEnabled = computed(() => canBulkStatementsAccess.value || canExportCsv.value || canCopyToBranches.value)

const isMobile = useBreakpoints(breakpointsTailwind).smaller('md')

// ── linked-customers T2 (handoff 76): only a user with more than one membership sees or asks anything
// across branches (S1); a single-branch user keeps this screen exactly as before. ──
const multiBranch = computed(() => worksInSeveralBranches(authStore.memberships))
const currentBranchName = computed(
  () => authStore.memberships?.find((tenant: { id: string }) => tenant.id === tenantId.value)?.name ?? 'esta sucursal',
)
const linkedChecks = computed(() => multiBranch.value && (canCreate.value || canUpdate.value))
// linked-customers T4 (L8 M1; handoff 76 §5.2, §8): answering «¿es el mismo?» needs update:Customer.
const linkedAnswers = computed(() => multiBranch.value && canUpdate.value)
// T4 (L8 L6): the phone «En N sucursales» zone only when this page has a linked row, so rows without
// metrics keep main's markup (no empty figure cell).
const showMobileLinked = computed(() => multiBranch.value && data.value.some((row) => (row.linkedBranchCount ?? 0) > 0))
const canCopyToBranches = computed(() => multiBranch.value && canReadCustomer.value)

// ── Filter sources: price lists and the values of GET /customers/listing/options ─────────
// Reuse globalPriceLists from products endpoint (same endpoint)
const priceListsQuery = useQuery({
  queryKey: productQueryKeys.globalPriceLists(),
  queryFn: productApi.getGlobalPriceLists,
  refetchOnWindowFocus: false,
})
const globalPriceLists = computed(() => priceListsQuery.data.value ?? [])

const OPTION_FIELDS: CustomerListingOptionField[] = ['neighborhood', 'municipality', 'city', 'zipCode', 'fiscalRegime']
type ListingOptions = Partial<Record<CustomerListingOptionField, CustomerListingOption[]>>

// One request per field; a field that fails only leaves its own list empty.
const optionsQuery = useQuery({
  queryKey: computed(() => [...customerQueryKeys.paginated(tenantId.value ?? ''), 'listing-options']),
  queryFn: async (): Promise<ListingOptions> => {
    const settled = await Promise.allSettled(OPTION_FIELDS.map((field) => customerApi.listCustomerListingOptions(field)))
    return Object.fromEntries(
      OPTION_FIELDS.map((field, index) => {
        const result = settled[index]!
        return [field, result.status === 'fulfilled' ? result.value : []]
      }),
    )
  },
  staleTime: 5 * 60_000,
  refetchOnWindowFocus: false,
})

const fiscalRegimeLabel = (code: string) => FISCAL_REGIMES.find((regime) => regime.value === code)?.label ?? code
const toOptions = (field: CustomerListingOptionField): FilterOption[] =>
  (optionsQuery.data.value?.[field] ?? []).map(({ value }) => ({
    value,
    label: field === 'fiscalRegime' ? fiscalRegimeLabel(value) : value,
  }))

const filtersSchema = computed(() =>
  createCustomersFiltersSchema({
    canReadSales: moneyAccess,
    priceListOptions: globalPriceLists.value.map((list) => ({ value: list.id, label: list.name })),
    priceListLoading: Boolean(priceListsQuery.isLoading?.value),
    locationOptions: {
      neighborhood: toOptions('neighborhood'),
      municipality: toOptions('municipality'),
      city: toOptions('city'),
      zipCode: toOptions('zipCode'),
      fiscalRegime: toOptions('fiscalRegime'),
    },
    locationLoading: Boolean(optionsQuery.isLoading?.value),
  }),
)

// URL-synced filters, as in Ventas.
const filtersAdapter = useFiltersUrlAdapter(filtersSchema)
const filtersCtl = useDataTableFilters(filtersSchema, filtersAdapter)
const filtersState = computed({
  get: () => filtersCtl.state.value,
  set: (next) => {
    filtersCtl.state.value = next
  },
})
// The filters as GET /customers/listing params; writing them (a saved view) sets the sheet.
const filterParams = computed<Record<string, string>>({
  get: () => filtersCtl.backendParams.value,
  set: (next) => {
    filtersCtl.state.value = filtersSchema.value.deserialize(next)
  },
})

const listing = useCustomersListing({ filters: () => filtersCtl.backendParams.value, canReadSales: moneyAccess })
const {
  pagination,
  sorting,
  globalFilter,
  columnPinning,
  columnVisibility,
  columnOrder,
  columnSizing,
  density,
  resetLayout,
  data,
  totalCount,
  pageCount,
  isLoading,
  isFetching,
  isError,
  refresh,
  pageSizeOptions,
  showingFrom,
  showingTo,
  filterTotals,
  filterErrors,
  listingErrorMessage,
  appliedSearch,
} = listing

// Totals row: the count of the filter on Cliente and its debt on Deuda, both from the server
// (`filterSummary`). The debt is never summed from the page rows.
const CUSTOMER_TOTALS: Record<string, TableColumnTotal<CustomerListingRow>> = {
  name: { kind: 'count', label: (n) => `${n} ${n === 1 ? 'cliente' : 'clientes'}` },
  openDebt: { kind: 'custom', compute: () => '', format: formatCentsMXN },
}
// Phones (mobile-tables S4, A · Lista densa): initials · full name · phone and pets · the debt at
// the right, or the last purchase when nothing is owed. Desktop ignores `meta.mobile`.
const CUSTOMER_MOBILE: Record<string, TableMobileField<CustomerListingRow>[]> = {
  name: [
    { role: 'lead', value: (row) => row.fullName },
    { role: 'primary', value: (row) => row.fullName },
    { role: 'secondary', value: (row) => phoneOf(row) },
    // Handoff 49 §1.3: only listed with «Archivados».
    { role: 'status', value: (row) => (row.archivedAt ? 'Archivado' : null), tone: () => 'neutral' },
  ],
  openDebt: [
    { role: 'figure', value: (row) => customerMobileFigure(row), tone: (row) => (debtOf(row) > 0 ? 'warning' : undefined) },
    {
      role: 'figureNote',
      value: (row) => customerMobileNote(row),
      tone: (row) => ((row.metrics?.overdueCount ?? 0) > 0 && debtOf(row) > 0 ? 'danger' : 'muted'),
    },
  ],
}
const debtOf = (row: CustomerListingRow) => row.metrics?.openDebtCents ?? 0
function customerMobileFigure(row: CustomerListingRow): string | null {
  if (debtOf(row) > 0) return formatCentsMXN(debtOf(row))
  const last = row.metrics?.lastPurchaseAt
  return last ? formatListingInstant(last) : null
}
function customerMobileNote(row: CustomerListingRow): string | null {
  if (!row.metrics) return null
  if (debtOf(row) > 0) return row.metrics.overdueCount > 0 ? 'Vencida' : 'Deuda'
  return row.metrics.lastPurchaseAt ? 'Última compra' : 'Sin compras'
}
// Handoff 72 §4: the row credit block comes with read:Sale or read:CustomerCredit.
const creditAccess = moneyAccess || authStore.userCan('read', 'CustomerCredit')
const columns = useCustomerColumns({ canReadSales: moneyAccess, canReadCredit: creditAccess }).columns.map((column) => {
  const total = CUSTOMER_TOTALS[column.id ?? '']
  const mobile = CUSTOMER_MOBILE[column.id ?? '']
  return total || mobile
    ? { ...column, meta: { ...column.meta, ...(total ? { total } : {}), ...(mobile ? { mobile } : {}) } }
    : column
})

// The locked selection column first, only when a bulk action exists.
const SELECT_COLUMN = { id: 'select', header: 'Selección', enableSorting: false, enableHiding: false }
const tableColumns = computed(() => (bulkEnabled.value ? [SELECT_COLUMN, ...columns] : columns))

// Error title of the customers table: a Spanish sentence for a listing 400, never the server message.
const customersErrorMessage = computed(() => listingErrorMessage.value ?? 'No se pudieron cargar los clientes')

// ── Saved views: Todos · Con deuda vencida · Inactivos +90 días · Mejores clientes · Nuevos este mes ──
const urlFilters = { ...filtersCtl.backendParams.value }
const customersViews = useCustomersViews({
  columnIds: columns.map((column) => column.id ?? ''),
  layout: { order: columnOrder, pinning: columnPinning, sizing: columnSizing, visibility: columnVisibility, density },
  sorting,
  filters: filterParams,
  canReadSales: moneyAccess,
  normalizeFilters: (params) => filtersSchema.value.serialize(filtersSchema.value.deserialize(params)),
})
// A link with filters wins over the view the list reopens on (the view then shows unsaved changes).
if (Object.keys(urlFilters).length > 0) filterParams.value = urlFilters
const VIEWS_PANEL_ID = 'customers-views-panel'
const VIEWS_TAB_PREFIX = 'customers-views'

// ── Sort select: the backend orderings (money ones only with read:Sale) ──────────
const SORT_OPTIONS = [
  ...(moneyAccess
    ? [
        { label: 'Vencido desde · más antiguo', value: 'oldestOverdue:asc' },
        { label: 'Deuda · mayor a menor', value: 'openDebt:desc' },
        { label: 'Última compra · más reciente', value: 'lastPurchaseAt:desc' },
        { label: 'Total comprado · mayor a menor', value: 'totalSold:desc' },
      ]
    : []),
  { label: 'Nombre · A–Z', value: 'name:asc' },
  { label: 'Alta · más reciente', value: 'createdAt:desc' },
]
// Without a sort the request orders by name, so the select says so instead of going blank.
const DEFAULT_SORT_VALUE = 'name:asc'
const CUSTOM_SORT_PLACEHOLDER = 'Orden personalizado'
const sortSelectId = useId()
const sortValue = computed({
  get: () => {
    const first = sorting.value[0]
    if (!first) return DEFAULT_SORT_VALUE
    const value = `${first.id}:${first.desc ? 'desc' : 'asc'}`
    return SORT_OPTIONS.some((option) => option.value === value) ? value : undefined
  },
  set: (value: string | undefined) => {
    if (!value) return
    const [id, order] = value.split(':')
    sorting.value = [{ id: id ?? 'name', desc: order === 'desc' }]
  },
})

watch(
  () => filtersCtl.serializedState.value,
  () => {
    pagination.value = { ...pagination.value, pageIndex: 0 }
  },
)

// ── customers-bulk-actions S3: selection + bulk bar (statements ZIP, CSV export) ─────────────
// `selection.filter` is the listing request of the table without page/limit/sortBy/sortOrder — with
// the debounced search the listing sent (`appliedSearch`), so N and the request agree; any change
// of it (search, filters sheet, a saved view) clears the selection.
const bulkSelectionFilter = computed(() =>
  buildBulkSelectionFilter(appliedSearch.value, filtersCtl.backendParams.value, { canReadSales: moneyAccess }),
)
const bulkSelection = useCustomerBulkSelection({
  rows: () => data.value,
  totalCount: () => totalCount.value,
  filter: () => bulkSelectionFilter.value,
  onLimit: (limit) =>
    toast.add({
      title: 'Límite de la selección',
      description:
        limit === 'ids'
          ? 'Puedes marcar hasta 1,000 clientes. Usa «Seleccionar los clientes del filtro» para más.'
          : 'Puedes quitar hasta 1,000 clientes de la selección del filtro.',
      color: 'warning',
    }),
})
const { pageSelection } = bulkSelection
watch(
  () => customersViews.activeId.value,
  () => bulkSelection.clear(),
)

const bulkDialogOpen = ref(false)
const bulkDialogKind = ref<CustomerBulkKind>('statements')
const bulkDownload = useCustomerBulkDownload({
  selection: () => bulkSelection.toSelection(),
  sort: () => mapCustomersSort(sorting.value, { canReadSales: moneyAccess }),
  removeIds: (ids) => bulkSelection.removeIds(ids),
  refetch: () => refresh(),
  onSaved: (fileName) => {
    bulkDialogOpen.value = false
    toast.add({ title: 'Descarga lista', description: fileName, color: 'success' })
  },
})

const statementsCap = computed(() => bulkCapReason('statements', bulkSelection.count.value))
const csvCap = computed(() => bulkCapReason('csv', bulkSelection.count.value))
// A 429 wait outlives the dialog: both actions stay disabled with the countdown as the reason.
const bulkWaitReason = computed(() => bulkDownload.waitReason.value)
const bulkBlocked = computed(() => bulkDownload.isRunning.value || bulkWaitReason.value !== null)
const copyFilterReason = computed(() =>
  canCopyToBranches.value && bulkSelection.mode.value === 'filter' ? 'Para copiar a sucursales, marca los clientes uno por uno' : null,
)
const bulkCapReasons = computed(() => [
  ...(bulkWaitReason.value ? [bulkWaitReason.value] : []),
  ...(copyFilterReason.value ? [copyFilterReason.value] : []),
  ...(canBulkStatementsAccess.value && statementsCap.value ? [statementsCap.value] : []),
  ...(canExportCsv.value && csvCap.value ? [csvCap.value] : []),
])

function openBulkStatements() {
  if (!canBulkStatementsAccess.value || statementsCap.value || bulkBlocked.value) return
  bulkDownload.reset()
  bulkDialogKind.value = 'statements'
  bulkDialogOpen.value = true
}

function startBulkCsv() {
  if (!canExportCsv.value || csvCap.value || bulkBlocked.value) return
  bulkDialogKind.value = 'csv'
  bulkDialogOpen.value = true
  void bulkDownload.start({ kind: 'csv' })
}

function submitBulkStatements(range: CustomerStatementRange) {
  void bulkDownload.start({ kind: 'statements', range })
}

// Cancelling the CSV leaves nothing to show (it has no picker), so the dialog closes; the
// statements dialog goes back to its period picker.
function cancelBulkDownload() {
  bulkDownload.cancel()
  if (bulkDialogKind.value === 'csv') bulkDialogOpen.value = false
}

function setBulkDialogOpen(open: boolean) {
  bulkDialogOpen.value = open
  if (!open) {
    bulkDownload.cancel()
    bulkDownload.reset()
  }
}

const bulkActions = computed<BulkAction<CustomerListingRow>[]>(() => [
  ...(canBulkStatementsAccess.value
    ? [
        {
          id: 'statements',
          label: 'Estados de cuenta PDF',
          icon: 'i-lucide-file-text',
          disabled: bulkBlocked.value || statementsCap.value !== null,
          onClick: openBulkStatements,
        },
      ]
    : []),
  ...(canExportCsv.value
    ? [
        {
          id: 'csv',
          label: 'Exportar CSV',
          icon: 'i-lucide-download',
          disabled: bulkBlocked.value || csvCap.value !== null,
          onClick: startBulkCsv,
        },
      ]
    : []),
  // linked-customers T2 (board 04): the same dialog for the marked customers (ids only, ≤1,000).
  ...(canCopyToBranches.value
    ? [
        {
          id: 'copy',
          label: 'Copiar a sucursales…',
          icon: 'i-lucide-copy',
          disabled: bulkSelection.mode.value === 'filter',
          onClick: openBulkCopy,
        },
      ]
    : []),
])
const formatBulkCount = (value: number) => value.toLocaleString('en-US')

/** The saved phone and email, for «Revisar de nuevo» after an expired match token (L8 L5). */
function contactOf(values: { phoneCountryCode?: string | null; phone?: string | null; email?: string | null }): LinkDecisionContact {
  return { phoneCountryCode: values.phoneCountryCode ?? '', phone: values.phone ?? '', email: values.email ?? '' }
}

// linked-customers T4 (board 05, handoff 76 §6): «¿Aplicar también en…?» for a multi-branch user. A
// row of this page knows whether it is linked; another customer asks /linked once.
const linkedApply = useCustomerLinkedApply({
  isLinked: (customerId) => {
    const listed = data.value.find((row) => row.id === customerId)
    if (listed && typeof listed.linkedBranchCount === 'number') return listed.linkedBranchCount > 0
    return queryClient
      .fetchQuery({
        queryKey: customerQueryKeys.linked(tenantId.value ?? '', customerId),
        queryFn: () => customerLinksApi.getLinked(customerId),
        staleTime: 30_000,
      })
      .then((linked) => linked.branches.length > 0)
      .catch(() => null)
  },
  currentBranchName: () => currentBranchName.value,
  context: () => linkedContext,
  onApplied: () => void invalidateLinked(),
})
const linkedRunner = multiBranch.value ? linkedApply : undefined
if (linkedRunner) provideCustomerLinkedApply(linkedRunner)

// customers-module T4: the edit session and the delete flow are shared with the customer page.
const linkDecisions = useCustomerLinkDecisions({
  toast,
  onChanged: () => void invalidateLinked(),
})
const editor = useCustomerEditor({
  onLinkedSaved: (customerId, linked, values) =>
    void linkDecisions.send(customerId, linked, data.value.find((row) => row.id === customerId)?.fullName, contactOf(values)),
  ...(linkedRunner ? { linkedApply: linkedRunner } : {}),
})
const { isEditOpen, selectedCustomer, selectedCustomerId, formErrors } = editor
// Handoff 49 §1 (D14): «Archivar» / «Restaurar» (update:Customer), in the row menu and in the refusal.
// T4 (§6.1): on a linked customer it then asks whether to archive / restore it in the other branches.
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
// CLIENTES-01: a customer with debt cannot be deleted; the refusal offers «Archivar», or without
// update:Customer opens their page («Cobrar todo»).
const customerDelete = useCustomerDelete({
  blockedAction: () => ({
    label: 'Ver cliente',
    run: (id) => void router.push({ name: 'pos-customer-detail', params: { id } }),
  }),
  archive: {
    canArchive: () => customerArchive.canArchive.value,
    run: (customer) => customerArchive.archive(customer),
  },
})
const { confirmState } = customerDelete
const isDeleting = customerDelete.isDeleting

const isCreateOpen = ref(false)

function customerMatchesFilter(customer: Customer, filter: string): boolean {
  const normalizedFilter = filter.toLowerCase().trim()
  if (!normalizedFilter) return true

  return [
    customer.fullName,
    customer.email ?? '',
    customer.phone ?? '',
    customer.globalPriceListName ?? '',
  ]
    .join(' ')
    .toLowerCase()
    .includes(normalizedFilter)
}

function resetVisibilityContextAfterCreate(created: Customer) {
  if (pagination.value.pageIndex !== 0) {
    pagination.value = { ...pagination.value, pageIndex: 0 }
  }

  const activeFilter = globalFilter.value.trim()
  if (activeFilter && !customerMatchesFilter(created, activeFilter)) {
    globalFilter.value = ''
  }
}

const createMutation = useMutation({
  mutationFn: ({ values }: { values: CreateCustomerPayload; session: number; linked?: LinkedDecisionDraft[] }) =>
    customerApi.create(values),
  onSuccess: async (created: Customer, variables) => {
    const { session, linked } = variables
    // linked-customers T2: the answers need the new customer's id (handoff 76 §5.2).
    if (linked?.length) void linkDecisions.send(created.id, linked, created.fullName, contactOf(variables.values))
    if (editor.isSession(session) && isCreateOpen.value) {
      isCreateOpen.value = false
      editor.clearFormContext()
    }
    resetVisibilityContextAfterCreate(created)
    toast.add({
      title: 'Cliente creado',
      description: 'El cliente se creó correctamente.',
      color: 'success',
    })

    // The listing lives under the customers list key, so this prefix refreshes it too.
    await queryClient.invalidateQueries({ queryKey: customerQueryKeys.paginated(tenantId.value) })
    await queryClient.refetchQueries({
      queryKey: customerQueryKeys.paginated(tenantId.value),
      type: 'active',
    })
  },
  onError: (error, { session }) => {
    if (!editor.isSession(session) || !isCreateOpen.value) return
    const { message, fields } = mapCustomerDomainError(error)
    formErrors.value = fields
    toast.add({ title: 'Error al crear cliente', description: message, color: 'error' })
  },
})

const isSubmitting = computed(
  () => createMutation.isPending.value || isDeleting.value || editor.isPending.value,
)

function handleAdd() {
  if (!canCreate.value) return
  editor.beginSession()
  isCreateOpen.value = true
}

function handleSlideoverClose() {
  editor.onClosed(isCreateOpen.value)
}

async function handleOpenEdit(customer: CustomerListingRow) {
  if (!canUpdate.value) return
  isCreateOpen.value = false
  await editor.openEdit(customer.id)
}

function handleDelete(customer: CustomerListingRow) {
  customerDelete.requestDelete({
    id: customer.id,
    fullName: customer.fullName,
    openDebtCents: customer.metrics?.openDebtCents ?? null,
  })
}

function handleConfirm() {
  customerDelete.confirm()
}

function handleEditSubmit(values: UpdateCustomerPayload, linked?: LinkedDecisionDraft[]) {
  if (!selectedCustomerId.value || !isEditOpen.value) return
  editor.submitEdit(values, linked)
}
const handleCreateAddress = editor.createAddress
const handleUpdateAddress = editor.updateAddress
const handleRemoveAddress = editor.removeAddress

function handleCreateSubmit(values: CreateCustomerPayload, linked?: LinkedDecisionDraft[]) {
  if (!isCreateOpen.value) return
  createMutation.mutate({ values, session: editor.currentSession(), ...(linked?.length ? { linked } : {}) })
}

// ── linked-customers T2: «Copiar a sucursales…» (board 04) and «Traer sus datos» (board 01) ──
const copyOpen = ref(false)
const copyCustomers = shallowRef<Array<{ id: string; fullName: string }>>([])
function openCopy(customers: Array<{ id: string; fullName: string }>) {
  if (!canCopyToBranches.value || customers.length === 0) return
  copyCustomers.value = customers
  copyOpen.value = true
}
function openBulkCopy() {
  const selection = bulkSelection.toSelection()
  if (!selection || selection.mode !== 'ids') return
  const names = new Map(data.value.map((row) => [row.id, row.fullName]))
  openCopy(selection.customerIds.map((id) => ({ id, fullName: names.get(id) ?? 'Cliente' })))
}
async function invalidateLinked() {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: customerQueryKeys.paginated(tenantId.value ?? '') }),
    queryClient.invalidateQueries({ queryKey: customerQueryKeys.linkedAll(tenantId.value ?? '') }),
  ])
}
const prefillTarget = shallowRef<{ customerId: string; tenantId: string; branchName: string; otherName: string } | null>(null)
const prefillOpen = ref(false)
function bringFromDecision(outcome: LinkDecisionOutcome) {
  const customerId = linkDecisions.customerId.value
  if (!customerId) return
  linkDecisions.open.value = false
  prefillTarget.value = {
    customerId,
    tenantId: outcome.draft.match.tenantId,
    branchName: outcome.draft.match.branchName,
    otherName: outcome.draft.match.customerName,
  }
  prefillOpen.value = true
}
const linkedContext = {
  priceListName: (id: string) => globalPriceLists.value.find((list) => list.id === id)?.name ?? null,
}

// ── customers-module T4: the customer page (row click, name, «Ver historial de ventas») ──
function openCustomer(customer: CustomerListingRow, tab?: 'ventas') {
  void router.push({
    name: 'pos-customer-detail',
    params: { id: customer.id },
    ...(tab ? { query: { tab } } : {}),
  })
}

// ── Pets entry (handoff 27): listing needs read:Customer ────────────────────────
const petsCustomer = shallowRef<Customer | null>(null)
const isPetsOpen = shallowRef(false)

// The pets slideover only reads the id and the name of the customer.
function toCustomer(row: CustomerListingRow): Customer {
  return {
    id: row.id,
    firstName: row.firstName,
    lastName: row.lastName,
    fullName: row.fullName,
    phoneCountryCode: row.phoneCountryCode,
    phone: row.phone,
    email: row.email,
    globalPriceListId: row.globalPriceListId,
    globalPriceListName: row.globalPriceListName,
    comments: null,
    matchedPetName: row.matchedPetName,
    createdAt: row.createdAt,
    updatedAt: row.createdAt,
  }
}

function handleOpenPets(customer: CustomerListingRow) {
  if (!canReadCustomer.value) return
  petsCustomer.value = toCustomer(customer)
  isPetsOpen.value = true
}

// ── Row actions (⋮ menu in the table, same menu on the mobile card) ──────────
// ODD move-user-customer T4: a row moved to another branch is read only here (the server answers 409
// CUSTOMER_MOVED to edit, copy, restore and delete); without movedTo the menu is as before.
const MOVED_HIDDEN = new Set(['edit', 'copy', 'restore', 'archive', 'delete'])
function actionsFor(customer: Pick<CustomerListingRow, 'archivedAt' | 'movedToBranch'>): RowAction[] {
  const actions = baseActionsFor(customer)
  return customer.movedToBranch ? actions.filter((action) => !MOVED_HIDDEN.has(action.key)) : actions
}

function baseActionsFor(customer: Pick<CustomerListingRow, 'archivedAt'>): RowAction[] {
  const archived = !!customer.archivedAt
  return [
    ...(canUpdate.value ? [{ key: 'edit', label: 'Editar', icon: 'i-lucide-pencil' }] : []),
    ...(canReadCustomer.value
      ? [{ key: 'pets', label: 'Mascotas', icon: 'i-lucide-paw-print' }]
      : []),
    ...(canReadSales.value
      ? [{ key: 'history', label: 'Ver historial de ventas', icon: 'i-lucide-receipt-text' }]
      : []),
    ...(canCopyToBranches.value
      ? [{ key: 'copy', label: 'Copiar a sucursales…', icon: 'i-lucide-copy' }]
      : []),
    ...(customerArchive.canArchive.value
      ? [
          archived
            ? { key: 'restore', label: 'Restaurar', icon: 'i-lucide-archive-restore' }
            : { key: 'archive', label: 'Archivar', icon: 'i-lucide-archive' },
        ]
      : []),
    ...(canDelete.value
      ? [{ key: 'delete', label: 'Eliminar…', icon: 'i-lucide-trash-2', destructive: true }]
      : []),
  ]
}

function handleRowAction(key: string, customer: CustomerListingRow) {
  if (key === 'edit') void handleOpenEdit(customer)
  else if (key === 'pets') handleOpenPets(customer)
  else if (key === 'history') openCustomer(customer, 'ventas')
  else if (key === 'copy') openCopy([{ id: customer.id, fullName: customer.fullName }])
  else if (key === 'archive') customerArchive.archive(customer)
  else if (key === 'restore') customerArchive.restore(customer)
  else if (key === 'delete') handleDelete(customer)
}

// S3 (owner): the whole row (or card) opens the customer page, like Ventas and Productos; the
// name button stays the single tab stop. «Editar» lives in the ⋮ menu and on the page.
function openRow(customer: CustomerListingRow) {
  openCustomer(customer)
}
const rowOpen = openRow

// ── Cells ─────────────────────────────────────────────────────────────────────
const phoneOf = (row: CustomerListingRow) =>
  row.phone ? formatCustomerPhone(row.phoneCountryCode, row.phone) : null
const SPECIES_ICONS: Record<CustomerListingPetSpecies, { icon: string; label: string }> = {
  DOG: { icon: 'i-lucide-dog', label: 'Perro' },
  CAT: { icon: 'i-lucide-cat', label: 'Gato' },
  OTHER: { icon: 'i-lucide-paw-print', label: 'Otra especie' },
}
const speciesIcon = (species: CustomerListingPetSpecies) => SPECIES_ICONS[species] ?? SPECIES_ICONS.OTHER
const locationOf = (row: CustomerListingRow) => {
  const address = row.primaryAddress
  if (!address) return '—'
  return [address.neighborhood, address.city ?? address.municipality].filter(Boolean).join(', ') || '—'
}

// ── List states ───────────────────────────────────────────────────────────────
const searchTerm = computed(() => globalFilter.value.trim())
const hasActiveFilters = computed(() => searchTerm.value !== '' || filtersCtl.activeCount.value > 0)
const noMatchTitle = computed(() =>
  searchTerm.value ? `Ningún resultado para «${searchTerm.value}»` : 'Ningún cliente con estos filtros',
)
const emptyState = computed(() => ({
  title: 'Aún no hay clientes',
  description: 'Aquí aparecerán los clientes que registres.',
  ...(canCreate.value ? { actionLabel: 'Crear cliente', actionIcon: 'i-lucide-user-plus' } : {}),
}))

// Removable chips of the active filters, above the table (artboard 01 «Filtrando por»).
const activeChips = computed(() => filtersCtl.activeChips.value)

function clearFilters() {
  filtersCtl.clearAll()
  globalFilter.value = ''
  pagination.value = { ...pagination.value, pageIndex: 0 }
}
</script>

<template>
  <div class="flex w-full min-w-0 flex-col gap-6 md:px-10">
    <CustomerUpsertSlideover
      v-model:open="isCreateOpen"
      mode="create"
      :global-price-lists="globalPriceLists"
      :loading="isSubmitting"
      :errors="formErrors"
      :linked-checks="linkedChecks"
      :linked-answers="linkedAnswers"
      @create="handleCreateSubmit"
      @close="handleSlideoverClose"
    />

    <CustomerUpsertSlideover
      v-model:open="isEditOpen"
      mode="edit"
      :global-price-lists="globalPriceLists"
      :loading="isSubmitting"
      :errors="formErrors"
      :customer="selectedCustomer"
      :show-pets="true"
      :linked-checks="linkedChecks"
      :linked-answers="linkedAnswers"
      @edit="handleEditSubmit"
      @create-address="handleCreateAddress"
      @update-address="handleUpdateAddress"
      @remove-address="handleRemoveAddress"
      @close="handleSlideoverClose"
    />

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
      @confirm="handleConfirm"
    />

    <CustomerPetsSlideover v-model:open="isPetsOpen" :customer="petsCustomer" />

    <template v-if="multiBranch">
      <CustomerCopyToBranchesDialog
        v-if="copyOpen"
        v-model:open="copyOpen"
        :customers="copyCustomers"
        :current-branch-name="currentBranchName"
        @copied="invalidateLinked"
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
      <CustomerLinkedPrefillDialog
        v-if="prefillTarget && prefillOpen"
        v-model:open="prefillOpen"
        :customer-id="prefillTarget.customerId"
        :tenant-id="prefillTarget.tenantId"
        :branch-name="prefillTarget.branchName"
        :other-name="prefillTarget.otherName"
        :context="linkedContext"
        @saved="invalidateLinked"
      />
    </template>

    <CustomerBulkDownloadDialog
      :open="bulkDialogOpen"
      :kind="bulkDialogKind"
      :count="bulkSelection.count.value"
      :running="bulkDownload.isRunning.value"
      :error="bulkDownload.error.value"
      :can-retry="bulkDownload.canRetry.value"
      :can-retry-without-missing="bulkDownload.canRetryWithoutMissing.value"
      @update:open="setBulkDialogOpen"
      @submit="submitBulkStatements"
      @cancel="cancelBulkDownload"
      @retry="bulkDownload.retry()"
      @retry-without-missing="bulkDownload.retryWithoutMissing()"
      @back="bulkDownload.reset()"
    />

    <section
      class="hf-theme hf-ui clients-visual flex w-full min-w-0 flex-col gap-6"
      aria-labelledby="clients-title"
    >
      <header class="hf-page-header">
        <!-- linked-customers T4 (board 06, handoff 76 §5.4): the inbox lives under Clientes, only for a
             user with more than one branch (S1); otherwise the origin/main markup. -->
        <div v-if="multiBranch && canReadCustomer" class="flex flex-wrap items-center justify-between gap-3">
          <h1 id="clients-title" class="hf-page-title">Clientes</h1>
          <UButton
            color="neutral"
            variant="outline"
            icon="i-lucide-users"
            label="Posibles duplicados"
            class="min-h-(--hf-control-height) max-sm:w-full max-sm:justify-center"
            data-testid="customers-duplicates-link"
            @click="router.push({ name: 'pos-customer-duplicates' })"
          />
        </div>
        <h1 v-else id="clients-title" class="hf-page-title">Clientes</h1>
      </header>
      <UCard
        :ui="{ body: 'p-0 sm:p-0' }"
        class="hf-table-surface w-full min-w-0 max-w-full overflow-hidden shadow-sm"
      >
        <DataTableViews
          :views="customersViews"
          :controls="VIEWS_PANEL_ID"
          :tab-id-prefix="VIEWS_TAB_PREFIX"
          portal-class="hf-theme hf-ui clients-list-portal"
        />
        <div
          :id="VIEWS_PANEL_ID"
          role="tabpanel"
          :aria-labelledby="`${VIEWS_TAB_PREFIX}-tab-${customersViews.activeId.value}`"
          class="hf-table-content w-full min-w-0 px-3 py-3 sm:px-4 sm:py-4"
        >
          <div
            v-if="activeChips.length > 0"
            class="clients-filter-chips"
            role="group"
            aria-label="Filtros activos"
            data-testid="customers-filter-chips"
          >
            <span class="clients-filter-chips-label">Filtrando por</span>
            <button
              v-for="chip in activeChips"
              :key="chip.filterId"
              type="button"
              class="clients-filter-chip"
              :aria-label="`Quitar filtro ${chip.label}: ${chip.displayValue}`"
              data-testid="customers-filter-chip"
              @click="filtersCtl.clearFilter(chip.filterId)"
            >
              <span>{{ chip.label }}: <strong>{{ chip.displayValue }}</strong></span>
              <UIcon name="i-lucide-x" class="clients-filter-chip-icon" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="clients-filter-chips-clear"
              data-testid="customers-filter-chips-clear"
              @click="filtersCtl.clearAll()"
            >
              Limpiar todo
            </button>
          </div>

          <!-- No persist-layout: the views bar reports the layout state («Cambios sin guardar»), so the
               «Guardado en tu vista» pill would contradict it. The layout is still persisted. -->
          <AppDataTable
            v-model:sorting="sorting"
            v-model:pagination="pagination"
            v-model:global-filter="globalFilter"
            v-model:column-pinning="columnPinning"
            v-model:column-visibility="columnVisibility"
            v-model:column-order="columnOrder"
            v-model:column-sizing="columnSizing"
            v-model:density="density"
            v-model:row-selection="pageSelection"
            :columns="tableColumns"
            :enable-row-selection="bulkEnabled"
            :bulk-actions="bulkActions"
            :selection-count="bulkSelection.count.value"
            :row-mark-label="(customer: CustomerListingRow) => `Seleccionar a ${customer.fullName}`"
            select-all-label="Seleccionar los clientes de esta página"
            :data="data"
            :loading="isLoading"
            :fetching="isFetching"
            :error="isError"
            :error-message="customersErrorMessage"
            :empty-state="emptyState"
            :filtered="hasActiveFilters"
            :no-match-title="noMatchTitle"
            :active-filter-count="filtersCtl.activeCount.value"
            :page-count="pageCount"
            :total-count="totalCount"
            :totals="filterTotals"
            :showing-from="showingFrom"
            :showing-to="showingTo"
            :page-size-options="pageSizeOptions"
            :row-open="rowOpen"
            enable-column-visibility
            display-mode="auto"
            mobile-render="rows"
            :sort-options="SORT_OPTIONS"
            :item-label="{ one: 'cliente', other: 'clientes' }"
            :show-add-button="canCreate"
            search-placeholder="Buscar clientes o mascotas..."
            add-button-text="Crear cliente"
            add-button-icon="i-lucide-user-plus"
            empty="No se encontraron clientes"
            class="hf-data-table"
            portal-class="hf-theme hf-ui clients-list-portal"
            pagination-portal-class="hf-theme hf-ui clients-list-portal"
            @add="handleAdd"
            @empty-action="handleAdd"
            @clear-filters="clearFilters"
            @refresh="refresh"
            @reset-columns="resetLayout"
            @clear-selection="bulkSelection.clear()"
          >
            <template #filters>
              <!-- Filter · sort, as in Ventas: the sheet (embedded in the mobile bottom sheet) and the
                   predefined orderings over the same `sorting` the headers and the views write. -->
              <div class="flex w-full flex-wrap items-center gap-x-4 gap-y-3 md:flex-nowrap">
                <div class="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
                  <DataTableFilters
                    v-model:state="filtersState"
                    :schema="filtersSchema"
                    :errors="filterErrors"
                    :embedded="isMobile"
                    portal-class="hf-theme hf-ui clients-list-portal"
                  />
                </div>

                <!-- Phones sort from the result line's short «Ordenar» menu, never inside the sheet. -->
                <div v-if="!isMobile" class="hidden h-5 w-px shrink-0 bg-default md:block" aria-hidden="true" />

                <div v-if="!isMobile" class="flex shrink-0 items-center gap-2">
                  <label :for="sortSelectId" class="clients-sort-label" data-testid="customers-sort-label">Ordenar:</label>
                  <USelect
                    :id="sortSelectId"
                    v-model="sortValue"
                    :items="SORT_OPTIONS"
                    :placeholder="CUSTOM_SORT_PLACEHOLDER"
                    aria-label="Ordenar clientes"
                    class="w-60"
                    data-testid="customers-sort-select"
                    :ui="{ content: 'hf-theme hf-ui clients-list-portal' }"
                  />
                </div>
              </div>
            </template>

            <!-- Bulk selection: round row marks; the header mark selects the page. -->
            <template #select-header="{ table }">
              <SelectColumn :table="table" mode="header" header-label="Seleccionar los clientes de esta página" />
            </template>
            <template #select-cell="{ row }">
              <SelectColumn
                :row="row"
                mode="cell"
                :label="(customer: CustomerListingRow) => `Seleccionar a ${customer.fullName}`"
              />
            </template>

            <template #bulk-summary>
              <span v-if="bulkSelection.mode.value === 'filter'" data-testid="customers-bulk-filter-mode">
                Todos los del filtro
              </span>
              <button
                v-else-if="bulkSelection.canSelectAllFilter.value"
                type="button"
                class="clients-bulk-link"
                data-testid="customers-bulk-select-filter"
                @click="bulkSelection.selectAllFilter()"
              >Seleccionar los {{ formatBulkCount(totalCount) }} clientes del filtro</button>
              <span v-if="bulkCapReasons.length > 0" class="clients-bulk-cap" data-testid="customers-bulk-cap">
                <UIcon name="i-lucide-info" class="size-3.5 shrink-0" aria-hidden="true" />
                {{ bulkCapReasons.join(' · ') }}
              </span>
            </template>

            <!-- Sortable headers: only the columns GET /customers/listing can order by. -->
            <template #name-header="{ column }">
              <SortableHeader :column="column" label="Cliente" />
            </template>
            <template #openDebt-header="{ column }">
              <SortableHeader :column="column" label="Deuda" />
            </template>
            <template #oldestOverdue-header="{ column }">
              <SortableHeader :column="column" label="Vencido desde" />
            </template>
            <template #lastPurchaseAt-header="{ column }">
              <SortableHeader :column="column" label="Última compra" />
            </template>
            <template #totalSold-header="{ column }">
              <SortableHeader :column="column" label="Total comprado" />
            </template>
            <template #createdAt-header="{ column }">
              <SortableHeader :column="column" label="Alta" />
            </template>
            <template #salesCount-header="{ column }">
              <SortableHeader :column="column" label="Compras" />
            </template>
            <template #averageTicket-header="{ column }">
              <SortableHeader :column="column" label="Ticket promedio" />
            </template>

            <template #name-cell="{ row }">
              <div class="flex min-w-0 items-center gap-3">
                <EntityAvatar :name="row.original.fullName" aria-hidden="true" />
                <div class="flex min-w-0 flex-col items-start">
                  <button
                    type="button"
                    class="hf-row-primary text-left"
                    data-testid="customer-name"
                    @click="openCustomer(row.original)"
                  >
                    {{ row.original.fullName }}
                  </button>
                  <StatusBadge
                    v-if="row.original.archivedAt"
                    data-testid="customer-archived"
                    tone="neutral"
                    label="Archivado"
                    aria-prefix="Cliente:"
                  />
                  <!-- linked-customers T2 (handoff 76 §3.2): where else it is, only when linked. -->
                  <CustomerLinkedBranchesBadge
                    v-if="multiBranch && (row.original.linkedBranchCount ?? 0) > 0"
                    :customer-id="row.original.id"
                    :customer-name="row.original.fullName"
                    :linked-branch-count="row.original.linkedBranchCount ?? 0"
                    :current-branch-name="currentBranchName"
                  />
                  <span
                    v-if="phoneOf(row.original)"
                    class="hf-figure clients-cell-secondary"
                    data-testid="customer-phone"
                  >{{ phoneOf(row.original) }}</span>
                  <span
                    v-if="formatPetMatchHint(row.original)"
                    class="clients-cell-secondary"
                    data-testid="customer-pet-match"
                  >{{ formatPetMatchHint(row.original) }}</span>
                </div>
              </div>
            </template>

            <template #openDebt-cell="{ row }">
              <div
                v-if="(row.original.metrics?.openDebtCents ?? 0) > 0"
                class="clients-debt-cell"
              >
                <span class="hf-figure clients-debt" data-testid="customer-debt">{{
                  formatCentsMXN(row.original.metrics!.openDebtCents)
                }}</span>
                <StatusBadge
                  v-if="(row.original.metrics?.overdueCount ?? 0) > 0"
                  data-testid="customer-overdue"
                  tone="danger"
                  label="Vencida"
                />
              </div>
              <span v-else class="hf-figure block text-right text-muted">—</span>
            </template>

            <template #oldestOverdue-cell="{ row }">
              <span class="clients-cell-date">{{ formatListingDay(row.original.metrics?.oldestOverdueDueDate) }}</span>
            </template>

            <template #lastPurchaseAt-cell="{ row }">
              <span class="clients-cell-date">{{ formatListingInstant(row.original.metrics?.lastPurchaseAt) }}</span>
            </template>

            <template #totalSold-cell="{ row }">
              <span class="hf-figure block text-right">{{
                row.original.metrics ? formatCentsMXN(row.original.metrics.totalSoldCents) : '—'
              }}</span>
            </template>

            <template #pets-cell="{ row }">
              <span v-if="row.original.activePetsCount > 0" class="clients-pets-cell">
                <span class="hf-figure">{{ row.original.activePetsCount }}</span>
                <UIcon
                  v-for="species in row.original.petSpecies"
                  :key="species"
                  :name="speciesIcon(species).icon"
                  :data-species="species"
                  :aria-label="speciesIcon(species).label"
                  role="img"
                  class="clients-pets-icon"
                />
              </span>
              <span v-else class="text-muted">—</span>
            </template>

            <template #priceList-cell="{ row }">
              <span class="text-sm" :class="row.original.globalPriceListName ? '' : 'text-muted'">{{
                row.original.globalPriceListName ?? '—'
              }}</span>
            </template>

            <template #email-cell="{ row }">
              <span class="text-sm text-muted">{{ row.original.email ?? '—' }}</span>
            </template>

            <template #location-cell="{ row }">
              <span class="text-sm">{{ locationOf(row.original) }}</span>
            </template>

            <template #rfc-cell="{ row }">
              <span class="hf-figure text-sm">{{ row.original.rfc ?? '—' }}</span>
            </template>

            <template #createdAt-cell="{ row }">
              <span class="clients-cell-date">{{ formatListingInstant(row.original.createdAt) }}</span>
            </template>

            <template #salesCount-cell="{ row }">
              <span class="hf-figure block text-right">{{ row.original.metrics?.salesCount ?? '—' }}</span>
            </template>

            <template #averageTicket-cell="{ row }">
              <span class="hf-figure block text-right">{{
                row.original.metrics?.averageTicketCents != null
                  ? formatCentsMXN(row.original.metrics.averageTicketCents)
                  : '—'
              }}</span>
            </template>

            <template #credit-cell="{ row }">
              <span
                class="hf-figure"
                :class="row.original.credit?.enabled === false ? 'text-(--hf-muted)' : ''"
                data-testid="customer-credit-available"
              >{{ creditListingText(row.original.credit) }}</span>
            </template>
            <template #isTrusted-cell="{ row }">
              <StatusBadge v-if="row.original.isTrusted" tone="success" label="De confianza" />
              <span v-else class="text-muted">—</span>
            </template>

            <template #actions-header><span class="sr-only">Acciones</span></template>

            <template #actions-cell="{ row }">
              <RowActionsMenu
                :actions="actionsFor(row.original)"
                :row-label="row.original.fullName"
                portal-class="clients-list-portal"
                @select="handleRowAction($event, row.original)"
              />
            </template>

            <!-- linked-customers T2: phones show «En N sucursales» on the right, like products; only
                 for a multi-branch user (a single-branch user keeps the stock status zone). -->
            <template v-if="showMobileLinked" #mobile-status="slot">
              <CustomerLinkedBranchesBadge
                v-if="(slot.row.linkedBranchCount ?? 0) > 0"
                :customer-id="slot.row.id"
                :customer-name="slot.row.fullName"
                :linked-branch-count="slot.row.linkedBranchCount ?? 0"
                :current-branch-name="currentBranchName"
              />
              <StatusBadge
                v-for="field in ('fields' in slot ? slot.fields : [])"
                :key="field.id"
                :label="field.text"
                tone="neutral"
              />
            </template>

            <!-- Phone row (A): phone · pets (species icons) · the pet the search matched. No ⋮: the
                 record's actions live on its page and the selection bar. -->
            <template #mobile-secondary="{ row }">
              <span v-if="phoneOf(row)" class="hf-figure" data-testid="customer-mobile-phone">{{ phoneOf(row) }}</span>
              <span
                v-if="row.activePetsCount > 0"
                class="clients-mobile-pets"
                :aria-label="`${row.activePetsCount} ${row.activePetsCount === 1 ? 'mascota' : 'mascotas'}`"
                role="img"
                data-testid="customer-mobile-pets"
              >
                <UIcon
                  v-for="species in row.petSpecies"
                  :key="species"
                  :name="speciesIcon(species).icon"
                  class="size-3.5"
                  aria-hidden="true"
                />
                <span class="hf-figure" aria-hidden="true">{{ row.activePetsCount }}</span>
              </span>
              <span v-if="row.matchedPetName" class="clients-mobile-pets" data-testid="customer-mobile-pet-match">
                <UIcon name="i-lucide-paw-print" class="size-3.5" aria-hidden="true" />{{ row.matchedPetName }}
              </span>
            </template>
          </AppDataTable>
        </div>
      </UCard>
    </section>
  </div>
</template>
