<script setup lang="ts">
import '../styles/products-plain-table.css'
import '@/core/shared/components/form/hf-form.css'
import type { AxiosError } from 'axios'
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { productApi } from '../api/product.api'
import { currencyFormatter } from '@/core/shared/utils/currency.utils'
import { mapDomainError, type DomainApiError } from '@/core/shared/utils/error.utils'
import { productQueryKeys } from '@/core/shared/constants/query-keys'
import { useSafeTenantId } from '@/features/auth/composables/useSafeTenantId'
import RowActionsMenu, { type RowAction } from '@/core/shared/components/RowActionsMenu.vue'
import { centsToDecimalInput, readTierRows, type TierRowInput } from '../composables/useProductForm'
import InlinePriceInput from './InlinePriceInput.vue'
import { saveWithLinkedApply, useInjectedLinkedApply } from '../composables/useLinkedApply'
import { computeProductMargin, type MarginTaxes, type ProductMargin } from '../utils/productMargin'
import type {
  ProductVariant,
  UpsertVariantPricePayload,
  VariantPrice,
} from '../interfaces/product.types'

declare const useToast: () => {
  add: (options: {
    title: string
    description?: string
    color?: 'success' | 'error' | 'warning' | 'primary' | 'neutral'
  }) => void
}

const props = withDefaults(defineProps<{
  productId: string
  variant: ProductVariant
  canUpdate: boolean
  /** Net cost of the variant (its own, else the product's); 0 when unknown. */
  netCostCents?: number
  /** Taxes of the product: margin and gain are computed without IVA (D7). */
  taxes?: MarginTaxes
  /** D3: margin and gain show only to who may see the cost. */
  showMargin?: boolean
  /** D15: the product's price per price list id, used when the variant has no own price. */
  inheritedPrices?: Record<string, number>
  /** linked-products T4: the variant's `variantLinkKey` here (null when not linked). */
  variantLinkKey?: string | null
}>(), {
  variantLinkKey: null,
  netCostCents: 0,
  taxes: () => ({ chargeProductTaxes: false, ivaRate: 'IVA_0', iepsRate: 'NO_APLICA' }),
  showMargin: true,
  inheritedPrices: () => ({}),
})

const toast = useToast()
const queryClient = useQueryClient()
const tenantId = useSafeTenantId()

// The last valid price committed inline per list, so a tiers save that
// follows an inline edit carries it.
const salePriceCents = reactive<Record<string, number>>({})

function syncSalePriceInputs(prices: VariantPrice[]) {
  for (const key of Object.keys(salePriceCents)) {
    delete salePriceCents[key]
  }

  for (const variantPrice of prices) {
    salePriceCents[variantPrice.priceListId] = variantPrice.priceCents
  }
}

watch(
  () => props.variant.variantPrices,
  (prices) => {
    syncSalePriceInputs(prices)
  },
  { immediate: true },
)

const upsertVariantPriceMutation = useMutation({
  mutationFn: (params: { priceListId: string; payload: UpsertVariantPricePayload }) =>
    productApi.upsertVariantPrice(
      props.productId,
      props.variant.id,
      params.priceListId,
      params.payload,
    ),
  onSuccess: async () => {
    toast.add({
      title: 'Precio de variante actualizado',
      description: 'Los cambios se guardaron correctamente.',
      color: 'success',
    })

    await Promise.all([
      queryClient.invalidateQueries({ queryKey: productQueryKeys.variants(tenantId.value, props.productId) }),
      queryClient.invalidateQueries({
        queryKey: productQueryKeys.variantPrices(tenantId.value, props.productId, props.variant.id),
      }),
    ])
  },
  onError: (error) => {
    toast.add({
      title: 'Error al guardar precio',
      description: mapDomainError(error as AxiosError<DomainApiError>),
      color: 'error',
    })
  },
})

// linked-products T4 (`variant:<key>:price:<globalPriceListId>`): a linked variant's price asks
// «¿Aplicar también en…?»; cancelling saves nothing and drops the inline draft.
const linkedApply = useInjectedLinkedApply()
const inlineResetTick = ref(0)
// Like `mutate(…, { onSuccess })` before: a per-save callback (e.g. closing the tier modal) never
// runs once this section is gone.
let unmounted = false
onBeforeUnmount(() => {
  unmounted = true
})
async function saveVariantPrice(variantPrice: VariantPrice, payload: UpsertVariantPricePayload, onSaved?: () => void) {
  const key = props.variantLinkKey ? `variant:${props.variantLinkKey}:price:${variantPrice.priceListId}` : null
  const outcome = await saveWithLinkedApply(linkedApply, {
    changes: key ? [key] : [],
    after: key ? { [key]: { priceCents: payload.priceCents, tiers: payload.tierPrices ?? getTierPricesPayload(variantPrice) } } : {},
    // T6: the price before this save (inside the variant modal the ask comes after saving).
    before: key ? { [key]: { priceCents: variantPrice.priceCents, tiers: getTierPricesPayload(variantPrice) } } : {},
    save: () =>
      upsertVariantPriceMutation.mutateAsync({ priceListId: variantPrice.priceListId, payload }).then(
        () => {
          if (!unmounted) onSaved?.()
          return true
        },
        () => false,
      ),
  })
  if (outcome === 'cancelled') {
    salePriceCents[variantPrice.priceListId] = variantPrice.priceCents
    inlineResetTick.value += 1
  }
}

function getTierPricesPayload(variantPrice: VariantPrice) {
  return variantPrice.tierPrices.map((tier) => ({
    minQuantity: tier.minQuantity,
    priceCents: tier.priceCents,
  }))
}

function handleInlinePriceSave(variantPrice: VariantPrice, nextPriceCents: number) {
  if (!props.canUpdate) return

  salePriceCents[variantPrice.priceListId] = nextPriceCents
  if (nextPriceCents === variantPrice.priceCents) return

  void saveVariantPrice(variantPrice, {
    priceCents: nextPriceCents,
    ...(variantPrice.tierPrices.length > 0
      ? { tierPrices: getTierPricesPayload(variantPrice) }
      : {}),
  })
}

/**
 * D15 / handoff 50 §1 (the server prices it; this only says it): a variant has its own price when its
 * PUBLICO price is above 0. Without it, a list it has no price in sells at the product's price for that
 * list. With it, such a list falls back to the variant's own public price (never the product's).
 */
const ownPublicCents = computed(() =>
  props.variant.variantPrices.find((price) => price.priceListName.toUpperCase() === 'PUBLICO')?.priceCents ?? 0,
)

function fallbackOf(variantPrice: VariantPrice): { cents: number; source: 'product' | 'own-public' } | null {
  if (variantPrice.priceCents > 0) return null
  if (ownPublicCents.value > 0) return { cents: ownPublicCents.value, source: 'own-public' }
  const inherited = props.inheritedPrices[variantPrice.priceListId] ?? 0
  return inherited > 0 ? { cents: inherited, source: 'product' } : null
}

function fallbackText(variantPrice: VariantPrice): string {
  const fallback = fallbackOf(variantPrice)
  if (!fallback) return ''
  const amount = currencyFormatter.format(fallback.cents / 100)
  return fallback.source === 'product'
    ? `Sin precio propio: se vende a ${amount}, el precio del producto.`
    : `Sin precio en esta lista: se vende a ${amount}, su precio público.`
}

function effectivePriceOf(variantPrice: VariantPrice): number {
  return fallbackOf(variantPrice)?.cents ?? variantPrice.priceCents
}

// D7: margin without IVA, computed here with the same formula as the server margin (handoff 50 §8).
function marginOf(priceCents: number): ProductMargin | null {
  return computeProductMargin({ priceCents, netCostCents: props.netCostCents, taxes: props.taxes })
}

function marginClass(margin: ProductMargin | null): string {
  if (!margin) return 'text-muted'
  return margin.amountCents >= 0 ? 'text-success' : 'text-error'
}

function formatPercent(margin: ProductMargin | null): string {
  return margin ? `${margin.percent}%` : '—'
}

function formatGain(margin: ProductMargin | null, unit: string): string {
  return margin ? `${currencyFormatter.format(margin.amountCents / 100)} ${unit}` : '—'
}

function actionsFor(variantPrice: VariantPrice): RowAction[] {
  return [
    {
      key: 'tiers',
      label: variantPrice.tierPrices.length > 0 ? 'Editar cantidades' : 'Precios por cantidad',
      icon: 'i-lucide-layers',
      disabled: !props.canUpdate,
    },
  ]
}


const isTierModalOpen = ref(false)
const selectedVariantPrice = ref<VariantPrice | null>(null)
const tierRows = ref<TierRowInput[]>([])
const tierErrors = ref<Record<number, string>>({})
let tierRowKeyCounter = 0

const selectedPriceListName = computed(() => selectedVariantPrice.value?.priceListName ?? '')

function openTierPricesModal(variantPrice: VariantPrice) {
  selectedVariantPrice.value = variantPrice
  tierErrors.value = {}
  tierRowKeyCounter = 0
  tierRows.value = variantPrice.tierPrices.map((tier) => ({
    key: tierRowKeyCounter++,
    minQuantity: tier.minQuantity,
    price: centsToDecimalInput(tier.priceCents),
  }))

  if (tierRows.value.length === 0) {
    tierRows.value.push({
      key: tierRowKeyCounter++,
      minQuantity: 0,
      price: centsToDecimalInput(variantPrice.priceCents),
    })
  }

  isTierModalOpen.value = true
}

function closeTierPricesModal() {
  isTierModalOpen.value = false
  selectedVariantPrice.value = null
  tierRows.value = []
}

function addTierRow() {
  tierRows.value.push({ key: tierRowKeyCounter++, minQuantity: '', price: '' })
}

function removeTierRow(index: number) {
  tierRows.value.splice(index, 1)

  if (tierRows.value.length === 0) {
    addTierRow()
  }
}

function handleSaveTierPrices() {
  if (!props.canUpdate || !selectedVariantPrice.value) return

  const read = readTierRows(tierRows.value)
  if ('errors' in read) {
    tierErrors.value = read.errors
    return
  }
  tierErrors.value = {}
  const filledRows = read.tiers

  const hasInvalidQty = filledRows.some(
    (row) => !Number.isInteger(row.minQuantity) || row.minQuantity < 0,
  )

  if (hasInvalidQty) {
    toast.add({
      title: 'Cantidad inválida',
      description: 'Las cantidades mínimas deben ser números enteros mayores o iguales a 0.',
      color: 'warning',
    })
    return
  }

  const quantitySet = new Set(filledRows.map((row) => row.minQuantity))
  if (quantitySet.size !== filledRows.length) {
    toast.add({
      title: 'Cantidades repetidas',
      description: 'No se pueden repetir cantidades mínimas en precios por cantidad.',
      color: 'warning',
    })
    return
  }

  const currentPrice = selectedVariantPrice.value

  void saveVariantPrice(
    currentPrice,
    {
      priceCents: salePriceCents[currentPrice.priceListId] ?? currentPrice.priceCents,
      tierPrices: filledRows,
    },
    () => closeTierPricesModal(),
  )
}
</script>

<template>
  <div class="overflow-x-auto rounded-md border border-default">
    <table class="hf-plain-table hf-plain-table--hover products-plain-table min-w-full divide-y divide-default text-sm">
      <thead>
        <tr>
          <th class="px-4 py-3 text-left font-semibold">Lista de precios</th>
          <th class="px-4 py-3 text-right font-semibold">
            Precio de venta
            <span class="block text-xs font-normal text-muted">Con impuestos</span>
          </th>
          <th v-if="showMargin" class="px-4 py-3 text-right font-semibold">
            Margen
            <span class="block text-xs font-normal text-muted">Sin IVA</span>
          </th>
          <th v-if="showMargin" class="px-4 py-3 text-right font-semibold">
            Ganancia
            <span class="block text-xs font-normal text-muted">Sin IVA</span>
          </th>
          <th class="w-16 px-4 py-3"><span class="sr-only">Acciones</span></th>
        </tr>
      </thead>

      <tbody class="divide-y divide-default">
        <tr v-if="variant.variantPrices.length === 0">
          <td :colspan="showMargin ? 5 : 3" class="px-4 py-3 text-muted">
            Sin listas de precios para esta variante.
          </td>
        </tr>

        <template v-for="variantPrice in variant.variantPrices" :key="variantPrice.id">
          <!-- Main price row -->
          <tr>
            <td class="px-4 py-3 font-semibold text-highlighted">
              {{ variantPrice.priceListName }}
            </td>

            <td class="px-4 py-3 text-right">
              <InlinePriceInput
                :key="`${variantPrice.priceListId}-${inlineResetTick}`"
                class="ml-auto max-w-xs"
                :price-cents="variantPrice.priceCents"
                :disabled="!canUpdate"
                :label="`Precio de venta de ${variantPrice.priceListName}, con impuestos incluidos`"
                @commit="handleInlinePriceSave(variantPrice, $event)"
              />
              <p
                v-if="fallbackOf(variantPrice)"
                class="mt-1 text-xs text-muted"
                data-testid="variant-inherited-price"
              >
                {{ fallbackText(variantPrice) }}
              </p>
            </td>

            <td
              v-if="showMargin"
              class="hf-figure px-4 py-3 text-right"
              :class="marginClass(marginOf(effectivePriceOf(variantPrice)))"
              data-area="margin"
            >
              {{ formatPercent(marginOf(effectivePriceOf(variantPrice))) }}
            </td>

            <td
              v-if="showMargin"
              class="hf-figure px-4 py-3 text-right"
              :class="marginClass(marginOf(effectivePriceOf(variantPrice)))"
              data-area="gain"
            >
              {{ formatGain(marginOf(effectivePriceOf(variantPrice)), 'por Unidad') }}
            </td>

            <td class="px-4 py-3 text-right">
              <RowActionsMenu
                :actions="actionsFor(variantPrice)"
                :row-label="`la lista ${variantPrice.priceListName}`"
                @select="openTierPricesModal(variantPrice)"
              />
            </td>
          </tr>

          <!-- Tier prices sub-rows -->
          <tr v-for="tier in variantPrice.tierPrices" :key="tier.id" class="bg-elevated/20">
            <td class="py-2 pl-8 pr-4 text-sm text-muted">{{ tier.minQuantity }} o más</td>
            <td class="hf-figure px-4 py-2 text-right text-sm">
              $ {{ centsToDecimalInput(tier.priceCents) }}
              <span class="text-xs text-muted">por unidad</span>
            </td>
            <td
              v-if="showMargin"
              class="hf-figure px-4 py-2 text-right text-sm"
              :class="marginClass(marginOf(tier.priceCents))"
            >
              {{ formatPercent(marginOf(tier.priceCents)) }}
            </td>
            <td
              v-if="showMargin"
              class="hf-figure px-4 py-2 text-right text-sm"
              :class="marginClass(marginOf(tier.priceCents))"
            >
              {{ formatGain(marginOf(tier.priceCents), 'por unidad') }}
            </td>
            <td />
          </tr>
        </template>
      </tbody>
    </table>
  </div>

  <UModal class="hf-dialog"
    v-model:open="isTierModalOpen"
    title="Precios por cantidad"
    :content="{ class: 'hf-theme hf-ui sm:max-w-3xl' }"
  >
    <template #body>
      <div class="space-y-4">
        <div class="flex flex-wrap items-center gap-2">
          <span class="font-medium">{{ variant.name }}</span>
          <span class="rounded-md bg-elevated px-2 py-0.5 text-xs font-medium">{{ selectedPriceListName }}</span>
        </div>

        <div class="space-y-3">
          <div
            v-for="(row, index) in tierRows"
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
                  class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted"
                  >$</span
                >
                <UInput
                  v-model="row.price"
                  inputmode="decimal"
                  class="w-full"
                  :ui="{ base: 'pl-7 pr-24' }"
                  :aria-label="`Precio por unidad, fila ${index + 1}`"
                  :aria-invalid="tierErrors[row.key] ? 'true' : undefined"
                  :aria-describedby="tierErrors[row.key] ? `variant-tier-${row.key}-message` : undefined"
                />
                <span
                  class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted"
                  >por Unidad</span
                >
              </div>
              <p
                v-if="tierErrors[row.key]"
                :id="`variant-tier-${row.key}-message`"
                class="hf-form-field__message"
                data-tone="error"
              >
                {{ tierErrors[row.key] }}
              </p>
            </div>

            <div class="flex justify-end md:justify-center">
              <UButton
                type="button"
                icon="i-lucide-trash-2"
                color="error"
                variant="ghost"
                aria-label="Quitar este precio por cantidad"
                :disabled="tierRows.length === 1 && index === 0"
                @click="removeTierRow(index)"
              />
            </div>
          </div>
        </div>

        <UButton
          type="button"
          label="+ Agregar"
          color="neutral"
          variant="outline"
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
          :disabled="upsertVariantPriceMutation.isPending.value"
          @click="closeTierPricesModal"
        />
        <UButton
          type="button"
          label="Guardar"
          color="primary"
          class="hf-primary-control"
          :loading="upsertVariantPriceMutation.isPending.value"
          @click="handleSaveTierPrices"
        />
      </div>
    </template>
  </UModal>
</template>
