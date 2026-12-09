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
import RowActionsMenu, { type RowAction } from '@/core/shared/components/RowActionsMenu.vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import type {
  BulkDisplayUnit,
  CreatePresentationBody,
  ProductPresentation,
  UpdatePresentationBody,
} from '../interfaces/bulk.types'
import { useProductPresentations } from '../composables/useProductPresentations'
import ProductPresentationFormModal from './ProductPresentationFormModal.vue'

// useToast is auto-imported by the @nuxt/ui/vite plugin.
declare const useToast: () => {
  add: (options: {
    title: string
    color?: 'neutral' | 'success' | 'error'
    actions?: { label: string; onClick: () => void }[]
  }) => void
}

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

const ROW_ACTIONS: RowAction[] = [
  { key: 'edit', label: 'Editar…', icon: 'i-lucide-pencil' },
  { key: 'archive', label: 'Archivar', icon: 'i-lucide-archive' },
]

// Audit B9: archiving can be undone from its toast (restoring is also one click on the row).
const toast = useToast()
async function archive(presentation: ProductPresentation) {
  await setArchived(presentation.id, true)
  toast.add({
    title: `«${presentation.name}» archivado`,
    color: 'neutral',
    actions: [{ label: 'Deshacer', onClick: () => void setArchived(presentation.id, false) }],
  })
}

function onRowAction(key: string, presentation: ProductPresentation) {
  if (key === 'edit') openEdit(presentation)
  else if (key === 'archive') void archive(presentation)
}

function variantName(id: string | null): string | null {
  return id ? (props.variants.find((v) => v.id === id)?.name ?? null) : null
}
</script>

<template>
  <section class="flex flex-col gap-3" aria-labelledby="product-presentations-title" data-testid="product-presentations">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h3 id="product-presentations-title" class="m-0 text-sm font-semibold text-highlighted">Paquetes</h3>
        <p class="m-0 text-[13px] text-muted">Paquetes armados que se venden por pieza: «Bolsa 400 g», «Costal 1 kg».</p>
        <!-- T5 (S7, handoff 73 §4.2, §9.3): the price shown is PUBLICO; at the sale a computed pack
             uses the sale's list (the customer's or the one chosen), a fixed one never changes. -->
        <p class="m-0 text-[13px] text-muted" data-testid="presentations-price-list-note">
          Sin precio fijo, el paquete sigue la lista de precios de la venta (la del cliente o la elegida); aquí ves el de PUBLICO.
        </p>
      </div>
      <UButton
        v-if="canUpdate"
        type="button"
        data-testid="presentation-add"
        color="neutral"
        variant="outline"
        icon="i-lucide-plus"
        label="Armar paquete"
        class="min-h-11 justify-center"
        @click="openCreate"
      />
    </div>

    <p v-if="isLoading && presentations.length === 0" class="m-0 text-sm text-muted">Cargando paquetes…</p>
    <div v-else-if="loadError" role="alert" class="flex items-center gap-2 text-sm">
      <span class="text-[var(--hf-danger)]">No se pudieron cargar los paquetes.</span>
      <UButton type="button" color="neutral" variant="ghost" label="Reintentar" class="min-h-11" @click="load" />
    </div>
    <p v-else-if="presentations.length === 0" class="m-0 text-sm text-muted" data-testid="presentations-empty">
      Aún no hay paquetes. Sin ellos, el producto se vende por peso o por monto.
    </p>

    <!-- Audit A6: the name owns a full-width line; quantity, codes, price and the state go beneath, and
         Editar / Archivar live in one 44px ⋮ menu, so a 390px row never cuts the name. Audit M13: an
         archived row keeps full ink; the «Archivado» badge says it. -->
    <ul v-else class="m-0 flex list-none flex-col divide-y divide-[var(--hf-border)] rounded-xl border border-[var(--hf-border)] p-0">
      <li
        v-for="presentation in presentations"
        :key="presentation.id"
        data-testid="presentation-row"
        class="flex items-start gap-2 py-2 pl-3 pr-1"
      >
        <div class="grid min-w-0 flex-1 gap-0.5">
          <span data-testid="presentation-name-line" class="w-full break-words text-sm font-medium text-highlighted">
            {{ presentation.name }}
            <template v-if="variantName(presentation.variantId)"> · {{ variantName(presentation.variantId) }}</template>
          </span>
          <span class="break-words text-[13px] text-muted">
            <span class="hf-figure">{{ presentation.baseQuantityDisplay }} {{ presentation.displayUnit ?? displayUnit }}</span>
            <template v-if="presentation.sku"> · SKU {{ presentation.sku }}</template>
            <template v-if="presentation.barcode"> · {{ presentation.barcode }}</template>
          </span>
          <span class="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
            <span class="hf-figure font-semibold text-highlighted">{{ formatCentsMXN(presentation.priceCents) }}</span>
            <span class="text-muted">{{ presentation.priceSource === 'FIXED' ? 'Precio fijo · en todas las listas' : 'Calculado · PUBLICO' }}</span>
            <StatusBadge v-if="presentation.archivedAt" tone="neutral" label="Archivado" />
          </span>
        </div>
        <template v-if="canUpdate">
          <UButton
            v-if="presentation.archivedAt"
            type="button"
            data-testid="presentation-restore"
            color="neutral"
            variant="ghost"
            icon="i-lucide-archive-restore"
            label="Restaurar"
            class="min-h-11 shrink-0"
            :loading="pendingId === presentation.id"
            :aria-label="`Restaurar ${presentation.name}`"
            @click="setArchived(presentation.id, false)"
          />
          <RowActionsMenu
            v-else
            :actions="ROW_ACTIONS"
            :row-label="presentation.name"
            @select="onRowAction($event, presentation)"
          />
        </template>
        <RowActionsMenu v-else :actions="[]" :row-label="presentation.name" />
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
