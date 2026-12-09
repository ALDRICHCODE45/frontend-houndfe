<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'
import { useResizeObserver } from '@vueuse/core'
import type { Sale } from '../interfaces/sale.types'
import { formatCentsMXN } from '../utils/currency.utils'
import { compareSaleCreation } from '../composables/useSaleTabLabels'
import AppResponsiveDrawer from '@/core/shared/components/AppResponsiveDrawer.vue'

// T4a (pos-sale-ux-redesign S1, audit #2 + #10): the open sales live in the top
// bar. Desktop: one focusable tab per sale (stable name, product count) with a
// 28 px named ✕. Phones (`variant="switcher"`, board 08): one button with the
// active sale that opens «Ventas abiertas» (name, products, amount, 44 px ✕).
// Closing only emits: SalesView decides whether to confirm first.

const props = withDefaults(
  defineProps<{
    drafts: Sale[]
    activeTabId: string | null
    /** Stable name per sale id (useSaleTabLabels). Missing ids fall back to «Venta N» by position. */
    labels?: Record<string, string>
    variant?: 'tabs' | 'switcher'
    /** Teleport boundary marker for the phone sheet. */
    portalClass?: string
  }>(),
  { labels: () => ({}), variant: 'tabs', portalClass: undefined },
)

const emit = defineEmits<{
  switch: [saleId: string]
  close: [saleId: string]
  create: []
}>()

const switcherOpen = ref(false)

/** UX audit 2.4: tabs in creation order, whatever order the drafts list arrives in. */
const orderedDrafts = computed(() => [...props.drafts].sort(compareSaleCreation))

/** UX audit 2.4: the active tab is always scrolled into the strip (a new sale was left past the edge). */
const tabsList = useTemplateRef<HTMLElement>('tabsList')
async function revealActiveTab() {
  const id = props.activeTabId
  if (!id || props.variant !== 'tabs') return
  await nextTick()
  const tab = [...(tabsList.value?.children ?? [])].find(
    (el): el is HTMLElement => el instanceof HTMLElement && el.dataset.testid === `tab-${id}`,
  )
  tab?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
}
// Recheck 2.4: also after the phone switcher turns back into tabs, and whenever the strip resizes.
watch(() => [props.activeTabId, orderedDrafts.value.length, props.variant] as const, revealActiveTab, {
  immediate: true,
  flush: 'post',
})
useResizeObserver(tabsList, () => void revealActiveTab())

function labelOf(draft: Sale, index: number): string {
  return props.labels[draft.id] ?? `Venta ${index + 1}`
}

function isActive(saleId: string): boolean {
  return props.activeTabId === saleId
}

function productsText(count: number): string {
  return count === 1 ? '1 producto' : `${count} productos`
}

const activeIndex = computed(() => orderedDrafts.value.findIndex((d) => d.id === props.activeTabId))
const activeLabel = computed(() => {
  const draft = orderedDrafts.value[activeIndex.value]
  return draft ? labelOf(draft, activeIndex.value) : 'Venta'
})
const activeCount = computed(() => orderedDrafts.value[activeIndex.value]?.items.length ?? 0)

function pick(saleId: string) {
  emit('switch', saleId)
  switcherOpen.value = false
}

// The sheet closes first: its overlay must not cover SalesView's close confirmation.
function closeFromSwitcher(saleId: string) {
  switcherOpen.value = false
  emit('close', saleId)
}

function createFromSwitcher() {
  emit('create')
  switcherOpen.value = false
}
</script>

<template>
  <div v-if="variant === 'tabs'" class="sales-pos-draft-strip sales-pos-tabs" data-testid="draft-tabs">
    <!-- Desktop / tablet: tabs in the top bar. -->
    <!-- Tabs scroll on their own; the create button stays pinned so the "+" is never clipped. -->
    <div
      ref="tabsList"
      class="sales-pos-tabs-list"
      role="tablist"
      aria-label="Ventas abiertas"
      data-testid="draft-tabs-scroll"
    >
      <div
        v-for="(draft, index) in orderedDrafts"
        :key="draft.id"
        :data-testid="`tab-${draft.id}`"
        :data-sales-pos-state="isActive(draft.id) ? 'active' : 'idle'"
        class="sales-pos-draft-tab"
        @click="emit('switch', draft.id)"
      >
        <button
          type="button"
          role="tab"
          class="sales-pos-tab-label"
          :aria-selected="isActive(draft.id) ? 'true' : 'false'"
          :title="labelOf(draft, index)"
        >
          <span class="sales-pos-tab-name">{{ labelOf(draft, index) }}</span>
          <span v-if="draft.items.length > 0" class="sales-pos-draft-count" aria-hidden="true">
            {{ draft.items.length }}
          </span>
          <span v-if="draft.items.length > 0" class="sr-only">, {{ productsText(draft.items.length) }}</span>
          <span v-else class="sales-pos-tab-empty">vacía</span>
        </button>

        <button
          type="button"
          class="sales-pos-tab-close"
          :data-testid="`close-tab-${draft.id}`"
          :aria-label="`Cerrar ${labelOf(draft, index)}`"
          :title="`Cerrar ${labelOf(draft, index)}`"
          @click.stop="emit('close', draft.id)"
        >
          <UIcon name="i-lucide-x" class="size-4" aria-hidden="true" />
        </button>
      </div>
    </div>

    <UButton
      data-testid="create-tab"
      variant="ghost"
      color="neutral"
      icon="i-lucide-plus"
      aria-label="Nueva venta"
      title="Nueva venta"
      class="sales-pos-tab-create shrink-0"
      @click="emit('create')"
    />
  </div>

  <div v-else class="sales-pos-draft-strip sales-pos-switcher" data-testid="draft-switcher">
    <!-- Phones: one switcher button + «Ventas abiertas» sheet. -->
    <button
      type="button"
      class="sales-pos-switcher-trigger"
      data-testid="sales-switcher-trigger"
      aria-haspopup="dialog"
      :aria-expanded="switcherOpen ? 'true' : 'false'"
      :aria-label="`Venta actual: ${activeLabel}, ${productsText(activeCount)}. Cambiar de venta`"
      @click="switcherOpen = true"
    >
      <span class="sales-pos-tab-name">{{ activeLabel }}</span>
      <span v-if="activeCount > 0" class="sales-pos-draft-count" aria-hidden="true">{{ activeCount }}</span>
      <UIcon name="i-lucide-chevron-down" class="size-4 shrink-0" aria-hidden="true" />
    </button>

    <AppResponsiveDrawer
      :open="switcherOpen"
      title="Ventas abiertas"
      close-aria-label="Cerrar ventas abiertas"
      :portal-class="portalClass"
      @update:open="switcherOpen = $event"
    >
      <template #body>
        <div class="sales-pos-switcher-list" data-testid="sales-switcher-list">
          <div class="sales-pos-switcher-head">
            <UButton
              data-testid="switcher-create"
              color="neutral"
              variant="outline"
              icon="i-lucide-plus"
              label="Nueva venta"
              @click="createFromSwitcher"
            />
          </div>
          <div
            v-for="(draft, index) in orderedDrafts"
            :key="draft.id"
            class="sales-pos-switcher-row"
            :data-sales-pos-state="isActive(draft.id) ? 'active' : 'idle'"
          >
            <button
              type="button"
              class="sales-pos-switcher-pick"
              :data-testid="`switcher-pick-${draft.id}`"
              :aria-current="isActive(draft.id) ? 'true' : undefined"
              @click="pick(draft.id)"
            >
              <b>{{ labelOf(draft, index) }}</b>
              <span>
                {{ draft.items.length === 0 ? 'Vacía' : productsText(draft.items.length) }}
                <template v-if="draft.items.length > 0"> · {{ formatCentsMXN(draft.totalCents ?? 0) }}</template>
              </span>
            </button>
            <button
              type="button"
              class="sales-pos-switcher-close"
              :data-testid="`switcher-close-${draft.id}`"
              :aria-label="`Cerrar ${labelOf(draft, index)}`"
              @click="closeFromSwitcher(draft.id)"
            >
              <UIcon name="i-lucide-x" class="size-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </template>
    </AppResponsiveDrawer>
  </div>
</template>
