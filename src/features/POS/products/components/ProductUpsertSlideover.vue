<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { computed, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  inventoryFieldsVisible,
  locationLabelFor,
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
  UpdateProductPayload,
} from '../interfaces/product.types'
import CategorySelect, { type CategorySelectItem } from './CategorySelect.vue'
import { hasStockOnHand } from '../utils/productStockErrors'
import ReadOnlyStock from './ReadOnlyStock.vue'
import SatKeySelect from './SatKeySelect.vue'
import { HfSwitchRow } from '@/core/shared/components/selection'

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
  }>(),
  {
    loading: false,
    product: null,
    categories: () => [],
    brands: () => [],
    errors: () => ({}),
    createdCategoryId: null,
    createdBrandId: null,
  },
)

const open = defineModel<boolean>('open', { required: true })

const emit = defineEmits<{
  create: [payload: CreateProductPayload]
  edit: [payload: UpdateProductPayload]
  'request-create-category': []
  'request-create-brand': []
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

const title = computed(() => (props.mode === 'create' ? 'Nuevo producto' : 'Editar producto'))

const description = computed(() =>
  props.mode === 'create'
    ? 'Completa los datos básicos del producto para POS.'
    : 'Actualiza los datos base del producto.',
)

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
    emit('create', toCreatePayload(event.data))
    return
  }

  emit('edit', toUpdatePayload(event.data))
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
    @after-leave="resetForm"
  >
    <template #body>
      <UForm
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
              :reserved="props.product?.reservedForBackorders"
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
      <div class="flex justify-end gap-3">
        <UButton
          :label="mode === 'create' ? 'Crear producto' : 'Guardar cambios'"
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
