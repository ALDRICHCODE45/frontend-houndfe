<script setup lang="ts">
/**
 * bulk-selling T1 (S2 «armar presentaciones», handoff 73 §4) — the presentations of a bulk product.
 *
 * Each row reads the server's display quantity («0.400 kg», never divided here), the package price
 * and where it comes from («Precio fijo» / «Calculado»), SKU and barcode. «Archivar» replaces delete
 * (§12.6) and an archived row can be restored. Editing needs update:Product.
 */
import { ref } from 'vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import type {
  BulkDisplayUnit,
  CreatePresentationBody,
  ProductPresentation,
  UpdatePresentationBody,
} from '../interfaces/bulk.types'
import { useProductPresentations } from '../composables/useProductPresentations'
import ProductPresentationFormModal from './ProductPresentationFormModal.vue'

const props = defineProps<{
  productId: string
  displayUnit: BulkDisplayUnit
  canUpdate: boolean
  /** The product's variants; non-empty = each presentation discounts one variant. */
  variants: readonly { id: string; name: string }[]
}>()

const emit = defineEmits<{ changed: [] }>()

const { presentations, isLoading, loadError, pendingId, load, create, update, setArchived } = useProductPresentations(
  () => props.productId,
  () => emit('changed'),
)

const formOpen = ref(false)
const editing = ref<ProductPresentation | null>(null)

function openCreate() {
  editing.value = null
  formOpen.value = true
}

function openEdit(presentation: ProductPresentation) {
  editing.value = presentation
  formOpen.value = true
}

function submit(body: CreatePresentationBody | UpdatePresentationBody) {
  const current = editing.value
  if (current) {
    const { variantId: _variantId, ...patch } = body as CreatePresentationBody
    return update(current.id, patch)
  }
  return create(body as CreatePresentationBody)
}

function variantName(id: string | null): string | null {
  return id ? (props.variants.find((v) => v.id === id)?.name ?? null) : null
}
</script>

<template>
  <section class="flex flex-col gap-3" aria-labelledby="product-presentations-title" data-testid="product-presentations">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h3 id="product-presentations-title" class="m-0 text-sm font-semibold text-highlighted">Presentaciones</h3>
        <p class="m-0 text-[13px] text-muted">Paquetes armados que se venden por pieza: «Bolsa 400 g», «Costal 1 kg».</p>
      </div>
      <UButton
        v-if="canUpdate"
        type="button"
        data-testid="presentation-add"
        color="neutral"
        variant="outline"
        icon="i-lucide-plus"
        label="Armar presentación"
        class="min-h-11 justify-center sm:min-h-0"
        @click="openCreate"
      />
    </div>

    <p v-if="isLoading && presentations.length === 0" class="m-0 text-sm text-muted">Cargando presentaciones…</p>
    <div v-else-if="loadError" role="alert" class="flex items-center gap-2 text-sm">
      <span class="text-[var(--hf-danger)]">No se pudieron cargar las presentaciones.</span>
      <UButton type="button" size="xs" color="neutral" variant="ghost" label="Reintentar" @click="load" />
    </div>
    <p v-else-if="presentations.length === 0" class="m-0 text-sm text-muted" data-testid="presentations-empty">
      Aún no hay presentaciones. Sin ellas, el producto se vende por peso o por monto.
    </p>

    <ul v-else class="m-0 flex list-none flex-col divide-y divide-[var(--hf-border)] rounded-xl border border-[var(--hf-border)] p-0">
      <li
        v-for="presentation in presentations"
        :key="presentation.id"
        data-testid="presentation-row"
        class="flex flex-wrap items-center gap-3 px-3 py-2"
        :class="{ 'opacity-70': presentation.archivedAt }"
      >
        <div class="grid min-w-0 flex-1">
          <span class="truncate text-sm font-medium text-highlighted">
            {{ presentation.name }}
            <template v-if="variantName(presentation.variantId)"> · {{ variantName(presentation.variantId) }}</template>
          </span>
          <span class="truncate text-[13px] text-muted">
            <span class="hf-figure">{{ presentation.baseQuantityDisplay }} {{ presentation.displayUnit ?? displayUnit }}</span>
            <template v-if="presentation.sku"> · SKU {{ presentation.sku }}</template>
            <template v-if="presentation.barcode"> · {{ presentation.barcode }}</template>
          </span>
        </div>
        <span class="grid text-right">
          <span class="hf-figure text-sm font-semibold text-highlighted">{{ formatCentsMXN(presentation.priceCents) }}</span>
          <span class="text-xs text-muted">{{ presentation.priceSource === 'FIXED' ? 'Precio fijo' : 'Calculado' }}</span>
        </span>
        <StatusBadge v-if="presentation.archivedAt" tone="neutral" label="Archivada" />
        <div v-if="canUpdate" class="flex gap-1">
          <template v-if="!presentation.archivedAt">
            <UButton
              type="button"
              data-testid="presentation-edit"
              size="sm"
              color="neutral"
              variant="ghost"
              icon="i-lucide-pencil"
              :aria-label="`Editar ${presentation.name}`"
              @click="openEdit(presentation)"
            />
            <UButton
              type="button"
              data-testid="presentation-archive"
              size="sm"
              color="neutral"
              variant="ghost"
              icon="i-lucide-archive"
              label="Archivar"
              :loading="pendingId === presentation.id"
              :aria-label="`Archivar ${presentation.name}`"
              @click="setArchived(presentation.id, true)"
            />
          </template>
          <UButton
            v-else
            type="button"
            data-testid="presentation-restore"
            size="sm"
            color="neutral"
            variant="ghost"
            icon="i-lucide-archive-restore"
            label="Restaurar"
            :loading="pendingId === presentation.id"
            :aria-label="`Restaurar ${presentation.name}`"
            @click="setArchived(presentation.id, false)"
          />
        </div>
      </li>
    </ul>

    <ProductPresentationFormModal
      v-model:open="formOpen"
      :presentation="editing"
      :display-unit="displayUnit"
      :variants="variants"
      :on-submit="submit"
    />
  </section>
</template>
