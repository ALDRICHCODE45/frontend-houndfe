<script setup lang="ts">
import '../styles/products-plain-table.css'
import '@/core/shared/components/form/hf-form.css'
/**
 * PriceListSection — «Precios de venta» of a saved product (Presentaciones):
 * inline price per list, margins, tier prices and the list modals.
 *
 * T6e: an HfSectionCard sibling of the Presentaciones section cards, colors only
 * from --hf-* (margins in --hf-success / --hf-danger).
 */
import type { FormSubmitEvent } from '@nuxt/ui'
import type { AxiosError } from 'axios'
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { z } from 'zod'
import ConfirmModal from '@/core/shared/components/ConfirmModal.vue'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import HfSectionCard from '@/core/shared/components/form/HfSectionCard.vue'
import RowActionsMenu, { type RowAction } from '@/core/shared/components/RowActionsMenu.vue'
import { productApi } from '../api/product.api'
import { currencyFormatter } from '@/core/shared/utils/currency.utils'
import { mapDomainError, type DomainApiError } from '@/core/shared/utils/error.utils'
import { productQueryKeys } from '@/core/shared/constants/query-keys'
import { useSafeTenantId } from '@/features/auth/composables/useSafeTenantId'
import {
  centsToDecimalInput,
  moneyTextToCents,
  optionalMoneyText,
  readTierRows,
  type TierRowInput,
} from '../composables/useProductForm'
import InlinePriceInput from './InlinePriceInput.vue'
import ProductLinkedVariesMarker from './ProductLinkedVariesMarker.vue'
import { saveWithLinkedApply, useInjectedLinkedApply } from '../composables/useLinkedApply'
import type { GlobalPriceList, PriceList, TierPriceInput, UpdatePriceListPayload } from '../interfaces/product.types'
import { computeProductMargin, type MarginTaxes, type ProductMargin } from '../utils/productMargin'

declare const useToast: () => {
  add: (options: {
    title: string
    description?: string
    color?: 'success' | 'error' | 'warning' | 'primary' | 'neutral'
  }) => void
}

const props = withDefaults(defineProps<{
  productId: string
  canUpdate: boolean
  canDelete: boolean
  /** Net purchase cost of the product (without taxes); 0 when unknown. */
  costCents?: number
  /** Taxes of the product: margin and gain are computed without IVA (D7, PRODUCTOS-02). */
  taxes?: MarginTaxes
  /** D3 (PRODUCTOS-12): margin and gain show only to who may see the cost. */
  showMargin?: boolean
  /** D33: may edit a list's «Nombre para clientes» (`update:GlobalPriceList`). */
  canNameLists?: boolean
  /** linked-products T3: global list id → linked branches where its price is their own («Varía por sucursal»). */
  linkedVaries?: Record<string, readonly string[]>
  /** linked-products T4: global list id → «Norte: $720.00» per branch (`differingValues`). */
  linkedVariesValues?: Record<string, readonly string[]>
}>(), {
  costCents: 0,
  taxes: () => ({ chargeProductTaxes: false, ivaRate: 'IVA_0', iepsRate: 'NO_APLICA' }),
  showMargin: true,
  canNameLists: false,
  linkedVaries: () => ({}),
  linkedVariesValues: () => ({}),
})

const toast = useToast()
const queryClient = useQueryClient()
const tenantId = useSafeTenantId()

// ── Queries ────────────────────────────────────────────────

const { data: priceLists, isFetching, isError, refetch } = useQuery({
  queryKey: computed(() => productQueryKeys.priceLists(tenantId.value, props.productId)),
  queryFn: () => productApi.getPriceLists(props.productId),
  enabled: computed(() => props.productId.length > 0),
  refetchOnWindowFocus: false,
})

// D33 (handoff 58): the global lists carry the «Nombre para clientes» the online store shows.
const { data: globalLists } = useQuery({
  queryKey: productQueryKeys.globalPriceLists(),
  queryFn: () => productApi.getGlobalPriceLists(),
  enabled: computed(() => props.productId.length > 0),
  refetchOnWindowFocus: false,
})

function globalListOf(list: PriceList): GlobalPriceList | undefined {
  const all = globalLists.value ?? []
  return all.find((global) => global.id === list.globalPriceListId) ?? all.find((global) => global.name === list.name)
}

const customerNameOf = (list: PriceList) => globalListOf(list)?.customerFacingName?.trim() || ''

/**
 * Recheck N5 (system «Inherited-value field»): a list without its own price sells at the default
 * list's price (the sale says «Sin precio en Mayoreo: se usa PUBLICO»), so its field stays empty with
 * that price as placeholder and a note; leaving it blank saves nothing.
 */
/** linked-products T3: branches where this list's price is their own. */
function linkedVariesOf(list: PriceList): readonly string[] {
  const id = list.globalPriceListId ?? globalListOf(list)?.id
  return id ? props.linkedVaries[id] ?? [] : []
}
function linkedValuesOf(list: PriceList): readonly string[] {
  const id = list.globalPriceListId ?? globalListOf(list)?.id
  return id ? props.linkedVariesValues[id] ?? [] : []
}

// linked-products T4 (handoff 75 §5.1 `priceList:<globalId>`): a price list save of a linked product
// asks «¿Aplicar también en…?»; cancelling saves nothing and drops the inline draft.
const linkedApply = useInjectedLinkedApply()
const inlineResetTick = ref(0)
// Like `mutate(…, { onSuccess })` before: a per-save callback (e.g. closing the tier modal) never
// runs once this section is gone.
let unmounted = false
onBeforeUnmount(() => {
  unmounted = true
})
async function savePriceList(list: PriceList, payload: UpdatePriceListPayload, onSaved?: () => void) {
  const save = () =>
    updateMutation.mutateAsync({ priceListId: list.id, payload }).then(
      () => {
        if (!unmounted) onSaved?.()
        return true
      },
      () => false,
    )
  const globalId = list.globalPriceListId ?? globalListOf(list)?.id
  const key = globalId ? `priceList:${globalId}` : null
  const tiers = payload.tierPrices ?? list.tierPrices.map((tier) => ({ minQuantity: tier.minQuantity, priceCents: tier.priceCents }))
  const outcome = await saveWithLinkedApply(linkedApply, {
    changes: key ? [key] : [],
    after: key ? { [key]: { priceCents: payload.priceCents ?? list.priceCents, tiers } } : {},
    save,
  })
  if (outcome === 'cancelled') {
    inlinePriceCents[list.id] = list.priceCents
    inlineResetTick.value += 1
  }
}

const defaultList = computed(() => lists.value.find((list) => globalListOf(list)?.isDefault) ?? null)
function inheritedFrom(list: PriceList): PriceList | null {
  const fallback = defaultList.value
  if (!fallback || fallback.id === list.id || list.priceCents > 0 || fallback.priceCents <= 0) return null
  return fallback
}

// PRODUCTOS-19: the same order as when creating — PUBLICO first, then the rest by name.
const lists = computed(() =>
  [...(priceLists.value ?? [])].sort((a, b) => {
    const aPublic = a.name.toUpperCase() === 'PUBLICO'
    const bPublic = b.name.toUpperCase() === 'PUBLICO'
    if (aPublic !== bPublic) return aPublic ? -1 : 1
    return a.name.localeCompare(b.name, 'es', { sensitivity: 'base' })
  }),
)

// ── Inline price editing ──────────────────────────────────

// The last valid price committed inline per list, so a tiers save that
// follows an inline edit carries it.
const inlinePriceCents = reactive<Record<string, number>>({})

function syncInlinePriceInputs(nextLists: PriceList[]) {
  const currentIds = new Set(nextLists.map((l) => l.id))
  for (const id of Object.keys(inlinePriceCents)) {
    if (!currentIds.has(id)) delete inlinePriceCents[id]
  }
  for (const list of nextLists) {
    inlinePriceCents[list.id] = list.priceCents
  }
}

watch(() => lists.value, syncInlinePriceInputs, { immediate: true })

// ── Modal state ────────────────────────────────────────────

const isModalOpen = ref(false)
const editingList = ref<PriceList | null>(null)
const isEditing = computed(() => editingList.value !== null)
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

const CUSTOMER_NAME_MAX = 60
const CUSTOMER_NAME_HELP = 'Es el nombre que ven los clientes en la tienda en línea.'

const formSchema = z.object({
  name: z
    .string({ required_error: 'El nombre es obligatorio' })
    .trim()
    .min(1, 'El nombre es obligatorio')
    .max(50, 'Máximo 50 caracteres'),
  customerFacingName: z.string().trim().max(CUSTOMER_NAME_MAX, `Máximo ${CUSTOMER_NAME_MAX} caracteres`).default(''),
  price: optionalMoneyText().default(''),
})

type FormState = z.infer<typeof formSchema>

const formState = reactive<FormState>({
  name: '',
  customerFacingName: '',
  price: '',
})

// ── Tier prices dynamic rows ───────────────────────────────

const tierRows = ref<TierRowInput[]>([])
let tierKeyCounter = 0

function addTierRow() {
  tierRows.value.push({ key: tierKeyCounter++, minQuantity: '', price: '' })
}

function removeTierRow(index: number) {
  tierRows.value.splice(index, 1)
}

function buildTierPrices(): TierPriceInput[] {
  const read = readTierRows(tierRows.value)
  return 'tiers' in read ? read.tiers : []
}

function tierRowsAreValid(): { valid: boolean; message?: string } {
  const read = readTierRows(tierRows.value)
  if ('errors' in read) return { valid: false, message: Object.values(read.errors)[0] }
  const built = read.tiers
  const quantities = built.map((t) => t.minQuantity)
  const uniqueSet = new Set(quantities)

  if (uniqueSet.size !== quantities.length) {
    return { valid: false, message: 'Las cantidades mínimas deben ser únicas.' }
  }

  for (let i = 1; i < quantities.length; i++) {
    if (quantities[i]! <= quantities[i - 1]!) {
      return {
        valid: false,
        message: 'Las cantidades mínimas deben ser estrictamente ascendentes.',
      }
    }
  }

  for (const row of tierRows.value) {
    const qty = String(row.minQuantity).trim()
    if (qty !== '' && (Number.isNaN(Number(qty)) || Number(qty) < 0)) {
      return { valid: false, message: 'Las cantidades mínimas deben ser enteros >= 0.' }
    }
  }

  return { valid: true }
}

const tierError = ref('')

// ── Open modal ─────────────────────────────────────────────

function openCreate() {
  editingList.value = null
  formState.name = ''
  formState.customerFacingName = ''
  formState.price = ''
  tierRows.value = []
  tierKeyCounter = 0
  tierError.value = ''
  isModalOpen.value = true
}

function closeModal() {
  isModalOpen.value = false
  editingList.value = null
  tierError.value = ''
}

// ── Mutations ──────────────────────────────────────────────

async function invalidatePriceLists() {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: productQueryKeys.priceLists(tenantId.value, props.productId) }),
    queryClient.invalidateQueries({ queryKey: productQueryKeys.globalPriceLists() }),
    queryClient.invalidateQueries({ queryKey: productQueryKeys.variants(tenantId.value, props.productId) }),
    queryClient.invalidateQueries({ queryKey: productQueryKeys.detail(tenantId.value, props.productId) }),
  ])
}

const createMutation = useMutation({
  mutationFn: (input: { name: string; customerFacingName: string }) =>
    productApi.createGlobalPriceList({
      name: input.name,
      ...(input.customerFacingName ? { customerFacingName: input.customerFacingName } : {}),
    }),
  onSuccess: async () => {
    closeModal()
    toast.add({
      title: 'Lista creada',
      description: 'La lista de precios se creó y está disponible en todos los productos.',
      color: 'success',
    })
    await invalidatePriceLists()
  },
  onError: (error) => {
    toast.add({
      title: 'Error al crear lista',
      description: mapDomainError(error as AxiosError<DomainApiError>),
      color: 'error',
    })
  },
})

const updateMutation = useMutation({
  mutationFn: (params: { priceListId: string; payload: UpdatePriceListPayload }) =>
    productApi.updatePriceList(props.productId, params.priceListId, params.payload),
  onSuccess: async () => {
    closeModal()
    toast.add({
      title: 'Lista actualizada',
      description: 'Los cambios se guardaron correctamente.',
      color: 'success',
    })
    await invalidatePriceLists()
  },
  onError: (error) => {
    toast.add({
      title: 'Error al actualizar lista',
      description: mapDomainError(error as AxiosError<DomainApiError>),
      color: 'error',
    })
  },
})

const isSaving = computed(() => createMutation.isPending.value || updateMutation.isPending.value)

const deleteMutation = useMutation({
  mutationFn: (priceListId: string) => productApi.removeGlobalPriceList(priceListId),
  onSuccess: async () => {
    toast.add({
      title: 'Lista eliminada',
      description: 'La lista de precios fue eliminada correctamente.',
      color: 'success',
    })
    await invalidatePriceLists()
  },
  onError: (error) => {
    toast.add({
      title: 'Error al eliminar lista',
      description: mapDomainError(error as AxiosError<DomainApiError>),
      color: 'error',
    })
  },
})

// ── Handlers ───────────────────────────────────────────────

function handleSubmit(event: FormSubmitEvent<FormState>) {
  const tierValidation = tierRowsAreValid()
  if (!tierValidation.valid) {
    tierError.value = tierValidation.message ?? 'Error en escalas de precios.'
    return
  }
  tierError.value = ''

  const tiers = buildTierPrices()
  const priceCents = moneyTextToCents(event.data.price) ?? 0

  if (isEditing.value && editingList.value) {
    void savePriceList(editingList.value, {
      priceCents,
      ...(tiers.length > 0 ? { tierPrices: tiers } : { tierPrices: [] }),
    })
  } else {
    createMutation.mutate({ name: event.data.name.trim(), customerFacingName: (event.data.customerFacingName ?? '').trim() })
  }
}

function handleInlinePriceSave(list: PriceList, nextPriceCents: number) {
  if (!props.canUpdate) return
  inlinePriceCents[list.id] = nextPriceCents
  if (nextPriceCents === list.priceCents) return

  const tierPricesPayload =
    list.tierPrices.length > 0
      ? list.tierPrices.map((t) => ({ minQuantity: t.minQuantity, priceCents: t.priceCents }))
      : undefined

  void savePriceList(list, {
    priceCents: nextPriceCents,
    ...(tierPricesPayload ? { tierPrices: tierPricesPayload } : {}),
  })
}

function handleDeletePriceList(list: PriceList) {
  if (!props.canDelete) return

  // DELETE /price-lists/:id removes the GLOBAL list: send its global id, never the product's
  // price row id (SMOKE-01). `mutate` keeps a refusal in onError instead of an uncaught rejection.
  const globalPriceListId = list.globalPriceListId ?? globalListOf(list)?.id
  if (!globalPriceListId) return
  openConfirm(
    `¿Quieres eliminar la lista de precios ${list.name}? La lista se quitará de todos los productos de la sucursal.`,
    () => {
      deleteMutation.mutate(globalPriceListId)
    },
  )
}

// ── «Nombre para clientes» (D33) ───────────────────────────

const customerNameSchema = z.object({
  customerFacingName: z.string().trim().max(CUSTOMER_NAME_MAX, `Máximo ${CUSTOMER_NAME_MAX} caracteres`),
})
type CustomerNameState = z.infer<typeof customerNameSchema>
const customerNameState = reactive<CustomerNameState>({ customerFacingName: '' })
const customerNameList = ref<PriceList | null>(null)
const isCustomerNameOpen = computed({
  get: () => customerNameList.value !== null,
  set: (open: boolean) => { if (!open) customerNameList.value = null },
})

function openCustomerName(list: PriceList) {
  customerNameState.customerFacingName = customerNameOf(list)
  customerNameList.value = list
}

const customerNameMutation = useMutation({
  mutationFn: (input: { globalPriceListId: string; customerFacingName: string | null }) =>
    productApi.updateGlobalPriceList(input.globalPriceListId, { customerFacingName: input.customerFacingName }),
  onSuccess: async () => {
    customerNameList.value = null
    toast.add({ title: 'Nombre para clientes guardado', description: 'La tienda en línea ya muestra este nombre.', color: 'success' })
    await queryClient.invalidateQueries({ queryKey: productQueryKeys.globalPriceLists() })
  },
  onError: (error) => {
    toast.add({
      title: 'No se pudo guardar el nombre para clientes',
      description: mapDomainError(error as AxiosError<DomainApiError>),
      color: 'error',
    })
  },
})

function handleSaveCustomerName(event: FormSubmitEvent<CustomerNameState>) {
  const list = customerNameList.value
  const globalPriceListId = list && (list.globalPriceListId ?? globalListOf(list)?.id)
  if (!props.canNameLists || !globalPriceListId) return
  // Blank clears it: the store goes back to the internal name.
  customerNameMutation.mutate({ globalPriceListId, customerFacingName: event.data.customerFacingName.trim() || null })
}

// ── Tier price modal (from table "+" button) ──────────────

const isTierModalOpen = ref(false)
const selectedList = ref<PriceList | null>(null)
const tierModalRows = ref<TierRowInput[]>([])
const tierModalErrors = ref<Record<number, string>>({})
let tierModalKeyCounter = 0

function openTierModal(list: PriceList) {
  selectedList.value = list
  tierModalErrors.value = {}
  tierModalKeyCounter = 0
  tierModalRows.value = list.tierPrices.map((tier) => ({
    key: tierModalKeyCounter++,
    minQuantity: tier.minQuantity,
    price: centsToDecimalInput(tier.priceCents),
  }))
  if (tierModalRows.value.length === 0) {
    tierModalRows.value.push({
      key: tierModalKeyCounter++,
      minQuantity: 0,
      price: centsToDecimalInput(list.priceCents),
    })
  }
  isTierModalOpen.value = true
}

function closeTierModal() {
  isTierModalOpen.value = false
  selectedList.value = null
  tierModalRows.value = []
}

function addTierModalRow() {
  tierModalRows.value.push({ key: tierModalKeyCounter++, minQuantity: '', price: '' })
}

function removeTierModalRow(index: number) {
  tierModalRows.value.splice(index, 1)
  if (tierModalRows.value.length === 0) addTierModalRow()
}

function handleSaveTierModal() {
  if (!props.canUpdate || !selectedList.value) return

  const read = readTierRows(tierModalRows.value)
  if ('errors' in read) {
    tierModalErrors.value = read.errors
    return
  }
  tierModalErrors.value = {}
  const filledRows = read.tiers

  const hasInvalidQty = filledRows.some(
    (row) => !Number.isInteger(row.minQuantity) || row.minQuantity < 0,
  )
  if (hasInvalidQty) {
    toast.add({
      title: 'Cantidad inválida',
      description: 'Las cantidades deben ser enteros >= 0.',
      color: 'warning',
    })
    return
  }

  const quantitySet = new Set(filledRows.map((row) => row.minQuantity))
  if (quantitySet.size !== filledRows.length) {
    toast.add({
      title: 'Cantidades repetidas',
      description: 'No se pueden repetir cantidades.',
      color: 'warning',
    })
    return
  }

  void savePriceList(
    selectedList.value,
    {
      priceCents: inlinePriceCents[selectedList.value.id] ?? selectedList.value.priceCents,
      tierPrices: filledRows,
    },
    () => closeTierModal(),
  )
}

// D7: margin without IVA, computed here with the same formula as the server margin (handoff 50 §8).
function marginOf(priceCents: number): ProductMargin | null {
  return computeProductMargin({ priceCents, netCostCents: props.costCents, taxes: props.taxes })
}

function marginClass(margin: ProductMargin | null): string {
  if (!margin) return 'text-(--hf-muted)'
  return margin.amountCents >= 0 ? 'text-(--hf-success)' : 'text-(--hf-danger)'
}

function formatPercent(margin: ProductMargin | null): string {
  return margin ? `${margin.percent}%` : '—'
}

function formatGain(margin: ProductMargin | null, unit: string): string {
  return margin ? `${currencyFormatter.format(margin.amountCents / 100)} ${unit}` : '—'
}

function actionsFor(list: PriceList): RowAction[] {
  return [
    {
      key: 'tiers',
      label: list.tierPrices.length > 0 ? 'Editar cantidades' : 'Precios por cantidad',
      icon: 'i-lucide-layers',
      disabled: !props.canUpdate,
    },
    ...(props.canNameLists
      ? [{ key: 'customer-name', label: 'Nombre para clientes', icon: 'i-lucide-store' }]
      : []),
    ...(props.canDelete
      ? [{ key: 'delete', label: 'Eliminar…', icon: 'i-lucide-trash-2', destructive: true }]
      : []),
  ]
}

function onAction(key: string, list: PriceList) {
  if (key === 'tiers') openTierModal(list)
  else if (key === 'customer-name') openCustomerName(list)
  else if (key === 'delete') handleDeletePriceList(list)
}

</script>

<template>
  <HfSectionCard id="product-price-lists" title="Precios de venta" :heading-level="2">
    <div class="overflow-x-auto rounded-md border border-(--hf-border)">
      <table class="hf-plain-table hf-plain-table--hover products-plain-table products-price-table min-w-full divide-y divide-(--hf-border) text-sm" data-stack>
        <thead>
          <tr>
            <th class="px-4 py-3 text-left font-semibold">Lista de precios</th>
            <th class="px-4 py-3 text-right font-semibold">
              Precio de venta
              <span class="block text-xs font-normal text-(--hf-muted)">Con impuestos</span>
            </th>
            <th v-if="showMargin" class="px-4 py-3 text-right font-semibold">
              Margen
              <span class="block text-xs font-normal text-(--hf-muted)">Sin IVA</span>
            </th>
            <th v-if="showMargin" class="px-4 py-3 text-right font-semibold">
              Ganancia
              <span class="block text-xs font-normal text-(--hf-muted)">Sin IVA</span>
            </th>
            <th class="w-16 px-4 py-3"><span class="sr-only">Acciones</span></th>
          </tr>
        </thead>

        <tbody class="divide-y divide-(--hf-border)">
          <tr v-if="isError && lists.length === 0">
            <td :colspan="showMargin ? 5 : 3" class="p-4">
              <EmptyState
                kind="error"
                title="No se pudieron cargar los precios"
                action-label="Reintentar"
                :action-loading="isFetching"
                @action="refetch()"
              />
            </td>
          </tr>

          <template v-else-if="isFetching && lists.length === 0">
            <tr v-for="n in 3" :key="n" data-testid="price-lists-skeleton" aria-busy="true">
              <td :colspan="showMargin ? 5 : 3" class="px-4 py-3"><USkeleton class="h-6 w-full" /></td>
            </tr>
          </template>

          <tr v-else-if="lists.length === 0">
            <td :colspan="showMargin ? 5 : 3" class="px-4 py-3 text-(--hf-muted)">Sin listas de precios registradas.</td>
          </tr>

          <template v-else>
            <template v-for="list in lists" :key="list.id">
              <!-- Main price row -->
              <tr>
                <td class="px-4 py-3 font-semibold text-(--hf-heading)" data-area="name">
                  {{ list.name }}
                  <span v-if="customerNameOf(list)" class="block text-xs font-normal text-(--hf-muted)">
                    En la tienda: {{ customerNameOf(list) }}
                  </span>
                  <span v-if="linkedVariesOf(list).length > 0" class="mt-1 block">
                    <ProductLinkedVariesMarker
                      :label="`Precio en ${list.name}`"
                      :field="`priceList:${list.globalPriceListId ?? globalListOf(list)?.id ?? ''}`"
                      :branch-names="linkedVariesOf(list)"
                      :values="linkedValuesOf(list)"
                    />
                  </span>
                </td>

                <td class="px-4 py-3 text-right" data-area="price" data-label="Precio de venta con impuestos">
                  <InlinePriceInput
                    :key="`${list.id}-${inlineResetTick}`"
                    class="ml-auto max-w-xs"
                    :price-cents="list.priceCents"
                    :inherited-cents="inheritedFrom(list)?.priceCents"
                    :disabled="!canUpdate"
                    :label="`Precio de venta de ${list.name}, con impuestos incluidos`"
                    @commit="handleInlinePriceSave(list, $event)"
                  />
                  <p
                    v-if="inheritedFrom(list)"
                    class="mt-1 text-xs text-(--hf-muted)"
                    :data-testid="`price-list-inherited-${list.id}`"
                  >Sin precio propio: usa {{ inheritedFrom(list)!.name }} ({{ currencyFormatter.format(inheritedFrom(list)!.priceCents / 100) }})</p>
                </td>

                <td
                  v-if="showMargin"
                  class="hf-figure px-4 py-3 text-right"
                  :class="marginClass(marginOf(list.priceCents))"
                  data-area="margin"
                  data-label="Margen"
                >
                  {{ formatPercent(marginOf(list.priceCents)) }}
                </td>

                <td
                  v-if="showMargin"
                  class="hf-figure px-4 py-3 text-right"
                  :class="marginClass(marginOf(list.priceCents))"
                  data-area="gain"
                  data-label="Ganancia"
                >
                  {{ formatGain(marginOf(list.priceCents), 'por Unidad') }}
                </td>

                <td class="px-4 py-3 text-right" data-area="actions">
                  <RowActionsMenu
                    :actions="actionsFor(list)"
                    :row-label="`la lista ${list.name}`"
                    @select="onAction($event, list)"
                  />
                </td>
              </tr>

              <!-- Tier prices sub-rows -->
              <tr v-for="tier in list.tierPrices" :key="tier.id">
                <td class="py-2 pl-8 pr-4 text-sm text-(--hf-muted)" data-area="name">{{ tier.minQuantity }} o más</td>
                <td class="hf-figure px-4 py-2 text-right text-sm" data-area="price">
                  $ {{ centsToDecimalInput(tier.priceCents) }}
                  <span class="text-xs text-(--hf-muted)">por unidad</span>
                </td>
                <td
                  v-if="showMargin"
                  class="hf-figure px-4 py-2 text-right text-sm"
                  :class="marginClass(marginOf(tier.priceCents))"
                  data-area="margin"
                  data-label="Margen"
                >
                  {{ formatPercent(marginOf(tier.priceCents)) }}
                </td>
                <td
                  v-if="showMargin"
                  class="hf-figure px-4 py-2 text-right text-sm"
                  :class="marginClass(marginOf(tier.priceCents))"
                  data-area="gain"
                  data-label="Ganancia"
                >
                  {{ formatGain(marginOf(tier.priceCents), 'por unidad') }}
                </td>
                <td />
              </tr>
            </template>
          </template>
        </tbody>
      </table>
    </div>

    <div v-if="canUpdate" class="mt-3">
      <UButton
        label="Agregar lista de precios"
        icon="i-lucide-plus"
        variant="link"
        class="min-h-11 text-(--hf-action)"
        size="sm"
        @click="openCreate"
      />
    </div>
  </HfSectionCard>

  <!-- Create list modal (global) -->
  <UModal class="hf-dialog"
    v-model:open="isModalOpen"
    :title="isEditing ? `Editar lista: ${editingList?.name}` : 'Nueva lista de precios'"
    :content="{ class: 'hf-theme hf-ui sm:max-w-md' }"
  >
    <template #body>
      <UForm
        id="price-list-form"
        :schema="formSchema"
        :state="formState"
        class="flex flex-col gap-4"
        @submit="handleSubmit"
      >
        <UFormField v-if="!isEditing" label="Nombre" name="name">
          <UInput
            v-model="formState.name"
            placeholder="Ej: Mayoreo"
            :disabled="isSaving"
            size="lg"
          />
        </UFormField>

        <UFormField v-if="!isEditing" label="Nombre para clientes" name="customerFacingName" :help="CUSTOMER_NAME_HELP">
          <UInput
            v-model="formState.customerFacingName"
            data-testid="price-list-create-customer-name"
            placeholder="Ej: Precio regular"
            :disabled="isSaving"
            size="lg"
          />
        </UFormField>

        <template v-if="isEditing">
          <UFormField label="Precio base" name="price">
            <UInput v-model="formState.price" placeholder="199.90" :disabled="isSaving" size="lg">
              <template #leading>
                <span class="text-sm text-(--hf-muted)">$</span>
              </template>
            </UInput>
          </UFormField>

          <div class="space-y-3">
            <div class="flex items-center justify-between">
              <p class="text-sm font-medium">Precios por volumen</p>
              <UButton
                type="button"
                label="Agregar escala"
                icon="i-lucide-plus"
                size="xs"
                variant="outline"
                :disabled="isSaving"
                @click="addTierRow"
              />
            </div>

            <div v-if="tierRows.length === 0" class="text-sm text-(--hf-muted)">
              Sin escalas de precio.
            </div>

            <div v-else class="space-y-2">
              <div
                v-for="(row, index) in tierRows"
                :key="row.key"
                class="grid grid-cols-[1fr_1fr_auto] items-end gap-2"
              >
                <UFormField :label="index === 0 ? 'Cantidad mínima' : undefined">
                  <UInputNumber
                    v-model="row.minQuantity"
                    placeholder="0"
                    :min="0"
                    :disabled="isSaving"
                    class="w-full"
                  />
                </UFormField>

                <UFormField :label="index === 0 ? 'Precio' : undefined">
                  <UInput v-model="row.price" placeholder="150.00" :disabled="isSaving">
                    <template #leading>
                      <span class="text-sm text-(--hf-muted)">$</span>
                    </template>
                  </UInput>
                </UFormField>

                <UButton
                  icon="i-lucide-x"
                  color="error"
                  variant="ghost"
                  size="xs"
                  aria-label="Quitar esta escala"
                  :disabled="isSaving"
                  class="mb-0.5"
                  @click="removeTierRow(index)"
                />
              </div>
            </div>

            <p v-if="tierError" class="text-sm text-(--hf-danger)">{{ tierError }}</p>
          </div>
        </template>
      </UForm>
    </template>

    <template #footer>
      <div class="flex w-full justify-end gap-3">
        <UButton
          label="Cancelar"
          color="neutral"
          variant="outline"
          :disabled="isSaving"
          @click="closeModal"
        />
        <UButton
          :label="isEditing ? 'Guardar cambios' : 'Crear lista'"
          type="submit"
          form="price-list-form"
          color="primary"
          class="hf-primary-control"
          :loading="isSaving"
        />
      </div>
    </template>
  </UModal>

  <!-- D33: «Nombre para clientes» of a global list (PUBLICO included) -->
  <UModal class="hf-dialog"
    v-model:open="isCustomerNameOpen"
    :title="`Nombre para clientes: ${customerNameList?.name ?? ''}`"
    :content="{ class: 'hf-theme hf-ui sm:max-w-md' }"
  >
    <template #body>
      <UForm
        id="price-list-customer-name-form"
        :schema="customerNameSchema"
        :state="customerNameState"
        class="flex flex-col gap-4"
        @submit="handleSaveCustomerName"
      >
        <UFormField label="Nombre para clientes" name="customerFacingName" :help="CUSTOMER_NAME_HELP">
          <UInput
            v-model="customerNameState.customerFacingName"
            data-testid="price-list-customer-name"
            placeholder="Ej: Precio regular"
            :disabled="customerNameMutation.isPending.value"
            size="lg"
          />
        </UFormField>
      </UForm>
    </template>

    <template #footer>
      <div class="flex w-full justify-end gap-3">
        <UButton
          label="Cancelar"
          color="neutral"
          variant="outline"
          :disabled="customerNameMutation.isPending.value"
          @click="isCustomerNameOpen = false"
        />
        <UButton
          label="Guardar"
          type="submit"
          form="price-list-customer-name-form"
          color="primary"
          class="hf-primary-control"
          data-testid="price-list-customer-name-save"
          :loading="customerNameMutation.isPending.value"
        />
      </div>
    </template>
  </UModal>

  <!-- Tier prices modal (from table "+" button) -->
  <UModal class="hf-dialog"
    v-model:open="isTierModalOpen"
    title="Precios por cantidad"
    :content="{ class: 'hf-theme hf-ui sm:max-w-3xl' }"
  >
    <template #body>
      <div class="space-y-4">
        <div class="flex flex-wrap items-center gap-2">
          <span class="font-medium">{{ selectedList?.name }}</span>
        </div>

        <!-- One row per tier, split by hairlines: never cards inside the dialog. -->
        <div class="divide-y divide-(--hf-border) border-y border-(--hf-border)">
          <div
            v-for="(row, index) in tierModalRows"
            :key="row.key"
            class="grid grid-cols-1 gap-3 py-3 md:grid-cols-[1fr_1fr_auto] md:items-start"
          >
            <div class="flex items-center gap-2">
              <UInputNumber v-model="row.minQuantity" :min="0" class="flex-1" />
              <span class="shrink-0 text-xs text-(--hf-muted)">o más</span>
            </div>

            <div>
              <div class="relative">
                <span
                  class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-(--hf-muted)"
                  >$</span
                >
                <UInput
                  v-model="row.price"
                  inputmode="decimal"
                  class="w-full"
                  :ui="{ base: 'pl-7 pr-24' }"
                  :aria-label="`Precio por unidad, fila ${index + 1}`"
                  :aria-invalid="tierModalErrors[row.key] ? 'true' : undefined"
                  :aria-describedby="tierModalErrors[row.key] ? `list-tier-${row.key}-message` : undefined"
                />
                <span
                  class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-(--hf-muted)"
                  >por Unidad</span
                >
              </div>
              <p
                v-if="tierModalErrors[row.key]"
                :id="`list-tier-${row.key}-message`"
                class="hf-form-field__message"
                data-tone="error"
              >
                {{ tierModalErrors[row.key] }}
              </p>
            </div>

            <div class="flex justify-end md:justify-center">
              <UButton
                type="button"
                icon="i-lucide-trash-2"
                color="error"
                variant="ghost"
                aria-label="Quitar este precio por cantidad"
                :disabled="tierModalRows.length === 1 && index === 0"
                @click="removeTierModalRow(index)"
              />
            </div>
          </div>
        </div>

        <UButton
          type="button"
          label="+ Agregar"
          color="neutral"
          variant="outline"
          @click="addTierModalRow"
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
          :disabled="updateMutation.isPending.value"
          @click="closeTierModal"
        />
        <UButton
          type="button"
          label="Guardar"
          color="primary"
          class="hf-primary-control"
          :loading="updateMutation.isPending.value"
          @click="handleSaveTierModal"
        />
      </div>
    </template>
  </UModal>

  <ConfirmModal class="hf-dialog"
    :open="confirmState.open"
    :description="confirmState.description"
    confirm-label="Eliminar"
    confirm-color="error"
    :loading="deleteMutation.isPending.value"
    @update:open="confirmState.open = $event"
    @confirm="handleConfirm"
  />
</template>
