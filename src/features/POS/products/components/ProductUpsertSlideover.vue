<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  inventoryFieldsVisible,
  locationLabelFor,
  moneyTextToCents,
  productToFormInput,
  toCreatePayload,
  toUpdatePayload,
  useProductForm,
  type ProductFormValues,
} from '../composables/useProductForm'
import type {
  BrandOption,
  CategoryOption,
  CreateProductPayload,
  ProductDetail,
  ProductFormInput,
  UpdateProductPayload,
} from '../interfaces/product.types'
import { productFormChangeKeys, productFormLinkedValues } from '../utils/linkedApply'
import CategorySelect, { type CategorySelectItem } from './CategorySelect.vue'
import { hasStockOnHand } from '../utils/productStockErrors'
import ReadOnlyStock from './ReadOnlyStock.vue'
import SatKeySelect from './SatKeySelect.vue'
import ProductAlsoCreateIn from './ProductAlsoCreateIn.vue'
import ProductLinkedCopyResults from './ProductLinkedCopyResults.vue'
import { HfSwitchRow } from '@/core/shared/components/selection'
import type { LinkableBranch, LinkedCopiesOutcome, LinkedCopyTarget } from '../interfaces/product-links.types'
import { buildLinkedTargets, joinBranchNames, type LinkedBranchDraft, type LinkedSourceContext } from '../utils/linkedCreate'

/** linked-products T2: what the parent shows after an alta that also created in other branches. */
export interface LinkedCreateResult {
  productId: string
  productName: string
  outcome: LinkedCopiesOutcome
  targets: LinkedCopyTarget[]
  codes: { sku: string | null; barcode: string | null }
}

const props = withDefaults(
  defineProps<{
    mode: 'create' | 'edit'
    loading?: boolean
    product?: ProductDetail | null
    categories?: CategoryOption[]
    brands?: BrandOption[]
    errors?: Partial<Record<keyof ProductFormValues, string>>
    createdCategoryId?: string | null
    createdBrandId?: string | null
    /**
     * linked-products T2 (create only): other branches; `null` until loaded, when the load failed
     * or for a single-branch user. «También crear en» shows only with at least one.
     */
    linkedBranches?: LinkableBranch[] | null
    currentBranchName?: string
    /** After creating with «También crear en»: the per-branch results replace the form. */
    linkedResult?: LinkedCreateResult | null
  }>(),
  {
    loading: false,
    product: null,
    categories: () => [],
    brands: () => [],
    errors: () => ({}),
    createdCategoryId: null,
    createdBrandId: null,
    linkedBranches: null,
    currentBranchName: '',
    linkedResult: null,
  },
)

const open = defineModel<boolean>('open', { required: true })

const emit = defineEmits<{
  create: [payload: CreateProductPayload]
  /** `linked`: the §5.1 keys this edit changes and their new values (linked-products T4). */
  edit: [payload: UpdateProductPayload, linked: { changes: string[]; after: Record<string, unknown> }]
  'request-create-category': []
  'request-create-brand': []
  'view-product': [productId: string]
  'linked-changed': []
  close: []
}>()

const router = useRouter()
const { schema, state, resetForm, setState } = useProductForm()

function goToFullEditor() {
  open.value = false
  void router.push('/pos/products/new')
}

const formId = computed(() =>
  props.mode === 'create' ? 'create-product-form' : 'edit-product-form',
)

const categoryItems = computed<CategorySelectItem[]>(() => [
  ...(props.mode === 'create'
    ? [
        {
          label: 'Crear categoría',
          value: '__create__',
          icon: 'i-lucide-plus',
          type: 'action' as const,
        },
        { label: '', value: '__sep__', type: 'separator' as const },
      ]
    : []),
  { label: 'Sin categoría', value: '', icon: 'i-lucide-minus' },
  ...props.categories.map((c) => ({ label: c.name, value: c.id, icon: 'i-lucide-package' })),
])

const brandItems = computed<CategorySelectItem[]>(() => [
  ...(props.mode === 'create'
    ? [
        {
          label: 'Crear marca',
          value: '__create__',
          icon: 'i-lucide-plus',
          type: 'action' as const,
        },
        { label: '', value: '__sep__', type: 'separator' as const },
      ]
    : []),
  { label: 'Sin marca', value: '', icon: 'i-lucide-minus' },
  ...props.brands.map((b) => ({ label: b.name, value: b.id, icon: 'i-lucide-tag' })),
])

const showingResult = computed(() => props.mode === 'create' && props.linkedResult != null)

const title = computed(() => {
  if (showingResult.value) return 'Producto creado'
  return props.mode === 'create' ? 'Nuevo producto' : 'Editar producto'
})

/** «También crear en» is in the form only with another branch to offer. */
const alsoCreateInVisible = computed(() => props.mode === 'create' && (props.linkedBranches?.length ?? 0) > 0)

const description = computed(() => {
  if (showingResult.value) return props.currentBranchName || undefined
  if (props.mode !== 'create') return 'Actualiza los datos base del producto.'
  // origin/main text; the branch line only next to «También crear en».
  const base = 'Completa los datos básicos del producto para POS.'
  return alsoCreateInVisible.value && props.currentBranchName ? `${base} Se crea en ${props.currentBranchName}.` : base
})

// ── linked-products T2: «También crear en» (create mode only) ──
const linkedDrafts = ref<LinkedBranchDraft[]>([])
const linkedErrors = ref<Record<string, string>>({})
const linkedContext = computed<LinkedSourceContext>(() => ({
  useStock: state.useStock,
  hasVariants: false,
  variantCount: 0,
  useLots: state.useStock && state.useLotsAndExpirations,
  bulk: false,
  sellInPos: state.sellInPos,
  includeInOnlineCatalog: state.includeInOnlineCatalog,
}))
const linkedInherited = computed(() => ({
  priceCents: moneyTextToCents(state.price ?? ''),
  minQuantity: state.minQuantity,
  name: state.name,
  sku: state.sku,
  barcode: state.barcode,
  location: state.location,
}))
const linkedNames = computed(() =>
  linkedDrafts.value.map((draft) => props.linkedBranches?.find((branch) => branch.tenantId === draft.tenantId)?.name ?? ''),
)
const branchTotal = computed(() => linkedDrafts.value.length + 1)
const submitLabel = computed(() => {
  if (props.mode !== 'create') return 'Guardar cambios'
  return branchTotal.value > 1 ? `Crear en ${branchTotal.value} sucursales` : 'Crear producto'
})
const linkedSummary = computed(() => {
  const here = props.currentBranchName || 'esta sucursal'
  if (branchTotal.value === 1) return null
  return `Se creará en ${branchTotal.value} sucursales: ${joinBranchNames([here, ...linkedNames.value])}. Quedarán vinculadas.`
})
watch(linkedDrafts, () => {
  if (Object.keys(linkedErrors.value).length) linkedErrors.value = {}
})
function resetLinked() {
  linkedDrafts.value = []
  linkedErrors.value = {}
}

// D1: editing SERVICE hides backend-rejected fields. Matrix comes from the
// shared helper so it can never drift from ProductDetailView / variants.
const showInventoryFields = computed(() => {
  if (props.mode !== 'edit') return true
  return inventoryFieldsVisible(props.product?.type ?? 'PRODUCT')
})
// Stock moves only by adjustment, so tracking stays on while units remain.
const useStockLocked = computed(
  () => props.mode === 'edit' && state.useStock && hasStockOnHand(props.product),
)
const locationLabel = computed(() => locationLabelFor(props.product?.type ?? 'PRODUCT'))

watch(
  () => [props.mode, props.product, open.value] as const,
  ([mode, product, isOpen]) => {
    if (!isOpen) return

    if (mode === 'edit' && product) {
      setState(productToFormInput(product))
      return
    }

    resetForm()
    resetLinked()
  },
  { immediate: true },
)

watch(
  () => props.createdCategoryId,
  (categoryId) => {
    if (!categoryId) return
    if (props.mode !== 'create' || !open.value) return

    state.categoryId = categoryId
  },
)

watch(
  () => props.createdBrandId,
  (brandId) => {
    if (!brandId) return
    if (props.mode !== 'create' || !open.value) return

    state.brandId = brandId
  },
)

watch(
  () => open.value,
  (isOpen, wasOpen) => {
    if (wasOpen && !isOpen) {
      emit('close')
    }
  },
)

function onSubmit(event: FormSubmitEvent<ProductFormValues>) {
  if (props.mode === 'create') {
    const payload = toCreatePayload(event.data)
    if (linkedDrafts.value.length > 0) {
      const { targets, errors } = buildLinkedTargets(linkedDrafts.value, linkedContext.value)
      if (Object.keys(errors).length > 0) {
        linkedErrors.value = errors
        return
      }
      // Never `alsoCreateIn: null` (a 400): without a branch the key is simply absent.
      if (targets.length > 0) payload.alsoCreateIn = targets
    }
    emit('create', payload)
    return
  }

  const current = event.data as unknown as ProductFormInput
  emit('edit', toUpdatePayload(event.data), {
    changes: props.product ? productFormChangeKeys(productToFormInput(props.product), current) : [],
    after: productFormLinkedValues(current),
  })
}

</script>

<template>
  <USlideover
    v-model:open="open"
    :title="title"
    :description="description"
    side="right"
    inset
    :ui="{ content: 'hf-theme hf-ui hf-form-overlay products-visual hf-shell-products-portal' }"
    @after-leave="resetForm(); resetLinked()"
  >
    <template #body>
      <ProductLinkedCopyResults
        v-if="showingResult && linkedResult"
        :product-id="linkedResult.productId"
        :product-name="linkedResult.productName"
        :current-branch-name="currentBranchName || 'Esta sucursal'"
        :branches="linkedBranches ?? []"
        :outcome="linkedResult.outcome"
        :targets="linkedResult.targets"
        :codes="linkedResult.codes"
        @changed="emit('linked-changed')"
      />
      <UForm
        v-else
        :id="formId"
        :schema="schema"
        :state="state"
        class="flex flex-col gap-4"
        @submit="onSubmit"
      >
        <UFormField label="Nombre" name="name" :error="errors.name">
          <UInput v-model="state.name" class="w-full" size="lg" placeholder="Ej: Jabón artesanal" />
        </UFormField>

        <div v-if="showInventoryFields" class="grid grid-cols-2 gap-4">
          <UFormField label="SKU" name="sku" :error="errors.sku">
            <UInput v-model="state.sku" class="w-full" size="lg" placeholder="Ej: JAB-001" />
          </UFormField>

          <UFormField label="Código de barras" name="barcode" :error="errors.barcode">
            <UInput v-model="state.barcode" class="w-full" size="lg" placeholder="Opcional" />
          </UFormField>
        </div>

        <UFormField label="Categoría" name="categoryId" :error="errors.categoryId">
          <CategorySelect
            :model-value="state.categoryId"
            :items="categoryItems"
            placeholder="Seleccionar categoría"
            size="lg"
            @update:model-value="state.categoryId = $event"
            @action="emit('request-create-category')"
          />
        </UFormField>

        <UFormField v-if="showInventoryFields" label="Marca" name="brandId" :error="errors.brandId">
          <CategorySelect
            :model-value="state.brandId"
            :items="brandItems"
            placeholder="Seleccionar marca"
            size="lg"
            @update:model-value="state.brandId = $event"
            @action="emit('request-create-brand')"
          />
        </UFormField>

        <div class="grid grid-cols-2 gap-4">
          <UFormField label="Precio de venta" name="price" :error="errors.price">
            <UInput
              v-model="state.price"
              class="w-full"
              size="lg"
              placeholder="199.90"
              inputmode="decimal"
            />
          </UFormField>

          <UFormField
            v-if="showInventoryFields"
            label="Stock"
            name="quantity"
            :error="errors.quantity"
          >
            <ReadOnlyStock
              v-if="mode === 'edit'"
              :value="state.quantity"
              :stock="props.product"
              label="Stock"
              data-testid="product-stock-readonly"
            />
            <UInputNumber
              v-else
              v-model="state.quantity"
              class="w-full"
              :min="0"
              :disabled="!state.useStock"
            />
          </UFormField>
        </div>

        <UFormField
          v-if="showInventoryFields"
          label="Stock mínimo"
          name="minQuantity"
          :error="errors.minQuantity"
        >
          <UInputNumber
            v-model="state.minQuantity"
            class="w-full"
            :min="0"
            :disabled="!state.useStock"
          />
        </UFormField>

        <UFormField label="Descripción" name="description" :error="errors.description">
          <UTextarea v-model="state.description" class="w-full" :rows="3" placeholder="Opcional" />
        </UFormField>

        <div class="grid grid-cols-1 gap-4">
          <UFormField :label="locationLabel" name="location" :error="errors.location">
            <UInput v-model="state.location" class="w-full" placeholder="Opcional" />
          </UFormField>

          <UFormField label="Clave SAT" name="satKey" :error="errors.satKey">
            <SatKeySelect v-model="state.satKey" :error="errors.satKey" />
          </UFormField>
        </div>

        <!-- T4c: product options are whole-row switches (Selección sin checkboxes). -->
        <div
          role="group"
          aria-label="Opciones del producto"
          class="overflow-hidden rounded-lg border border-[var(--hf-border)] bg-[var(--hf-surface)] divide-y divide-[var(--hf-border)]"
          data-testid="product-options"
        >
          <div v-if="showInventoryFields">
            <HfSwitchRow
              v-model="state.useStock"
              label="Usar stock"
              :disabled="useStockLocked"
              disabled-reason="Hay existencias: ajusta el stock a 0 para desactivarlo."
            />
            <p
              v-if="errors.useStock"
              class="px-4 pb-3 text-xs text-[var(--hf-danger)]"
              role="alert"
              data-testid="use-stock-error"
            >
              {{ errors.useStock }}
            </p>
          </div>
          <HfSwitchRow v-model="state.sellInPos" label="Vender en POS" />
          <HfSwitchRow
            v-model="state.includeInOnlineCatalog"
            label="Catálogo online"
            description="El producto se muestra en el catálogo público"
            test-id="include-in-online-catalog-switch"
          />
          <HfSwitchRow v-model="state.chargeProductTaxes" label="Cobrar impuestos" />
        </div>

        <!-- linked-products T2 (S3): also create in other branches, alta only. -->
        <ProductAlsoCreateIn
          v-if="alsoCreateInVisible"
          v-model:drafts="linkedDrafts"
          class="border-t border-[var(--hf-border)] pt-5"
          :branches="linkedBranches"
          :current-branch-name="currentBranchName"
          :source="linkedContext"
          :inherited="linkedInherited"
          :errors="linkedErrors"
        />

        <!-- Más Opciones -->
        <div v-if="mode === 'create'" class="rounded-lg border border-default bg-elevated/30 p-4">
          <p class="font-semibold">Más opciones</p>
          <p class="text-sm text-muted">
            Para editar Impuestos, Unidades, Lotes, Variantes, etc.,
            <button
              type="button"
              class="inline-flex min-h-11 items-center font-medium text-[var(--hf-action)] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-[var(--hf-focus)] focus-visible:outline-offset-2"
              @click="goToFullEditor"
            >
              ir al editor completo
            </button>
          </p>
        </div>
      </UForm>
    </template>

    <template #footer>
      <div v-if="showingResult && linkedResult" class="grid w-full grid-cols-2 gap-2 sm:flex sm:justify-end sm:gap-3">
        <UButton label="Cerrar" variant="outline" color="neutral" class="min-h-11 justify-center" @click="open = false" />
        <UButton
          label="Ver producto"
          color="primary"
          class="hf-primary-control justify-center"
          @click="emit('view-product', linkedResult.productId)"
        />
      </div>
      <div v-else-if="mode === 'create' && linkedSummary" class="flex w-full flex-col gap-2">
        <p
          class="flex items-start gap-1.5 text-[13px] text-[var(--hf-ink)]"
          aria-live="polite"
          data-testid="linked-summary"
        >
          <UIcon name="i-lucide-store" class="mt-px size-4 shrink-0 text-[var(--hf-muted)]" aria-hidden="true" />
          {{ linkedSummary }}
        </p>
        <div class="flex justify-end gap-3">
          <UButton
            :label="submitLabel"
            :loading="loading"
            type="submit"
            :form="formId"
            color="primary"
            class="hf-primary-control justify-center max-sm:w-full"
          />
        </div>
      </div>
      <div v-else class="flex justify-end gap-3">
        <UButton
          :label="submitLabel"
          :loading="loading"
          type="submit"
          :form="formId"
          color="primary"
          class="hf-primary-control"
        />
      </div>
    </template>
  </USlideover>
</template>
