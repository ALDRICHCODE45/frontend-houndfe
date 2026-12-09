<script setup lang="ts">
/**
 * bulk-selling T5 (S7, handoff 73 §9.5.1): the packs of one chosen bulk product, inside the target
 * modal. Choosing a pack replaces the bare product with the pack («Croqueta a granel · Bolsa 400 g»,
 * `presentationId`); unchoosing the last pack brings the bare product back, so the section can say
 * a pack is still needed («Lleva X paga Y») or that all packs count (ADVANCED).
 *
 * Packs come from GET /products/:id/presentations (active only). No price is shown: a pack without
 * a fixed price follows the price list of each sale, so one figure here would mislead.
 */
import { computed } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import type { PromotionTargetItemFormEntry } from '../../interfaces/promotion.types'
import type { PromotionPackMode } from '../../utils/promotionPackTargets'
import { HfSelectableRows, type HfSelectableRowItem } from '@/core/shared/components/selection'

const props = defineProps<{
  productId: string
  productName: string
  /** The modal's staged entries (all products); this group only touches its own product. */
  staged: PromotionTargetItemFormEntry[]
  packMode: Exclude<PromotionPackMode, 'none'>
}>()

const emit = defineEmits<{ 'update:staged': [items: PromotionTargetItemFormEntry[]] }>()

const { data, isLoading, isError } = useQuery({
  queryKey: computed(() => ['promotions', 'product-presentations', props.productId] as const),
  queryFn: async () => {
    const { productBulkApi } = await import('@/features/POS/products/api/product-bulk.api')
    return productBulkApi.listPresentations(props.productId)
  },
  staleTime: 60_000,
})

const rows = computed<HfSelectableRowItem[]>(() =>
  (data.value ?? []).map((pack) => ({
    value: pack.id,
    label: pack.name,
    description: `${pack.baseQuantityDisplay} ${pack.displayUnit ?? 'kg'}`,
  })),
)

/** Packs of this product already staged (archived ones stay staged even when not listed). */
const chosen = computed(() =>
  props.staged
    .filter((entry) => entry.targetId === props.productId && entry.presentationId)
    .map((entry) => entry.presentationId as string),
)

function onUpdate(next: string[]) {
  const others = props.staged.filter((entry) => entry.targetId !== props.productId)
  const byId = new Map((data.value ?? []).map((pack) => [pack.id, pack]))
  const kept = props.staged.filter(
    (entry) => entry.targetId === props.productId && entry.presentationId && next.includes(entry.presentationId),
  )
  const keptIds = new Set(kept.map((entry) => entry.presentationId))
  const added: PromotionTargetItemFormEntry[] = next
    .filter((id) => !keptIds.has(id) && byId.has(id))
    .map((id) => ({
      targetId: props.productId,
      name: byId.get(id)!.name,
      productName: props.productName,
      presentationId: id,
      soldInBulk: true,
    }))
  const packs = [...kept, ...added]
  const own = packs.length > 0 ? packs : [{ targetId: props.productId, name: props.productName, soldInBulk: true }]
  emit('update:staged', [...others, ...own])
}

const countLabel = (selected: number) =>
  selected === 1 ? '1 paquete elegido' : `${selected} paquetes elegidos`

const hint = computed(() =>
  props.packMode === 'required'
    ? '«Lleva X paga Y» cuenta paquetes, no kilos: elige al menos uno.'
    : 'Sin elegir paquete cuentan todos sus paquetes; lo vendido por peso o por monto no cuenta.',
)
</script>

<template>
  <section class="flex flex-col gap-2" :aria-label="`Paquetes de ${productName}`" data-testid="pack-group">
    <p class="m-0 text-sm font-medium text-highlighted">Paquetes de {{ productName }}</p>
    <p class="m-0 text-[13px] text-muted">{{ hint }}</p>
    <p v-if="isLoading" class="m-0 text-[13px] text-muted">Cargando paquetes…</p>
    <p v-else-if="isError" role="alert" class="m-0 text-[13px] text-(--hf-danger)">
      No se pudieron cargar los paquetes de {{ productName }}.
    </p>
    <p v-else-if="rows.length === 0" class="m-0 text-[13px] text-muted" data-testid="pack-group-empty">
      {{ productName }} no tiene paquetes. Ármalos en la ficha del producto.
    </p>
    <HfSelectableRows
      v-else
      :items="rows"
      :model-value="chosen"
      :label="`Paquetes de ${productName}`"
      :count-label="countLabel"
      @update:model-value="onUpdate"
    />
  </section>
</template>
