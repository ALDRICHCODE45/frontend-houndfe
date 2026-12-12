<script setup lang="ts">
import '@/core/shared/design-system/houndfe-ui.css'
import type { FormSubmitEvent } from '@nuxt/ui'
import type { AxiosError } from 'axios'
import { computed, nextTick, reactive, ref, shallowRef, useTemplateRef, watch } from 'vue'
import ProductWorkspaceNavigation, { type ProductWorkspaceTask } from '../components/ProductWorkspaceNavigation.vue'
import EditorialWorkspace from '../components/editorial/EditorialWorkspace.vue'
import InventoryStockPanel from '@/features/POS/inventory/components/InventoryStockPanel.vue'
import { useInventoryAccess } from '@/features/POS/inventory/composables/useInventoryAccess'
import { canReadEditorial } from '../authorization/editorial-access'
import { canReadProductCost } from '../authorization/product-cost-access'
import { useRoute, useRouter } from 'vue-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { z } from 'zod'
import { productApi } from '../api/product.api'
import { productLinksApi } from '../api/product-links.api'
import { useLinkedBranches } from '../composables/useLinkedBranches'
import { useLinkedProducts } from '../composables/useLinkedProducts'
import { useOpenInBranch } from '../composables/useOpenInBranch'
import ProductLinkedBranchesBadge from '../components/ProductLinkedBranchesBadge.vue'
import ProductLinkedVariesMarker from '../components/ProductLinkedVariesMarker.vue'
import ProductLinkedJumpNotice from '../components/ProductLinkedJumpNotice.vue'
import { branchesDifferingIn, differingSummary, type LinkedFieldContext } from '../utils/linkedBranches'
import ProductAlsoCreateIn from '../components/ProductAlsoCreateIn.vue'
import ProductLinkedCopyResults from '../components/ProductLinkedCopyResults.vue'
import ProductLinkedApplyDialog from '../components/ProductLinkedApplyDialog.vue'
import ProductLinkedPreferenceDialog from '../components/ProductLinkedPreferenceDialog.vue'
import ProductLinkedUnlinkDialog from '../components/ProductLinkedUnlinkDialog.vue'
import ProductLinkedVariantPairingDialog, { type PairingBranch } from '../components/ProductLinkedVariantPairingDialog.vue'
import ProductLinkDismissals from '../components/ProductLinkDismissals.vue'
import ProductLinkHistory from '../components/ProductLinkHistory.vue'
import { useLinkHistory } from '../composables/useLinkHistory'
import { pairingFromLinked } from '../utils/linkedVariantPairing'
import { provideLinkedApply, useLinkedApply, useLinkedApplyPreference } from '../composables/useLinkedApply'
import {
  LINKED_APPLY_MODE_LABELS,
  linkedValueText,
  productFormChangeKeys,
  productFormLinkedValues,
  variantPatchChangeKeys,
  type LinkedValueContext,
} from '../utils/linkedApply'
import type { LinkedCreateResult } from '../components/ProductUpsertSlideover.vue'
import type { LinkedCopiesOutcome } from '../interfaces/product-links.types'
import {
  buildLinkedTargets,
  linkedDraftErrors,
  matchCreatedVariantIds,
  type LinkedBranchDraft,
  type LinkedSourceContext,
} from '../utils/linkedCreate'
import ProductCatalogSettingsSection from '../components/ProductCatalogSettingsSection.vue'
import ProductPackagingSection from '../components/ProductPackagingSection.vue'
import VariantPackagingModal from '../components/VariantPackagingModal.vue'
import { useCatalogSettingsQuery } from '@/features/system/catalog-settings/composables/useCatalogSettingsQuery'
import type { OnlineStockPresentationMode } from '@/features/system/catalog-settings/interfaces/catalog-settings.types'
import ConfirmModal from '@/core/shared/components/ConfirmModal.vue'
import { productQueryKeys } from '@/core/shared/constants/query-keys'
import DetailPageFrame from '@/core/shared/components/DetailPageFrame.vue'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import { calendarPartsToDateString, parseMexicoCityCalendarDate } from '@/core/shared/utils/mexicoCityCalendar'
import { parseMoneyInput } from '@/core/shared/utils/money-input.utils'
import { translateServerMessage, type DomainApiError } from '@/core/shared/utils/error.utils'
import { productDuplicateCodeError, type ProductCodeField } from '../utils/productCodeErrors'
import { existingCatalogNameError, findCatalogEntryByName } from '../utils/productCatalogNameErrors'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import PriceListSection from '../components/PriceListSection.vue'
import { computeProductMargin, netPurchaseCostCents, type MarginTaxes } from '../utils/productMargin'
import ProductDetailSkeleton from '../components/ProductDetailSkeleton.vue'
import ProductLotsTable, { type ProductLotRow } from '../components/ProductLotsTable.vue'
import ProductPriceMarginTable, {
  type ProductPriceRow,
} from '../components/ProductPriceMarginTable.vue'
import ReadOnlyStock from '../components/ReadOnlyStock.vue'
import ProductBulkSection from '../components/ProductBulkSection.vue'
import { canOfferBulk, kgTextToBaseUnits, productUnitWords, scaledQuantityText } from '../utils/bulk'
import ProductPresentationsEditor from '../components/ProductPresentationsEditor.vue'
import type { ProductDetail } from '../interfaces/product.types'
import ProductQuickCreateModal from '../components/ProductQuickCreateModal.vue'
import ProductSummaryPanel from '../components/ProductSummaryPanel.vue'
import ProductVariantsTable, {
  type ProductVariantRow,
} from '../components/ProductVariantsTable.vue'
import ProductAxesEditor, { type AxisItem } from '../components/ProductAxesEditor.vue'
import ProductAxisAddModal, { type AxisAddVariantRow } from '../components/ProductAxisAddModal.vue'
import { useProductAxes } from '../composables/useProductAxes'
import {
  COMBINATION_DUPLICATE_MESSAGE,
  PRODUCT_AXIS_SUGGESTIONS,
  SERVICE_AXIS_SUGGESTIONS,
  axisValueError,
  composeVariantName,
  hasDuplicateCombination,
  isDuplicateCombination,
  missingAxisValueMessage,
  variantAxisErrorMessage,
  variantDisplayName,
  variantValuesFor,
} from '../utils/variantAxes'
import { getProductStockNote, productStatusConfig } from '../utils/productStatusConfig.utils'
import { productStockTotal } from '../utils/productStockTotal'
import {
  backorderVariantBlockMessage,
  backorderVariantDeleteMessage,
  hasStockOnHand,
  productStockError,
  type ProductStockErrorField,
} from '../utils/productStockErrors'
import ProductImageGallery from '../components/ProductImageGallery.vue'
import HfCombobox, { type HfComboboxItem } from '@/core/shared/components/form/HfCombobox.vue'
import HfFieldGrid from '@/core/shared/components/form/HfFieldGrid.vue'
import HfFormField from '@/core/shared/components/form/HfFormField.vue'
import HfSaveBar from '@/core/shared/components/form/HfSaveBar.vue'
import HfSectionCard from '@/core/shared/components/form/HfSectionCard.vue'
import HfSegmented from '@/core/shared/components/form/HfSegmented.vue'
import { HfSwitchRow } from '@/core/shared/components/selection'
import '../styles/product-detail.css'
import { useConfirm } from '@/core/shared/composables/useConfirm'
import { confirmLeave, useLeaveGuard } from '@/core/shared/composables/useLeaveGuard'
import SatKeySelect from '../components/SatKeySelect.vue'
import VariantDetailModal from '../components/VariantDetailModal.vue'
import VariantImagesPopover from '../components/VariantImagesPopover.vue'
import {
  productFormSchema,
  centsToDecimalInput,
  moneyTextToCents,
  optionalMoneyText,
  readTierRows,
  type TierRowInput,
  productToFormInput,
  toCreatePayload,
  toUpdatePayload,
  inventoryFieldsVisible,
  isService,
  locationLabelFor,
  unitOptionsFor,
  IVA_OPTIONS,
  IEPS_OPTIONS,
} from '../composables/useProductForm'
import type {
  BrandOption,
  CategoryOption,
  CreateLotPayload,
  CreateProductPayload,
  CreateVariantPayload,
  GlobalPriceList,
  PendingLot,
  PendingPriceList,
  PendingVariant,
  PriceList,
  ProductFormInput,
  ProductImage,
  ProductVariant,
  UpdateProductPayload,
  UpdateVariantPayload,
} from '../interfaces/product.types'

declare const useToast: () => {
  add: (options: {
    title: string
    description?: string
    color?: 'success' | 'error' | 'warning' | 'primary' | 'neutral'
  }) => void
}

const route = useRoute()
const router = useRouter()
const queryClient = useQueryClient()
const authStore = useAuthStore()
const tenantId = computed(() => authStore.currentTenantId)
const toast = useToast()

const PRODUCT_VARIANT_OPTIONS = ['Tamaño', 'Color', 'Material', 'Estilo'] as const
const SERVICE_VARIANT_OPTIONS = ['Duración', 'Horario', 'Frecuencia', 'Zona'] as const
// Sentinel for the SERVICE "Otra opción…" free-text entry.
const CUSTOM_VARIANT_OPTION_VALUE = '__custom__'

const variantOptionItems = computed<{ label: string; value: string }[]>(() => {
  const options = isService(formState.type) ? SERVICE_VARIANT_OPTIONS : PRODUCT_VARIANT_OPTIONS
  const items: { label: string; value: string }[] = options.map((option) => ({
    label: option,
    value: option,
  }))
  if (isService(formState.type)) {
    items.push({ label: 'Otra opción…', value: CUSTOM_VARIANT_OPTION_VALUE })
  }
  return items
})

const productId = computed(() => {
  const id = route.params.id
  return typeof id === 'string' && id.length > 0 ? id : null
})

const isCreateMode = computed(() => productId.value === null)
const productIdOrEmpty = computed(() => productId.value ?? '')

function getDefaultFormState(): ProductFormInput {
  return {
    name: '',
    type: 'PRODUCT',
    sku: '',
    barcode: '',
    categoryId: '',
    brandId: '',
    description: '',
    location: '',
    satKey: '',
    unit: 'UNIDAD',
    price: centsToDecimalInput(0),
    quantity: 0,
    minQuantity: 0,
    useStock: true,
    useLotsAndExpirations: false,
    hasVariants: false,
    sellInPos: true,
    includeInOnlineCatalog: true,
    requiresPrescription: false,
    chargeProductTaxes: true,
    ivaRate: 'IVA_16',
    iepsRate: 'NO_APLICA',
    purchaseCostMode: 'NET',
    purchaseCost: centsToDecimalInput(0),
    serviceDetail: { capacity: null, notes: '' },
  }
}

const formState = reactive<ProductFormInput>(getDefaultFormState())
const activeTask = shallowRef<ProductWorkspaceTask>('identity')
const identityFields = new Set([
  'type', 'name', 'barcode', 'sku', 'sellInPos', 'includeInOnlineCatalog',
  'requiresPrescription', 'unit', 'categoryId', 'brandId', 'location', 'satKey', 'description',
])

function revealInvalidTask(event: { errors: { name?: string }[] }) {
  const name = event.errors[0]?.name
  if (!name) return
  activeTask.value = identityFields.has(name) ? 'identity' : 'presentations'
}

const categorySchema = z.object({
  name: z
    .string({ required_error: 'El nombre es obligatorio' })
    .trim()
    .min(2, 'La categoría debe tener al menos 2 caracteres')
    .max(50, 'Máximo 50 caracteres'),
})

type CategoryFormState = z.infer<typeof categorySchema>

const categoryState = reactive<CategoryFormState>({
  name: '',
})

const brandSchema = z.object({
  name: z
    .string({ required_error: 'El nombre es obligatorio' })
    .trim()
    .min(2, 'La marca debe tener al menos 2 caracteres')
    .max(50, 'Máximo 50 caracteres'),
})

type BrandFormState = z.infer<typeof brandSchema>

const brandState = reactive<BrandFormState>({
  name: '',
})

const variantSchema = z.object({
  option: z.string().trim().min(1, 'Selecciona una opción'),
  customOption: z.string().trim().max(50).optional(),
  value: z.string().trim().min(1, 'El valor es obligatorio').max(100),
  sku: z.string().trim().max(100),
  barcode: z.string().trim().max(100),
  quantity: z.number().int().min(0),
  minQuantity: z.number().int().min(0),
  purchaseCost: optionalMoneyText(),
})

/** Handoff 68: with axes, one required value per axis replaces Opción/Valor (`axisValues`, in axis order). */
type VariantFormState = z.infer<typeof variantSchema> & { axisValues: string[] }

function axesVariantSchema(axisNames: readonly string[]) {
  return variantSchema.extend({
    option: z.string().optional().default(''),
    value: z.string().optional().default(''),
    axisValues: z.array(z.string()).superRefine((values, ctx) => {
      axisNames.forEach((axis, index) => {
        const error = axisValueError(axis, values[index] ?? '')
        if (error) ctx.addIssue({ code: z.ZodIssueCode.custom, message: error, path: [index] })
      })
    }),
  })
}

const lotSchema = z.object({
  lotNumber: z.string().trim().min(2, 'El lote debe tener al menos 2 caracteres').max(120),
  quantity: z.number().int().min(0),
  manufactureDate: z.string().trim().optional(),
  expirationDate: z.string().trim().min(1, 'La fecha de vencimiento es obligatoria'),
})

type LotFormState = z.infer<typeof lotSchema>
type MainFormValues = z.infer<typeof productFormSchema>

const isCategoryModalOpen = ref(false)
const categoryCreateError = ref('')
// PRODUCTOS-20: the name already exists; «Usar «X»» picks that one instead.
const categoryExistingName = ref('')
const brandExistingName = ref('')
const isBrandModalOpen = ref(false)
const brandCreateError = ref('')
const satKeyError = ref('')
const isVariantModalOpen = ref(false)
const isLotModalOpen = ref(false)
const editingVariantId = ref<string | null>(null)
const isVariantDetailModalOpen = ref(false)
const variantDetailModalVariant = ref<ProductVariant | null>(null)
/** The saved variant whose photo popover is open (its row thumbnail or ⋮ «Fotos»). */
const variantPhotosOpenId = ref<string | null>(null)
const confirmState = ref({
  open: false,
  description: '',
  onConfirm: () => {},
})

function openConfirm(description: string, onConfirm: () => void) {
  confirmState.value = { open: true, description, onConfirm }
}

function handleConfirm() {
  confirmState.value.onConfirm()
  confirmState.value.open = false
}

// O1 S7: first variant of a product with stock — the backend zeroes the
// product stock, so ask before creating it.
const firstVariantConfirm = ref<{ open: boolean; payload: CreateVariantPayload | null }>({
  open: false,
  payload: null,
})

function confirmFirstVariant() {
  const { payload } = firstVariantConfirm.value
  firstVariantConfirm.value = { open: false, payload: null }
  if (payload) createVariantMutation.mutate(payload)
}

// O1 S7: stock error copy, shown next to the field or action it blocks.
const stockErrors = reactive<Record<ProductStockErrorField, string>>({
  quantity: '',
  useStock: '',
  lots: '',
  type: '',
})

function clearStockErrors() {
  stockErrors.quantity = ''
  stockErrors.useStock = ''
  stockErrors.lots = ''
  stockErrors.type = ''
}

// PRODUCTOS-07: a repeated SKU or barcode reads in Spanish at its field, in Identidad (where the codes live).
const codeErrors = reactive<Record<ProductCodeField, string>>({ sku: '', barcode: '' })
watch(() => formState.sku, () => { codeErrors.sku = '' })
watch(() => formState.barcode, () => { codeErrors.barcode = '' })

function showDuplicateCodeError(error: unknown): string | null {
  const mapped = productDuplicateCodeError(error)
  if (!mapped) return null
  codeErrors[mapped.field] = mapped.message
  activeTask.value = 'identity'
  return mapped.message
}

/** Puts the copy at its field, opens the task that holds it, and returns the copy. */
function showStockError(error: unknown): string | null {
  const mapped = productStockError(error)
  if (!mapped) return null
  stockErrors[mapped.field] = mapped.message
  activeTask.value = mapped.field === 'type' ? 'identity' : 'presentations'
  return mapped.message
}

const variantState = reactive<VariantFormState>({
  option: '',
  customOption: '',
  value: '',
  axisValues: [],
  sku: '',
  barcode: '',
  quantity: 0,
  minQuantity: 0,
  purchaseCost: '',
})

const lotState = reactive<LotFormState>({
  lotNumber: '',
  quantity: 0,
  manufactureDate: '',
  expirationDate: '',
})

// «Fabricación» and «Caducidad» are the app's calendar fields. The form keeps AAAA-MM-DD strings;
// only a complete, real date fills one, and an emptied field is an empty string (the schema decides).
type LotDateField = 'manufactureDate' | 'expirationDate'
const manufactureDateModel = computed(() => parseMexicoCityCalendarDate(lotState.manufactureDate) ?? undefined)
const expirationDateModel = computed(() => parseMexicoCityCalendarDate(lotState.expirationDate) ?? undefined)
const lotDateOpen = reactive<Record<LotDateField, boolean>>({ manufactureDate: false, expirationDate: false })
function lotDateChanged(field: LotDateField, value: unknown) {
  const date = calendarPartsToDateString(value)
  lotState[field] = date ?? ''
  if (date !== null) lotDateOpen[field] = false
}

// ── Local state for create-mode inline sub-resources ────────
let localIdCounter = 0
function nextLocalId(): string {
  return `local-${++localIdCounter}`
}

const pendingVariants = ref<PendingVariant[]>([])
/** Handoff 68, create mode: the axes the new product will be created with, in order. */
const pendingAxes = ref<AxisItem[]>([])
const pendingLots = ref<PendingLot[]>([])
const pendingPriceLists = ref<PendingPriceList[]>([])
const isAddPriceListPickerOpen = ref(false)
const pendingPriceListSelection = ref('')

const isTierPricesModalOpen = ref(false)
const tierModalPriceListId = ref<string | null>(null)
const tierRows = ref<TierRowInput[]>([])
const tierRowErrors = ref<Record<number, string>>({})
let tierRowKeyCounter = 0

const isPendingVariantDetailModalOpen = ref(false)
const pendingVariantDetailId = ref<string | null>(null)
const pendingVariantDetailState = reactive({
  sku: '',
  barcode: '',
  quantity: 0,
  minQuantity: 0,
  purchaseCost: '',
  prices: [] as Array<{
    priceListId: string
    priceListName: string
    priceCents: number
    tierPrices: { minQuantity: number; priceCents: number }[]
  }>,
})

const isPendingVariantTierModalOpen = ref(false)
const pendingVariantTierPriceListId = ref<string | null>(null)
const pendingVariantTierRows = ref<TierRowInput[]>([])
const pendingVariantTierRowErrors = ref<Record<number, string>>({})
const pendingVariantCostError = ref<string | null>(null)

const canCreateProduct = computed(() => authStore.userCan('create', 'Product'))
const canUpdateProduct = computed(() => authStore.userCan('update', 'Product'))
const canDeleteProduct = computed(() => authStore.userCan('delete', 'Product'))
// D33 (handoff 58): the «Nombre para clientes» of a price list is a global list change.
const canNameLists = computed(() => authStore.userCan('update', 'GlobalPriceList'))
// WU5 (REQ-14/REQ-15): the advanced section and the PATCH need update:Product
// only; the per-product support selector + settings GET additionally require
// read:TenantCatalogSettings (frontend data-access gate, never auto-granted).
const canReadSettings = computed(() => authStore.userCan('read', 'TenantCatalogSettings'))
const { settings: catalogSettings, isLoading: settingsLoading, isError: settingsError } = useCatalogSettingsQuery(tenantId, { enabled: canReadSettings })
const tenantPublicContexts = computed(() => catalogSettings.value?.priceContexts ?? [])
const lastSaveCatalogOnly = ref(false)
const canSubmitMainForm = computed(() =>
  isCreateMode.value ? canCreateProduct.value : canUpdateProduct.value,
)
const isFormReadonly = computed(() => !isCreateMode.value && !canUpdateProduct.value)
// D3 (PRODUCTOS-12, handoffs 50 §11 / 51): the stored purchase cost, the margin and the gain show only
// with read:ProductCost (or manage:all), from the session permissions. Who creates/edits the product
// without it may still type a cost (the server accepts it and hides it in the response), but the field
// starts empty and never shows the stored value. A read-only role sees neither.
const canViewCost = computed(() => canReadProductCost(authStore.permissionCodes ?? []))
const canEnterCost = computed(() =>
  canViewCost.value || (isCreateMode.value ? canCreateProduct.value : canUpdateProduct.value),
)
const COST_HIDDEN_HINT = 'El costo guardado solo lo ven quienes tienen permiso de ver costos.'
/** The form values of a saved product; without read:ProductCost the stored cost stays out (an empty field sends no cost). */
function visibleFormInput(productValue: Parameters<typeof productToFormInput>[0]): ProductFormInput {
  const input = productToFormInput(productValue)
  return canViewCost.value ? input : { ...input, purchaseCost: '' }
}
const isEditorialTask = computed(() => activeTask.value === 'content')
const editorialVisited = shallowRef(false)
const editorialUnavailableReason = computed(() => {
  if (isCreateMode.value) return 'Crea el producto primero para trabajar su contenido editorial.'
  if (!authStore.isAuthenticated || authStore.authPhase !== 'authenticated' || !authStore.user?.id)
    return 'Espera a que tu sesión esté lista para consultar contenido editorial.'
  if (!authStore.permissionsLoaded) return 'Espera a que se carguen tus permisos editoriales.'
  if (!authStore.currentTenant?.id && !authStore.isSuperAdmin)
    return 'Selecciona un tenant para consultar contenido editorial.'
  if (!canReadEditorial(authStore.permissionCodes, authStore.isSuperAdmin))
    return 'No tienes permiso para consultar el contenido editorial de este producto.'
  return null
})
const canAccessEditorial = computed(() => editorialUnavailableReason.value === null)
watch([isEditorialTask, canAccessEditorial], ([selected, allowed]) => {
  if (selected && allowed) editorialVisited.value = true
}, { flush: 'sync' })

// The fifth task: a saved product, and only for who can read the journal.
const { canRead: canReadInventory } = useInventoryAccess()
const showInventoryTask = computed(() => !isCreateMode.value && canReadInventory.value)
const inventoryVisited = shallowRef(false)
watch([activeTask, showInventoryTask], ([task, shown]) => {
  if (task === 'inventory' && shown) inventoryVisited.value = true
  else if (task === 'inventory') activeTask.value = 'identity'
}, { flush: 'sync' })

const {
  data: product,
  isLoading: isLoadingProduct,
  isError: isProductError,
  error: productError,
  refetch: refetchProduct,
} = useQuery({
  queryKey: computed(() => productQueryKeys.detail(tenantId.value, productIdOrEmpty.value)),
  queryFn: () => productApi.getById(productIdOrEmpty.value),
  enabled: computed(() => !isCreateMode.value),
  refetchOnWindowFocus: false,
})

/** A missing record (404) is an empty state with a way back, not the error design. */
const isProductNotFound = computed(
  () =>
    !isCreateMode.value &&
    isProductError.value &&
    (productError.value as { response?: { status?: number } } | null)?.response?.status === 404,
)
/** The form, its save actions and the summary exist only once there is a record (or a new one). */
const showWorkspace = computed(
  () => isCreateMode.value || (!isProductError.value && !isLoadingProduct.value),
)
/** The product's own save saves the operational form, which is not on Contenido: hidden there for every
 * user. Creating a product keeps it, since the content task only says to create the product first. */
const showProductSave = computed(
  () => showWorkspace.value && !isFormReadonly.value && !(isEditorialTask.value && !isCreateMode.value),
)
/** Identidad saves from its own bar at the bottom (like Contenido); the header and mobile save stay
 * for the other operational tasks, which keep sharing the same form. */
const showIdentitySaveBar = computed(
  () => showWorkspace.value && !isFormReadonly.value && activeTask.value === 'identity',
)
const showHeaderSave = computed(() => showProductSave.value && activeTask.value !== 'identity')

const { data: categories } = useQuery<CategoryOption[]>({
  queryKey: computed(() => productQueryKeys.categories(tenantId.value)),
  queryFn: productApi.getCategories,
  refetchOnWindowFocus: false,
})

const { data: globalPriceLists } = useQuery<GlobalPriceList[]>({
  queryKey: productQueryKeys.globalPriceLists(),
  queryFn: productApi.getGlobalPriceLists,
  refetchOnWindowFocus: false,
})

const { data: productPriceLists } = useQuery<PriceList[]>({
  queryKey: computed(() => productQueryKeys.priceLists(tenantId.value, productIdOrEmpty.value)),
  queryFn: () => productApi.getPriceLists(productIdOrEmpty.value),
  enabled: computed(() => !isCreateMode.value && productIdOrEmpty.value.length > 0),
  refetchOnWindowFocus: false,
})

const { data: productImages } = useQuery<ProductImage[]>({
  queryKey: computed(() => productQueryKeys.images(tenantId.value, productIdOrEmpty.value)),
  queryFn: () => productApi.getImages(productIdOrEmpty.value),
  enabled: computed(() => !isCreateMode.value && productIdOrEmpty.value.length > 0),
  refetchOnWindowFocus: false,
})

const { data: brands } = useQuery<BrandOption[]>({
  queryKey: computed(() => productQueryKeys.brands(tenantId.value)),
  queryFn: productApi.getBrands,
  refetchOnWindowFocus: false,
})

const {
  data: variants,
  isFetching: isFetchingVariants,
  isError: isVariantsError,
  refetch: refetchVariants,
} = useQuery({
  queryKey: computed(() => productQueryKeys.variants(tenantId.value, productIdOrEmpty.value)),
  queryFn: () => productApi.getVariants(productIdOrEmpty.value),
  enabled: computed(() => !isCreateMode.value),
  refetchOnWindowFocus: false,
})

const { data: lots, isFetching: isFetchingLots, isError: isLotsError, refetch: refetchLots } = useQuery({
  queryKey: computed(() => productQueryKeys.lots(tenantId.value, productIdOrEmpty.value)),
  queryFn: () => productApi.getLots(productIdOrEmpty.value),
  enabled: computed(() => !isCreateMode.value),
  refetchOnWindowFocus: false,
    })

const variantsList = computed(() => variants.value ?? [])
const lotsList = computed(() => lots.value ?? [])

// bulk-selling T1 (handoff 73 §3.1): the conversion rewrites stock, lots, variants, minimums and
// tier thresholds, so every reading of the product is fetched again; prices are untouched (§2).
const bulkVariantOptions = computed(() => variantsList.value.map((variant) => ({ id: variant.id, name: variant.name })))
async function refreshAfterBulkChange() {
  const tenant = tenantId.value
  const id = productIdOrEmpty.value
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: productQueryKeys.detail(tenant, id) }),
    queryClient.invalidateQueries({ queryKey: productQueryKeys.variants(tenant, id) }),
    queryClient.invalidateQueries({ queryKey: productQueryKeys.lots(tenant, id) }),
    queryClient.invalidateQueries({ queryKey: productQueryKeys.priceLists(tenant, id) }),
    queryClient.invalidateQueries({ queryKey: productQueryKeys.paginated(tenant) }),
    queryClient.invalidateQueries({ queryKey: ['inventory-stock'] }),
  ])
}
// Handoff 73 §1: the existing integer fields of a bulk product travel in base unit (grams / ml).
const bulkStockDisplay = computed(() =>
  product.value?.soldInBulk && product.value.quantityDisplay
    ? `${product.value.quantityDisplay} ${product.value.displayUnit ?? 'kg'}`
    : undefined,
)
// Live bulk audit B6: cost, price and stock name the product's own unit («por kg», «Kilogramos»).
const unitWords = computed(() => productUnitWords(formState.unit))
const isBulkProduct = computed(() => !isCreateMode.value && product.value?.soldInBulk === true)
// Live bulk audit M11: a bulk product's minimum is typed in kg with decimals (sent ×1000: the
// contract takes base units on the wire). Read on change, so typing «1.» is never reset.
const bulkMinUnit = computed(() => product.value?.displayUnit ?? 'kg')
const minQuantityKgText = computed(() => scaledQuantityText(formState.minQuantity, 1000, null))
const minQuantityKgError = ref<string | null>(null)
function onMinQuantityKgChange(event: Event) {
  const text = (event.target as HTMLInputElement | null)?.value ?? ''
  const units = kgTextToBaseUnits(text)
  if (units === null) {
    minQuantityKgError.value = `Escribe el mínimo en ${bulkMinUnit.value}, con hasta 3 decimales.`
    return
  }
  minQuantityKgError.value = null
  formState.minQuantity = units
}
const minQuantityHint = computed(() => (isBulkProduct.value ? `Hasta 3 decimales, en ${bulkMinUnit.value}` : unitWords.value.plural))
// Live bulk audit M10: the bulk section lives in another tab; a kg / l product says where.
const showBulkHint = computed(
  () => !isCreateMode.value && formState.type === 'PRODUCT' && canOfferBulk({ unit: formState.unit, type: formState.type }),
)
function goToBulkSection() {
  activeTask.value = 'presentations'
  void nextTick(() => document.getElementById('product-bulk')?.scrollIntoView?.({ block: 'start' }))
}
function handleBulkConverted(detail: ProductDetail) {
  queryClient.setQueryData(productQueryKeys.detail(tenantId.value, productIdOrEmpty.value), detail)
  void refreshAfterBulkChange()
}

// ── Variant axes (handoff 68) ──
// UX audit 5.9: always in axis order (by position), so the value chips and columns follow a reorder.
const savedAxes = computed(() => [...(product.value?.axes ?? [])].sort((a, b) => a.position - b.position))
/** The axes the editor, the table and the variant form use: local while creating, saved otherwise. */
const editorAxes = computed<AxisItem[]>(() =>
  isCreateMode.value ? pendingAxes.value : savedAxes.value.map((axis) => ({ key: axis.id, name: axis.name })),
)
const axisNames = computed(() => editorAxes.value.map((axis) => axis.name))
const hasAxes = computed(() => axisNames.value.length > 0)
/** A new product always offers axes where variants are added (adding one turns variants on); a saved
 * product needs variants on (PRODUCT_AXES_REQUIRE_VARIANTS). */
const showAxesEditor = computed(() => isCreateMode.value || Boolean(product.value?.hasVariants))
/** D3: a saved product's new axis needs a value per variant, so it waits for the variants to load. */
const addAxisDisabledReason = computed(() => {
  if (isCreateMode.value) return undefined
  if (isVariantsError.value) return 'No se pudieron cargar las variantes; usa «Reintentar» en la tabla para agregar un eje.'
  if (variants.value === undefined) return 'Espera a que carguen las variantes para agregar un eje.'
  return undefined
})
const axisSuggestions = computed(() =>
  isService(formState.type) ? SERVICE_AXIS_SUGGESTIONS : PRODUCT_AXIS_SUGGESTIONS,
)
/** Create-mode axis messages (a removal that would repeat a combination). */
const axesError = shallowRef('')
const variantFormError = shallowRef('')
const activeVariantSchema = computed(() => (hasAxes.value ? axesVariantSchema(axisNames.value) : variantSchema))
// The next product answer comes from an axes endpoint: it changes no form field, so unsaved edits stay.
const keepFormOnProductReplace = shallowRef(false)
const productAxes = useProductAxes({
  productId: productIdOrEmpty,
  tenantId,
  toast: (options) => toast.add(options),
  beforeReplace: () => {
    keepFormOnProductReplace.value = true
  },
})
const axisAddModal = reactive({ open: false, name: '' })
const axisAddRows = computed<AxisAddVariantRow[]>(() =>
  variantsList.value.map((variant) => ({
    id: variant.id,
    label: variantDisplayName(variant),
    currentValues: hasAxes.value ? variantValuesFor(variant, axisNames.value) : [],
    // The first axis of a names-only product replaces each name: start from it.
    prefill: hasAxes.value ? '' : variant.name,
  })),
)

// WU4/WU5: pristine advanced snapshot from the authoritative server response.
const pristineAdvanced = computed(() => {
  const pristine = product.value
  if (!pristine) return null
  return {
    hidePriceInOnlineCatalog: pristine.hidePriceInOnlineCatalog ?? false,
    supportedCatalogPriceListIds: pristine.supportedCatalogPriceListIds ?? [],
    supportsAllCatalogPriceLists: pristine.supportsAllCatalogPriceLists ?? false,
    onlineStockPresentation: pristine.onlineStockPresentation ?? null,
    onlineStockPresentationCustomQty: pristine.onlineStockPresentationCustomQty ?? null,
  }
})
const categoriesList = computed(() => categories.value ?? [])
const brandsList = computed(() => brands.value ?? [])
const globalPriceListOptions = computed(() => globalPriceLists.value ?? [])
const productPriceListsList = computed(() => productPriceLists.value ?? [])
// PRODUCTOS-23: the product brings its SAT key description; no /sat-keys/:key call (read:SatKey) for it.
const knownSatKey = computed(() =>
  product.value?.satKey && product.value.satKeyDescription
    ? { key: product.value.satKey, description: product.value.satKeyDescription }
    : null,
)
// D15 (PRODUCTOS-01): a variant without its own price sells at the product's price for that list.
const inheritedVariantPrices = computed<Record<string, number>>(() =>
  Object.fromEntries(productPriceListsList.value.map((priceList) => [priceList.id, priceList.priceCents])),
)
const productImagesList = computed(() => productImages.value ?? [])
const availablePriceListOptions = computed(() => {
  const usedIds = new Set(pendingPriceLists.value.map((pl) => pl.priceListId))
  return globalPriceListOptions.value.filter((gpl) => !usedIds.has(gpl.id))
})

const variantGroups = computed(() => {
  const grouped = new Map<string, { option: string; values: string[] }>()

  // With axes, a card per axis with its distinct values (T3: options, not the first-axis option/value).
  if (hasAxes.value) {
    const rows = variantTableRows.value
    return axisNames.value
      .map((axis, index) => ({
        option: axis,
        values: [...new Set(rows.map((row) => row.options?.[index]?.trim() ?? '').filter(Boolean))],
      }))
      .filter((group) => group.values.length > 0)
  }

  // Use pending variants in create mode, backend variants in edit mode
  const items = isCreateMode.value
    ? pendingVariants.value.map((pv) => ({
        option: pv.option?.trim() ?? '',
        value: pv.value || pv.option,
      }))
    : variantsList.value.map((v) => ({
        option: v.option?.trim() ?? '',
        value: v.value?.trim() || v.name,
      }))

  for (const item of items) {
    // A variant without an option (Talla, Color) only repeats its own table row: no group card.
    if (!item.option) continue
    const existing = grouped.get(item.option)

    if (!existing) {
      grouped.set(item.option, { option: item.option, values: [item.value] })
      continue
    }

    if (!existing.values.includes(item.value)) {
      existing.values.push(item.value)
    }
  }

  return Array.from(grouped.values())
})

function getPublicPrice(variant: ProductVariant) {
  return variant.variantPrices.find((p) => p.priceListName === 'PUBLICO')
}

// «Sin …» clears the choice; HfCombobox needs a non-empty value for it.
const NO_CHOICE = '__none__'
const categoryActions = [{ value: 'create', label: 'Crear categoría', icon: 'i-lucide-plus' }]
const brandActions = [{ value: 'create', label: 'Crear marca', icon: 'i-lucide-plus' }]
const categoryItems = computed<HfComboboxItem[]>(() => [
  { label: 'Sin categoría', value: NO_CHOICE },
  ...categoriesList.value.map((category) => ({ label: category.name, value: category.id })),
])
const brandItems = computed<HfComboboxItem[]>(() => [
  { label: 'Sin marca', value: NO_CHOICE },
  ...brandsList.value.map((brand) => ({ label: brand.name, value: brand.id })),
])
const unitItems = computed<HfComboboxItem[]>(() =>
  unitOptionsFor(formState.type).map((unit) => ({ label: unit.label, value: unit.value })),
)
const TYPE_ITEMS: HfComboboxItem[] = [
  { label: 'Producto', value: 'PRODUCT' },
  { label: 'Servicio', value: 'SERVICE' },
]
/** Neto / Bruto: a short choice shown whole (Selección sin checkboxes → segmented control). */
const PURCHASE_COST_MODE_ITEMS: HfComboboxItem[] = [
  { label: 'Neto · sin impuestos', value: 'NET' },
  { label: 'Bruto · con impuestos', value: 'GROSS' },
]
const channelToggles = [
  { key: 'sellInPos', label: 'Vender en punto de venta', description: 'Aparece en la pantalla de venta' },
  { key: 'includeInOnlineCatalog', label: 'Incluir en catálogo en línea', description: 'Visible en la tienda en línea' },
  { key: 'requiresPrescription', label: 'Requerir receta médica', description: 'Se pide la receta al venderlo' },
] as const
const fromChoice = (value: string | string[] | null) => (typeof value === 'string' && value !== NO_CHOICE ? value : '')
/** A UFormField slot error is a string, or `false`/`undefined` with nothing to say. */
const fieldError = (error: unknown) => (typeof error === 'string' && error ? error : undefined)

const showLotsCheckbox = computed(() => formState.useStock && !formState.hasVariants)
// UX audit 5.9: only when stock is tracked; with inventory off there is no stock to manage.
const showStockByVariantMessage = computed(() => formState.hasVariants && formState.useStock)
const showInventoryCard = computed(() => formState.type === 'PRODUCT')
const showInventoryFields = computed(() => inventoryFieldsVisible(formState.type))
// Stock moves only by adjustment, so tracking cannot be switched off while units remain.
const stockOnHand = computed(() => {
  if (isCreateMode.value || !product.value) return false
  const variantStock = variantsList.value.reduce((total, variant) => total + variant.quantity, 0)
  return hasStockOnHand({
    quantity: product.value.quantity,
    variantStockTotal: Math.max(product.value.variantStockTotal ?? 0, variantStock),
  })
})
const useStockLocked = computed(() => stockOnHand.value && formState.useStock)
// Creating the first variant zeroes the product stock (REMOVAL FIRST_VARIANT_ZEROING).
const firstVariantZeroesStock = computed(
  () => !isCreateMode.value && variantsList.value.length === 0 && (product.value?.quantity ?? 0) > 0,
)
const locationFieldLabel = computed(() => locationLabelFor(formState.type))
const showServiceDetailCard = computed(() => isService(formState.type))
const productStatus = computed(() => {
  if (!product.value) return undefined
  // PRODUCTOS-08 (handoff 58): an archived product reads «Archivado» whatever its stock says.
  return product.value.archivedAt ? ({ label: 'Archivado', tone: 'neutral' } as const) : productStatusConfig[product.value.status]
})
const createModeTitle = computed(() => (isService(formState.type) ? 'Nuevo servicio' : 'Nuevo producto'))
const createModeSubmitLabel = computed(() => {
  if (linkedDrafts.value.length > 0) return `Crear en ${linkedDrafts.value.length + 1} sucursales`
  return isService(formState.type) ? 'Crear servicio' : 'Crear producto'
})

// ── linked-products T2 (S3, handoff 75 §4): «También crear en», alta only ──
// The other branches are copied AFTER the alta (POST /product-links/copies), not with
// `alsoCreateIn`: this editor writes the variant prices after POST /products, and a copy taken
// inside that request would miss them. Same per-branch results and retry as the slideover.
// Only for who works in more than one branch: a single-branch user sends no extra request (S1).
const worksInSeveralBranches = computed(() => (authStore.memberships?.length ?? 0) > 1)
const linkedBranches = useLinkedBranches()
const linkedDrafts = ref<LinkedBranchDraft[]>([])
const linkedErrors = ref<Record<string, string>>({})
const linkedCreateResult = ref<LinkedCreateResult | null>(null)
const currentBranchName = computed(() => authStore.currentTenant?.name ?? '')
const linkedContext = computed<LinkedSourceContext>(() => ({
  useStock: formState.useStock && inventoryFieldsVisible(formState.type),
  hasVariants: formState.hasVariants && pendingVariants.value.length > 0,
  variantCount: formState.hasVariants ? pendingVariants.value.length : 0,
  useLots: formState.useLotsAndExpirations,
  bulk: false,
  sellInPos: formState.sellInPos,
  includeInOnlineCatalog: formState.includeInOnlineCatalog,
}))
const linkedVariantLabels = computed(() => pendingVariants.value.map((pv) => pv.value || pv.option || 'Variante'))
const linkedInherited = computed(() => ({
  priceCents: previewPublicPriceCents.value,
  minQuantity: formState.minQuantity,
  name: formState.name,
  sku: formState.sku,
  barcode: formState.barcode,
  location: formState.location,
}))
watch(
  () => isCreateMode.value && worksInSeveralBranches.value,
  (creating) => {
    linkedDrafts.value = []
    linkedErrors.value = {}
    if (creating) void linkedBranches.load()
  },
  { immediate: true },
)
watch(linkedDrafts, () => {
  if (Object.keys(linkedErrors.value).length) linkedErrors.value = {}
})

async function copyToLinkedBranches(
  created: ProductDetail & { _raw?: Record<string, unknown> },
  body: CreateProductPayload,
): Promise<LinkedCreateResult | null> {
  if (linkedDrafts.value.length === 0) return null
  const rawVariants = Array.isArray(created._raw?.variants) ? (created._raw.variants as unknown[]) : []
  const variantIds = matchCreatedVariantIds(body.variants ?? [], rawVariants)
  const { targets } = buildLinkedTargets(linkedDrafts.value, linkedContext.value, {
    variantRef: (index) => (variantIds[index] ? { sourceVariantId: variantIds[index]! } : null),
  })
  if (targets.length === 0) return null
  let outcome: LinkedCopiesOutcome
  try {
    const [item] = await productLinksApi.copy([{ sourceProductId: created.id, targets }])
    outcome = item && !item.error ? { groupId: item.groupId, results: item.results } : { groupId: null, results: [] }
  } catch {
    outcome = { groupId: null, results: [] }
  }
  // A branch without an answer is reported as failed (retry never duplicates), never dropped.
  const answered = new Set(outcome.results.map((result) => result.tenantId))
  for (const target of targets) {
    if (!answered.has(target.tenantId)) outcome.results.push({ tenantId: target.tenantId, status: 'FAILED', reason: 'UNEXPECTED' })
  }
  return {
    productId: created.id,
    productName: created.name,
    outcome,
    targets,
    codes: { sku: created.sku, barcode: created.barcode },
  }
}

function viewCreatedProduct() {
  const productIdToOpen = linkedCreateResult.value?.productId
  linkedCreateResult.value = null
  if (productIdToOpen) void router.push(`/pos/products/${productIdToOpen}`)
}
const showManualStockFields = computed(
  () => formState.useStock && !formState.useLotsAndExpirations && !formState.hasVariants,
)
const showLotsSection = computed(
  () => formState.useStock && formState.useLotsAndExpirations && !formState.hasVariants,
)
const showVariantsSection = computed(() => !formState.useLotsAndExpirations)
// Shipping S3: packaging is a sub-resource of the saved product, and services do not ship.
const showPackaging = computed(
  () => !isCreateMode.value && !!product.value && !isService(product.value.type),
)
const packagingVariant = shallowRef<{ id: string; label: string } | null>(null)
const isVariantPackagingOpen = shallowRef(false)

function openVariantPackaging(variant: ProductVariant) {
  packagingVariant.value = { id: variant.id, label: getVariantLabel(variant) }
  isVariantPackagingOpen.value = true
}
const previewEditPublicPriceList = computed(() =>
  productPriceListsList.value.find((priceList) => priceList.name.toUpperCase() === 'PUBLICO'),
)
const previewMainImage = computed(() => {
  if (isCreateMode.value) return null

  return (
    productImagesList.value.find((image) => image.variantId === null && image.isMain) ??
    productImagesList.value.find((image) => image.variantId === null) ??
    productImagesList.value[0] ??
    null
  )
})
const previewPublicPriceCents = computed(() => {
  if (isCreateMode.value) {
    const defaultPriceList = pendingPriceLists.value.find((pl) => isDefaultPriceList(pl.priceListId))
    return defaultPriceList?.priceCents ?? 0
  }

  return previewEditPublicPriceList.value?.priceCents ?? product.value?.priceCents ?? moneyTextToCents(formState.price) ?? 0
})
// D7 (PRODUCTOS-02): margins compare the price without IVA with the NET cost.
const marginTaxes = computed<MarginTaxes>(() => ({
  chargeProductTaxes: formState.chargeProductTaxes,
  ivaRate: formState.ivaRate,
  iepsRate: formState.iepsRate,
}))
const formNetCostCents = computed(() =>
  netPurchaseCostCents({
    mode: formState.purchaseCostMode,
    valueCents: moneyTextToCents(formState.purchaseCost) ?? 0,
    taxes: marginTaxes.value,
  }),
)
const previewCostCents = formNetCostCents
const previewMarginPercent = computed(
  () =>
    computeProductMargin({
      priceCents: previewPublicPriceCents.value,
      netCostCents: formNetCostCents.value,
      taxes: marginTaxes.value,
    })?.percent ?? null,
)
const previewStockTotal = computed(() =>
  productStockTotal({
    type: formState.type,
    useStock: formState.useStock,
    hasVariants: formState.hasVariants,
    useLotsAndExpirations: formState.useLotsAndExpirations,
    isCreateMode: isCreateMode.value,
    formQuantity: formState.quantity,
    pendingVariants: pendingVariants.value,
    variants: variantsList.value,
    variantStockTotal: product.value?.variantStockTotal ?? undefined,
    pendingLots: pendingLots.value,
    lots: lotsList.value,
    savedQuantity: product.value?.quantity ?? undefined,
  }),
)
const previewChecklistItems = computed(() => [
  { label: 'Nombre del producto', done: formState.name.trim().length >= 2, disabled: false },
  { label: 'Precio de venta definido', done: previewPublicPriceCents.value > 0, disabled: false },
  { label: 'Categoría asignada', done: Boolean(formState.categoryId), disabled: false },
  {
    label: isCreateMode.value ? 'Imágenes disponibles después de crear' : 'Al menos una imagen',
    done: !isCreateMode.value && productImagesList.value.length > 0,
    disabled: isCreateMode.value,
  },
])
const previewApplicableChecklistItems = computed(() =>
  previewChecklistItems.value.filter((item) => !item.disabled),
)
const previewCompletedItems = computed(
  () => previewApplicableChecklistItems.value.filter((item) => item.done).length,
)
const previewCompletionPercent = computed(() =>
  Math.round((previewCompletedItems.value / previewApplicableChecklistItems.value.length) * 100),
)
const variantModalTitle = computed(() =>
  editingVariantId.value ? 'Editar variante' : 'Agregar variante',
)
const variantSubmitLabel = computed(() =>
  editingVariantId.value ? 'Guardar variante' : 'Agregar variante',
)

// ── Unsaved changes: the form against a snapshot taken once the load (and its watchers) settled ──
const pristineForm = shallowRef<string | null>(null)
const restoringForm = shallowRef(false)
const savedAt = ref<Date | string | null>(null)
const saveError = ref<string | null>(null)
const leaveAllowed = shallowRef(false)

function snapshotForm() {
  void nextTick(() => { pristineForm.value = JSON.stringify(formState) })
}

function resetCreateState() {
  Object.assign(formState, getDefaultFormState())
  pendingVariants.value = []
  pendingAxes.value = []
  axesError.value = ''
  pendingLots.value = []
  pendingPriceLists.value = []
  isAddPriceListPickerOpen.value = false
  pendingPriceListSelection.value = ''
}

watch(
  () => isCreateMode.value,
  (createMode) => {
    if (createMode) {
      resetCreateState()
      snapshotForm()
    }
  },
  { immediate: true },
)

watch(
  () => product.value,
  (productValue, previousValue) => {
    if (!productValue || isCreateMode.value) return
    if (keepFormOnProductReplace.value) {
      keepFormOnProductReplace.value = false
      const sameForm =
        previousValue != null &&
        JSON.stringify(visibleFormInput(productValue)) === JSON.stringify(visibleFormInput(previousValue))
      if (sameForm) {
        savedAt.value = productValue.updatedAt ?? null
        return
      }
    }
    Object.assign(formState, visibleFormInput(productValue))
    savedAt.value = productValue.updatedAt ?? null
    snapshotForm()
  },
  { immediate: true },
)

const dirtyCount = computed(() => {
  if (pristineForm.value === null) return 0
  const pristine = JSON.parse(pristineForm.value) as Record<string, unknown>
  const current = formState as unknown as Record<string, unknown>
  const keys = new Set([...Object.keys(pristine), ...Object.keys(current)])
  let changed = [...keys].filter((key) => JSON.stringify(current[key]) !== JSON.stringify(pristine[key])).length
  if (isCreateMode.value) {
    changed += pendingVariants.value.length + pendingLots.value.length + pendingAxes.value.length
    // Only priced lists reach the payload (buildFullCreatePayload); the auto-attached zero lists are no change.
    changed += pendingPriceLists.value.filter((pl) => pl.priceCents > 0 || (pl.tierPrices?.length ?? 0) > 0).length
  }
  return changed
})
const isSaving = computed(() => updateMutation.isPending.value || createMutation.isPending.value)
/** A saved product with no edits has nothing to save, so the header and mobile save wait for a change
 * (as Identidad's save bar does). Creating keeps it enabled: the form validates on submit. */
const headerSaveDisabled = computed(
  () => !canSubmitMainForm.value || (!isCreateMode.value && dirtyCount.value === 0),
)

useLeaveGuard(() => dirtyCount.value > 0 && !leaveAllowed.value, {
  description: 'Tienes cambios sin guardar en el producto.',
})

// ── linked-products T3 (S1, S5; handoff 75 §3.3): «En N sucursales», «Varía por sucursal», the jump ──
// GET /products/:id does not carry `linkedBranchCount`, so the detail reads /linked (shared with the
// header popover). A product without a group answers `branches: []` and shows nothing. A
// single-branch user never reads it (S1): every linked read/write below depends on it.
const linkedEnabled = computed(() => !isCreateMode.value && worksInSeveralBranches.value)
const linkedProducts = useLinkedProducts(productId, linkedEnabled)
const linkedOthers = computed(() => linkedProducts.data.value?.branches ?? [])
/** linked-products T4: variant link key → its name here (GET /products/:id `variantLinkKey`). */
function variantNameByLinkKey(linkKey: string): string | null {
  const keys = product.value?.variantLinkKeys ?? {}
  const variantId = Object.keys(keys).find((id) => keys[id] === linkKey)
  const variant = variantId ? variantsList.value.find((item) => item.id === variantId) : undefined
  return variant ? getVariantLabel(variant) : null
}
const linkedFieldContext: LinkedFieldContext & LinkedValueContext = {
  priceListName: (id) => globalPriceListOptions.value.find((list) => list.id === id)?.name ?? null,
  variantName: variantNameByLinkKey,
  variantNameById: (id) => {
    const variant = variantsList.value.find((item) => item.id === id)
    return variant ? getVariantLabel(variant) : null
  },
  categoryName: (id) => categoriesList.value.find((item) => item.id === id)?.name ?? null,
  brandName: (id) => brandsList.value.find((item) => item.id === id)?.name ?? null,
}
const linkedSummary = (keys: readonly string[]) => differingSummary(keys, linkedFieldContext)
// ── linked-products T7 (S5; handoff 75 §8.1): «Historial de sucursales» ──
// Read with the same gate as /linked (a single-branch user never asks, S1). A linked product opens it
// from the «En N sucursales» panel; an unlinked one only shows the header link when it has history.
const linkHistory = useLinkHistory(productId, linkedEnabled)
const linkHistoryOpen = ref(false)
const showLinkHistoryEntry = computed(
  // Only once /linked answered: a linked product still loading must not flash the header link.
  () =>
    linkedEnabled.value &&
    linkedProducts.isSuccess.value &&
    linkedOthers.value.length === 0 &&
    linkHistory.events.value.length > 0,
)
/** Names of the linked branches where any of `keys` has its own value. */
function variesIn(...keys: string[]): string[] {
  return branchesDifferingIn(linkedOthers.value, keys).map((branch) => branch.name)
}
/** T4 (`differingValues`): «Norte: $720.00» for each branch where any of `keys` has its own value. */
function variesValues(...keys: string[]): string[] {
  return branchesDifferingIn(linkedOthers.value, keys).flatMap((branch) => {
    const values = branch.differingValues ?? {}
    const key = keys.find((item) => branch.differingFields.includes(item) && item in values)
    return key ? [`${branch.name}: ${linkedValueText(key, values[key], linkedFieldContext)}`] : []
  })
}

// ── linked-products T4 (S4, handoff 75 §5, §7): «¿Aplicar también en otras sucursales?» ──
// Every save of this product (fields, prices, variants, archive) goes through the flow; a product
// that is not linked saves exactly as before. Sections reach it with inject.
const linkedApply = useLinkedApply({
  productId: () => productIdOrEmpty.value,
  // Not known yet (/linked loading or failed): the save waits for it, bounded, so the ask is
  // never skipped silently; when it cannot be checked the flow saves here with a notice.
  isLinked: () => {
    if (!linkedEnabled.value) return false
    const known = linkedProducts.data.value
    if (known) return known.branches.length > 0
    return linkedProducts.check().then(
      (linked) => linked.branches.length > 0,
      () => null,
    )
  },
  currentBranchName: () => currentBranchName.value || 'esta sucursal',
  canReadCost: () => canViewCost.value,
  context: () => linkedFieldContext,
  onApplied: () => {
    void queryClient.invalidateQueries({ queryKey: productQueryKeys.detail(tenantId.value, productIdOrEmpty.value) })
  },
})
provideLinkedApply(linkedApply)
// ── linked-products T6 (owner L9): «Aplicar imágenes en…» ──
// Photos keep saving at once; the button applies only `images`, as an already-saved, explicit edit
// (with «No preguntar» it still opens the dialog). The images before any change of this visit are
// read once (preview of `images`, read-only) so a branch that still has them is not «own».
const canApplyLinkedImages = computed(
  () => !isCreateMode.value && linkedOthers.value.some((branch) => branch.access === 'EDIT'),
)
const linkedImagesChanged = ref(false)
const linkedImagesBusy = ref(false)
const linkedImagesBefore = shallowRef<unknown>(undefined)
let linkedImagesBeforeLoading = false
const imagesFingerprint = computed(() =>
  productImages.value
    ? JSON.stringify(productImages.value.map((image) => [image.id, image.variantId, image.isMain, image.sortOrder]))
    : null,
)
watch(imagesFingerprint, (next, previous) => {
  if (previous != null && next != null && next !== previous) linkedImagesChanged.value = true
})
async function loadLinkedImagesBefore() {
  if (linkedImagesBefore.value !== undefined || linkedImagesBeforeLoading || linkedImagesChanged.value) return
  linkedImagesBeforeLoading = true
  try {
    const preview = await productLinksApi.preview(productIdOrEmpty.value, ['images'])
    if (!linkedImagesChanged.value && 'images' in preview.source.values) linkedImagesBefore.value = preview.source.values.images
  } catch {
    // Without it the dialog still works: every branch with other photos reads as its own.
  } finally {
    linkedImagesBeforeLoading = false
  }
}
watch(
  () => canApplyLinkedImages.value && activeTask.value === 'presentations',
  (ready) => {
    if (ready) void loadLinkedImagesBefore()
  },
  { immediate: true },
)
async function applyLinkedImages() {
  if (linkedImagesBusy.value) return
  linkedImagesBusy.value = true
  const previousResults = linkedApply.state.results
  try {
    await linkedApply.run({
      changes: ['images'],
      explicit: true,
      title: '¿Aplicar las imágenes también en otras sucursales?',
      applyVerb: 'Aplicar en',
      ...(linkedImagesBefore.value !== undefined ? { before: { images: linkedImagesBefore.value } } : {}),
    })
  } finally {
    linkedImagesBusy.value = false
  }
  // Applied somewhere: these photos are now the shared ones.
  const results = linkedApply.state.results
  if (results !== previousResults && results.some((row) => row.view.tone === 'success')) {
    linkedImagesChanged.value = false
    linkedImagesBefore.value = undefined
    void loadLinkedImagesBefore()
  }
}
const linkedImagesProps = computed(() =>
  canApplyLinkedImages.value ? { changed: linkedImagesChanged.value, busy: linkedImagesBusy.value } : null,
)

/** The preference line of the «En N sucursales» panel, and its dialog. */
const linkedPreference = useLinkedApplyPreference(false)
const linkedPreferenceOpen = ref(false)
const linkedPreferenceLabel = computed(() => LINKED_APPLY_MODE_LABELS[linkedPreference.query.data.value?.applyMode ?? 'ASK'])
watch(
  () => linkedOthers.value.length > 0,
  (linked) => {
    if (linked) void linkedPreference.read()
  },
  { immediate: true },
)
/** Bumped when a linked save is cancelled, so inline price inputs drop the unsaved draft. */
const linkedCancelTick = ref(0)

// ── linked-products T5 (S5; handoff 75 §6.3–§6.5): unlink, pair variants, «No son el mismo» ──
// From the «En N sucursales» panel. Unlinking needs update:Product here; pairing needs it here and
// there (branches with EDIT access). Dismissals are read only for who works in several branches.
const linkedOtherNames = computed(() => linkedOthers.value.map((branch) => branch.name))
const canUnlinkHere = computed(() => !isCreateMode.value && canUpdateProduct.value && linkedOthers.value.length > 0)
const unlinkOpen = ref(false)
async function refreshAfterLinkChange() {
  const tenant = tenantId.value
  const id = productIdOrEmpty.value
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: productQueryKeys.linkedAll(tenant) }),
    queryClient.invalidateQueries({ queryKey: productQueryKeys.detail(tenant, id) }),
    queryClient.invalidateQueries({ queryKey: productQueryKeys.variants(tenant, id) }),
    queryClient.invalidateQueries({ queryKey: productQueryKeys.paginated(tenant) }),
    queryClient.invalidateQueries({ queryKey: productQueryKeys.linkSuggestionsAll(tenant), refetchType: 'none' }),
    queryClient.invalidateQueries({ queryKey: productQueryKeys.linkHistory(tenant, id) }),
  ])
}
function onUnlinked(outcome: { alreadyUnlinked: boolean }) {
  void refreshAfterLinkChange()
  // 404 PRODUCT_NOT_LINKED: it was already out; the refresh says so without a message.
  if (!outcome.alreadyUnlinked) {
    toast.add({ title: 'Se desvinculó de las demás sucursales', description: 'No cambió ningún dato en ninguna sucursal.', color: 'success' })
  }
}
const pairingOpen = ref(false)
const pairingBranches = computed<PairingBranch[]>(() => {
  if (!product.value?.hasVariants) return []
  const keys = product.value.variantLinkKeys ?? {}
  const here = variantsList.value.map((variant) => ({
    id: variant.id,
    name: getVariantLabel(variant),
    sku: variant.sku,
    barcode: variant.barcode,
    variantLinkKey: keys[variant.id] ?? null,
  }))
  if (here.length === 0) return []
  return linkedOthers.value
    .filter((branch) => branch.access === 'EDIT' && (branch.stock?.variants.length ?? 0) > 0)
    .map((branch) => ({ tenantId: branch.tenantId, name: branch.name, model: pairingFromLinked(here, branch) }))
})
const canPairVariants = computed(() => !isCreateMode.value && canUpdateProduct.value && pairingBranches.value.length > 0)
function onPaired(pairedTenantId: string) {
  void refreshAfterLinkChange()
  const name = linkedOthers.value.find((branch) => branch.tenantId === pairedTenantId)?.name ?? 'la otra sucursal'
  toast.add({ title: `Parejas guardadas con ${name}`, color: 'success' })
}
const asSaved = (promise: Promise<unknown>) => promise.then(() => true, () => false)
const linkedPriceListVaries = computed<Record<string, string[]>>(() => {
  const byList: Record<string, string[]> = {}
  for (const list of globalPriceListOptions.value) {
    const keys = [`priceList:${list.id}`, ...(list.isDefault ? ['priceCents'] : [])]
    const names = variesIn(...keys)
    if (names.length > 0) byList[list.id] = names
  }
  return byList
})
const linkedPriceListValues = computed<Record<string, string[]>>(() => {
  const byList: Record<string, string[]> = {}
  for (const list of globalPriceListOptions.value) {
    const values = variesValues(`priceList:${list.id}`, ...(list.isDefault ? ['priceCents'] : []))
    if (values.length > 0) byList[list.id] = values
  }
  return byList
})
/** Unsaved changes are lost when the working branch changes: ask first, like leaving the page. */
async function confirmBranchSwitch(): Promise<boolean> {
  if (dirtyCount.value === 0) return true
  return confirmLeave({
    title: '¿Cambiar de sucursal sin guardar?',
    description: 'Tienes cambios sin guardar en el producto. Si cambias de sucursal, se pierden.',
    confirmLabel: 'Cambiar sin guardar',
  })
}
const tenantName = (id: string) => authStore.memberships?.find((tenant) => tenant.id === id)?.name ?? ''
const jumpFrom = computed(() => {
  const query = route.query ?? {}
  const from = typeof query.desde === 'string' ? query.desde : ''
  const fromProductId = typeof query.desdeProducto === 'string' ? query.desdeProducto : ''
  if (!from || !fromProductId || from === tenantId.value || !tenantName(from)) return null
  return { tenantId: from, productId: fromProductId, name: tenantName(from) }
})
const jumpDismissed = ref(false)
watch(productId, () => {
  jumpDismissed.value = false
})
const jumpBack = useOpenInBranch()
function goBackToBranch() {
  const from = jumpFrom.value
  if (!from) return
  void jumpBack.openInBranch({ tenantId: from.tenantId, productId: from.productId }, { replace: true, beforeSwitch: confirmBranchSwitch })
}

watch(
  () => variantsList.value,
  (nextVariants) => {
    if (!variantDetailModalVariant.value) return

    const nextVariant = nextVariants.find((item) => item.id === variantDetailModalVariant.value?.id)
    if (!nextVariant) {
      isVariantDetailModalOpen.value = false
      variantDetailModalVariant.value = null
      return
    }

    variantDetailModalVariant.value = nextVariant
  },
  { immediate: true },
)

watch(
  () => isVariantDetailModalOpen.value,
  (isOpen) => {
    if (!isOpen) {
      variantDetailModalVariant.value = null
    }
  },
)

// Auto-attach ALL global price lists in create mode
watch(
  () => globalPriceListOptions.value,
  (lists) => {
    if (!isCreateMode.value || lists.length === 0) return
    if (pendingPriceLists.value.length > 0) return

    for (const gpl of lists) {
      addPendingPriceList(gpl.id, 0)
    }
  },
  { immediate: true },
)

watch(
  () => formState.type,
  (type, previousType) => {
    // Descartar puts back a consistent snapshot: no defaults to force, nothing to warn about.
    if (restoringForm.value) return
    // SERVICE: force inventory defaults (stock/lots off, qty 0) and clear
    // pendingLots only. NEVER force hasVariants=false and NEVER clear
    // pendingVariants / pendingPriceLists — services support variants
    // (dog-walk durations, etc) per the backend handoff.
    if (type === 'SERVICE') {
      formState.useStock = false
      formState.useLotsAndExpirations = false
      formState.quantity = 0
      formState.minQuantity = 0
      pendingLots.value = []
    }

    // In edit mode, switching types needs explicit warnings. The backend will
    // also surface PRODUCT_TYPE_CHANGE_BLOCKED if a type change can't be
    // honored (handled in mapDomainError below).
    if (previousType && previousType !== type) {
      if (type === 'PRODUCT' && previousType === 'SERVICE') {
        toast.add({
          title: 'Cambiaste a producto',
          description:
            'Después de guardar, agrega existencias y costos nuevamente. La información de servicio no se traslada.',
          color: 'warning',
        })
      } else if (type === 'SERVICE' && previousType === 'PRODUCT') {
        const hadStock = !!product.value?.useStock
        const hadLots = !!product.value?.useLotsAndExpirations
        if (hadStock || hadLots) {
          // SERVICE drops stock/lots on the wire; warn via openConfirm so the
          // user can cancel the type change before save.
          openConfirm(
            'Al cambiar a Servicio se perderán las existencias y lotes actuales. ¿',
            () => {
              /* keep the change */
            },
          )
        }
      }
    }
  },
)

// When useStock is unchecked → force lots off, qty to 0
watch(
  () => formState.useStock,
  (val) => {
    if (!val) {
      formState.useLotsAndExpirations = false
      formState.quantity = 0
      formState.minQuantity = 0
    }
  },
)

// When hasVariants is true → force lots off, qty to 0
watch(
  () => formState.hasVariants,
  (val) => {
    if (val) {
      formState.useLotsAndExpirations = false
      formState.quantity = 0
      formState.minQuantity = 0
    }
  },
)

// When lots is on → quantity must be 0 (stock lives in lots)
watch(
  () => formState.useLotsAndExpirations,
  (val) => {
    if (val) {
      formState.quantity = 0
    }
  },
)

function mapDomainError(error: AxiosError<DomainApiError>): string {
  const response = error.response?.data
  if (!response) return 'No pudimos completar la operación. Reintenta en unos segundos.'
  // SAT_KEY_NOT_FOUND surfaces as a field-level error under the
  // SatKeySelect (mirrors ProductsView's `ProductFormErrors.satKey`
  // mapping for the slideover path).
  if (response.error === 'SAT_KEY_NOT_FOUND') {
    satKeyError.value = response.message ?? 'Clave SAT inválida.'
  } else {
    satKeyError.value = ''
  }
  const stockMessage = productStockError(error)?.message
  if (stockMessage) return stockMessage
  const backorderMessage = backorderVariantBlockMessage(error)
  if (backorderMessage) return backorderMessage
  const variantDeleteMessage = backorderVariantDeleteMessage(error)
  if (variantDeleteMessage) return variantDeleteMessage
  const axisMessage = variantAxisErrorMessage(error)
  if (axisMessage) return axisMessage
  return response.message
    ? translateServerMessage(response.message)
    : 'No pudimos completar la operación. Reintenta en unos segundos.'
}

function handleBack() {
  void router.push('/pos/products')
}

function resetCategoryForm() {
  categoryState.name = ''
  categoryCreateError.value = ''
  categoryExistingName.value = ''
}

function resetBrandForm() {
  brandState.name = ''
  brandCreateError.value = ''
  brandExistingName.value = ''
}

function resetVariantForm() {
  variantFormError.value = ''
  Object.assign(variantState, {
    option: '',
    customOption: '',
    value: '',
    axisValues: axisNames.value.map(() => ''),
    sku: '',
    barcode: '',
    quantity: 0,
    minQuantity: 0,
    purchaseCost: '',
  })
  editingVariantId.value = null
}

/** Resolve the effective variant option on submit — maps the custom sentinel to
 *  its free-text value. Returns an empty string when the custom field is empty. */
function resolveVariantOption(option: string, customOption: string | undefined): string {
  if (option === CUSTOM_VARIANT_OPTION_VALUE) return customOption?.trim() ?? ''
  return option
}

/** Normalize an existing variant option for the form — non-catalog SERVICE values
 *  map to the custom sentinel so editing a custom option round-trips. */
function resolveOptionForForm(option: string): { option: string; customOption: string } {
  const isCustom =
    isService(formState.type) &&
    option.length > 0 &&
    !(SERVICE_VARIANT_OPTIONS as readonly string[]).includes(option)
  return isCustom
    ? { option: CUSTOM_VARIANT_OPTION_VALUE, customOption: option }
    : { option, customOption: '' }
}

function resetLotForm() {
  Object.assign(lotState, {
    lotNumber: '',
    quantity: 0,
    manufactureDate: '',
    expirationDate: '',
  })
}

function buildFullCreatePayload(formValues: MainFormValues): CreateProductPayload {
  const base = toCreatePayload(formValues)

  // Sync product-level priceCents with the PUBLICO price list price.
  // In the full editor, formState.price is never rendered (stays at 0),
  // so we derive priceCents from the PUBLICO pending price list — the single
  // source of truth for the default sale price (matches edit-mode behavior).
  const publicoPriceList = pendingPriceLists.value.find((pl) => isDefaultPriceList(pl.priceListId))
  if (publicoPriceList) {
    base.priceCents = publicoPriceList.priceCents
  }

  // Handoff 68: the axes in order, and one option per axis on every variant (the name is composed).
  const withAxes = formValues.hasVariants && pendingAxes.value.length > 0
  if (withAxes) base.axes = pendingAxes.value.map((axis) => ({ name: axis.name }))

  // Inline variants
  if (formValues.hasVariants && pendingVariants.value.length > 0) {
    const showInventory = inventoryFieldsVisible(formValues.type)
    base.variants = pendingVariants.value.map((v) => ({
      ...(withAxes
        ? { options: pendingAxes.value.map((axis) => ({ axis: axis.name, value: (v.axisValues?.[axis.key] ?? '').trim() })) }
        : v.option
          ? { option: v.option, value: v.value || undefined }
          : // D1: a variant without option (its last axis removed) is created by its name.
            { name: v.value.trim() }),
      ...(showInventory && v.sku ? { sku: v.sku } : {}),
      ...(showInventory && v.barcode ? { barcode: v.barcode } : {}),
      quantity: showInventory ? v.quantity : 0,
      minQuantity: showInventory ? v.minQuantity : 0,
      ...(v.purchaseNetCostCents != null ? { purchaseNetCostCents: v.purchaseNetCostCents } : {}),
    }))
  }

  // Inline lots
  if (formValues.useStock && formValues.useLotsAndExpirations && !formValues.hasVariants && pendingLots.value.length > 0) {
    base.lots = pendingLots.value.map((l) => ({
      lotNumber: l.lotNumber,
      quantity: l.quantity,
      expirationDate: l.expirationDate,
      ...(l.manufactureDate ? { manufactureDate: l.manufactureDate } : {}),
    }))
  }

  // Inline price lists — only include lists with non-zero price or tier prices
  // (backend auto-creates all lists with default values, so only send overrides)
  if (pendingPriceLists.value.length > 0) {
    const overrides = pendingPriceLists.value
      .filter((pl) => pl.priceCents > 0 || pl.tierPrices.length > 0)
      .map((pl) => ({
        priceListId: pl.priceListId,
        priceCents: pl.priceCents,
        ...(pl.tierPrices.length > 0 ? { tierPrices: pl.tierPrices } : {}),
      }))

    if (overrides.length > 0) {
      base.priceLists = overrides
    }
  }

  return base
}

const createMutation = useMutation({
  mutationFn: async (payload: MainFormValues) => {
    const fullPayload = buildFullCreatePayload(payload)
    const createdProduct = await productApi.create(fullPayload)
    linkedCreateResult.value = null

    // Step 4 (per backend guide): update variant prices after creation.
    // The backend auto-creates variantPrices at 0 for each variant × price list.
    // We need to use the IDs from the raw response to set the prices configured locally.
    const rawVariants = (createdProduct._raw?.variants ?? []) as Array<{
      id: string
      option: string | null
      value: string | null
      name: string | null
      sku: string | null
      variantPrices: Array<{
        id: string
        priceListId: string
        priceListName: string
        priceCents: number
      }>
    }>

    // Take a snapshot of pending variants BEFORE they get cleared
    const localVariantsSnapshot = pendingVariants.value.map((pv) => ({
      ...pv,
      variantPrices: pv.variantPrices.map((vp) => ({ ...vp, tierPrices: [...vp.tierPrices] })),
    }))

    if (rawVariants.length > 0 && localVariantsSnapshot.length > 0) {
      const variantPriceUpdates: Promise<unknown>[] = []

      for (const createdVariant of rawVariants) {
        const localVariant = localVariantsSnapshot.find((pv) => {
          if (pv.sku && createdVariant.sku && pv.sku.toUpperCase() === createdVariant.sku.toUpperCase()) return true
          if (pv.option === createdVariant.option && pv.value === createdVariant.value) return true
          if (pv.value === createdVariant.name) return true
          return false
        })

        if (!localVariant?.variantPrices?.length) continue

        for (const localPrice of localVariant.variantPrices) {
          if (localPrice.priceCents === 0 && localPrice.tierPrices.length === 0) continue

          const createdVarPrice = createdVariant.variantPrices?.find(
            (vp) => vp.priceListName === localPrice.priceListName,
          )

          if (!createdVarPrice) continue

          variantPriceUpdates.push(
            productApi.upsertVariantPrice(
              createdProduct.id,
              createdVariant.id,
              createdVarPrice.priceListId,
              {
                priceCents: localPrice.priceCents,
                ...(localPrice.tierPrices.length > 0 ? { tierPrices: localPrice.tierPrices } : {}),
              },
            ),
          )
        }
      }

      if (variantPriceUpdates.length > 0) {
        await Promise.allSettled(variantPriceUpdates)
      }
    }

    // linked-products T2: the source is saved (with its variant prices); now the other branches.
    linkedCreateResult.value = await copyToLinkedBranches(createdProduct, fullPayload)

    return createdProduct
  },
  onMutate: () => {
    saveError.value = null
  },
  onSuccess: async (createdProduct) => {
    satKeyError.value = ''
    leaveAllowed.value = true
    pendingVariants.value = []
    pendingLots.value = []
    pendingPriceLists.value = []

    toast.add({
      title: 'Producto creado',
      description: 'El producto se creó correctamente.',
      color: 'success',
    })

    await queryClient.invalidateQueries({ queryKey: productQueryKeys.paginated(tenantId.value) })
    // With other branches the per-branch results open first; «Ver producto» continues.
    if (linkedCreateResult.value) return
    await router.push(`/pos/products/${createdProduct.id}`)
  },
  onError: (error) => {
    const message = showDuplicateCodeError(error) ?? mapDomainError(error as AxiosError<DomainApiError>)
    saveError.value = message
    toast.add({ title: 'Error al crear producto', description: message, color: 'error' })
  },
})

const updateMutation = useMutation({
  mutationFn: (payload: UpdateProductPayload) => {
    if (!productId.value) throw new Error('Missing product id')
    return productApi.update(productId.value, payload)
  },
  onMutate: () => {
    clearStockErrors()
    saveError.value = null
  },
  onSuccess: async () => {
    satKeyError.value = ''
    savedAt.value = new Date()
    toast.add({
      title: 'Producto actualizado',
      description: 'Los cambios se guardaron correctamente.',
      color: 'success',
    })

    if (!productId.value) return

    // WU5 REQ-18: catalog-only product PATCH invalidates ONLY detail; mixed
    // changes retain the pre-existing invalidation set — catalog adds none.
    const invalidateKeys = lastSaveCatalogOnly.value
      ? [productQueryKeys.detail(tenantId.value, productId.value)]
      : [
          productQueryKeys.paginated(tenantId.value),
          productQueryKeys.detail(tenantId.value, productId.value),
          productQueryKeys.priceLists(tenantId.value, productId.value),
          productQueryKeys.variants(tenantId.value, productId.value),
        ]
    await Promise.all(invalidateKeys.map((key) => queryClient.invalidateQueries({ queryKey: key })))
  },
  onError: (error) => {
    const code = (error as AxiosError<DomainApiError>)?.response?.data?.error
    const message =
      showStockError(error) ??
      showDuplicateCodeError(error) ??
      (code === 'PRODUCT_HAS_VARIANTS'
        ? 'No puedes desactivar las variantes mientras el producto tenga variantes. Elimínalas primero.'
        : mapDomainError(error as AxiosError<DomainApiError>))
    saveError.value = message
    toast.add({ title: 'Error al actualizar producto', description: message, color: 'error' })
  },
})

const createCategoryMutation = useMutation({
  mutationFn: (name: string) => productApi.createCategory({ name }),
  onMutate: () => {
    categoryCreateError.value = ''
    categoryExistingName.value = ''
  },
  onSuccess: async (category) => {
    formState.categoryId = category.id
    isCategoryModalOpen.value = false
    resetCategoryForm()

    toast.add({
      title: 'Categoría creada',
      description: `La categoría ${category.name} ya está disponible para seleccionar.`,
      color: 'success',
    })

    await queryClient.invalidateQueries({ queryKey: productQueryKeys.categories(tenantId.value) })
  },
  onError: (error) => {
    const existing = existingCatalogNameError(error, 'category')
    if (existing) {
      categoryCreateError.value = existing.message
      categoryExistingName.value = findCatalogEntryByName(categoriesList.value, existing.name) ? existing.name : ''
      return
    }
    const message = mapDomainError(error as AxiosError<DomainApiError>)
    categoryCreateError.value = message
    toast.add({ title: 'Error al crear categoría', description: message, color: 'error' })
  },
})

const createBrandMutation = useMutation({
  mutationFn: (name: string) => productApi.createBrand({ name }),
  onMutate: () => {
    brandCreateError.value = ''
    brandExistingName.value = ''
  },
  onSuccess: async (brand) => {
    formState.brandId = brand.id
    isBrandModalOpen.value = false
    resetBrandForm()

    toast.add({
      title: 'Marca creada',
      description: `La marca ${brand.name} ya está disponible para seleccionar.`,
      color: 'success',
    })

    await queryClient.invalidateQueries({ queryKey: productQueryKeys.brands(tenantId.value) })
  },
  onError: (error) => {
    const existing = existingCatalogNameError(error, 'brand')
    if (existing) {
      brandCreateError.value = existing.message
      brandExistingName.value = findCatalogEntryByName(brandsList.value, existing.name) ? existing.name : ''
      return
    }
    const message = mapDomainError(error as AxiosError<DomainApiError>)
    brandCreateError.value = message
    toast.add({ title: 'Error al crear marca', description: message, color: 'error' })
  },
})

function pickExistingCategory() {
  const entry = findCatalogEntryByName(categoriesList.value, categoryExistingName.value)
  if (!entry) return
  formState.categoryId = entry.id
  closeCreateCategoryModal()
}

function pickExistingBrand() {
  const entry = findCatalogEntryByName(brandsList.value, brandExistingName.value)
  if (!entry) return
  formState.brandId = entry.id
  closeCreateBrandModal()
}

const createVariantMutation = useMutation({
  mutationFn: (payload: CreateVariantPayload) =>
    productApi.createVariant(productIdOrEmpty.value, payload),
  onSuccess: async (created) => {
    resetVariantForm()
    isVariantModalOpen.value = false
    // linked-products T4: a new variant exists only after saving, so `addVariant` asks afterwards
    // (stock 0 there; «Ahora no» keeps it only here).
    if (created?.id) {
      void linkedApply.run({
        changes: [`addVariant:${created.id}`],
        title: `¿Agregar la variante ${created.name} también en otras sucursales?`,
        applyVerb: 'Agregar en',
      })
    }

    toast.add({
      title: 'Variante creada',
      description: 'La variante se creó correctamente.',
      color: 'success',
    })

    await Promise.all([
      queryClient.invalidateQueries({ queryKey: productQueryKeys.detail(tenantId.value, productIdOrEmpty.value) }),
      queryClient.invalidateQueries({
        queryKey: productQueryKeys.variants(tenantId.value, productIdOrEmpty.value),
      }),
    ])
  },
  onError: (error) => {
    const message = mapDomainError(error as AxiosError<DomainApiError>)
    toast.add({ title: 'Error al crear variante', description: message, color: 'error' })
  },
})

const updateVariantMutation = useMutation({
  mutationFn: (payload: { variantId: string; values: UpdateVariantPayload }) =>
    productApi.updateVariant(productIdOrEmpty.value, payload.variantId, payload.values),
  onSuccess: async () => {
    resetVariantForm()
    isVariantModalOpen.value = false

    toast.add({
      title: 'Variante actualizada',
      description: 'La variante se actualizó correctamente.',
      color: 'success',
    })

    await Promise.all([
      queryClient.invalidateQueries({ queryKey: productQueryKeys.detail(tenantId.value, productIdOrEmpty.value) }),
      queryClient.invalidateQueries({
        queryKey: productQueryKeys.variants(tenantId.value, productIdOrEmpty.value),
      }),
    ])
  },
  onError: (error) => {
    const message = mapDomainError(error as AxiosError<DomainApiError>)
    toast.add({ title: 'Error al actualizar variante', description: message, color: 'error' })
  },
})

const deleteVariantMutation = useMutation({
  mutationFn: (variantId: string) => productApi.removeVariant(productIdOrEmpty.value, variantId),
  onSuccess: async () => {
    toast.add({
      title: 'Variante eliminada',
      description: 'La variante fue eliminada correctamente.',
      color: 'success',
    })

    await Promise.all([
      queryClient.invalidateQueries({ queryKey: productQueryKeys.detail(tenantId.value, productIdOrEmpty.value) }),
      queryClient.invalidateQueries({
        queryKey: productQueryKeys.variants(tenantId.value, productIdOrEmpty.value),
      }),
    ])
  },
  onError: (error) => {
    const message = mapDomainError(error as AxiosError<DomainApiError>)
    toast.add({ title: 'Error al eliminar variante', description: message, color: 'error' })
  },
})

const createLotMutation = useMutation({
  mutationFn: (payload: CreateLotPayload) => productApi.createLot(productIdOrEmpty.value, payload),
  onSuccess: async () => {
    resetLotForm()
    isLotModalOpen.value = false
    toast.add({
      title: 'Lote creado',
      description: 'El lote se creó correctamente.',
      color: 'success',
    })

    await Promise.all([
      queryClient.invalidateQueries({ queryKey: productQueryKeys.detail(tenantId.value, productIdOrEmpty.value) }),
      queryClient.invalidateQueries({ queryKey: productQueryKeys.lots(tenantId.value, productIdOrEmpty.value) }),
    ])
  },
  onError: (error) => {
    const message = mapDomainError(error as AxiosError<DomainApiError>)
    toast.add({ title: 'Error al crear lote', description: message, color: 'error' })
  },
})

const deleteLotMutation = useMutation({
  mutationFn: (lotId: string) => productApi.removeLot(productIdOrEmpty.value, lotId),
  onMutate: () => {
    stockErrors.lots = ''
  },
  onSuccess: async () => {
    toast.add({
      title: 'Lote eliminado',
      description: 'El lote fue eliminado correctamente.',
      color: 'success',
    })

    await Promise.all([
      queryClient.invalidateQueries({ queryKey: productQueryKeys.detail(tenantId.value, productIdOrEmpty.value) }),
      queryClient.invalidateQueries({ queryKey: productQueryKeys.lots(tenantId.value, productIdOrEmpty.value) }),
    ])
  },
  onError: (error) => {
    const message = showStockError(error) ?? mapDomainError(error as AxiosError<DomainApiError>)
    toast.add({ title: 'Error al eliminar lote', description: message, color: 'error' })
  },
})

// PRODUCTOS-08 (handoff 58): an archived product is still readable here (sales and kardex link to it);
// the banner says so and, with update:Product, restores it.
const isArchived = computed(() => !isCreateMode.value && Boolean(product.value?.archivedAt))
const restoreMutation = useMutation({
  mutationFn: () => productApi.restore(productIdOrEmpty.value),
  onSuccess: async () => {
    toast.add({
      title: 'Producto restaurado',
      description: 'Vuelve a estar disponible para la venta.',
      color: 'success',
    })
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: productQueryKeys.detail(tenantId.value, productIdOrEmpty.value) }),
      queryClient.invalidateQueries({ queryKey: productQueryKeys.paginated(tenantId.value) }),
    ])
  },
  onError: (error) => {
    toast.add({
      title: 'No se pudo restaurar el producto',
      description: mapDomainError(error as AxiosError<DomainApiError>),
      color: 'error',
    })
  },
})

function openCreateCategoryModal() {
  categoryCreateError.value = ''
  isCategoryModalOpen.value = true
}

function closeCreateCategoryModal() {
  isCategoryModalOpen.value = false
  resetCategoryForm()
}

function openCreateBrandModal() {
  brandCreateError.value = ''
  isBrandModalOpen.value = true
}

function closeCreateBrandModal() {
  isBrandModalOpen.value = false
  resetBrandForm()
}

/**
 * New product: adding a variant or an axis turns variants on, like the «Tiene variantes» switch (whose
 * watcher zeroes the stock). With stock typed, it asks first, as the first variant of a saved product does.
 */
async function ensureVariantsOn(): Promise<boolean> {
  if (!isCreateMode.value || formState.hasVariants) return true
  if (formState.useStock && formState.quantity > 0) {
    const ok = await useConfirm().confirm({
      title: '¿Activar variantes?',
      description: 'El stock actual pasa a 0.',
      confirmLabel: 'Activar variantes',
      cancelLabel: 'Cancelar',
      tone: 'danger',
    })
    if (!ok) return false
  }
  formState.hasVariants = true
  return true
}

async function openAddVariantModal() {
  if (!(await ensureVariantsOn())) return
  resetVariantForm()
  isVariantModalOpen.value = true
}

function openEditVariantModal(variantId: string) {
  if (isCreateMode.value) {
    const pending = pendingVariants.value.find((v) => v._localId === variantId)
    if (!pending) return

    editingVariantId.value = pending._localId
    const { option, customOption } = resolveOptionForForm(pending.option)
    Object.assign(variantState, {
      option,
      customOption,
      value: pending.value,
      axisValues: editorAxes.value.map((axis) => pending.axisValues?.[axis.key] ?? ''),
      sku: pending.sku,
      barcode: pending.barcode,
      quantity: pending.quantity,
      minQuantity: pending.minQuantity,
      purchaseCost: pending.purchaseNetCostCents != null
        ? centsToDecimalInput(pending.purchaseNetCostCents)
        : '',
    })

    isVariantModalOpen.value = true
    return
  }

  const variant = variantsList.value.find((item) => item.id === variantId)
  if (!variant) return

  editingVariantId.value = variant.id
  const { option, customOption } = resolveOptionForForm(variant.option ?? '')
  Object.assign(variantState, {
    option,
    customOption,
    value: variant.value ?? variant.name,
    axisValues: variantValuesFor(variant, axisNames.value),
    sku: variant.sku ?? '',
    barcode: variant.barcode ?? '',
    quantity: variant.quantity,
    minQuantity: variant.minQuantity ?? 0,
    // D3: without read:ProductCost the stored cost is never shown.
    purchaseCost: canViewCost.value && variant.purchaseNetCostCents != null
      ? centsToDecimalInput(variant.purchaseNetCostCents)
      : '',
  })

  isVariantModalOpen.value = true
}

function openPendingVariantDetailModal(variantId: string) {
  const variant = pendingVariants.value.find((v) => v._localId === variantId)
  if (!variant) return

  // Ensure variant has prices for ALL current pending price lists
  for (const pl of pendingPriceLists.value) {
    if (!variant.variantPrices.some((vp) => vp.priceListId === pl.priceListId)) {
      variant.variantPrices.push({
        priceListId: pl.priceListId,
        priceListName: pl.priceListName,
        priceCents: 0,
        tierPrices: [],
      })
    }
  }

  pendingVariantDetailId.value = variant._localId
  pendingVariantDetailState.sku = variant.sku
  pendingVariantDetailState.barcode = variant.barcode
  pendingVariantDetailState.quantity = variant.quantity
  pendingVariantDetailState.minQuantity = variant.minQuantity
  pendingVariantDetailState.purchaseCost =
    variant.purchaseNetCostCents != null ? centsToDecimalInput(variant.purchaseNetCostCents) : ''
  pendingVariantDetailState.prices = variant.variantPrices.map((vp) => ({
    priceListId: vp.priceListId,
    priceListName: vp.priceListName,
    priceCents: vp.priceCents,
    tierPrices: vp.tierPrices.map((t) => ({ ...t })),
  }))

  isPendingVariantDetailModalOpen.value = true
}

function closePendingVariantDetailModal() {
  isPendingVariantDetailModalOpen.value = false
  pendingVariantDetailId.value = null
  pendingVariantDetailState.sku = ''
  pendingVariantDetailState.barcode = ''
  pendingVariantDetailState.quantity = 0
  pendingVariantDetailState.minQuantity = 0
  pendingVariantDetailState.purchaseCost = ''
  pendingVariantDetailState.prices = []
  pendingVariantCostError.value = null
}

function savePendingVariantDetailModal() {
  const variantId = pendingVariantDetailId.value
  if (!variantId) return

  const index = pendingVariants.value.findIndex((v) => v._localId === variantId)
  if (index === -1) return

  const updated = pendingVariants.value[index]!
  updated.sku = pendingVariantDetailState.sku
  updated.barcode = pendingVariantDetailState.barcode
  updated.quantity = Math.max(0, Math.trunc(pendingVariantDetailState.quantity))
  updated.minQuantity = Math.max(0, Math.trunc(pendingVariantDetailState.minQuantity))
  // A blank cost keeps no own cost; one that does not read blocks the save.
  const cost = pendingVariantDetailState.purchaseCost.trim()
  const costResult = cost ? parseMoneyInput(cost) : null
  pendingVariantCostError.value = costResult && 'error' in costResult ? costResult.error : null
  if (pendingVariantCostError.value) return
  updated.purchaseNetCostCents = costResult && 'cents' in costResult ? costResult.cents : null
  updated.variantPrices = pendingVariantDetailState.prices.map((vp) => ({
    priceListId: vp.priceListId,
    priceListName: vp.priceListName,
    priceCents: vp.priceCents,
    tierPrices: vp.tierPrices.map((t) => ({ ...t })),
  }))

  const publicPrice = updated.variantPrices.find((vp) => vp.priceListName === 'PUBLICO')
  if (publicPrice) {
    updated.publicPriceCents = publicPrice.priceCents
  }

  closePendingVariantDetailModal()
}

const pendingVariantTierPriceListName = computed(() => {
  const id = pendingVariantTierPriceListId.value
  if (!id) return ''
  const target = pendingVariantDetailState.prices.find((p) => p.priceListId === id)
  return target?.priceListName ?? ''
})

const pendingVariantDetailName = computed(() => {
  const id = pendingVariantDetailId.value
  if (!id) return ''
  const variant = pendingVariants.value.find((v) => v._localId === id)
  if (!variant) return ''
  return variant.option ? `${variant.value}` : variant.value
})

function openPendingVariantTierPricesModal(priceListId: string) {
  const target = pendingVariantDetailState.prices.find((p) => p.priceListId === priceListId)
  if (!target) return

  pendingVariantTierPriceListId.value = priceListId
  pendingVariantTierRowErrors.value = {}
  pendingVariantTierRows.value = target.tierPrices.map((tier) => ({
    key: tierRowKeyCounter++,
    minQuantity: tier.minQuantity,
    price: centsToDecimalInput(tier.priceCents),
  }))
  isPendingVariantTierModalOpen.value = true
}

function closePendingVariantTierPricesModal() {
  isPendingVariantTierModalOpen.value = false
  pendingVariantTierPriceListId.value = null
  pendingVariantTierRows.value = []
}

function savePendingVariantTierPricesModal() {
  const targetId = pendingVariantTierPriceListId.value
  if (!targetId) return

  const target = pendingVariantDetailState.prices.find((p) => p.priceListId === targetId)
  if (!target) return

  const read = readTierRows(pendingVariantTierRows.value)
  if ('errors' in read) {
    pendingVariantTierRowErrors.value = read.errors
    return
  }
  target.tierPrices = read.tiers.filter(
    (row) => Number.isInteger(row.minQuantity) && row.minQuantity >= 0,
  )

  closePendingVariantTierPricesModal()
}

function addPendingVariantTierRow() {
  pendingVariantTierRows.value.push({
    key: tierRowKeyCounter++,
    minQuantity: '',
    price: '',
  })
}

function removePendingVariantTierRow(rowKey: number) {
  pendingVariantTierRows.value = pendingVariantTierRows.value.filter((row) => row.key !== rowKey)
}

function closeVariantModal() {
  isVariantModalOpen.value = false
  resetVariantForm()
}

function closeLotModal() {
  isLotModalOpen.value = false
  resetLotForm()
}

// ── Local price list management (create mode) ──────────────
function addPendingPriceList(priceListId: string, priceCents: number) {
  if (!priceListId) return
  const gpl = globalPriceListOptions.value.find((pl) => pl.id === priceListId)
  if (!gpl) return

  pendingPriceLists.value.push({
    _localId: nextLocalId(),
    priceListId: gpl.id,
    priceListName: gpl.name,
    priceCents,
    tierPrices: [],
  })

  for (const variant of pendingVariants.value) {
    if (!variant.variantPrices.some((vp) => vp.priceListId === gpl.id)) {
      variant.variantPrices.push({
        priceListId: gpl.id,
        priceListName: gpl.name,
        priceCents: 0,
        tierPrices: [],
      })
    }
  }
}

function removePendingPriceList(localId: string) {
  const list = pendingPriceLists.value.find((pl) => pl._localId === localId)
  if (!list) return
  if (isDefaultPriceList(list.priceListId)) return

  pendingPriceLists.value = pendingPriceLists.value.filter((pl) => pl._localId !== localId)

  for (const variant of pendingVariants.value) {
    variant.variantPrices = variant.variantPrices.filter((vp) => vp.priceListId !== list.priceListId)
  }
}

function updatePendingPriceListPrice(localId: string, priceCents: number) {
  const item = pendingPriceLists.value.find((pl) => pl._localId === localId)
  if (item) item.priceCents = priceCents
}

function getPendingCostCents(): number {
  return formNetCostCents.value
}

function isDefaultPriceList(priceListId: string): boolean {
  const gpl = globalPriceListOptions.value.find((pl) => pl.id === priceListId)
  return gpl?.isDefault ?? false
}

function setPendingVariantPublicPrice(variantLocalId: string, priceCents: number) {
  const variant = pendingVariants.value.find((v) => v._localId === variantLocalId)
  if (!variant) return

  variant.publicPriceCents = priceCents
  const publicPrice = variant.variantPrices.find((vp) => vp.priceListName === 'PUBLICO')
  if (publicPrice) {
    publicPrice.priceCents = priceCents
  }
}

function handleAddPendingPriceList() {
  const id = pendingPriceListSelection.value
  if (!id) return

  addPendingPriceList(id, 0)
  pendingPriceListSelection.value = ''
  isAddPriceListPickerOpen.value = false
}

function openTierPricesModal(priceListLocalId: string) {
  const list = pendingPriceLists.value.find((pl) => pl._localId === priceListLocalId)
  if (!list) return

  tierModalPriceListId.value = priceListLocalId
  tierRowErrors.value = {}
  tierRows.value = list.tierPrices.map((tier) => ({
    key: tierRowKeyCounter++,
    minQuantity: tier.minQuantity,
    price: centsToDecimalInput(tier.priceCents),
  }))
  isTierPricesModalOpen.value = true
}

function closeTierPricesModal() {
  isTierPricesModalOpen.value = false
  tierModalPriceListId.value = null
  tierRows.value = []
}

function addTierRow() {
  tierRows.value.push({ key: tierRowKeyCounter++, minQuantity: '', price: '' })
}

function removeTierRow(rowKey: number) {
  tierRows.value = tierRows.value.filter((row) => row.key !== rowKey)
}

function saveTierRows() {
  const targetId = tierModalPriceListId.value
  if (!targetId) return

  const list = pendingPriceLists.value.find((pl) => pl._localId === targetId)
  if (!list) return

  const read = readTierRows(tierRows.value)
  if ('errors' in read) {
    tierRowErrors.value = read.errors
    return
  }
  list.tierPrices = read.tiers.filter(
    (row) => Number.isInteger(row.minQuantity) && row.minQuantity >= 0,
  )
  closeTierPricesModal()
}

const mainForm = useTemplateRef('mainForm')

function saveFromIdentityBar() {
  void mainForm.value?.submit()
}

async function discardFormChanges() {
  const discard = await useConfirm().confirm({
    title: '¿Descartar los cambios?',
    description: 'Se pierden los cambios sin guardar del producto.',
    confirmLabel: 'Descartar',
    cancelLabel: 'Seguir editando',
    tone: 'danger',
  })
  if (!discard) return
  restoringForm.value = true
  if (isCreateMode.value) {
    resetCreateState()
    for (const gpl of globalPriceListOptions.value) addPendingPriceList(gpl.id, 0)
  } else if (pristineForm.value !== null) {
    Object.assign(formState, JSON.parse(pristineForm.value))
  }
  clearStockErrors()
  satKeyError.value = ''
  saveError.value = null
  mainForm.value?.clear()
  await nextTick()
  restoringForm.value = false
}

function handleSubmitMainForm(event: FormSubmitEvent<MainFormValues>) {
  if (!canSubmitMainForm.value) return

  if (isCreateMode.value) {
    const blocker = pendingAxesBlocker()
    axisCreateAttempted.value = true
    if (blocker) {
      saveError.value = blocker
      activeTask.value = 'presentations'
      toast.add({ title: 'Revisa las variantes', description: blocker, color: 'error' })
      return
    }
    const branchErrors = linkedDraftErrors(linkedDrafts.value, linkedContext.value)
    if (Object.keys(branchErrors).length > 0) {
      linkedErrors.value = branchErrors
      toast.add({ title: 'Revisa «También crear en»', description: Object.values(branchErrors)[0], color: 'error' })
      return
    }
    createMutation.mutate(event.data)
    return
  }

  const payload = toUpdatePayload(event.data, pristineAdvanced.value ?? undefined)
  delete payload.priceCents
  // WU5 REQ-18: drives the surgical invalidation branch in updateMutation.
  lastSaveCatalogOnly.value = isCatalogOnlySave(event.data)
  // linked-products T4: the form diff as §5.1 keys (the price is saved by «Precios de venta»).
  const pristine = pristineForm.value ? (JSON.parse(pristineForm.value) as ProductFormInput) : null
  const current = JSON.parse(JSON.stringify(formState)) as ProductFormInput
  void linkedApply.run({
    changes: pristine ? productFormChangeKeys(pristine, current, { ignore: ['priceCents'] }) : [],
    after: productFormLinkedValues(current),
    save: () => asSaved(updateMutation.mutateAsync(payload)),
  })
}

// WU5 (REQ-15): granular supported-contexts intent from the advanced section.
function toggleSupportedContext(priceListId: string) {
  const ids = formState.supportedCatalogPriceListIds ?? []
  formState.supportedCatalogPriceListIds = ids.includes(priceListId)
    ? ids.filter((id) => id !== priceListId)
    : [...ids, priceListId]
}

function applyStockChange(value: {
  mode: OnlineStockPresentationMode | null
  customQuantity: number | null
}) {
  formState.onlineStockPresentation = value.mode
  formState.onlineStockPresentationCustomQty = value.customQuantity
}

// WU5 REQ-18: catalog-only PATCH invalidates ONLY productQueryKeys.detail;
// mixed changes keep the pre-existing invalidation set — catalog adds none.
const ADVANCED_CATALOG_KEYS = [
  'hidePriceInOnlineCatalog',
  'supportedCatalogPriceListIds',
  'onlineStockPresentation',
  'onlineStockPresentationCustomQty',
] as const

function isCatalogOnlySave(values: MainFormValues): boolean {
  const pristineProduct = product.value
  const pristineAdvancedSnapshot = pristineAdvanced.value
  if (!pristineProduct || !pristineAdvancedSnapshot) return false
  const pristineForm = visibleFormInput(pristineProduct)
  const pristineRecord = pristineForm as unknown as Record<string, unknown>
  const ids = values.supportedCatalogPriceListIds ?? []
  const pristineIds = pristineAdvancedSnapshot.supportedCatalogPriceListIds
  const advancedChanged =
    (values.hidePriceInOnlineCatalog ?? false) !== pristineAdvancedSnapshot.hidePriceInOnlineCatalog ||
    (values.onlineStockPresentation ?? null) !== pristineAdvancedSnapshot.onlineStockPresentation ||
    (values.onlineStockPresentationCustomQty ?? null) !== pristineAdvancedSnapshot.onlineStockPresentationCustomQty ||
    ids.length !== pristineIds.length ||
    ids.some((id, index) => id !== pristineIds[index])
  if (!advancedChanged) return false
  return !Object.entries(values).some(([key, value]) => {
    if ((ADVANCED_CATALOG_KEYS as readonly string[]).includes(key)) return false
    if (key === 'serviceDetail') {
      return JSON.stringify(value) !== JSON.stringify(pristineForm.serviceDetail)
    }
    return value !== pristineRecord[key]
  })
}

function handleCreateCategory(name: string) {
  createCategoryMutation.mutate(name.trim())
}

function handleCreateBrand(name: string) {
  createBrandMutation.mutate(name.trim())
}

function handleCreateLot(event: FormSubmitEvent<LotFormState>) {
  if (!showLotsSection.value) return

  if (isCreateMode.value) {
    pendingLots.value.push({
      _localId: nextLocalId(),
      lotNumber: event.data.lotNumber,
      quantity: event.data.quantity,
      expirationDate: event.data.expirationDate,
      manufactureDate: event.data.manufactureDate ?? '',
    })
    resetLotForm()
    isLotModalOpen.value = false
    return
  }

  createLotMutation.mutate({
    lotNumber: event.data.lotNumber,
    quantity: event.data.quantity,
    expirationDate: event.data.expirationDate,
    ...(event.data.manufactureDate ? { manufactureDate: event.data.manufactureDate } : {}),
  })
}

/** Handoff 68: the values per axis of the other variants, to refuse a repeated combination. */
function otherCombinations(exceptId: string | null): string[][] {
  if (isCreateMode.value) {
    return pendingVariants.value
      .filter((pv) => pv._localId !== exceptId)
      .map((pv) => editorAxes.value.map((axis) => pv.axisValues?.[axis.key] ?? ''))
  }
  return variantsList.value
    .filter((variant) => variant.id !== exceptId)
    .map((variant) => variantValuesFor(variant, axisNames.value))
}

function pendingAxisValues(values: readonly string[]): Record<string, string> {
  return Object.fromEntries(editorAxes.value.map((axis, index) => [axis.key, values[index] ?? '']))
}

/** The pending name follows its values (only the filled ones while a cell is still empty). */
function syncPendingName(pending: PendingVariant) {
  if (pendingAxes.value.length === 0) return
  pending.value = composeVariantName(
    pendingAxes.value.map((axis) => pending.axisValues?.[axis.key] ?? '').filter((value) => value.trim()),
  )
}

function submitAxesVariant(data: VariantFormState) {
  const showInventory = inventoryFieldsVisible(formState.type)
  const values = variantState.axisValues.slice(0, axisNames.value.length).map((value) => value.trim())
  if (isDuplicateCombination(values, otherCombinations(editingVariantId.value))) {
    variantFormError.value = COMBINATION_DUPLICATE_MESSAGE
    return
  }
  variantFormError.value = ''

  if (isCreateMode.value) {
    const costCents = moneyTextToCents(data.purchaseCost)
    const axisValues = pendingAxisValues(values)
    const name = composeVariantName(values)
    const index = editingVariantId.value
      ? pendingVariants.value.findIndex((v) => v._localId === editingVariantId.value)
      : -1
    if (index !== -1) {
      pendingVariants.value[index] = {
        ...pendingVariants.value[index]!,
        option: '',
        value: name,
        axisValues,
        ...(showInventory ? { sku: data.sku, barcode: data.barcode } : {}),
        quantity: showInventory ? data.quantity : 0,
        minQuantity: showInventory ? data.minQuantity : 0,
        purchaseNetCostCents: costCents,
      }
    } else if (!editingVariantId.value) {
      pendingVariants.value.push({
        _localId: nextLocalId(),
        option: '',
        value: name,
        axisValues,
        sku: showInventory ? data.sku : '',
        barcode: showInventory ? data.barcode : '',
        quantity: showInventory ? data.quantity : 0,
        minQuantity: showInventory ? data.minQuantity : 0,
        purchaseNetCostCents: costCents,
        publicPriceCents: 0,
        variantPrices: pendingPriceLists.value.map((pl) => ({
          priceListId: pl.priceListId,
          priceListName: pl.priceListName,
          priceCents: 0,
          tierPrices: [],
        })),
      })
    }
    resetVariantForm()
    isVariantModalOpen.value = false
    return
  }

  const costCentsEdit = moneyTextToCents(data.purchaseCost) ?? undefined
  // The server composes the name from the options and ignores any name sent.
  const payload: UpdateVariantPayload = {
    options: axisNames.value.map((axis, index) => ({ axis, value: values[index] ?? '' })),
    ...(showInventory && data.sku ? { sku: data.sku } : {}),
    ...(showInventory && data.barcode ? { barcode: data.barcode } : {}),
    ...(showInventory ? { minQuantity: data.minQuantity } : {}),
    ...(costCentsEdit != null ? { purchaseNetCostCents: costCentsEdit } : {}),
  }
  if (editingVariantId.value) {
    const variantId = editingVariantId.value
    const linkKey = product.value?.variantLinkKeys?.[variantId]
    void linkedApply.run({
      changes: linkKey ? variantChangeKeys(linkKey, variantId, payload) : [],
      save: () => asSaved(updateVariantMutation.mutateAsync({ variantId, values: payload })),
    })
    return
  }
  const createPayload: CreateVariantPayload = { ...payload, quantity: showInventory ? data.quantity : 0 }
  if (firstVariantZeroesStock.value) {
    firstVariantConfirm.value = { open: true, payload: createPayload }
    return
  }
  createVariantMutation.mutate(createPayload)
}

// ── Axes actions: local while creating, the axes endpoints for a saved product ──

function addPendingAxis(name: string) {
  const key = nextLocalId()
  const isFirst = pendingAxes.value.length === 0
  pendingAxes.value = [...pendingAxes.value, { key, name }]
  for (const pending of pendingVariants.value) {
    // Like the backend's first axis on a names-only product: each variant starts from its name.
    pending.axisValues = { ...(pending.axisValues ?? {}), [key]: isFirst ? pending.value || pending.option : '' }
    if (isFirst) pending.option = ''
    syncPendingName(pending)
  }
}

function removePendingAxis(key: string) {
  const remaining = pendingAxes.value.filter((axis) => axis.key !== key)
  if (
    remaining.length > 0 &&
    hasDuplicateCombination(
      pendingVariants.value.map((pv) => remaining.map((axis) => pv.axisValues?.[axis.key] ?? '')),
    )
  ) {
    axesError.value = COMBINATION_DUPLICATE_MESSAGE
    toast.add({ title: 'No se pudo quitar el eje', description: COMBINATION_DUPLICATE_MESSAGE, color: 'error' })
    return
  }
  pendingAxes.value = remaining
  for (const pending of pendingVariants.value) {
    if (remaining.length === 0) {
      // Without axes the variant keeps its composed name.
      delete pending.axisValues
      continue
    }
    const { [key]: _removed, ...rest } = pending.axisValues ?? {}
    pending.axisValues = rest
    syncPendingName(pending)
  }
}

async function handleAxisAdd(name: string) {
  axesError.value = ''
  if (isCreateMode.value) {
    if (await ensureVariantsOn()) addPendingAxis(name)
    return
  }
  if (addAxisDisabledReason.value) return
  productAxes.clearError()
  if (variantsList.value.length === 0) {
    void productAxes.addAxis({ name })
    return
  }
  axisAddModal.name = name
  axisAddModal.open = true
}

async function submitAxisAdd(payload: { name: string; values: { variantId: string; value: string }[] }) {
  if (await productAxes.addAxis(payload)) axisAddModal.open = false
}

function handleAxisRename(key: string, name: string) {
  axesError.value = ''
  if (isCreateMode.value) {
    pendingAxes.value = pendingAxes.value.map((axis) => (axis.key === key ? { ...axis, name } : axis))
    return
  }
  const axis = savedAxes.value.find((item) => item.id === key)
  if (axis) void productAxes.renameAxis(axis, name)
}

function handleAxisReorder(keys: string[]) {
  axesError.value = ''
  if (isCreateMode.value) {
    const byKey = new Map(pendingAxes.value.map((axis) => [axis.key, axis]))
    pendingAxes.value = keys.map((key) => byKey.get(key)).filter((axis): axis is AxisItem => axis !== undefined)
    for (const pending of pendingVariants.value) syncPendingName(pending)
    return
  }
  void productAxes.reorderAxes(keys, reorderExample(keys))
}

/** UX audit 5.7: the first saved variant with every value, its name now and in the new order. */
function reorderExample(keys: string[]): { from: string; to: string } | null {
  const byId = new Map(savedAxes.value.map((axis) => [axis.id, axis.name]))
  const newNames = keys.map((key) => byId.get(key)).filter((name): name is string => name !== undefined)
  for (const variant of variantsList.value) {
    const current = variantValuesFor(variant, axisNames.value)
    if (current.some((value) => !value.trim())) continue
    return { from: composeVariantName(current), to: composeVariantName(variantValuesFor(variant, newNames)) }
  }
  return null
}

function handleAxisRemove(key: string) {
  axesError.value = ''
  if (isCreateMode.value) {
    removePendingAxis(key)
    return
  }
  const axis = savedAxes.value.find((item) => item.id === key)
  if (axis) void productAxes.removeAxis(axis, savedAxes.value.length === 1)
}

/** A pending variant's axis cell (create mode). */
function handleVariantOptionUpdate(id: string, axisIndex: number, value: string) {
  if (!isCreateMode.value) return
  const pending = pendingVariants.value.find((pv) => pv._localId === id)
  const axis = pendingAxes.value[axisIndex]
  if (!pending || !axis) return
  pending.axisValues = { ...(pending.axisValues ?? {}), [axis.key]: value }
  syncPendingName(pending)
}

/** What keeps the new product from being created with its axes: a missing value or a repeated combination. */
/** UX audit 5.5: empty axis values turn red only after the first create attempt. */
const axisCreateAttempted = ref(false)

function pendingAxesBlocker(): string | null {
  if (!formState.hasVariants) return null
  if (pendingAxes.value.length === 0) {
    const nameless = pendingVariants.value.some((pv) => !pv.option && !pv.value.trim())
    return nameless ? 'Escribe el nombre de cada variante' : null
  }
  for (const pending of pendingVariants.value) {
    const missing = pendingAxes.value.find((axis) => !(pending.axisValues?.[axis.key] ?? '').trim())
    if (missing) return missingAxisValueMessage(missing.name)
  }
  const combinations = pendingVariants.value.map((pv) => pendingAxes.value.map((axis) => pv.axisValues?.[axis.key] ?? ''))
  return hasDuplicateCombination(combinations) ? COMBINATION_DUPLICATE_MESSAGE : null
}

function handleSubmitVariant(event: FormSubmitEvent<VariantFormState>) {
  if (hasAxes.value) {
    submitAxesVariant(event.data)
    return
  }
  const showInventory = inventoryFieldsVisible(formState.type)
  const option = resolveVariantOption(event.data.option, event.data.customOption)
  if (!option) {
    toast.add({
      title: 'Opción requerida',
      description: 'Ingresa una opción personalizada.',
      color: 'error',
    })
    return
  }

  if (isCreateMode.value) {
    const costCents = moneyTextToCents(event.data.purchaseCost)

    // Local CRUD for create mode
    if (editingVariantId.value) {
      const index = pendingVariants.value.findIndex((v) => v._localId === editingVariantId.value)
      if (index !== -1) {
        pendingVariants.value[index] = {
          ...pendingVariants.value[index]!,
          option,
          value: event.data.value,
          // SERVICE drops inventory fields; mirror backend hygiene.
          ...(showInventory ? { sku: event.data.sku, barcode: event.data.barcode } : {}),
          quantity: showInventory ? event.data.quantity : 0,
          minQuantity: showInventory ? event.data.minQuantity : 0,
          purchaseNetCostCents: costCents,
        }
      }
    } else {
      pendingVariants.value.push({
        _localId: nextLocalId(),
        option,
        value: event.data.value,
        sku: showInventory ? event.data.sku : '',
        barcode: showInventory ? event.data.barcode : '',
        quantity: showInventory ? event.data.quantity : 0,
        minQuantity: showInventory ? event.data.minQuantity : 0,
        purchaseNetCostCents: costCents,
        publicPriceCents: 0,
        variantPrices: pendingPriceLists.value.map((pl) => ({
          priceListId: pl.priceListId,
          priceListName: pl.priceListName,
          priceCents: 0,
          tierPrices: [],
        })),
      })
    }
    resetVariantForm()
    isVariantModalOpen.value = false
    return
  }

  const costCentsEdit = moneyTextToCents(event.data.purchaseCost) ?? undefined

  const payload: UpdateVariantPayload = {
    option,
    value: event.data.value,
    ...(showInventory && event.data.sku ? { sku: event.data.sku } : {}),
    ...(showInventory && event.data.barcode ? { barcode: event.data.barcode } : {}),
    ...(showInventory ? { minQuantity: event.data.minQuantity } : {}),
    ...(costCentsEdit != null ? { purchaseNetCostCents: costCentsEdit } : {}),
  }

  // O1 S1: a saved variant is edited without quantity (read-only, adjusted from
  // Inventario); only a new variant is created with its initial stock.
  if (editingVariantId.value) {
    updateVariantMutation.mutate({ variantId: editingVariantId.value, values: payload })
    return
  }

  const createPayload: CreateVariantPayload = {
    ...payload,
    quantity: showInventory ? event.data.quantity : 0,
  }
  if (firstVariantZeroesStock.value) {
    firstVariantConfirm.value = { open: true, payload: createPayload }
    return
  }
  createVariantMutation.mutate(createPayload)
}

/** linked-products T4: only the variant fields this edit really changes, as `variant:<key>:<field>`. */
function variantChangeKeys(linkKey: string, variantId: string, payload: UpdateVariantPayload): string[] {
  const before = variantsList.value.find((item) => item.id === variantId)
  if (!before) return []
  const changed: UpdateVariantPayload = {}
  if ((payload.sku ?? null) !== (before.sku ?? null) && payload.sku !== undefined) changed.sku = payload.sku
  if ((payload.barcode ?? null) !== (before.barcode ?? null) && payload.barcode !== undefined) changed.barcode = payload.barcode
  if (payload.minQuantity !== undefined && payload.minQuantity !== before.minQuantity) changed.minQuantity = payload.minQuantity
  if (payload.purchaseNetCostCents !== undefined && payload.purchaseNetCostCents !== (before.purchaseNetCostCents ?? 0)) {
    changed.purchaseNetCostCents = payload.purchaseNetCostCents
  }
  if ((payload.option ?? before.option) !== before.option || (payload.value ?? before.value) !== before.value) changed.name = before.name
  return variantPatchChangeKeys(linkKey, changed)
}

function handleOpenVariantDetailModal(variant: ProductVariant) {
  variantDetailModalVariant.value = variant
  isVariantDetailModalOpen.value = true
}

function handleVariantDetailModalOpenChange(isOpen: boolean) {
  isVariantDetailModalOpen.value = isOpen
}

function handleVariantPhotosOpenChange(variantId: string, isOpen: boolean) {
  if (isOpen) variantPhotosOpenId.value = variantId
  else if (variantPhotosOpenId.value === variantId) variantPhotosOpenId.value = null
}

function handleInlineVariantPublicPriceBlur(variant: ProductVariant, nextPriceCents: number) {
  if (!canUpdateProduct.value) return

  const publicPrice = getPublicPrice(variant)
  if (!publicPrice) return

  if (nextPriceCents === publicPrice.priceCents) return

  const tierPricesPayload =
    publicPrice.tierPrices.length > 0
      ? publicPrice.tierPrices.map((t) => ({
          minQuantity: t.minQuantity,
          priceCents: t.priceCents,
        }))
      : undefined

  const save = () =>
    productApi
      .upsertVariantPrice(productIdOrEmpty.value, variant.id, publicPrice.priceListId, {
        priceCents: nextPriceCents,
        ...(tierPricesPayload ? { tierPrices: tierPricesPayload } : {}),
      })
      .then(async () => {
        toast.add({
          title: 'Precio actualizado',
          description: 'El precio público se guardó correctamente.',
          color: 'success',
        })
        await queryClient.invalidateQueries({
          queryKey: productQueryKeys.variants(tenantId.value, productIdOrEmpty.value),
        })
        return true
      })
      .catch((error: unknown) => {
        toast.add({
          title: 'Error al guardar precio',
          description: mapDomainError(error as AxiosError<DomainApiError>),
          color: 'error',
        })
        return false
      })
  // linked-products T4: the public price of a linked variant (`variant:<key>:priceCents`).
  const linkKey = product.value?.variantLinkKeys?.[variant.id]
  const key = linkKey ? `variant:${linkKey}:priceCents` : null
  void linkedApply
    .run({ changes: key ? [key] : [], after: key ? { [key]: nextPriceCents } : {}, save })
    .then((outcome) => {
      if (outcome === 'cancelled') linkedCancelTick.value += 1
    })
}

/** linked-products T4: «Restaurar» of a linked product asks like an edit (`restoreProduct`). */
function restoreProduct() {
  void linkedApply.run({
    changes: ['restoreProduct'],
    title: '¿Restaurar también en otras sucursales?',
    hereVerb: 'Restaurar solo en',
    applyVerb: 'Restaurar también en',
    save: () => asSaved(restoreMutation.mutateAsync()),
  })
}

async function handleDeleteVariant(variantId: string, variantName: string) {
  if (isCreateMode.value) {
    openConfirm(`¿Quieres eliminar la variante ${variantName}?`, () => {
      pendingVariants.value = pendingVariants.value.filter((v) => v._localId !== variantId)
    })
    return
  }

  if (!canDeleteProduct.value) return

  openConfirm(`¿Quieres eliminar la variante ${variantName}?`, () => {
    const linkKey = product.value?.variantLinkKeys?.[variantId]
    const remove = () =>
      deleteVariantMutation
        .mutateAsync(variantId)
        .then(() => {
          if (variantDetailModalVariant.value?.id === variantId) {
            isVariantDetailModalOpen.value = false
            variantDetailModalVariant.value = null
          }
          return true
        })
        // The mutation's onError already tells the user; the variant stays.
        .catch(() => false)
    // linked-products T4: «Eliminar variante» (a delete, never an archive) asks like an edit.
    void linkedApply.run({
      changes: linkKey ? [`removeVariant:${linkKey}`] : [],
      before: linkKey ? { [`removeVariant:${linkKey}`]: { name: variantName } } : {},
      title: '¿Eliminar la variante también en otras sucursales?',
      hereVerb: 'Eliminar solo en',
      applyVerb: 'Eliminar también en',
      save: remove,
    })
  })
}

/** T3: the composed name for a variant with axes; «Opción: valor» or the name otherwise. */
function getVariantLabel(variant: ProductVariant): string {
  return variantDisplayName(variant)
}

async function handleDeleteLot(lotId: string, lotNumber: string) {
  if (isCreateMode.value) {
    openConfirm(`¿Quieres eliminar el lote ${lotNumber}?`, () => {
      pendingLots.value = pendingLots.value.filter((l) => l._localId !== lotId)
    })
    return
  }

  if (!canDeleteProduct.value) return

  openConfirm(`¿Quieres eliminar el lote ${lotNumber}?`, () => {
    deleteLotMutation.mutate(lotId)
  })
}

function handleEditLotPlaceholder() {
  toast.add({
    title: 'Próximamente',
    description: 'La edición de lotes estará disponible en una próxima iteración.',
    color: 'warning',
  })
}

// ── Presentational tables: row models and the actions they emit ──────────────

const variantTableRows = computed<ProductVariantRow[]>(() =>
  isCreateMode.value
    ? pendingVariants.value.map((pv) => ({
        id: pv._localId,
        label: hasAxes.value || !pv.option ? pv.value : `${pv.option}: ${pv.value}`,
        options: hasAxes.value ? editorAxes.value.map((axis) => pv.axisValues?.[axis.key] ?? '') : undefined,
        sku: pv.sku,
        barcode: pv.barcode,
        quantity: pv.quantity,
        priceCents: pv.publicPriceCents,
        deleteName: pv.value || pv.option,
      }))
    : variantsList.value.map((variant) => ({
        id: variant.id,
        label: getVariantLabel(variant),
        sku: variant.sku ?? '',
        barcode: variant.barcode ?? '',
        quantity: variant.quantity,
        ...(variant.displayUnit && variant.quantityDisplay
          ? { quantityDisplay: `${variant.quantityDisplay} ${variant.displayUnit}` }
          : {}),
        // Handoff 73 §5: the reserved-stock reading of a bulk variant reads kg, never grams.
        ...(variant.displayUnit && variant.quantityScale && variant.quantityScale > 1
          ? {
              quantityScale: variant.quantityScale,
              displayUnit: variant.displayUnit,
              stockOnHandDisplay: variant.stockOnHandDisplay ?? null,
              availableToSellDisplay: variant.availableToSellDisplay ?? variant.quantityDisplay ?? null,
              reservedTotalDisplay: variant.reservedTotalDisplay ?? null,
            }
          : {}),
        reservedForBackorders: variant.reservedForBackorders,
        stockOnHand: variant.stockOnHand,
        reserved: variant.reserved,
        priceCents: getPublicPrice(variant)?.priceCents ?? 0,
        deleteName: variant.name,
        options: hasAxes.value ? variantValuesFor(variant, axisNames.value) : undefined,
      })),
)

function findSavedVariant(variantId: string): ProductVariant | undefined {
  return variantsList.value.find((variant) => variant.id === variantId)
}

// O1 S1: only a pending variant (create mode) has an editable stock; a saved
// variant's stock is read-only and moves through an adjustment.
function handleVariantQuantityUpdate(id: string, value: number | undefined) {
  if (!isCreateMode.value) return
  const pending = pendingVariants.value.find((pv) => pv._localId === id)
  if (pending) pending.quantity = value ?? 0
}

function handleVariantPriceCommit(id: string, cents: number) {
  if (isCreateMode.value) {
    setPendingVariantPublicPrice(id, cents)
    return
  }
  const variant = findSavedVariant(id)
  if (variant) handleInlineVariantPublicPriceBlur(variant, cents)
}

function handleVariantAction(key: string, id: string) {
  const variant = findSavedVariant(id)
  const pending = pendingVariants.value.find((pv) => pv._localId === id)
  if (key === 'photos' && variant) handleVariantPhotosOpenChange(variant.id, true)
  else if (key === 'packaging' && variant) openVariantPackaging(variant)
  else if (key === 'details') {
    if (isCreateMode.value) openPendingVariantDetailModal(id)
    else if (variant) handleOpenVariantDetailModal(variant)
  } else if (key === 'edit') openEditVariantModal(id)
  else if (key === 'delete') {
    if (isCreateMode.value && pending) void handleDeleteVariant(id, pending.value || pending.option)
    else if (variant) void handleDeleteVariant(id, variant.name)
  }
}

const lotTableRows = computed<ProductLotRow[]>(() =>
  isCreateMode.value
    ? pendingLots.value.map((lot) => ({
        id: lot._localId,
        lotNumber: lot.lotNumber,
        expirationDate: lot.expirationDate,
        quantity: lot.quantity,
      }))
    : lotsList.value.map((lot) => ({
        id: lot.id,
        lotNumber: lot.lotNumber,
        expirationDate: lot.expirationDate,
        quantity: lot.quantity,
        ...(product.value?.soldInBulk && lot.quantityDisplay
          ? { quantityDisplay: `${lot.quantityDisplay} ${product.value.displayUnit ?? 'kg'}` }
          : {}),
      })),
)

function handleLotTableDelete(lot: ProductLotRow) {
  void handleDeleteLot(lot.id, lot.lotNumber)
}

const pendingPriceListRows = computed<ProductPriceRow[]>(() =>
  pendingPriceLists.value.map((pl) => ({
    id: pl._localId,
    name: pl.priceListName,
    priceCents: pl.priceCents,
    removable: !isDefaultPriceList(pl.priceListId),
  })),
)

function handlePendingPriceListAction(key: string, id: string) {
  if (key === 'tiers') openTierPricesModal(id)
  else if (key === 'remove') removePendingPriceList(id)
}

// A pending variant without its own cost uses the product's.
const pendingVariantCostCents = computed(
  () => moneyTextToCents(pendingVariantDetailState.purchaseCost) || formNetCostCents.value,
)

const pendingVariantPriceRows = computed<ProductPriceRow[]>(() =>
  pendingVariantDetailState.prices.map((price) => ({
    id: price.priceListId,
    name: price.priceListName,
    priceCents: price.priceCents,
    removable: false,
  })),
)

function updatePendingVariantDetailPrice(priceListId: string, priceCents: number) {
  const price = pendingVariantDetailState.prices.find((p) => p.priceListId === priceListId)
  if (price) price.priceCents = priceCents
}

function handlePendingVariantPriceAction(key: string, priceListId: string) {
  if (key === 'tiers') openPendingVariantTierPricesModal(priceListId)
}
</script>

<template>
  <DetailPageFrame class="hf-theme hf-ui product-workspace">
    <template #header>
      <div class="product-workspace-header border-b border-default px-4 py-4 sm:px-6 lg:px-10">
        <div class="mx-auto flex w-full max-w-[1480px] flex-wrap items-center justify-between gap-4">
          <div class="flex min-w-0 flex-1 items-center gap-3">
            <UButton
              icon="i-lucide-arrow-left"
              color="neutral"
              variant="ghost"
              size="sm"
              aria-label="Volver a productos"
              @click="handleBack"
            />
            <div class="min-w-0">
              <div
                v-if="showWorkspace && !isCreateMode && productStatus"
                class="product-header-meta mb-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted"
              >
                <StatusBadge :label="productStatus.label" :tone="productStatus.tone" />
                <ProductLinkedBranchesBadge
                  v-if="linkedOthers.length > 0"
                  :product-id="productIdOrEmpty"
                  :product-name="product?.name ?? formState.name"
                  :linked-branch-count="linkedOthers.length"
                  :current-branch-name="currentBranchName || 'Esta sucursal'"
                  :here-note="product ? getProductStockNote(product) : null"
                  :field-label="linkedSummary"
                  :before-switch="confirmBranchSwitch"
                  replace
                >
                  <template #footer="{ close }">
                    <div
                      class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-[var(--hf-border)] pt-3 text-[13px]"
                      data-testid="linked-preference-line"
                    >
                      <p class="min-w-0">
                        <span class="text-[var(--hf-muted)]">Al guardar cambios:</span>{{ ' ' }}<span class="font-semibold text-[var(--hf-heading)]">{{ linkedPreferenceLabel }}</span>
                      </p>
                      <UButton
                        variant="link"
                        color="primary"
                        class="min-h-11 px-0 font-semibold"
                        label="Cambiar"
                        aria-label="Cambiar qué pasa al guardar un producto vinculado"
                        @click="close(); linkedPreferenceOpen = true"
                      />
                    </div>
                    <div
                      class="mt-3 flex flex-wrap gap-2 border-t border-[var(--hf-border)] pt-3"
                      data-testid="linked-panel-actions"
                    >
                      <UButton
                        variant="ghost"
                        color="neutral"
                        icon="i-lucide-history"
                        class="min-h-11 justify-center max-sm:w-full"
                        label="Ver historial"
                        aria-label="Ver el historial de este producto entre sucursales"
                        data-testid="linked-history-open"
                        @click="close(); linkHistoryOpen = true"
                      />
                      <UButton
                        v-if="canPairVariants"
                        variant="outline"
                        color="neutral"
                        icon="i-lucide-link-2"
                        class="min-h-11 justify-center max-sm:w-full"
                        label="Emparejar variantes…"
                        @click="close(); pairingOpen = true"
                      />
                      <UButton
                        v-if="canUnlinkHere"
                        variant="ghost"
                        color="neutral"
                        icon="i-lucide-unlink"
                        class="min-h-11 justify-center max-sm:w-full"
                        label="Desvincular de las demás sucursales…"
                        @click="close(); unlinkOpen = true"
                      />
                    </div>
                  </template>
                </ProductLinkedBranchesBadge>
                <span v-if="product?.updatedAt">Actualizado {{ formatShortDateTime(product.updatedAt) }}</span>
                <button
                  v-if="showLinkHistoryEntry"
                  type="button"
                  class="product-link-history-entry"
                  data-testid="link-history-entry"
                  @click="linkHistoryOpen = true"
                >
                  <UIcon name="i-lucide-history" class="size-4 shrink-0" aria-hidden="true" />
                  Historial de sucursales
                </button>
              </div>
              <h1 class="product-detail-title line-clamp-2 break-words">
                {{ isCreateMode ? createModeTitle : showWorkspace ? formState.name || 'Producto' : 'Producto' }}
              </h1>
            </div>
          </div>

          <div v-if="showHeaderSave" class="max-md:hidden">
            <UButton
              :label="isCreateMode ? createModeSubmitLabel : 'Guardar cambios'"
              type="submit"
              form="product-detail-form"
              :loading="updateMutation.isPending.value || createMutation.isPending.value"
              :disabled="headerSaveDisabled"
              color="primary"
              class="hf-primary-control"
            />
          </div>
        </div>
      </div>
    </template>

    <!-- On Contenido and Identidad the save bar is the last thing in the scroll, flush to its bottom edge: no padding under it. -->
    <div
      class="mx-auto flex min-h-full w-full min-w-0 max-w-[1480px] flex-col gap-6 px-4 pt-6 sm:px-6 lg:px-10"
      :class="isEditorialTask || showIdentitySaveBar ? 'pb-0' : 'pb-6'"
    >
      <ProductLinkedJumpNotice
        v-if="jumpFrom && !jumpDismissed"
        :here-name="currentBranchName || 'esta sucursal'"
        :from-name="jumpFrom.name"
        :busy="jumpBack.switching.value !== null"
        @back="goBackToBranch"
        @dismiss="jumpDismissed = true"
      />

      <div
        v-if="showWorkspace && isArchived"
        data-testid="product-archived-banner"
        role="status"
        class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-default bg-elevated px-4 py-3 text-sm"
      >
        <span class="flex items-start gap-2">
          <UIcon name="i-lucide-archive" class="mt-0.5 size-4 shrink-0 text-muted" aria-hidden="true" />
          <span>
            <span class="font-semibold">Archivado</span>
            <span v-if="product?.archivedAt" class="text-muted"> · {{ formatShortDateTime(product.archivedAt) }}</span>
            <span class="block text-muted">No aparece en el punto de venta ni en la tienda en línea, y no se puede agregar a ventas ni cotizaciones. Su historial se conserva.</span>
          </span>
        </span>
        <UButton
          v-if="canUpdateProduct"
          label="Restaurar"
          icon="i-lucide-archive-restore"
          color="neutral"
          variant="outline"
          size="sm"
          :loading="restoreMutation.isPending.value"
          @click="restoreProduct()"
        />
      </div>

      <EmptyState
        v-if="isProductNotFound"
        title="No encontramos el producto"
        description="Pudo haberse eliminado o el enlace no es correcto."
        action-label="Volver a productos"
        action-icon="i-lucide-arrow-left"
        @action="handleBack"
      />

      <EmptyState
        v-else-if="!isCreateMode && isProductError"
        kind="error"
        title="No se pudo cargar el producto"
        description="Inténtalo de nuevo en un momento."
        action-label="Reintentar"
        @action="refetchProduct"
      />

      <ProductDetailSkeleton v-else-if="!isCreateMode && isLoadingProduct" />

      <div v-else class="product-workspace-grid">
        <div class="min-w-0">
        <ProductWorkspaceNavigation
          :active-task="activeTask"
          :show-inventory="showInventoryTask"
          @select="activeTask = $event"
        />
        <section
          v-if="isEditorialTask && !canAccessEditorial"
          data-testid="editorial-unavailable"
          class="rounded-lg border border-default bg-default p-6"
          aria-labelledby="editorial-unavailable-title"
        >
          <h2 id="editorial-unavailable-title" class="text-base font-semibold">
            Contenido editorial
          </h2>
          <p class="mt-2 text-sm text-muted">
            {{ editorialUnavailableReason }}
          </p>
        </section>
        <EditorialWorkspace
          v-if="editorialVisited && canAccessEditorial"
          v-show="isEditorialTask"
          :product-id="productIdOrEmpty"
          :embedded="true"
        />
        <InventoryStockPanel
          v-if="inventoryVisited && showInventoryTask"
          v-show="activeTask === 'inventory'"
          :product-id="productIdOrEmpty"
        />
        <UForm
          id="product-detail-form"
          ref="mainForm"
          class="min-w-0"
          :schema="productFormSchema"
          :state="formState"
          @submit="handleSubmitMainForm"
          @error="revealInvalidTask"
        >
        <fieldset :disabled="isFormReadonly" class="min-w-0 space-y-6">
          <div v-show="activeTask === 'identity'" data-product-task="identity" class="product-identity">
            <HfSectionCard id="product-identity-what" title="Qué es" :heading-level="2">
              <HfFieldGrid>
                <UFormField v-slot="{ error }" name="type" :error="false" span="full">
                  <HfFormField
                    label="Tipo"
                    label-id="product-type-label"
                    help="Un servicio no lleva inventario."
                    :error="fieldError(error)"
                  >
                    <template v-if="variesIn('type').length > 0" #actions>
                      <ProductLinkedVariesMarker label="Tipo" field="type" :branch-names="variesIn('type')" :values="variesValues('type')" />
                    </template>
                    <HfSegmented
                      :items="TYPE_ITEMS"
                      :model-value="formState.type"
                      labelledby="product-type-label"
                      :disabled="isFormReadonly"
                      @update:model-value="formState.type = $event as ProductFormInput['type']"
                    />
                    <p
                      v-if="stockErrors.type"
                      class="hf-form-field__message"
                      data-tone="error"
                      role="alert"
                      data-testid="type-error"
                    >
                      {{ stockErrors.type }}
                    </p>
                  </HfFormField>
                </UFormField>

                <UFormField v-slot="{ error }" name="name" :error="false" span="full">
                  <HfFormField label="Nombre" for="product-name" required required-label="Obligatorio" :error="fieldError(error)">
                    <template v-if="variesIn('name').length > 0" #actions>
                      <ProductLinkedVariesMarker label="Nombre" field="name" :branch-names="variesIn('name')" :values="variesValues('name')" />
                    </template>
                    <UInput v-model="formState.name" class="w-full" id="product-name" placeholder="Ej: Jabón de mano" />
                  </HfFormField>
                </UFormField>

                <UFormField v-slot="{ error }" name="unit" :error="false">
                  <HfFormField label="Unidad" label-id="product-unit-label" :error="fieldError(error)">
                    <template v-if="variesIn('unit').length > 0" #actions>
                      <ProductLinkedVariesMarker label="Unidad" field="unit" :branch-names="variesIn('unit')" :values="variesValues('unit')" />
                    </template>
                    <HfCombobox
                      id="product-unit"
                      label="Unidad"
                      :items="unitItems"
                      :model-value="formState.unit"
                      :invalid="Boolean(fieldError(error))"
                      :disabled="isFormReadonly"
                      @update:model-value="formState.unit = fromChoice($event) || formState.unit"
                    />
                    <p v-if="showBulkHint" class="product-field-hint" data-testid="bulk-unit-hint">
                      {{ product?.soldInBulk ? 'Se vende a granel.' : 'Se puede vender a granel.' }}
                      <button type="button" class="inline-flex min-h-11 items-center font-medium text-[var(--hf-action)] underline" @click="goToBulkSection">
                        Ir a Venta a granel
                      </button>
                    </p>
                  </HfFormField>
                </UFormField>

                <UFormField v-slot="{ error }" name="categoryId" :error="false">
                  <HfFormField label="Categoría" label-id="product-category-label" :error="fieldError(error)">
                    <template v-if="variesIn('categoryId').length > 0" #actions>
                      <ProductLinkedVariesMarker label="Categoría" field="categoryId" :branch-names="variesIn('categoryId')" :values="variesValues('categoryId')" />
                    </template>
                    <HfCombobox
                      id="product-category"
                      label="Categoría"
                      placeholder="Sin categoría"
                      :items="categoryItems"
                      :model-value="formState.categoryId || null"
                      :actions="categoryActions"
                      :invalid="Boolean(fieldError(error))"
                      :disabled="isFormReadonly"
                      @update:model-value="formState.categoryId = fromChoice($event)"
                      @action="openCreateCategoryModal"
                    />
                  </HfFormField>
                </UFormField>

                <UFormField v-if="showInventoryFields" v-slot="{ error }" name="brandId" :error="false">
                  <HfFormField label="Marca" label-id="product-brand-label" :error="fieldError(error)">
                    <template v-if="variesIn('brandId').length > 0" #actions>
                      <ProductLinkedVariesMarker label="Marca" field="brandId" :branch-names="variesIn('brandId')" :values="variesValues('brandId')" />
                    </template>
                    <HfCombobox
                      id="product-brand"
                      label="Marca"
                      placeholder="Sin marca"
                      :items="brandItems"
                      :model-value="formState.brandId || null"
                      :actions="brandActions"
                      :invalid="Boolean(fieldError(error))"
                      :disabled="isFormReadonly"
                      @update:model-value="formState.brandId = fromChoice($event)"
                      @action="openCreateBrandModal"
                    />
                  </HfFormField>
                </UFormField>

                <UFormField v-slot="{ error }" name="location" :error="false">
                  <HfFormField :label="locationFieldLabel" for="product-location" :error="fieldError(error)">
                    <template v-if="variesIn('location').length > 0" #actions>
                      <ProductLinkedVariesMarker label="Ubicación" field="location" :branch-names="variesIn('location')" :values="variesValues('location')" />
                    </template>
                    <UInput
                      v-model="formState.location"
                      class="w-full"
                      id="product-location"
                      :placeholder="formState.type === 'SERVICE' ? 'Ej: Zona de guardería' : 'Ej: Estante 3B'"
                    />
                  </HfFormField>
                </UFormField>

                <UFormField v-slot="{ error }" name="description" :error="false" span="full">
                  <HfFormField
                    label="Descripción"
                    for="product-description"
                    :hint="`${formState.description.length} de 2000`"
                    :error="fieldError(error)"
                  >
                    <template v-if="variesIn('description').length > 0" #actions>
                      <ProductLinkedVariesMarker label="Descripción" field="description" :branch-names="variesIn('description')" :values="variesValues('description')" />
                    </template>
                    <UTextarea
                      v-model="formState.description"
                      id="product-description"
                      :rows="4"
                      class="w-full"
                      placeholder="Agregar una descripción..."
                    />
                  </HfFormField>
                </UFormField>
              </HfFieldGrid>
            </HfSectionCard>

            <HfSectionCard id="product-identity-codes" title="Códigos" :heading-level="2">
              <HfFieldGrid>
                <UFormField v-if="showInventoryFields" v-slot="{ error }" name="barcode" :error="false">
                  <HfFormField label="Código de barras" for="product-barcode" :error="fieldError(error) ?? (codeErrors.barcode || undefined)">
                    <template v-if="variesIn('barcode').length > 0" #actions>
                      <ProductLinkedVariesMarker label="Código de barras" field="barcode" :branch-names="variesIn('barcode')" :values="variesValues('barcode')" />
                    </template>
                    <UInput v-model="formState.barcode" class="w-full" id="product-barcode" placeholder="Opcional" />
                  </HfFormField>
                </UFormField>

                <UFormField v-if="showInventoryFields" v-slot="{ error }" name="sku" :error="false">
                  <HfFormField label="SKU" for="product-sku" :error="fieldError(error) ?? (codeErrors.sku || undefined)">
                    <template v-if="variesIn('sku').length > 0" #actions>
                      <ProductLinkedVariesMarker label="SKU" field="sku" :branch-names="variesIn('sku')" :values="variesValues('sku')" />
                    </template>
                    <UInput v-model="formState.sku" class="w-full" id="product-sku" placeholder="Opcional" />
                  </HfFormField>
                </UFormField>

                <UFormField name="satKey" :error="false" span="full">
                  <HfFormField label="Clave SAT" for="product-sat-key">
                    <template v-if="variesIn('satKey').length > 0" #actions>
                      <ProductLinkedVariesMarker label="Clave SAT" field="satKey" :branch-names="variesIn('satKey')" :values="variesValues('satKey')" />
                    </template>
                    <SatKeySelect id="product-sat-key" v-model="formState.satKey" :error="satKeyError" :known-description="knownSatKey" />
                  </HfFormField>
                </UFormField>
              </HfFieldGrid>
            </HfSectionCard>

            <HfSectionCard id="product-identity-channels" title="Dónde se vende" :heading-level="2">
              <ul class="product-switch-list product-toggle-list">
                <li v-for="toggle in channelToggles" :key="toggle.key" class="product-toggle-row">
                  <HfSwitchRow
                    v-model="formState[toggle.key]"
                    :label="toggle.label"
                    :description="toggle.description"
                    :test-id="`product-${toggle.key}`"
                  />
                  <p v-if="variesIn(toggle.key).length > 0" class="product-linked-varies-row">
                    <ProductLinkedVariesMarker :label="toggle.label" :field="toggle.key" :branch-names="variesIn(toggle.key)" :values="variesValues(toggle.key)" />
                  </p>
                </li>
              </ul>
            </HfSectionCard>

            <div v-if="showIdentitySaveBar" class="product-identity-save" data-testid="identity-save-bar">
              <HfSaveBar
                :dirty-count="dirtyCount"
                :saving="isSaving"
                :saved-at="isCreateMode ? null : savedAt"
                :error="saveError"
                :save-label="isCreateMode ? createModeSubmitLabel : 'Guardar'"
                @save="saveFromIdentityBar"
                @discard="discardFormChanges"
              />
            </div>
          </div>
          <div v-show="activeTask === 'presentations'" data-product-task="presentations" class="space-y-4">
          <HfSectionCard
            id="product-cost-taxes"
            :title="showInventoryFields && canEnterCost ? 'Costo e impuestos' : 'Impuestos'"
            :heading-level="2"
          >
            <div class="product-section-body">
              <HfFieldGrid v-if="showInventoryFields && canEnterCost">
                <HfFormField label="Precio de compra" label-id="product-cost-mode-label" span="full">
                  <HfSegmented
                    :items="PURCHASE_COST_MODE_ITEMS"
                    :model-value="formState.purchaseCostMode"
                    labelledby="product-cost-mode-label"
                    :disabled="isFormReadonly"
                    @update:model-value="formState.purchaseCostMode = $event as ProductFormInput['purchaseCostMode']"
                  />
                </HfFormField>

                <UFormField v-slot="{ error }" name="purchaseCost" :error="false">
                  <HfFormField label="Costo" for="product-purchase-cost" :error="fieldError(error)">
                    <template v-if="variesIn('purchaseCost').length > 0" #actions>
                      <ProductLinkedVariesMarker label="Costo" field="purchaseCost" :branch-names="variesIn('purchaseCost')" :values="variesValues('purchaseCost')" />
                    </template>
                    <div class="relative w-full">
                      <span
                        class="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-sm text-muted"
                        >$</span
                      >
                      <UInput
                        id="product-purchase-cost"
                        v-model="formState.purchaseCost"
                        inputmode="decimal"
                        placeholder="0.00"
                        class="w-full"
                        :ui="{ base: 'pl-7 pr-24' }"
                      />
                      <span
                        class="pointer-events-none absolute right-3 top-1/2 z-10 -translate-y-1/2 text-xs text-muted"
                        >{{ unitWords.per }}</span
                      >
                    </div>
                    <p v-if="!canViewCost" class="mt-1 text-xs text-muted" data-testid="product-cost-hidden-hint">
                      {{ COST_HIDDEN_HINT }}
                    </p>
                  </HfFormField>
                </UFormField>
              </HfFieldGrid>

              <hr v-if="showInventoryFields && canEnterCost" class="product-section-divider" />

              <div class="product-switch-list">
                <HfSwitchRow
                  v-model="formState.chargeProductTaxes"
                  label="Cobrar impuestos"
                  description="Aplicar IVA e IEPS a este producto"
                />
                <p v-if="variesIn('chargeProductTaxes').length > 0" class="product-linked-varies-row">
                  <ProductLinkedVariesMarker label="Cobrar impuestos" field="chargeProductTaxes" :branch-names="variesIn('chargeProductTaxes')" :values="variesValues('chargeProductTaxes')" />
                </p>
              </div>

              <HfFieldGrid v-if="formState.chargeProductTaxes">
                <UFormField label="IVA" name="ivaRate">
                  <template v-if="variesIn('ivaRate').length > 0" #hint>
                    <ProductLinkedVariesMarker label="IVA" field="ivaRate" :branch-names="variesIn('ivaRate')" :values="variesValues('ivaRate')" />
                  </template>
                  <USelect
                    v-model="formState.ivaRate"
                    :items="IVA_OPTIONS"
                    size="lg"
                    class="w-full"
                  />
                </UFormField>

                <UFormField label="IEPS" name="iepsRate">
                  <template v-if="variesIn('iepsRate').length > 0" #hint>
                    <ProductLinkedVariesMarker label="IEPS" field="iepsRate" :branch-names="variesIn('iepsRate')" :values="variesValues('iepsRate')" />
                  </template>
                  <USelect
                    v-model="formState.iepsRate"
                    :items="IEPS_OPTIONS"
                    size="lg"
                    class="w-full"
                  />
                </UFormField>
              </HfFieldGrid>
            </div>
          </HfSectionCard>

          <HfSectionCard v-if="showServiceDetailCard" id="product-service-detail" title="Detalles del servicio" :heading-level="2">
            <HfFieldGrid>
              <UFormField
                label="Capacidad (informativo)"
                name="serviceDetail.capacity"
                description="Cantidad máxima de servicio simultáneo (referencia)."
              >
                <UInputNumber
                  v-model="formState.serviceDetail.capacity"
                  :min="1"
                  class="w-full md:max-w-xs"
                  placeholder="Ej: 3"
                />
              </UFormField>

              <UFormField
                label="Notas del servicio"
                name="serviceDetail.notes"
                description="Información adicional que verá el equipo (máx. 500 caracteres)."
                span="full"
              >
                <UTextarea
                  v-model="formState.serviceDetail.notes"
                  :rows="4"
                  :maxlength="500"
                  class="w-full"
                  placeholder="Ej: Paseo de 60 minutos por parque..."
                />
              </UFormField>
            </HfFieldGrid>
          </HfSectionCard>

          <HfSectionCard v-if="showInventoryCard" id="product-inventory" title="Inventario" :heading-level="2">
            <div class="product-section-body">
              <div class="product-switch-list">
                <HfSwitchRow
                  v-model="formState.useStock"
                  :disabled="useStockLocked"
                  label="Controlar inventario"
                  description="Activar seguimiento de existencias y cantidad mínima"
                />
                <p v-if="variesIn('useStock').length > 0" class="product-linked-varies-row">
                  <ProductLinkedVariesMarker label="Controlar inventario" field="useStock" :branch-names="variesIn('useStock')" :values="variesValues('useStock')" />
                </p>
                <p
                  v-if="useStockLocked"
                  class="product-switch-note"
                  data-testid="use-stock-locked-reason"
                >
                  Hay existencias: ajusta el stock a 0 para desactivarlo.
                </p>
                <p
                  v-if="stockErrors.useStock"
                  class="product-switch-note"
                  role="alert"
                  data-testid="use-stock-error"
                >
                  {{ stockErrors.useStock }}
                </p>
              </div>

              <HfFieldGrid v-if="showManualStockFields">
                <UFormField label="Existencias" name="quantity">
                  <ReadOnlyStock
                    v-if="!isCreateMode"
                    :value="formState.quantity"
                    :display="bulkStockDisplay"
                    :stock="product"
                    label="Existencias"
                    data-testid="product-detail-stock-readonly"
                  />
                  <template v-else>
                    <UInputNumber v-model="formState.quantity" :min="0" class="w-full" />
                    <p class="product-field-hint">{{ unitWords.plural }}</p>
                  </template>
                  <p
                    v-if="stockErrors.quantity"
                    class="mt-1 text-xs text-[var(--hf-danger)]"
                    role="alert"
                    data-testid="quantity-error"
                  >
                    {{ stockErrors.quantity }}
                  </p>
                </UFormField>

                <UFormField label="Existencias mínimas" name="minQuantity">
                  <template v-if="variesIn('minQuantity').length > 0" #hint>
                    <ProductLinkedVariesMarker label="Existencias mínimas" field="minQuantity" :branch-names="variesIn('minQuantity')" :values="variesValues('minQuantity')" />
                  </template>
                  <UInput
                    v-if="isBulkProduct"
                    data-testid="min-quantity-kg"
                    :model-value="minQuantityKgText"
                    inputmode="decimal"
                    class="w-full"
                    @change="onMinQuantityKgChange"
                  >
                    <template #trailing><span class="text-sm text-muted">{{ bulkMinUnit }}</span></template>
                  </UInput>
                  <UInputNumber v-else v-model="formState.minQuantity" :min="0" class="w-full" />
                  <p class="product-field-hint">{{ minQuantityHint }}</p>
                  <p v-if="minQuantityKgError" class="mt-1 text-xs text-[var(--hf-danger)]" role="alert">{{ minQuantityKgError }}</p>
                </UFormField>
              </HfFieldGrid>

              <hr class="product-section-divider" />

              <div class="product-switch-list">
                <HfSwitchRow
                  v-if="showLotsCheckbox"
                  v-model="formState.useLotsAndExpirations"
                  label="Usar lotes y vencimientos"
                  description="Agrupar unidades por lote y fecha de expiración"
                />
                <HfSwitchRow
                  v-model="formState.hasVariants"
                  label="Tiene variantes"
                  description="Tallas, colores u otras opciones"
                />
              </div>

              <p v-if="showStockByVariantMessage" class="text-sm text-muted">
                El stock se gestiona por variante
              </p>
            </div>
          </HfSectionCard>
              <!-- WU5 REQ-14: advanced catalog section, rendered only with
                   update:Product (never with settings-read substituting it). -->
              <ProductCatalogSettingsSection
                v-if="!isCreateMode && canUpdateProduct"
                data-testid="product-catalog-settings"
                :hide-price-in-online-catalog="formState.hidePriceInOnlineCatalog ?? false"
                :supported-catalog-price-list-ids="formState.supportedCatalogPriceListIds ?? []"
                :supports-all-catalog-price-lists="product?.supportsAllCatalogPriceLists ?? false"
                :online-stock-presentation="formState.onlineStockPresentation ?? null"
                :online-stock-presentation-custom-qty="formState.onlineStockPresentationCustomQty ?? null"
                :contexts="tenantPublicContexts"
                :can-read-settings="canReadSettings"
                :settings-loading="settingsLoading"
                :settings-error="settingsError"
                @toggle-hide-price="formState.hidePriceInOnlineCatalog = $event"
                @stock-change="applyStockChange"
                @toggle-context="toggleSupportedContext"
              />

          <HfSectionCard v-if="showVariantsSection" id="product-variants" title="Variantes" :heading-level="2">
            <template #meta>
              <UButton
                label="Agregar variante"
                icon="i-lucide-plus"
                color="neutral"
                variant="outline"
                :disabled="!isCreateMode && !canUpdateProduct"
                @click="openAddVariantModal"
              />
            </template>

            <div class="product-section-body">

            <!-- SERVICE: the "Tiene variantes" switch lives inside the
                 PRODUCT-only Inventario card. For SERVICE (no inventory) it
                 must be exposed here, otherwise pending variants are collected
                 but never attached to the create payload (hasVariants stays
                 false → buildFullCreatePayload skips base.variants). -->
            <div v-if="isService(formState.type)" class="product-switch-list">
              <HfSwitchRow
                v-model="formState.hasVariants"
                label="Tiene variantes"
                description="Opciones de tu servicio"
              />
            </div>

            <ProductAxesEditor
              v-if="showAxesEditor"
              :axes="editorAxes"
              :suggestions="axisSuggestions"
              :disabled="!isCreateMode && !canUpdateProduct"
              :confirm-order="!isCreateMode"
              :busy="productAxes.isPending.value"
              :error="axesError || productAxes.error.value"
              :add-disabled-reason="addAxisDisabledReason"
              @add="handleAxisAdd"
              @rename="handleAxisRename"
              @reorder="handleAxisReorder"
              @remove="handleAxisRemove"
            />

            <dl v-if="variantGroups.length > 0" class="product-variant-groups">
              <div v-for="group in variantGroups" :key="group.option">
                <dt>{{ group.option }}</dt>
                <dd>
                  <span
                    v-for="value in group.values"
                    :key="`${group.option}-${value}`"
                    class="product-chip"
                  >
                    {{ value }}
                  </span>
                </dd>
              </div>
            </dl>

            <ProductVariantsTable
              :key="`variants-${linkedCancelTick}`"
              :rows="variantTableRows"
              :pending="isCreateMode"
              :show-stock="formState.useStock"
              :loading="!isCreateMode && isFetchingVariants"
              :error="!isCreateMode && isVariantsError"
              :can-update="canUpdateProduct"
              :can-delete="canDeleteProduct"
:packaging="showPackaging"
              :inherited-price-cents="previewPublicPriceCents"
              :axes="hasAxes ? axisNames : undefined"
              :show-axis-errors="axisCreateAttempted"
              @update-option="handleVariantOptionUpdate"
              @update-quantity="handleVariantQuantityUpdate"
              @commit-price="handleVariantPriceCommit"
              @action="handleVariantAction"
              @retry="refetchVariants()"
            >
              <template #photo="{ row }">
                <VariantImagesPopover
                  v-if="findSavedVariant(row.id)"
                  :open="variantPhotosOpenId === row.id"
                  :product-id="productIdOrEmpty"
                  :variant="findSavedVariant(row.id)!"
                  :label="row.label"
                  :can-update="canUpdateProduct"
                  :can-delete="canDeleteProduct"
                  @update:open="handleVariantPhotosOpenChange(row.id, $event)"
                />
              </template>
            </ProductVariantsTable>
            </div>
          </HfSectionCard>

          <ProductPackagingSection
            v-if="showPackaging"
            :product-id="productIdOrEmpty"
            :can-update="canUpdateProduct"
          />

          <HfSectionCard v-if="showLotsSection" id="product-lots" title="Lotes" :heading-level="2">
            <template #meta>
              <UButton
                label="Agregar lote"
                icon="i-lucide-plus"
                color="neutral"
                variant="outline"
                :disabled="!isCreateMode && !canUpdateProduct"
                @click="isLotModalOpen = true"
              />
            </template>

            <div class="product-section-body">
              <p
                v-if="stockErrors.lots"
                class="text-sm text-[var(--hf-danger)]"
                role="alert"
                data-testid="lot-error"
              >
                {{ stockErrors.lots }}
              </p>
              <ProductLotsTable
                :lots="lotTableRows"
                :pending="isCreateMode"
                :loading="!isCreateMode && isFetchingLots"
                :error="!isCreateMode && isLotsError"
                :can-delete="canDeleteProduct"
                @edit="handleEditLotPlaceholder"
                @delete="handleLotTableDelete"
                @retry="refetchLots()"
              />

              <hr class="product-section-divider" />

              <UFormField label="Existencias mínimas" name="minQuantity">
                <UInput
                  v-if="isBulkProduct"
                  :model-value="minQuantityKgText"
                  inputmode="decimal"
                  class="w-full md:max-w-xs"
                  @change="onMinQuantityKgChange"
                >
                  <template #trailing><span class="text-sm text-muted">{{ bulkMinUnit }}</span></template>
                </UInput>
                <UInputNumber v-else v-model="formState.minQuantity" :min="0" class="w-full md:max-w-xs" />
                <p class="product-field-hint">{{ minQuantityHint }}</p>
                <p v-if="minQuantityKgError" class="mt-1 text-xs text-[var(--hf-danger)]" role="alert">{{ minQuantityKgError }}</p>
              </UFormField>
            </div>
          </HfSectionCard>

          <!-- Create mode: inline price list management -->
          <HfSectionCard v-if="isCreateMode" id="product-pending-price-lists" title="Listas de precios" :heading-level="2">
            <div class="product-section-body">
              <div v-if="isAddPriceListPickerOpen && availablePriceListOptions.length > 0" class="flex items-end gap-3">
                <UFormField label="Agregar lista de precios" class="flex-1">
                  <USelect
                    v-model="pendingPriceListSelection"
                    :items="availablePriceListOptions.map((gpl) => ({ label: gpl.name, value: gpl.id }))"
                    placeholder="Seleccionar lista..."
                    size="lg"
                    class="w-full"
                  />
                </UFormField>
                <UButton
                  type="button"
                  label="Agregar"
                  color="neutral"
                  variant="outline"
                  :disabled="!pendingPriceListSelection"
                  @click="handleAddPendingPriceList"
                />
              </div>
              <p v-else-if="globalPriceListOptions.length === 0" class="text-sm text-muted">
                No hay listas de precios globales. Se crearán automáticamente al guardar.
              </p>
              <p v-else class="text-sm text-muted">
                Todas las listas de precios están asignadas.
              </p>

              <ProductPriceMarginTable
                v-if="pendingPriceLists.length > 0"
                :rows="pendingPriceListRows"
                :cost-cents="getPendingCostCents()"
                :taxes="marginTaxes"
                :show-margin="canViewCost"
                @update-price="updatePendingPriceListPrice"
                @action="handlePendingPriceListAction"
              />

              <UButton
                v-if="availablePriceListOptions.length > 0 && !isAddPriceListPickerOpen"
                type="button"
                icon="i-lucide-plus"
                label="Agregar lista de precios"
                color="neutral"
                variant="ghost"
                class="text-(--hf-active)"
                @click="isAddPriceListPickerOpen = true"
              />
            </div>
          </HfSectionCard>

          <!-- linked-products T2 (S3): also create in other branches (alta only). -->
          <ProductAlsoCreateIn
            v-if="isCreateMode"
            id="product-also-create-in"
            v-model:drafts="linkedDrafts"
            class="hf-section-card"
            :branches="linkedBranches.branches.value"
            :current-branch-name="currentBranchName"
            :source="linkedContext"
            :inherited="linkedInherited"
            :variant-labels="linkedVariantLabels"
            :errors="linkedErrors"
          />

          <!-- Edit mode: full price list management -->
          <PriceListSection
            v-if="!isCreateMode"
            :product-id="productIdOrEmpty"
            :can-update="canUpdateProduct"
            :can-delete="canDeleteProduct"
            :can-name-lists="canNameLists"
            :cost-cents="formNetCostCents"
            :taxes="marginTaxes"
            :show-margin="canViewCost"
            :linked-varies="linkedPriceListVaries"
            :linked-varies-values="linkedPriceListValues"
          />

          <ProductImageGallery
            v-if="!isCreateMode"
            :product-id="productIdOrEmpty"
            :variants="variantsList"
            :can-update="canUpdateProduct"
            :can-delete="canDeleteProduct"
            :linked-apply="linkedImagesProps"
            @apply-linked="applyLinkedImages"
          />
          </div>
        </fieldset>
      </UForm>
        <!-- bulk-selling T1 (handoff 73 §3–§4): «Venta a granel» and its presentations, outside the
             product form (they save on their own endpoints, never through «Guardar»). -->
        <ProductBulkSection
          v-if="!isCreateMode && product"
          v-show="activeTask === 'presentations'"
          class="mt-6"
          :product="product"
          :can-update="canUpdateProduct"
          @converted="handleBulkConverted"
        >
          <ProductPresentationsEditor
            v-if="product.soldInBulk"
            :product-id="product.id"
            :display-unit="product.displayUnit ?? 'kg'"
            :can-update="canUpdateProduct"
            :variants="bulkVariantOptions"
            @changed="refreshAfterBulkChange"
          />
        </ProductBulkSection>
        <!-- linked-products T5 (handoff 75 §6.5): «No son el mismo» decisions, only when there are some. -->
        <ProductLinkDismissals
          v-if="!isCreateMode && product && worksInSeveralBranches"
          v-show="activeTask === 'identity'"
          class="mt-6"
          :product-id="product.id"
        />
        </div>

        <ProductSummaryPanel
          :name="formState.name"
          :image-url="previewMainImage?.url"
          :is-product="formState.type === 'PRODUCT'"
          :sell-in-pos="formState.sellInPos"
          :include-in-online-catalog="formState.includeInOnlineCatalog"
          :price-cents="previewPublicPriceCents"
          :cost-cents="previewCostCents"
          :margin-percent="previewMarginPercent"
          :show-cost="canViewCost"
          :stock-total="previewStockTotal"
          :reserved-stock="isCreateMode ? null : product?.reservedForBackorders"
          :stock-facts="isCreateMode ? null : product"
          :checklist="previewChecklistItems"
          :completed-items="previewCompletedItems"
          :applicable-items="previewApplicableChecklistItems.length"
          :completion-percent="previewCompletionPercent"
        />
      </div>
    </div>

    <UModal class="hf-dialog"
      v-model:open="isTierPricesModalOpen"
      title="Precios por cantidad"
      :content="{ class: 'hf-theme hf-ui sm:max-w-3xl' }"
    >
      <template #body>
        <div class="space-y-4">
          <p class="font-semibold">
            {{ pendingPriceLists.find((pl) => pl._localId === tierModalPriceListId)?.priceListName ?? '' }}
          </p>

          <div class="space-y-3">
            <div
              v-for="row in tierRows"
              :key="row.key"
              class="grid grid-cols-[1fr_auto_1fr_auto] items-center gap-3 rounded-md border border-default p-2"
            >
              <UInputNumber v-model="row.minQuantity" :min="0" class="w-full" />
              <span class="text-sm text-muted">o más</span>
              <div>
                <UInput
                  v-model="row.price"
                  inputmode="decimal"
                  placeholder="0.00"
                  class="w-full"
                  aria-label="Precio por unidad"
                  :aria-invalid="tierRowErrors[row.key] ? 'true' : undefined"
                  :aria-describedby="tierRowErrors[row.key] ? `tier-${row.key}-message` : undefined"
                />
                <p
                  v-if="tierRowErrors[row.key]"
                  :id="`tier-${row.key}-message`"
                  class="hf-form-field__message"
                  data-tone="error"
                >
                  {{ tierRowErrors[row.key] }}
                </p>
              </div>
              <UButton
                type="button"
                icon="i-lucide-trash"
                color="error"
                variant="ghost"
                aria-label="Quitar este precio por cantidad"
                @click="removeTierRow(row.key)"
              />
            </div>
          </div>

          <UButton
            type="button"
            icon="i-lucide-plus"
            label="Agregar"
            color="neutral"
            variant="ghost"
            @click="addTierRow"
          />
        </div>
      </template>

      <template #footer>
        <div class="flex w-full justify-end gap-3">
          <UButton
            type="button"
            label="Cancelar"
            color="neutral"
            variant="outline"
            @click="closeTierPricesModal"
          />
          <UButton
            type="button"
            label="Guardar"
            color="primary"
            class="hf-primary-control"
            @click="saveTierRows"
          />
        </div>
      </template>
    </UModal>

    <UModal class="hf-dialog"
      v-model:open="isPendingVariantDetailModalOpen"
      title="Editar variante"
      :content="{ class: 'hf-theme hf-ui sm:max-w-4xl' }"
    >
      <template #body>
        <div class="product-modal-sections">
          <section class="product-modal-section" aria-labelledby="pending-variant-general-title">
            <h3 id="pending-variant-general-title" class="product-modal-section__title">General</h3>
            <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
              <UFormField v-if="inventoryFieldsVisible(formState.type)" label="SKU">
                <UInput v-model="pendingVariantDetailState.sku" placeholder="SKU" />
              </UFormField>
              <UFormField v-if="inventoryFieldsVisible(formState.type)" label="Código de barras">
                <UInput v-model="pendingVariantDetailState.barcode" placeholder="Código de barras" />
              </UFormField>
              <UFormField v-if="canEnterCost" label="Costo (del producto)" class="md:col-span-2">
                <div class="relative">
                  <span class="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-sm text-muted"
                    >$</span
                  >
                  <UInput
                    v-model="pendingVariantDetailState.purchaseCost"
                    inputmode="decimal"
                    class="w-full"
                    :ui="{ base: 'pl-7 pr-24' }"
                    aria-label="Costo (del producto)"
                    :aria-invalid="pendingVariantCostError ? 'true' : undefined"
                    :aria-describedby="pendingVariantCostError ? 'pending-variant-cost-message' : undefined"
                  />
                  <span class="pointer-events-none absolute right-3 top-1/2 z-10 -translate-y-1/2 text-xs text-muted"
                    >{{ unitWords.per }}</span
                  >
                </div>
                <p
                  v-if="pendingVariantCostError"
                  id="pending-variant-cost-message"
                  class="hf-form-field__message"
                  data-tone="error"
                >
                  {{ pendingVariantCostError }}
                </p>
                <p class="product-field-hint">Ingresa un valor para definir costo propio de esta variante</p>
              </UFormField>
            </div>
          </section>

          <section
            v-if="inventoryFieldsVisible(formState.type)"
            class="product-modal-section"
            aria-labelledby="pending-variant-stock-title"
          >
            <h3 id="pending-variant-stock-title" class="product-modal-section__title">Existencias</h3>
            <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
              <UFormField label="Cantidad">
                <UInputNumber v-model="pendingVariantDetailState.quantity" :min="0" class="w-full" />
              </UFormField>
              <UFormField label="Cantidad mínima">
                <UInputNumber v-model="pendingVariantDetailState.minQuantity" :min="0" class="w-full" />
              </UFormField>
            </div>
          </section>

          <section class="product-modal-section" aria-labelledby="pending-variant-prices-title">
            <h3 id="pending-variant-prices-title" class="product-modal-section__title">Precios</h3>
            <ProductPriceMarginTable
              :rows="pendingVariantPriceRows"
              :cost-cents="pendingVariantCostCents"
              :taxes="marginTaxes"
              :show-margin="canViewCost"
              @update-price="updatePendingVariantDetailPrice"
              @action="handlePendingVariantPriceAction"
            />
          </section>
        </div>
      </template>

      <template #footer>
        <div class="flex w-full justify-end gap-3">
          <UButton type="button" label="Cancelar" color="neutral" variant="outline" @click="closePendingVariantDetailModal" />
          <UButton type="button" label="Guardar" color="primary" class="hf-primary-control" @click="savePendingVariantDetailModal" />
        </div>
      </template>
    </UModal>

    <UModal class="hf-dialog"
      v-model:open="isPendingVariantTierModalOpen"
      title="Precios por cantidad"
      :content="{ class: 'hf-theme hf-ui sm:max-w-3xl' }"
    >
      <template #body>
        <div class="space-y-4">
          <div class="flex flex-wrap items-center gap-2">
            <span class="font-medium">{{ pendingVariantDetailName }}</span>
            <span class="product-chip">{{ pendingVariantTierPriceListName }}</span>
          </div>

          <div class="space-y-3">
            <div
              v-for="row in pendingVariantTierRows"
              :key="row.key"
              class="grid grid-cols-1 gap-3 rounded-md border border-default p-3 md:grid-cols-[1fr_1fr_auto]"
            >
              <div class="flex items-center gap-2">
                <UInputNumber v-model="row.minQuantity" :min="0" class="flex-1" />
                <span class="shrink-0 text-xs text-muted">o más</span>
              </div>

              <div>
                <div class="relative">
                  <span
                    class="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-sm text-muted"
                    >$</span
                  >
                  <UInput
                    v-model="row.price"
                    inputmode="decimal"
                    class="w-full"
                    :ui="{ base: 'pl-7 pr-24' }"
                    aria-label="Precio por unidad"
                    :aria-invalid="pendingVariantTierRowErrors[row.key] ? 'true' : undefined"
                    :aria-describedby="pendingVariantTierRowErrors[row.key] ? `pending-tier-${row.key}-message` : undefined"
                  />
                  <span
                    class="pointer-events-none absolute right-3 top-1/2 z-10 -translate-y-1/2 text-xs text-muted"
                    >{{ unitWords.per }}</span
                  >
                </div>
                <p
                  v-if="pendingVariantTierRowErrors[row.key]"
                  :id="`pending-tier-${row.key}-message`"
                  class="hf-form-field__message"
                  data-tone="error"
                >
                  {{ pendingVariantTierRowErrors[row.key] }}
                </p>
              </div>

              <div class="flex justify-end md:justify-center">
                <UButton
                  type="button"
                  icon="i-lucide-trash-2"
                  color="error"
                  variant="ghost"
                  aria-label="Quitar este precio por cantidad"
                  @click="removePendingVariantTierRow(row.key)"
                />
              </div>
            </div>
          </div>

          <UButton
            type="button"
            label="+ Agregar"
            color="neutral"
            variant="outline"
            @click="addPendingVariantTierRow"
          />
        </div>
      </template>

      <template #footer>
        <div class="flex w-full justify-end gap-3">
          <UButton
            type="button"
            label="Cancelar"
            color="neutral"
            variant="outline"
            @click="closePendingVariantTierPricesModal"
          />
          <UButton type="button" label="Guardar" color="primary" class="hf-primary-control" @click="savePendingVariantTierPricesModal" />
        </div>
      </template>
    </UModal>

    <VariantPackagingModal
      v-if="showPackaging && packagingVariant"
      v-model:open="isVariantPackagingOpen"
      :product-id="productIdOrEmpty"
      :variant-id="packagingVariant.id"
      :variant-label="packagingVariant.label"
      :can-update="canUpdateProduct"
    />

    <VariantDetailModal
      v-if="!isCreateMode"
      :open="isVariantDetailModalOpen"
      :product-id="productIdOrEmpty"
      :product-name="product?.name ?? ''"
      :variant="variantDetailModalVariant"
      :use-stock="formState.useStock"
      :can-update="canUpdateProduct"
      :product-type="formState.type"
      :product-purchase-net-cost-cents="product?.purchaseNetCostCents ?? 0"
      :taxes="marginTaxes"
      :show-cost="canEnterCost"
      :cost-write-only="!canViewCost"
      :inherited-prices="inheritedVariantPrices"
      :variant-link-key="variantDetailModalVariant ? product?.variantLinkKeys?.[variantDetailModalVariant.id] ?? null : null"
      @update:open="handleVariantDetailModalOpenChange"
    />

    <ProductLinkedApplyDialog :flow="linkedApply" />
    <ProductLinkedPreferenceDialog v-if="!isCreateMode" v-model:open="linkedPreferenceOpen" />
    <ProductLinkHistory
      v-if="linkedEnabled && product"
      v-model:open="linkHistoryOpen"
      :product-id="product.id"
      :product-name="product.name || formState.name"
      :field-context="linkedFieldContext"
    />
    <ProductLinkedUnlinkDialog
      v-if="canUnlinkHere"
      v-model:open="unlinkOpen"
      :product-id="productIdOrEmpty"
      :product-name="product?.name ?? formState.name"
      :current-branch-name="currentBranchName || 'esta sucursal'"
      :others="linkedOtherNames"
      @unlinked="onUnlinked"
    />
    <ProductLinkedVariantPairingDialog
      v-if="canPairVariants"
      v-model:open="pairingOpen"
      :product-id="productIdOrEmpty"
      :product-name="product?.name ?? formState.name"
      :current-branch-name="currentBranchName || 'esta sucursal'"
      :branches="pairingBranches"
      @saved="onPaired"
    />

    <ConfirmModal class="hf-dialog"
      :open="confirmState.open"
      :description="confirmState.description"
      confirm-label="Eliminar"
      confirm-color="error"
      :loading="deleteVariantMutation.isPending.value || deleteLotMutation.isPending.value"
      @update:open="confirmState.open = $event"
      @confirm="handleConfirm"
    />

    <ConfirmModal class="hf-dialog"
      :open="firstVariantConfirm.open"
      title="¿Crear la primera variante?"
      description="El stock actual pasa a 0."
      confirm-label="Crear variante"
      confirm-color="error"
      :loading="createVariantMutation.isPending.value"
      @update:open="firstVariantConfirm.open = $event"
      @confirm="confirmFirstVariant"
    />

    <ProductQuickCreateModal
      v-model:open="isCategoryModalOpen"
      v-model:name="categoryState.name"
      title="Nueva categoría"
      label="Nombre"
      placeholder="Nombre de la categoría"
      form-id="create-category-modal-form"
      :schema="categorySchema"
      :error="categoryCreateError"
      :existing-name="categoryExistingName"
      :pending="createCategoryMutation.isPending.value"
      @use-existing="pickExistingCategory"
      @submit="handleCreateCategory"
      @cancel="closeCreateCategoryModal"
    />

    <ProductQuickCreateModal
      v-model:open="isBrandModalOpen"
      v-model:name="brandState.name"
      title="Nueva marca"
      label="Nombre"
      placeholder="Nombre de la marca"
      form-id="create-brand-modal-form"
      :schema="brandSchema"
      :error="brandCreateError"
      :existing-name="brandExistingName"
      :pending="createBrandMutation.isPending.value"
      @use-existing="pickExistingBrand"
      @submit="handleCreateBrand"
      @cancel="closeCreateBrandModal"
    />

    <UModal class="hf-dialog"
      v-model:open="isLotModalOpen"
      title="Agregar lote"
      :content="{ class: 'hf-theme hf-ui sm:max-w-2xl' }"
      @after-leave="resetLotForm"
    >
      <template #body>
        <UForm
          id="create-lot-modal-form"
          :schema="lotSchema"
          :state="lotState"
          class="grid grid-cols-1 gap-4 md:grid-cols-2"
          @submit="handleCreateLot"
        >
          <UFormField label="Lote" name="lotNumber">
            <UInput v-model="lotState.lotNumber" placeholder="Ej: LOTE-2026-04" />
          </UFormField>

          <UFormField label="Existencias" name="quantity">
            <UInputNumber v-model="lotState.quantity" :min="0" class="w-full" />
          </UFormField>

          <UFormField label="Fabricación" name="manufactureDate">
            <UPopover
              v-model:open="lotDateOpen.manufactureDate"
              :content="{ align: 'start', side: 'bottom', sideOffset: 8 }"
              :ui="{ content: 'hf-theme hf-ui hf-form-overlay' }"
            >
              <UInputDate
                class="w-full"
                :model-value="manufactureDateModel"
                @update:model-value="lotDateChanged('manufactureDate', $event)"
              />
              <template #content>
                <UCalendar
                  class="p-2"
                  :model-value="manufactureDateModel"
                  @update:model-value="lotDateChanged('manufactureDate', $event)"
                />
              </template>
            </UPopover>
          </UFormField>

          <UFormField label="Caducidad" name="expirationDate">
            <UPopover
              v-model:open="lotDateOpen.expirationDate"
              :content="{ align: 'start', side: 'bottom', sideOffset: 8 }"
              :ui="{ content: 'hf-theme hf-ui hf-form-overlay' }"
            >
              <UInputDate
                class="w-full"
                :model-value="expirationDateModel"
                @update:model-value="lotDateChanged('expirationDate', $event)"
              />
              <template #content>
                <UCalendar
                  class="p-2"
                  :model-value="expirationDateModel"
                  @update:model-value="lotDateChanged('expirationDate', $event)"
                />
              </template>
            </UPopover>
          </UFormField>
        </UForm>
      </template>

      <template #footer>
        <div class="flex w-full justify-end gap-3">
          <UButton
            type="button"
            label="Cancelar"
            color="neutral"
            variant="outline"
            :disabled="createLotMutation.isPending.value"
            @click="closeLotModal"
          />
          <UButton
            label="Guardar lote"
            type="submit"
            form="create-lot-modal-form"
            color="primary"
            class="hf-primary-control"
            :loading="createLotMutation.isPending.value"
          />
        </div>
      </template>
    </UModal>

    <UModal class="hf-dialog"
      v-model:open="isVariantModalOpen"
      :title="variantModalTitle"
      :content="{ class: 'hf-theme hf-ui sm:max-w-2xl' }"
      @after-leave="resetVariantForm"
    >
      <template #body>
        <UForm
          id="variant-modal-form"
          :schema="activeVariantSchema"
          :state="variantState"
          class="grid grid-cols-1 gap-4 md:grid-cols-2"
          @submit="handleSubmitVariant"
        >
          <template v-if="hasAxes">
            <UFormField
              v-for="(axis, axisIndex) in axisNames"
              :key="axis"
              :label="axis"
              :name="`axisValues.${axisIndex}`"
              required
            >
              <UInput v-model="variantState.axisValues[axisIndex]" :maxlength="100" class="w-full" />
            </UFormField>
            <!-- UX audit 5.9: the name in plain words, or how it will be made while nothing is typed. -->
            <p class="text-sm text-muted md:col-span-2" data-testid="variant-composed-name">
              <template v-if="composeVariantName(variantState.axisValues.filter((value) => value.trim()))">
                Nombre de la variante:
                <span class="font-semibold text-highlighted">{{ composeVariantName(variantState.axisValues.filter((value) => value.trim())) }}</span>
              </template>
              <template v-else>El nombre de la variante se arma con estos valores.</template>
            </p>
            <p
              v-if="variantFormError"
              class="text-sm text-[var(--hf-danger)] md:col-span-2"
              role="alert"
              data-testid="variant-form-error"
            >
              {{ variantFormError }}
            </p>
          </template>
          <template v-else>
          <UFormField label="Opción" name="option">
            <div class="space-y-2">
              <USelect
                v-model="variantState.option"
                :items="variantOptionItems"
                placeholder="Selecciona una opción"
                size="lg"
                class="w-full"
              />
              <UInput
                v-if="variantState.option === CUSTOM_VARIANT_OPTION_VALUE"
                v-model="variantState.customOption"
                placeholder="Escribe la opción"
                class="w-full"
              />
            </div>
          </UFormField>

          <UFormField label="Valor" name="value">
            <UInput v-model="variantState.value" placeholder="Ej: Mediano" />
          </UFormField>
          </template>

          <UFormField v-if="inventoryFieldsVisible(formState.type)" label="SKU" name="sku">
            <UInput v-model="variantState.sku" placeholder="Opcional" class="w-full" />
          </UFormField>

          <UFormField v-if="inventoryFieldsVisible(formState.type)" label="Código de barras" name="barcode">
            <UInput v-model="variantState.barcode" placeholder="Opcional" class="w-full" />
          </UFormField>

          <UFormField v-if="inventoryFieldsVisible(formState.type)" label="Existencias" name="quantity">
            <ReadOnlyStock
              v-if="!isCreateMode && editingVariantId"
              :value="variantState.quantity"
              :stock="findSavedVariant(editingVariantId)"
              label="Existencias"
              data-testid="variant-edit-stock-readonly"
            />
            <UInputNumber v-else v-model="variantState.quantity" :min="0" class="w-full" />
          </UFormField>

          <UFormField v-if="inventoryFieldsVisible(formState.type)" label="Existencias mínimas" name="minQuantity">
            <UInputNumber v-model="variantState.minQuantity" :min="0" class="w-full" />
          </UFormField>

          <UFormField v-if="canEnterCost" label="Costo de compra (neto)" name="purchaseCost">
            <div class="relative w-full">
              <span
                class="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-sm text-muted"
                >$</span
              >
              <UInput
                v-model="variantState.purchaseCost"
                inputmode="decimal"
                placeholder="0.00"
                class="w-full"
                :ui="{ base: 'pl-7' }"
              />
            </div>
            <p class="mt-1 text-xs text-muted" data-testid="variant-cost-inherit-hint">Vacío: usa el costo del producto.</p>
            <p v-if="!canViewCost" class="mt-1 text-xs text-muted">{{ COST_HIDDEN_HINT }}</p>
          </UFormField>
        </UForm>
      </template>

      <template #footer>
        <div class="flex w-full justify-end gap-3">
          <UButton
            type="button"
            label="Cancelar"
            color="neutral"
            variant="outline"
            :disabled="
              createVariantMutation.isPending.value || updateVariantMutation.isPending.value
            "
            @click="closeVariantModal"
          />
          <UButton
            :label="variantSubmitLabel"
            type="submit"
            form="variant-modal-form"
            color="primary"
            class="hf-primary-control"
            :loading="
              createVariantMutation.isPending.value || updateVariantMutation.isPending.value
            "
          />
        </div>
      </template>
    </UModal>

    <ProductAxisAddModal
      v-if="!isCreateMode"
      v-model:open="axisAddModal.open"
      :initial-name="axisAddModal.name"
      :existing-names="axisNames"
      :variants="axisAddRows"
      :pending="productAxes.isPending.value"
      :error="productAxes.error.value"
      @submit="submitAxisAdd"
    />

    <!-- linked-products T2: per-branch results after an alta in several branches. -->
    <UModal
      class="hf-dialog"
      :open="linkedCreateResult !== null"
      title="Producto creado"
      :description="currentBranchName || undefined"
      :content="{ class: 'hf-theme hf-ui sm:max-w-xl' }"
      @update:open="(isOpen: boolean) => { if (!isOpen) viewCreatedProduct() }"
    >
      <template #body>
        <ProductLinkedCopyResults
          v-if="linkedCreateResult"
          :product-id="linkedCreateResult.productId"
          :product-name="linkedCreateResult.productName"
          :current-branch-name="currentBranchName || 'Esta sucursal'"
          :branches="linkedBranches.branches.value ?? []"
          :outcome="linkedCreateResult.outcome"
          :targets="linkedCreateResult.targets"
          :codes="linkedCreateResult.codes"
          @changed="queryClient.invalidateQueries({ queryKey: productQueryKeys.paginated(tenantId) })"
        />
      </template>
      <template #footer>
        <div class="flex w-full justify-end">
          <UButton label="Ver producto" color="primary" class="hf-primary-control w-full justify-center sm:w-auto" @click="viewCreatedProduct" />
        </div>
      </template>
    </UModal>

    <!-- Mobile: the single primary lives in the bottom bar. -->
    <template #footer>
      <div
        v-if="showHeaderSave"
        class="product-action-bar md:hidden"
        data-testid="mobile-action-bar"
      >
        <button
          type="submit"
          form="product-detail-form"
          class="product-bar-primary"
          :disabled="headerSaveDisabled || isSaving"
        >
          {{ isCreateMode ? createModeSubmitLabel : 'Guardar cambios' }}
        </button>
      </div>
    </template>
  </DetailPageFrame>
</template>

<style scoped>
.product-workspace { background: var(--hf-page); }
/* linked-products T3: «Varía por sucursal» under a switch row, aligned with its label. */
.product-linked-varies-row { margin: -4px 16px 8px; }
/* linked-products T7: «Historial de sucursales» of an unlinked product, a link in the meta line
 * (44px target like every header button; text in the action color, never a second primary). */
.product-link-history-entry {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border-radius: var(--hf-radius-control);
  color: var(--hf-action);
  font-weight: 500;
  cursor: pointer;
}
.product-link-history-entry:hover { text-decoration: underline; }
.product-link-history-entry:focus-visible { outline: 2px solid var(--hf-focus); outline-offset: 2px; }
.product-workspace-header { background: var(--hf-surface); }
.product-workspace-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 320px;
  align-items: start;
  gap: 24px;
  min-width: 0;
}
/* No column grows to its content's width (the Contenido chip row scrolls inside itself). */
.product-workspace-grid > * { min-width: 0; }
#product-detail-form :deep(h2) { color: var(--hf-heading); }
.product-workspace-header :deep(button),
#product-detail-form :deep(button[data-slot='base']:not([role])) {
  min-height: var(--hf-control-height);
}
.product-workspace-header :deep(button:focus-visible),
#product-detail-form :deep(button:focus-visible) {
  outline: 2px solid var(--hf-focus);
  outline-offset: 2px;
}
@media (max-width: 720px) {
  .product-workspace-grid { grid-template-columns: minmax(0, 1fr); }
  /* The summary leads on mobile, collapsed behind its toggle. */
  .product-workspace-grid > :last-child { order: -1; }
}
/* Identidad: section cards 16px apart, then its save bar flush to the scroll area's bottom edge (as on Contenido). */
.product-identity { display: grid; gap: 16px; min-width: 0; }
.product-identity-save { position: sticky; bottom: 0; z-index: 5; margin-inline: -16px; }
.product-identity-save :deep(.hf-save-bar) { position: static; padding-bottom: max(12px, env(safe-area-inset-bottom)); }
@media (min-width: 640px) {
  .product-identity-save { margin-inline: -24px; }
}
@media (min-width: 1024px) {
  .product-identity-save { margin-inline: 0; }
}
.product-action-bar {
  border-top: 1px solid var(--hf-border);
  background: var(--hf-surface);
  padding: 12px 16px max(12px, env(safe-area-inset-bottom));
}
.product-bar-primary {
  display: inline-flex;
  width: 100%;
  min-height: var(--hf-control-height);
  align-items: center;
  justify-content: center;
  border-radius: var(--hf-radius-control);
  background: var(--hf-action);
  color: var(--hf-on-action);
  font-size: 14px;
  font-weight: 600;
}
/* UX audit 5.8: the system's disabled primary (page fill, muted label, border), never a faded blue. */
.product-bar-primary:disabled {
  cursor: not-allowed;
  border: 1px solid var(--hf-border);
  background: var(--hf-page);
  color: var(--hf-muted);
}
:global(.dark) .product-bar-primary:disabled { color: color-mix(in srgb, var(--hf-muted) 60%, var(--hf-page)); }
/* UX audit 5.8: a detail title is 22px (17px on phones), 600 — not the 28–32px page title. */
.product-detail-title {
  font-size: 22px;
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: -0.02em;
  color: var(--hf-heading);
}
@media (max-width: 639px) {
  .product-detail-title { font-size: 17px; }
}
</style>
