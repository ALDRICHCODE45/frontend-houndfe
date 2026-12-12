<script setup lang="ts">
/**
 * linked-products T5 (S5; handoff 75 §6.5): the «No son el mismo» decisions of this product, with
 * who decided and «Deshacer». A decision is visible and permanent until undone; the suggestions
 * screen stops proposing that pair. Renders nothing while there are none (or the read fails: this
 * is secondary information and never blocks the detail).
 */
import { computed, ref } from 'vue'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import HfSectionCard from '@/core/shared/components/form/HfSectionCard.vue'
import { productQueryKeys } from '@/core/shared/constants/query-keys'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { productLinksApi } from '../api/product-links.api'
import type { ProductDismissal } from '../interfaces/product-links.types'

const props = defineProps<{ productId: string }>()

const authStore = useAuthStore()
const queryClient = useQueryClient()
const tenantId = computed(() => authStore.currentTenantId ?? '')
const queryKey = computed(() => productQueryKeys.linkDismissals(tenantId.value, props.productId))

const dismissals = useQuery({
  queryKey,
  queryFn: () => productLinksApi.listDismissals(props.productId),
  enabled: computed(() => Boolean(props.productId)),
  refetchOnWindowFocus: false,
})
const items = computed(() => dismissals.data.value ?? [])
const undoing = ref<string | null>(null)
const errors = ref<Record<string, string>>({})

const productText = (item: ProductDismissal) =>
  item.other.productName ? `${item.other.productName} de ${item.other.branchName}` : `Un producto de ${item.other.branchName}`
function whoText(item: ProductDismissal) {
  const who = item.byName ? `Descartado por ${item.byName}` : 'Descartado'
  return item.at ? `${who} · ${formatShortDateTime(item.at)}` : who
}

async function undo(item: ProductDismissal) {
  if (undoing.value) return
  undoing.value = item.id
  errors.value = { ...errors.value, [item.id]: '' }
  try {
    await productLinksApi.undoDismissal(item.id)
  } catch (error) {
    const status = (error as { response?: { status?: number } })?.response?.status
    if (status !== 404) {
      errors.value = {
        ...errors.value,
        [item.id]:
          status === 403
            ? `Te falta el permiso «Ver productos» en ${item.other.branchName}. No se deshizo.`
            : 'No se pudo deshacer. Inténtalo de nuevo en un momento.',
      }
      undoing.value = null
      return
    }
    // 404: already undone (or a product is gone): same end state, refresh.
  }
  undoing.value = null
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKey.value }),
    queryClient.invalidateQueries({ queryKey: productQueryKeys.linkSuggestionsAll(tenantId.value), refetchType: 'none' }),
    queryClient.invalidateQueries({ queryKey: productQueryKeys.linkHistoryAll(tenantId.value) }),
  ])
}
</script>

<template>
  <HfSectionCard v-if="items.length > 0" title="No son el mismo" :heading-level="2" data-testid="link-dismissals">
    <p class="text-[13px] text-[var(--hf-muted)]">No te sugerimos vincularlo con estos productos de otras sucursales.</p>
    <ul class="flex flex-col divide-y divide-[var(--hf-border)]">
      <li v-for="item in items" :key="item.id" class="link-dismissals__row">
        <div class="min-w-0">
          <p class="font-medium break-words text-[var(--hf-ink)]">{{ productText(item) }}</p>
          <p class="text-[13px] text-[var(--hf-muted)]">{{ whoText(item) }}</p>
          <p v-if="errors[item.id]" class="mt-1 flex items-start gap-1.5 text-[13px] font-medium text-[var(--hf-danger)]" role="alert">
            <UIcon name="i-lucide-circle-alert" class="mt-px size-4 shrink-0" aria-hidden="true" />
            {{ errors[item.id] }}
          </p>
        </div>
        <UButton
          label="Deshacer"
          color="neutral"
          variant="outline"
          icon="i-lucide-undo-2"
          class="min-h-11 shrink-0 justify-center max-sm:w-full"
          :aria-label="`Deshacer «No son el mismo» con ${productText(item)}`"
          :loading="undoing === item.id"
          :disabled="undoing !== null && undoing !== item.id"
          @click="undo(item)"
        />
      </li>
    </ul>
  </HfSectionCard>
</template>

<style scoped>
.link-dismissals__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  padding: 10px 0;
}
</style>
