<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { computed, reactive, ref, unref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import type { AxiosError } from 'axios'
import { z } from 'zod'
import ToolbarSelectFilter from '@/core/shared/components/DataTable/ToolbarSelectFilter.vue'
import { useServerTable } from '@/core/shared/composables/useServerTable'
import { productQueryKeys } from '@/core/shared/constants/query-keys'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import ConfirmModal from '@/core/shared/components/ConfirmModal.vue'
import { translateServerMessage, type DomainApiError } from '@/core/shared/utils/error.utils'
import { productApi } from '../api/product.api'
import { canAssignBarcodes } from '../authorization/barcode-assign-access'
import ProductList from '../components/ProductList.vue'
import ProductUpsertSlideover, { type LinkedCreateResult } from '../components/ProductUpsertSlideover.vue'
import ProductCopyToBranchesDialog from '../components/ProductCopyToBranchesDialog.vue'
import { useLinkedBranches } from '../composables/useLinkedBranches'
import { useLinkedApply } from '../composables/useLinkedApply'
import ProductLinkedApplyDialog from '../components/ProductLinkedApplyDialog.vue'
import { canReadProductCost } from '../authorization/product-cost-access'
import { linkedBranchesLabel } from '../utils/linkedBranches'
import { productStockError } from '../utils/productStockErrors'
import { productDuplicateCodeError } from '../utils/productCodeErrors'
import { existingCatalogNameError } from '../utils/productCatalogNameErrors'
import { productDeleteBlockedMessage, productDeleteConfirmation } from '../utils/productDelete'
import '../styles/products-visual.css'
import type {
  BrandOption,
  CategoryOption,
  CreateBrandPayload,
  CreateCategoryPayload,
  CreateProductPayload,
  Product,
  ProductArchivedFilter,
  ProductDetail,
  UpdateProductPayload,
} from '../interfaces/product.types'

type ProductFormErrors = Partial<
  Record<
    'name' | 'sku' | 'barcode' | 'price' | 'quantity' | 'minQuantity' | 'satKey' | 'useStock',
    string
  >
>

declare const useToast: () => {
  add: (options: {
    title: string
    description?: string
    color?: 'success' | 'error' | 'warning' | 'primary' | 'neutral'
  }) => void
}

const router = useRouter()
const queryClient = useQueryClient()
const toast = useToast()
const authStore = useAuthStore()
const tenantId = computed(() => authStore.currentTenantId)

// ── WU-F · PRODUCT/SERVICE toolbar toggle ────────────────────────────
// filterType drives the queryKey (refetch) and queryFn (?type=) below, so it
// MUST be declared before useServerTable — reading it here before its
// declaration would throw a TDZ ReferenceError during setup.
type ToolbarTypeFilter = 'ALL' | 'PRODUCT' | 'SERVICE'
const ALL_FILTER_VALUE = 'ALL'
// PRODUCTOS-14: the type lives in the URL (?type=), like the search, so a reload keeps it.
function typeFromUrl(): ToolbarTypeFilter {
  const value = router.currentRoute?.value?.query?.type
  return value === 'PRODUCT' || value === 'SERVICE' ? value : ALL_FILTER_VALUE
}
const filterType = ref<ToolbarTypeFilter>(typeFromUrl())
watch(filterType, (value) => {
  const current = router.currentRoute?.value
  if (!current || typeof router.replace !== 'function') return
  const { type: _type, ...rest } = current.query
  void router.replace({ query: value === ALL_FILTER_VALUE ? rest : { ...rest, type: value } })
})
const queryTypeParam = computed(() => (filterType.value === 'ALL' ? undefined : filterType.value))

// PRODUCTOS-08 (handoff 58): «Activos» (server default, archived hidden), «Archivados» or «Todos»; in
// the URL (?archived=) like the type. Declared before useServerTable for the same TDZ reason.
function archivedFromUrl(): ProductArchivedFilter {
  const value = router.currentRoute?.value?.query?.archived
  return value === 'only' || value === 'include' ? value : 'exclude'
}
const filterArchived = ref<ProductArchivedFilter>(archivedFromUrl())
watch(filterArchived, (value) => {
  const current = router.currentRoute?.value
  if (!current || typeof router.replace !== 'function') return
  const { archived: _archived, ...rest } = current.query
  void router.replace({ query: value === 'exclude' ? rest : { ...rest, archived: value } })
})
const queryArchivedParam = computed(() => (filterArchived.value === 'exclude' ? undefined : filterArchived.value))

const {
  pagination,
  sorting,
  globalFilter,
  rowSelection,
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
} = useServerTable<Product>({
  queryKey: () => [
    ...productQueryKeys.paginated(tenantId.value),
    { type: queryTypeParam.value ?? 'ALL', archived: filterArchived.value },
  ],
  queryFn: (params) =>
    productApi.getPaginated({ ...params, type: queryTypeParam.value, archived: queryArchivedParam.value }),
  defaultPageSize: 10,
  persistKey: 'pos-products',
  defaultSorting: [{ id: 'name', desc: false }],
  defaultPinning: { left: [], right: ['actions'] },
})

const { data: categories = [] } = useQuery({
  queryKey: computed(() => productQueryKeys.categories(tenantId.value)),
  queryFn: productApi.getCategories,
  refetchOnWindowFocus: false,
})

const { data: brandsList = [] } = useQuery({
  queryKey: computed(() => productQueryKeys.brands(tenantId.value)),
  queryFn: productApi.getBrands,
  refetchOnWindowFocus: false,
})

const isCreateOpen = ref(false)
const isEditOpen = ref(false)
// linked-products T2: «También crear en» — the other branches load each time the alta opens, only
// for who works in more than one branch (a single-branch user sends no extra request).
const linkedBranches = useLinkedBranches()
const linkedCreateResult = ref<LinkedCreateResult | null>(null)
const currentBranchName = computed(() => authStore.currentTenant?.name ?? '')
watch(isCreateOpen, (isOpen) => {
  if (isOpen) {
    linkedCreateResult.value = null
    if (worksInSeveralBranches.value) void linkedBranches.load()
  }
})
const selectedProduct = ref<ProductDetail | null>(null)
const selectedProductId = ref<string | null>(null)

// linked-products T4 (S4, handoff 75 §5, §7): editing (slideover), archiving or restoring a linked
// product asks «¿Aplicar también en…?». The list row carries `linkedBranchCount`; a product that is
// not linked saves exactly as before.
const linkedSubject = ref<{ id: string; linkedBranchCount: number } | null>(null)
const linkedApply = useLinkedApply({
  productId: () => linkedSubject.value?.id ?? '',
  isLinked: () => worksInSeveralBranches.value && (linkedSubject.value?.linkedBranchCount ?? 0) > 0,
  currentBranchName: () => currentBranchName.value || 'esta sucursal',
  canReadCost: () => canReadProductCost(authStore.permissionCodes ?? []),
  context: () => ({
    categoryName: (id: string) => (unref(categories) ?? []).find((item: { id: string; name: string }) => item.id === id)?.name ?? null,
    brandName: (id: string) => (unref(brandsList) ?? []).find((item: { id: string; name: string }) => item.id === id)?.name ?? null,
  }),
  onApplied: () => {
    void queryClient.invalidateQueries({ queryKey: productQueryKeys.paginated(tenantId.value) })
  },
})
const asSaved = (promise: Promise<unknown>) => promise.then(() => true, () => false)
const formErrors = ref<ProductFormErrors>({})
const createdCategoryId = ref<string | null>(null)
const categoryCreateError = ref('')
const isCreateCategoryModalOpen = ref(false)
const createdBrandId = ref<string | null>(null)
const brandCreateError = ref('')
const isCreateBrandModalOpen = ref(false)
interface ConfirmState {
  open: boolean
  title: string
  description: string
  confirmLabel: string
  confirmColor: 'error' | 'primary'
  onConfirm: () => void
}
const confirmState = ref<ConfirmState>({
  open: false,
  title: 'Confirmar acción',
  description: '',
  confirmLabel: 'Eliminar',
  confirmColor: 'error',
  onConfirm: () => {},
})

function openConfirm(options: Omit<ConfirmState, 'open'>) {
  confirmState.value = { open: true, ...options }
}

function handleConfirm() {
  confirmState.value.onConfirm()
  confirmState.value.open = false
}

const createCategorySchema = z.object({
  name: z
    .string({ required_error: 'El nombre es obligatorio' })
    .trim()
    .min(2, 'La categoría debe tener al menos 2 caracteres')
    .max(50, 'Máximo 50 caracteres'),
})

type CreateCategoryFormValues = z.infer<typeof createCategorySchema>

const createCategoryFormState = reactive<CreateCategoryFormValues>({
  name: '',
})

const createBrandSchema = z.object({
  name: z
    .string({ required_error: 'El nombre es obligatorio' })
    .trim()
    .min(2, 'La marca debe tener al menos 2 caracteres')
    .max(50, 'Máximo 50 caracteres'),
})

type CreateBrandFormValues = z.infer<typeof createBrandSchema>

const createBrandFormState = reactive<CreateBrandFormValues>({
  name: '',
})

const canReadProduct = computed(() => authStore.userCan('read', 'Product'))
const canCreateProduct = computed(() => authStore.userCan('create', 'Product'))
const canUpdateProduct = computed(() => authStore.userCan('update', 'Product'))
const canDeleteProduct = computed(() => authStore.userCan('delete', 'Product'))
// ODD barcode-assignment T3 (S4): read:Product AND (update:ProductBarcode OR update:Product).
const canLoadBarcodes = computed(() => canAssignBarcodes((action, subject) => authStore.userCan(action, subject)))

// ── linked-products T3 (S5, handoff 75 §3.2, §4.2): «En N sucursales» and «Copiar a sucursales…» ──
// Copying reads the product here (read:Product); each branch authorizes `create:Product` itself and
// the dialog says which ones cannot. Only for who works in more than one branch.
const worksInSeveralBranches = computed(() => (authStore.memberships?.length ?? 0) > 1)
const canCopyToBranches = computed(() => canReadProduct.value && worksInSeveralBranches.value)
const copyProducts = ref<Product[]>([])
const isCopyOpen = ref(false)
let copiedSinceOpen = false
function openCopy(products: Product[]) {
  if (!canCopyToBranches.value || products.length === 0) return
  copyProducts.value = products
  copiedSinceOpen = false
  isCopyOpen.value = true
}
/** After a create or a copy: the list badges and every «En N sucursales» popover. */
async function refreshLinked() {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: productQueryKeys.paginated(tenantId.value) }),
    queryClient.invalidateQueries({ queryKey: productQueryKeys.linkedAll(tenantId.value) }),
  ])
}
function onCopied() {
  copiedSinceOpen = true
  void refreshLinked()
}
watch(isCopyOpen, (isOpen) => {
  // A finished copy clears the selection it came from; a cancelled one keeps it.
  if (!isOpen && copiedSinceOpen) rowSelection.value = {}
})

// ── linked-products T5 (S5, handoff 75 §6): «Vincular con otras sucursales» ──
// Only for who works in several branches AND has another one offered by GET /product-links/branches
// (an inactive branch is not offered). A single-branch user sends no extra request and sees the page
// as before. A failed load just hides the entry.
const linkEntryBranches = useLinkedBranches()
const canOpenLinkSuggestions = computed(
  () => canReadProduct.value && worksInSeveralBranches.value && (linkEntryBranches.branches.value?.length ?? 0) > 0,
)
watch(
  () => canReadProduct.value && worksInSeveralBranches.value,
  (eligible) => {
    if (eligible) void linkEntryBranches.load()
  },
  { immediate: true },
)

// ── Reset pagination + clear selection when filterType changes ────────
//
// products-list REQ-3: switching PRODUCT/SERVICE/TODOS must reset to page 0
// AND clear bulk selection. Done in a watcher so the toolbar toggle stays
// declarative.
watch([filterType, filterArchived], () => {
  pagination.value = { ...pagination.value, pageIndex: 0 }
  rowSelection.value = {}
})

const typeFilterItems = [
  { label: 'Todos', value: 'ALL' },
  { label: 'Producto', value: 'PRODUCT' },
  { label: 'Servicio', value: 'SERVICE' },
]

const archivedFilterItems = [
  { label: 'Activos', value: 'exclude' },
  { label: 'Archivados', value: 'only' },
  { label: 'Todos', value: 'include' },
]

const isFiltered = computed(
  () => globalFilter.value.trim() !== '' || filterType.value !== ALL_FILTER_VALUE || filterArchived.value !== 'exclude',
)
const activeFilterCount = computed(
  () => (filterType.value === ALL_FILTER_VALUE ? 0 : 1) + (filterArchived.value === 'exclude' ? 0 : 1),
)

function clearFilters() {
  globalFilter.value = ''
  filterType.value = ALL_FILTER_VALUE
  filterArchived.value = 'exclude'
}

function clearFormContext() {
  selectedProduct.value = null
  selectedProductId.value = null
  formErrors.value = {}
  createdCategoryId.value = null
  categoryCreateError.value = ''
  isCreateCategoryModalOpen.value = false
  createCategoryFormState.name = ''
  createdBrandId.value = null
  brandCreateError.value = ''
  isCreateBrandModalOpen.value = false
  createBrandFormState.name = ''
}

function productMatchesFilter(product: ProductDetail, filter: string): boolean {
  const normalizedFilter = filter.toLowerCase().trim()
  if (!normalizedFilter) return true

  return [
    product.name,
    product.sku ?? '',
    product.barcode ?? '',
    product.categoryName,
    product.brandName,
  ]
    .join(' ')
    .toLowerCase()
    .includes(normalizedFilter)
}

function resetVisibilityContextAfterCreate(createdProduct: ProductDetail) {
  if (pagination.value.pageIndex !== 0) {
    pagination.value = { ...pagination.value, pageIndex: 0 }
  }

  const activeFilter = globalFilter.value.trim()
  if (activeFilter && !productMatchesFilter(createdProduct, activeFilter)) {
    globalFilter.value = ''
  }
}

function mapDomainError(error: AxiosError<DomainApiError>): {
  message: string
  fields: ProductFormErrors
} {
  const response = error.response?.data
  const fallback = 'No pudimos guardar el producto. Reintenta en unos segundos.'

  if (!response) {
    return { message: fallback, fields: {} }
  }

  const code = response.error
  const fields: ProductFormErrors = {}

  // O1 S7: the stock codes are switched on `error`, never on `message`.
  const stockError = productStockError(error)
  if (stockError) {
    if (stockError.field === 'quantity' || stockError.field === 'useStock') {
      fields[stockError.field] = stockError.message
    }
    return { message: stockError.message, fields }
  }

  // PRODUCTOS-07: a repeated code reads in Spanish at its field and in the toast, never the server wording.
  const duplicate = productDuplicateCodeError(error)
  if (duplicate) {
    fields[duplicate.field] = duplicate.message
    return { message: duplicate.message, fields }
  }

  const message = response.message ? translateServerMessage(response.message) : fallback
  const normalized = message.toLowerCase()

  if (code === 'INVALID_ARGUMENT') {
    if (normalized.includes('price')) fields.price = message
    if (normalized.includes('quantity')) fields.quantity = message
    if (normalized.includes('minquantity') || normalized.includes('min quantity')) {
      fields.minQuantity = message
    }
  }

  if (code === 'SAT_KEY_NOT_FOUND') {
    fields.satKey = message
  }

  return { message, fields }
}

const createMutation = useMutation({
  mutationFn: (payload: CreateProductPayload) => productApi.create(payload),
  onSuccess: async (createdProduct, payload) => {
    resetVisibilityContextAfterCreate(createdProduct)
    clearFormContext()
    // linked-products T2: with other branches the slideover stays open on their results
    // (this branch is already saved; the others never undo it).
    const outcome = createdProduct.linkedCopies
    if (payload.alsoCreateIn?.length && outcome && outcome.results.length > 0) {
      linkedCreateResult.value = {
        productId: createdProduct.id,
        productName: createdProduct.name,
        outcome,
        targets: payload.alsoCreateIn,
        codes: { sku: createdProduct.sku, barcode: createdProduct.barcode },
      }
    } else if (payload.alsoCreateIn?.length) {
      // Sent to other branches but the answer confirms none: say so instead of a plain success.
      isCreateOpen.value = false
      toast.add({
        title: 'Producto creado',
        description: `No se pudo confirmar la copia en otras sucursales: revisa en «${linkedBranchesLabel(payload.alsoCreateIn.length)}».`,
        color: 'warning',
      })
    } else {
      isCreateOpen.value = false
      toast.add({
        title: 'Producto creado',
        description: 'El producto se creó correctamente.',
        color: 'success',
      })
    }

    await queryClient.invalidateQueries({ queryKey: productQueryKeys.paginated(tenantId.value) })
    if (payload.alsoCreateIn?.length) await queryClient.invalidateQueries({ queryKey: productQueryKeys.linkedAll(tenantId.value) })
    await queryClient.refetchQueries({
      queryKey: productQueryKeys.paginated(tenantId.value),
      type: 'active',
    })
  },
  onError: (error) => {
    const { message, fields } = mapDomainError(error as AxiosError<DomainApiError>)
    formErrors.value = fields
    toast.add({ title: 'Error al crear producto', description: message, color: 'error' })
  },
})

const createCategoryMutation = useMutation({
  mutationFn: (payload: CreateCategoryPayload) => productApi.createCategory(payload),
  onMutate: () => {
    categoryCreateError.value = ''
  },
  onSuccess: async (category: CategoryOption) => {
    createdCategoryId.value = category.id
    categoryCreateError.value = ''
    isCreateCategoryModalOpen.value = false
    createCategoryFormState.name = ''

    toast.add({
      title: 'Categoría creada',
      description: `La categoría ${category.name} ya está disponible para seleccionar.`,
      color: 'success',
    })

    await queryClient.invalidateQueries({ queryKey: productQueryKeys.categories(tenantId.value) })
    await queryClient.refetchQueries({
      queryKey: productQueryKeys.categories(tenantId.value),
      type: 'active',
    })
  },
  onError: (error) => {
    // PRODUCTOS-20: the server names the existing category.
    const message = existingCatalogNameError(error, 'category')?.message ?? mapDomainError(error as AxiosError<DomainApiError>).message
    categoryCreateError.value = message
    toast.add({ title: 'Error al crear categoría', description: message, color: 'error' })
  },
})

function openCreateCategoryModal() {
  categoryCreateError.value = ''
  isCreateCategoryModalOpen.value = true
}

function closeCreateCategoryModal() {
  isCreateCategoryModalOpen.value = false
  createCategoryFormState.name = ''
  categoryCreateError.value = ''
}

function handleCreateCategorySubmit(event: FormSubmitEvent<CreateCategoryFormValues>) {
  createCategoryMutation.mutate({ name: event.data.name.trim() })
}

const createBrandMutation = useMutation({
  mutationFn: (payload: CreateBrandPayload) => productApi.createBrand(payload),
  onMutate: () => {
    brandCreateError.value = ''
  },
  onSuccess: async (brand: BrandOption) => {
    createdBrandId.value = brand.id
    brandCreateError.value = ''
    isCreateBrandModalOpen.value = false
    createBrandFormState.name = ''

    toast.add({
      title: 'Marca creada',
      description: `La marca ${brand.name} ya está disponible para seleccionar.`,
      color: 'success',
    })

    await queryClient.invalidateQueries({ queryKey: productQueryKeys.brands(tenantId.value) })
    await queryClient.refetchQueries({
      queryKey: productQueryKeys.brands(tenantId.value),
      type: 'active',
    })
  },
  onError: (error) => {
    // PRODUCTOS-20: the server names the existing brand.
    const message = existingCatalogNameError(error, 'brand')?.message ?? mapDomainError(error as AxiosError<DomainApiError>).message
    brandCreateError.value = message
    toast.add({ title: 'Error al crear marca', description: message, color: 'error' })
  },
})

function openCreateBrandModal() {
  brandCreateError.value = ''
  isCreateBrandModalOpen.value = true
}

function closeCreateBrandModal() {
  isCreateBrandModalOpen.value = false
  createBrandFormState.name = ''
  brandCreateError.value = ''
}

function handleCreateBrandSubmit(event: FormSubmitEvent<CreateBrandFormValues>) {
  createBrandMutation.mutate({ name: event.data.name.trim() })
}

const updateMutation = useMutation({
  mutationFn: (payload: { productId: string; values: UpdateProductPayload }) =>
    productApi.update(payload.productId, payload.values),
  onSuccess: async (_, variables) => {
    isEditOpen.value = false
    clearFormContext()
    toast.add({
      title: 'Producto actualizado',
      description: 'Los cambios se guardaron correctamente.',
      color: 'success',
    })

    await Promise.all([
      queryClient.invalidateQueries({ queryKey: productQueryKeys.paginated(tenantId.value) }),
      queryClient.invalidateQueries({
        queryKey: productQueryKeys.detail(tenantId.value, variables.productId),
      }),
    ])
  },
  onError: (error) => {
    const { message, fields } = mapDomainError(error as AxiosError<DomainApiError>)
    formErrors.value = fields
    toast.add({ title: 'Error al actualizar producto', description: message, color: 'error' })
  },
})

const deleteMutation = useMutation({
  mutationFn: (product: Product) => productApi.remove(product.id),
  onSuccess: async () => {
    toast.add({
      title: 'Producto eliminado',
      description: 'El producto fue eliminado correctamente.',
      color: 'success',
    })

    await queryClient.invalidateQueries({ queryKey: productQueryKeys.paginated(tenantId.value) })
  },
  onError: (error, product) => {
    // PRODUCTOS-08: a product with history cannot be deleted; say why and offer to archive it (handoff 58).
    const blocked = productDeleteBlockedMessage(error, product.name)
    if (blocked && canUpdateProduct.value) {
      openConfirm({
        title: 'No se puede eliminar',
        description: blocked,
        confirmLabel: 'Archivar',
        confirmColor: 'primary',
        onConfirm: () => { void archiveMutation.mutateAsync(product).catch(() => {}) },
      })
      return
    }
    const message = blocked ?? mapDomainError(error as AxiosError<DomainApiError>).message
    toast.add({ title: 'No se pudo eliminar el producto', description: message, color: 'error' })
  },
})

// PRODUCTOS-08 (handoff 58): archiving hides the product from the list, the POS and the store and keeps
// its history; restoring brings it back. Both need update:Product.
async function refreshAfterArchive(productId: string) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: productQueryKeys.paginated(tenantId.value) }),
    queryClient.invalidateQueries({ queryKey: productQueryKeys.detail(tenantId.value, productId) }),
  ])
}

const archiveMutation = useMutation({
  mutationFn: (product: Product) => productApi.archive(product.id),
  onSuccess: async (_, product) => {
    toast.add({
      title: 'Producto archivado',
      description: `«${product.name}» ya no aparece en el punto de venta ni en la tienda en línea. Lo encuentras en «Archivados».`,
      color: 'success',
    })
    await refreshAfterArchive(product.id)
  },
  onError: (error) => {
    const { message } = mapDomainError(error as AxiosError<DomainApiError>)
    toast.add({ title: 'No se pudo archivar el producto', description: message, color: 'error' })
  },
})

const restoreMutation = useMutation({
  mutationFn: (product: Product) => productApi.restore(product.id),
  onSuccess: async (_, product) => {
    toast.add({
      title: 'Producto restaurado',
      description: `«${product.name}» vuelve a estar disponible para la venta.`,
      color: 'success',
    })
    await refreshAfterArchive(product.id)
  },
  onError: (error) => {
    const { message } = mapDomainError(error as AxiosError<DomainApiError>)
    toast.add({ title: 'No se pudo restaurar el producto', description: message, color: 'error' })
  },
})

function handleArchive(product: Product) {
  if (!canUpdateProduct.value) return
  linkedSubject.value = { id: product.id, linkedBranchCount: product.linkedBranchCount ?? 0 }
  void linkedApply.run({
    changes: ['archiveProduct'],
    title: '¿Archivar también en otras sucursales?',
    hereVerb: 'Archivar solo en',
    applyVerb: 'Archivar también en',
    save: () => asSaved(archiveMutation.mutateAsync(product)),
  })
}

function handleRestore(product: Product) {
  if (!canUpdateProduct.value) return
  linkedSubject.value = { id: product.id, linkedBranchCount: product.linkedBranchCount ?? 0 }
  void linkedApply.run({
    changes: ['restoreProduct'],
    title: '¿Restaurar también en otras sucursales?',
    hereVerb: 'Restaurar solo en',
    applyVerb: 'Restaurar también en',
    save: () => asSaved(restoreMutation.mutateAsync(product)),
  })
}

const isSubmitting = computed(
  () =>
    createMutation.isPending.value ||
    updateMutation.isPending.value ||
    deleteMutation.isPending.value ||
    archiveMutation.isPending.value ||
    restoreMutation.isPending.value,
)

function handleAdd() {
  if (!canCreateProduct.value) return
  formErrors.value = {}
  createdCategoryId.value = null
  categoryCreateError.value = ''
  isCreateOpen.value = true
}

async function handleOpenEdit(product: Product) {
  if (!canUpdateProduct.value) return

  try {
    formErrors.value = {}
    selectedProduct.value = await productApi.getById(product.id)
    selectedProductId.value = product.id
    linkedSubject.value = { id: product.id, linkedBranchCount: product.linkedBranchCount ?? 0 }
    isEditOpen.value = true
  } catch {
    toast.add({
      title: 'No se pudo abrir el editor',
      description: 'No pudimos cargar el detalle del producto.',
      color: 'error',
    })
  }
}

async function handleDelete(product: Product) {
  if (!canDeleteProduct.value) return

  // PRODUCTOS-09: a clear title, and what is lost with it (units on hand, movements).
  openConfirm({
    ...productDeleteConfirmation(product),
    confirmLabel: 'Eliminar',
    confirmColor: 'error',
    onConfirm: () => { void deleteMutation.mutateAsync(product).catch(() => {}) },
  })
}

function viewCreatedProduct(productId: string) {
  isCreateOpen.value = false
  void router.push(`/pos/products/${productId}`)
}

function openDetails(product: Product) {
  if (!canReadProduct.value) return
  void router.push(`/pos/products/${product.id}`)
}

function handleEditSubmit(values: UpdateProductPayload, linked?: { changes: string[]; after: Record<string, unknown> }) {
  const productId = selectedProductId.value
  if (!productId) return
  if (linkedSubject.value?.id !== productId) linkedSubject.value = { id: productId, linkedBranchCount: 0 }
  void linkedApply.run({
    changes: linked?.changes ?? [],
    after: linked?.after ?? {},
    save: () => asSaved(updateMutation.mutateAsync({ productId, values })),
  })
}

// Error title of the products table: a human sentence, never the server message.
const productsErrorMessage = 'No se pudieron cargar los productos'
</script>

<template>
  <div class="hf-theme hf-ui products-visual flex w-full min-w-0 flex-col gap-6 md:px-10">
    <ProductUpsertSlideover
      v-model:open="isCreateOpen"
      mode="create"
      :categories="categories"
      :brands="brandsList"
      :loading="isSubmitting"
      :errors="formErrors"
      :created-category-id="createdCategoryId"
      :created-brand-id="createdBrandId"
      :linked-branches="linkedBranches.branches.value"
      :current-branch-name="currentBranchName"
      :linked-result="linkedCreateResult"
      @create="createMutation.mutate"
      @request-create-category="openCreateCategoryModal"
      @request-create-brand="openCreateBrandModal"
      @view-product="viewCreatedProduct"
      @linked-changed="refreshLinked"
      @close="clearFormContext(); linkedCreateResult = null"
    />

    <ProductUpsertSlideover
      v-model:open="isEditOpen"
      mode="edit"
      :categories="categories"
      :brands="brandsList"
      :loading="isSubmitting"
      :errors="formErrors"
      :product="selectedProduct"
      @edit="handleEditSubmit"
      @close="clearFormContext"
    />

    <ProductLinkedApplyDialog :flow="linkedApply" />

    <UModal class="hf-dialog"
      v-model:open="isCreateCategoryModalOpen"
      title="Nueva categoría"
      :content="{ class: 'sm:max-w-lg' }"
      :ui="{ content: 'hf-theme hf-ui hf-form-overlay hf-shell-products-portal' }"
    >
      <template #body>
        <UForm
          id="create-category-modal-form"
          :schema="createCategorySchema"
          :state="createCategoryFormState"
          class="space-y-3"
          @submit="handleCreateCategorySubmit"
        >
          <UFormField label="Nombre" name="name">
            <UInput
              v-model="createCategoryFormState.name"
              placeholder="Nombre de la categoría"
              :disabled="createCategoryMutation.isPending.value"
              size="lg"
            />
          </UFormField>

          <p v-if="categoryCreateError" class="text-sm text-[var(--hf-danger)]" role="alert">{{ categoryCreateError }}</p>
        </UForm>
      </template>

      <template #footer>
        <div class="flex w-full justify-end gap-3">
          <UButton
            label="Cancelar"
            color="neutral"
            variant="outline"
            :disabled="createCategoryMutation.isPending.value"
            @click="closeCreateCategoryModal"
          />
          <UButton
            label="Guardar"
            type="submit"
            form="create-category-modal-form"
            color="primary"
            class="hf-primary-control"
            :loading="createCategoryMutation.isPending.value"
          />
        </div>
      </template>
    </UModal>

    <UModal class="hf-dialog"
      v-model:open="isCreateBrandModalOpen"
      title="Nueva marca"
      :content="{ class: 'sm:max-w-lg' }"
      :ui="{ content: 'hf-theme hf-ui hf-form-overlay hf-shell-products-portal' }"
    >
      <template #body>
        <UForm
          id="create-brand-modal-form"
          :schema="createBrandSchema"
          :state="createBrandFormState"
          class="space-y-3"
          @submit="handleCreateBrandSubmit"
        >
          <UFormField label="Nombre" name="name">
            <UInput
              v-model="createBrandFormState.name"
              placeholder="Nombre de la marca"
              :disabled="createBrandMutation.isPending.value"
              size="lg"
            />
          </UFormField>

          <p v-if="brandCreateError" class="text-sm text-[var(--hf-danger)]" role="alert">{{ brandCreateError }}</p>
        </UForm>
      </template>

      <template #footer>
        <div class="flex w-full justify-end gap-3">
          <UButton
            label="Cancelar"
            color="neutral"
            variant="outline"
            :disabled="createBrandMutation.isPending.value"
            @click="closeCreateBrandModal"
          />
          <UButton
            label="Guardar"
            type="submit"
            form="create-brand-modal-form"
            color="primary"
            class="hf-primary-control"
            :loading="createBrandMutation.isPending.value"
          />
        </div>
      </template>
    </UModal>

    <ProductCopyToBranchesDialog
      v-if="canCopyToBranches"
      v-model:open="isCopyOpen"
      :products="copyProducts"
      :current-branch-name="currentBranchName"
      @copied="onCopied"
    />

    <ConfirmModal class="hf-dialog"
      :open="confirmState.open"
      :title="confirmState.title"
      :description="confirmState.description"
      :confirm-label="confirmState.confirmLabel"
      :confirm-color="confirmState.confirmColor"
      :loading="deleteMutation.isPending.value || archiveMutation.isPending.value"
      :ui="{ content: 'hf-theme hf-ui hf-form-overlay hf-shell-products-portal' }"
      @update:open="confirmState.open = $event"
      @confirm="handleConfirm"
    />

    <header class="hf-page-header">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h1 class="hf-page-title">Productos</h1>
        <!-- linked-products T5: the wrapper only with the link entry; otherwise the origin/main markup. -->
        <div v-if="canOpenLinkSuggestions" class="flex flex-wrap gap-2 max-sm:w-full max-sm:[&>*]:flex-1 max-sm:[&>*]:justify-center">
        <UButton
          v-if="canLoadBarcodes"
          to="/pos/products/barcodes"
          color="neutral"
          variant="outline"
          icon="i-lucide-scan-barcode"
          label="Cargar códigos de barras"
          class="min-h-(--hf-control-height)"
          data-testid="product-barcodes-entry"
        />
        <UButton
          to="/pos/products/vincular"
          color="neutral"
          variant="outline"
          icon="i-lucide-link"
          label="Vincular con otras sucursales"
          class="min-h-(--hf-control-height)"
          data-testid="product-links-entry"
        />
        </div>
        <UButton
          v-else-if="canLoadBarcodes"
          to="/pos/products/barcodes"
          color="neutral"
          variant="outline"
          icon="i-lucide-scan-barcode"
          label="Cargar códigos de barras"
          class="min-h-(--hf-control-height)"
          data-testid="product-barcodes-entry"
        />
      </div>
    </header>

    <UCard
      :ui="{ body: 'p-0 sm:p-0' }"
      class="hf-table-surface w-full min-w-0 max-w-full overflow-hidden shadow-sm"
      aria-label="Productos"
    >
      <div class="hf-table-content w-full min-w-0 px-3 py-3 sm:px-4 sm:py-4">
        <ProductList
          v-model:sorting="sorting"
          v-model:pagination="pagination"
          v-model:global-filter="globalFilter"
          v-model:column-pinning="columnPinning"
          v-model:column-visibility="columnVisibility"
          v-model:column-order="columnOrder"
          v-model:column-sizing="columnSizing"
          v-model:density="density"
          v-model:row-selection="rowSelection"
          :persist-layout="true"
          :items="data"
          :can-read="canReadProduct"
          :can-update="canUpdateProduct"
          :can-delete="canDeleteProduct"
          :can-create="canCreateProduct"
          :can-copy="canCopyToBranches"
          :current-branch-name="currentBranchName"
          :loading="isLoading"
          :fetching="isFetching"
          :error="isError"
          :error-message="productsErrorMessage"
          :filtered="isFiltered"
          :search-term="globalFilter"
          :active-filter-count="activeFilterCount"
          :total-count="totalCount"
          :page-count="pageCount"
          :showing-from="showingFrom"
          :showing-to="showingTo"
          :page-size-options="pageSizeOptions"
          @open="openDetails"
          @edit="handleOpenEdit"
          @delete="handleDelete"
          @archive="handleArchive"
          @restore="handleRestore"
          @copy="openCopy"
          @add="handleAdd"
          @refresh="refresh"
          @clear-filters="clearFilters"
          @reset-columns="resetLayout"
        >
          <template #filters>
            <ToolbarSelectFilter
              v-model="filterType"
              :items="typeFilterItems"
              label="Tipo"
              portal-class="hf-theme hf-ui hf-shell-products-portal"
              test-id="product-type-filter"
            />
            <ToolbarSelectFilter
              v-model="filterArchived"
              :items="archivedFilterItems"
              label="Estado"
              portal-class="hf-theme hf-ui hf-shell-products-portal"
              test-id="product-archived-filter"
            />
          </template>
        </ProductList>
      </div>
    </UCard>
  </div>
</template>
