<script setup lang="ts">
import type { AxiosError } from 'axios'
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { productApi, fromVariantRawCatalog, toVariantPatchCatalogPayload } from '../api/product.api'
import { mapDomainError, type DomainApiError } from '@/core/shared/utils/error.utils'
import { productQueryKeys } from '@/core/shared/constants/query-keys'
import { useSafeTenantId } from '@/features/auth/composables/useSafeTenantId'
import { parseMoneyInput } from '@/core/shared/utils/money-input.utils'
import '@/core/shared/components/form/hf-form.css'
import '../styles/product-detail.css'
import { centsToDecimalInput } from '../composables/useProductForm'
import VariantPricingTable from './VariantPricingTable.vue'
import {
  provideLinkedApply,
  saveWithLinkedApply,
  useInjectedLinkedApply,
  useLinkedApplySession,
} from '../composables/useLinkedApply'
import { variantPatchChangeKeys } from '../utils/linkedApply'
import type { MarginTaxes } from '../utils/productMargin'
import type {
  ProductType,
  ProductVariant,
  UpdateVariantPayload,
  VariantCatalogForm,
  VariantPatchCatalogPayload,
} from '../interfaces/product.types'
import OnlineStockOverrideFields from './OnlineStockOverrideFields.vue'
import ReadOnlyStock from './ReadOnlyStock.vue'

declare const useToast: () => {
  add: (options: {
    title: string
    description?: string
    color?: 'success' | 'error' | 'warning' | 'primary' | 'neutral'
  }) => void
}

const props = withDefaults(defineProps<{
  open: boolean
  productId: string
  productName: string
  productPurchaseNetCostCents: number
  variant: ProductVariant | null
  useStock: boolean
  canUpdate: boolean
  productType?: ProductType
  /** Taxes of the product: the variant margins are computed without IVA (D7). */
  taxes?: MarginTaxes
  /** D3 (PRODUCTOS-12): cost, margin and gain show only to who may see the cost. */
  showCost?: boolean
  /**
   * D3 (handoffs 50 §11 / 51): the user may type a cost (update:Product) but lacks read:ProductCost —
   * the field starts empty, never shows the stored cost, and the margin stays hidden.
   */
  costWriteOnly?: boolean
  /** D15: the product's price per price list id, for a variant without its own price. */
  inheritedPrices?: Record<string, number>
  /** linked-products T4: the variant's `variantLinkKey` here (null when not linked). */
  variantLinkKey?: string | null
}>(), { productType: undefined, taxes: undefined, showCost: true, costWriteOnly: false, inheritedPrices: undefined, variantLinkKey: null })

const emit = defineEmits<{
  (event: 'update:open', value: boolean): void
}>()

const toast = useToast()
const queryClient = useQueryClient()
const tenantId = useSafeTenantId()

const formState = reactive({
  sku: '',
  barcode: '',
  minQuantity: 0,
  purchaseCost: '',
})

/** The parser message of a cost that does not read; it blocks the save. */
const costError = ref<string | null>(null)

const initialState = reactive({
  sku: '',
  barcode: '',
  minQuantity: 0,
  purchaseCost: '',
})

const modalOpen = computed({
  get: () => props.open,
  set: (value: boolean) => {
    emit('update:open', value)
  },
})

const modalTitle = computed(() => {
  if (!props.variant) return 'Editar variante'
  return `Editar ${props.productName} ${props.variant.name}`
})

const hasOwnCost = computed(() => props.variant?.purchaseNetCostCents != null)

const isServiceProduct = computed(() => props.productType === 'SERVICE')

// WU6 (REQ-16): catalog controls exist only for persisted variants. A variant
// mapped by fromVariantRawCatalog always carries catalogPublishMode; inline /
// new-variant objects do not, so the section stays absent for them.
const persistedCatalog = computed<VariantCatalogForm | null>(() =>
  props.variant?.catalogPublishMode != null ? fromVariantRawCatalog(props.variant) : null,
)

const catalogForm = reactive<VariantCatalogForm>({
  catalogPublishMode: 'INHERIT',
  onlineStockPresentation: null,
  onlineStockPresentationCustomQty: null,
})

/** U9: contextual publication copy for the persisted variant. */
const CATALOG_PUBLISH_MODE_OPTIONS: Array<{
  value: VariantCatalogForm['catalogPublishMode']
  label: string
}> = [
  { value: 'INHERIT', label: 'Usar publicación del producto' },
  { value: 'ON', label: 'Publicar esta variante' },
  { value: 'OFF', label: 'Ocultar esta variante' },
]

function onCatalogPublishModeChange(next: unknown) {
  if (next === 'INHERIT' || next === 'ON' || next === 'OFF') {
    catalogForm.catalogPublishMode = next
  }
}

const catalogPristine = reactive<VariantCatalogForm>({
  catalogPublishMode: 'INHERIT',
  onlineStockPresentation: null,
  onlineStockPresentationCustomQty: null,
})

function onCatalogStockChange(value: {
  mode: VariantCatalogForm['onlineStockPresentation']
  customQuantity: number | null
}) {
  catalogForm.onlineStockPresentation = value.mode
  catalogForm.onlineStockPresentationCustomQty = value.customQuantity
}

const showInventoryCard = computed(() => props.useStock && !isServiceProduct.value)
const showGeneralSkuBarcode = computed(() => !isServiceProduct.value)
const saveChangeableKeys = computed<ChangeableField[]>(() =>
  // SERVICE: backend rejects inventory keys; persist only cost.
  isServiceProduct.value
    ? ['purchaseCost']
    : props.useStock
      ? ['sku', 'barcode', 'minQuantity', 'purchaseCost']
      : ['sku', 'barcode', 'purchaseCost'],
)

const costLabel = computed(() => {
  if (!props.variant) return 'Costo'
  if (props.costWriteOnly) return 'Costo (variante)'
  return hasOwnCost.value ? 'Costo (variante)' : 'Costo (del producto)'
})

const productCostHint = computed(() => {
  if (props.costWriteOnly) return 'El costo guardado solo lo ven quienes tienen permiso de ver costos.'
  if (hasOwnCost.value) {
    return `Costo del producto: $ ${centsToDecimalInput(props.productPurchaseNetCostCents)}`
  }
  return 'Ingresa un valor para definir costo propio de esta variante'
})

function normalizeText(value: string | null | undefined): string {
  return value?.trim() ?? ''
}

function normalizeQuantity(value: number | null | undefined): number {
  if (typeof value !== 'number' || Number.isNaN(value)) return 0
  return Math.max(0, Math.trunc(value))
}

function syncFormFromVariant(variant: ProductVariant | null) {
  initialState.sku = normalizeText(variant?.sku)
  initialState.barcode = normalizeText(variant?.barcode)
  initialState.minQuantity = normalizeQuantity(variant?.minQuantity)
  initialState.purchaseCost = props.costWriteOnly
    ? ''
    : variant?.purchaseNetCostCents != null
      ? centsToDecimalInput(variant.purchaseNetCostCents)
      : centsToDecimalInput(props.productPurchaseNetCostCents)

  formState.sku = initialState.sku
  formState.barcode = initialState.barcode
  formState.minQuantity = initialState.minQuantity
  formState.purchaseCost = initialState.purchaseCost
  costError.value = null

  const persisted = persistedCatalog.value
  const nextCatalog = persisted ?? {
    catalogPublishMode: 'INHERIT' as const,
    onlineStockPresentation: null,
    onlineStockPresentationCustomQty: null,
  }
  Object.assign(catalogForm, nextCatalog)
  Object.assign(catalogPristine, nextCatalog)
}

watch(
  () => [props.variant?.id, props.open],
  () => {
    if (!props.open) return
    syncFormFromVariant(props.variant)
  },
  { immediate: true },
)

const updateVariantMutation = useMutation({
  mutationFn: (params: {
    variantId: string
    values: UpdateVariantPayload & VariantPatchCatalogPayload
  }) => productApi.updateVariant(props.productId, params.variantId, params.values),
})

// O1 S1: quantity is not a changeable field; stock moves through an adjustment.
type ChangeableField = 'sku' | 'barcode' | 'minQuantity' | 'purchaseCost'

/** Cents of a cost text: blank is 0 (no own cost amount), unreadable is null. */
function costCentsOf(text: string): number | null {
  if (text.trim() === '') return 0
  const result = parseMoneyInput(text)
  return 'cents' in result ? result.cents : null
}

function getChanges(keys: ChangeableField[]): UpdateVariantPayload {
  const changes: UpdateVariantPayload = {}

  if (keys.includes('sku')) {
    const nextSku = normalizeText(formState.sku)
    if (nextSku !== initialState.sku) {
      changes.sku = nextSku
    }
  }

  if (keys.includes('barcode')) {
    const nextBarcode = normalizeText(formState.barcode)
    if (nextBarcode !== initialState.barcode) {
      changes.barcode = nextBarcode
    }
  }

  if (keys.includes('minQuantity')) {
    const nextMinQty = normalizeQuantity(formState.minQuantity)
    formState.minQuantity = nextMinQty
    if (nextMinQty !== initialState.minQuantity) {
      changes.minQuantity = nextMinQty
    }
  }

  if (keys.includes('purchaseCost')) {
    const nextCostCents = costCentsOf(formState.purchaseCost)
    const currentCostCents = costCentsOf(initialState.purchaseCost)
    if (nextCostCents != null && nextCostCents !== currentCostCents) {
      changes.purchaseNetCostCents = nextCostCents
    }
  }

  return changes
}

async function persistChanges(
  keys: ChangeableField[],
  successMessage: string,
  closeAfterSave = false,
  // WU6: catalog flat keys ride only on the explicit Save (Guardar) flow.
  includeCatalog = false,
) {
  if (!props.canUpdate || !props.variant) {
    if (closeAfterSave) modalOpen.value = false
    return
  }

  // A cost that does not read blocks the whole save, with the parser message.
  if (keys.includes('purchaseCost')) {
    const result = formState.purchaseCost.trim() === '' ? null : parseMoneyInput(formState.purchaseCost)
    costError.value = result && 'error' in result ? result.error : null
    if (costError.value) return
  }

  const changes: UpdateVariantPayload & VariantPatchCatalogPayload = getChanges(keys)
  // Only an explicit-Save PATCH on a persisted variant carries catalog keys;
  // blur autosaves must not swallow an unsent catalog draft.
  const includeCatalogKeys = includeCatalog && persistedCatalog.value != null
  if (includeCatalogKeys) {
    Object.assign(changes, toVariantPatchCatalogPayload({ ...catalogForm }, { ...catalogPristine }))
  }
  if (Object.keys(changes).length === 0) {
    if (closeAfterSave) modalOpen.value = false
    return
  }

  // linked-products T6: a linked variant saves at once (autosave) and its keys
  // (`variant:<key>:<field>`) are asked once, when the modal closes (`linkedSession`).
  const variantId = props.variant.id
  const linkKey = props.variantLinkKey
  const after: Record<string, unknown> = {}
  const before: Record<string, unknown> = {}
  if (linkKey) {
    const pair = (field: string, next: unknown, previous: unknown) => {
      after[`variant:${linkKey}:${field}`] = next
      before[`variant:${linkKey}:${field}`] = previous
    }
    if (changes.sku !== undefined) pair('sku', changes.sku, initialState.sku)
    if (changes.barcode !== undefined) pair('barcode', changes.barcode, initialState.barcode)
    if (changes.minQuantity !== undefined) pair('minQuantity', changes.minQuantity, initialState.minQuantity)
    if (changes.purchaseNetCostCents !== undefined) {
      pair('purchaseCost', changes.purchaseNetCostCents, props.variant.purchaseNetCostCents ?? null)
    }
  }
  noteSessionVariant()
  await saveWithLinkedApply(linkedSession.runner, {
    changes: linkKey ? variantPatchChangeKeys(linkKey, changes) : [],
    after,
    before,
    save: () => saveVariantChanges(variantId, changes, includeCatalogKeys, successMessage, closeAfterSave),
  })
}

// linked-products T6: one «¿Aplicar también en…?» per modal session instead of one per blur. The
// session is shared with the prices table below; it asks once when the modal closes.
const linkedApply = useInjectedLinkedApply()
const sessionVariantName = ref('')
function noteSessionVariant() {
  if (props.variant) sessionVariantName.value = props.variant.name
}
const linkedSession = useLinkedApplySession(linkedApply, {
  title: () =>
    sessionVariantName.value
      ? `¿Aplicar los cambios de ${sessionVariantName.value} también en otras sucursales?`
      : '¿Aplicar los cambios de la variante también en otras sucursales?',
})
provideLinkedApply({
  run: (request) => {
    noteSessionVariant()
    return linkedSession.runner.run(request)
  },
})
watch(
  () => props.open,
  (isOpen, wasOpen) => {
    if (wasOpen && !isOpen) void linkedSession.finish()
  },
)
// Another variant in the same open modal starts its own session.
watch(
  () => props.variant?.id,
  (next, previous) => {
    if (props.open && previous && next !== previous) void linkedSession.finish()
  },
)
onBeforeUnmount(() => {
  if (props.open) void linkedSession.finish()
})

async function saveVariantChanges(
  variantId: string,
  changes: UpdateVariantPayload & VariantPatchCatalogPayload,
  includeCatalogKeys: boolean,
  successMessage: string,
  closeAfterSave: boolean,
): Promise<boolean> {
  try {
    await updateVariantMutation.mutateAsync({
      variantId,
      values: changes,
    })

    await queryClient.invalidateQueries({
      queryKey: productQueryKeys.variants(tenantId.value, props.productId),
    })

    initialState.sku = normalizeText(changes.sku ?? initialState.sku)
    initialState.barcode = normalizeText(changes.barcode ?? initialState.barcode)
    initialState.minQuantity = normalizeQuantity(changes.minQuantity ?? initialState.minQuantity)
    if (changes.purchaseNetCostCents != null) {
      initialState.purchaseCost = centsToDecimalInput(changes.purchaseNetCostCents)
    }
    // Only a PATCH that actually carried catalog keys may re-pristine the
    // draft; autosaves keep pending unsent catalog edits intact.
    if (includeCatalogKeys) {
      Object.assign(catalogPristine, { ...catalogForm })
    }

    toast.add({
      title: successMessage,
      description: 'Los cambios se guardaron correctamente.',
      color: 'success',
    })

    if (closeAfterSave) {
      modalOpen.value = false
    }
    return true
  } catch (error) {
    toast.add({
      title: 'Error al actualizar variante',
      description: mapDomainError(error as AxiosError<DomainApiError>),
      color: 'error',
    })
    return false
  }
}

function handleCancel() {
  modalOpen.value = false
}
</script>

<template>
  <!-- The header end keeps the absolute close button's lane, so a wrapped title
       never runs under the X at 390 (T8 D6). -->
  <UModal class="hf-dialog"
    v-model:open="modalOpen"
    :title="modalTitle"
    :content="{ class: 'hf-theme hf-ui sm:max-w-3xl' }"
    :ui="{ header: 'pe-14 sm:pe-14' }"
  >
    <template #body>
      <!-- One surface: the modal's groups are titled sections split by hairlines, never cards. -->
      <div v-if="variant" class="product-modal-sections">
        <section class="product-modal-section" aria-labelledby="variant-general-title">
          <h3 id="variant-general-title" class="product-modal-section__title">General</h3>

          <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
            <UFormField v-if="showGeneralSkuBarcode" label="SKU">
              <UInput
                v-model="formState.sku"
                placeholder="SKU"
                :disabled="!canUpdate"
                @blur="persistChanges(['sku'], 'SKU actualizado')"
                @keyup.enter="persistChanges(['sku'], 'SKU actualizado')"
              />
            </UFormField>

            <UFormField v-if="showGeneralSkuBarcode" label="Código de barras">
              <UInput
                v-model="formState.barcode"
                placeholder="Código de barras"
                :disabled="!canUpdate"
                @blur="persistChanges(['barcode'], 'Código actualizado')"
                @keyup.enter="persistChanges(['barcode'], 'Código actualizado')"
              />
            </UFormField>

            <UFormField v-if="showCost" :label="costLabel" class="md:col-span-2">
              <div class="relative">
                <span
                  class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted"
                  >$</span
                >
                <UInput
                  v-model="formState.purchaseCost"
                  inputmode="decimal"
                  class="w-full"
                  :ui="{ base: 'pl-7 pr-24' }"
                  :disabled="!canUpdate"
                  :aria-label="costLabel"
                  :aria-invalid="costError ? 'true' : undefined"
                  :aria-describedby="costError ? 'variant-cost-message' : undefined"
                  @blur="persistChanges(['purchaseCost'], 'Costo actualizado')"
                  @keyup.enter="persistChanges(['purchaseCost'], 'Costo actualizado')"
                />
                <span
                  class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted"
                  >por Unidad</span
                >
              </div>
              <p v-if="costError" id="variant-cost-message" class="hf-form-field__message" data-tone="error">
                {{ costError }}
              </p>
              <p class="product-field-hint">{{ productCostHint }}</p>
            </UFormField>
          </div>
        </section>

        <section v-if="showInventoryCard" class="product-modal-section" aria-labelledby="variant-stock-title">
          <h3 id="variant-stock-title" class="product-modal-section__title">Existencias</h3>

          <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
            <UFormField label="Cantidad">
              <ReadOnlyStock
                :value="variant.quantity"
                :stock="variant"
                label="Cantidad"
                data-testid="variant-modal-stock-readonly"
              />
            </UFormField>

            <UFormField label="Cantidad mínima">
              <UInputNumber
                v-model="formState.minQuantity"
                :min="0"
                class="w-full"
                :disabled="!canUpdate"
                @blur="persistChanges(['minQuantity'], 'Cantidad mínima actualizada')"
                @keyup.enter="persistChanges(['minQuantity'], 'Cantidad mínima actualizada')"
              />
            </UFormField>
          </div>
        </section>

        <section v-if="persistedCatalog" class="product-modal-section" aria-labelledby="variant-catalog-title">
          <h3 id="variant-catalog-title" class="product-modal-section__title">Catálogo online</h3>

          <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
            <UFormField label="Publicación en catálogo">
              <USelectMenu
                :model-value="catalogForm.catalogPublishMode"
                :items="CATALOG_PUBLISH_MODE_OPTIONS"
                value-key="value"
                label-key="label"
                data-testid="catalog-publish-mode"
                aria-label="Publicación en catálogo"
                class="w-full"
                :disabled="!canUpdate"
                @update:model-value="onCatalogPublishModeChange"
              />
            </UFormField>

            <OnlineStockOverrideFields
              :value="{
                mode: catalogForm.onlineStockPresentation,
                customQuantity: catalogForm.onlineStockPresentationCustomQty,
              }"
              inheritance-scope="variant"
              :disabled="!canUpdate"
              @change="onCatalogStockChange"
            />
          </div>
        </section>

        <section class="product-modal-section" aria-labelledby="variant-prices-title">
          <h3 id="variant-prices-title" class="product-modal-section__title">Precios</h3>
          <VariantPricingTable
            :product-id="productId"
            :variant="variant"
            :can-update="canUpdate"
            :net-cost-cents="variant.purchaseNetCostCents ?? productPurchaseNetCostCents"
            :taxes="taxes"
            :show-margin="showCost && !costWriteOnly"
            :inherited-prices="inheritedPrices"
            :variant-link-key="variantLinkKey"
          />
        </section>
      </div>
    </template>

    <template #footer>
      <div class="flex w-full justify-end gap-3">
        <UButton
          type="button"
          label="Cancelar"
          color="neutral"
          variant="outline"
          :disabled="updateVariantMutation.isPending.value"
          @click="handleCancel"
        />
        <UButton
          type="button"
          label="Guardar"
          color="primary"
          class="hf-primary-control"
          :disabled="!canUpdate"
          :loading="updateVariantMutation.isPending.value"
          @click="persistChanges(saveChangeableKeys, 'Variante actualizada', true, true)"
        />
      </div>
    </template>
  </UModal>
</template>
