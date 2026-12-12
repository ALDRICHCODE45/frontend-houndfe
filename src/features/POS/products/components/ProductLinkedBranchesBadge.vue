<script setup lang="ts">
/**
 * linked-products T3 (S5, artboard 05; handoff 75 §3.2–§3.3): «En N sucursales», an info-tone
 * status badge that is a button. It opens a popover (a bottom sheet on phones) that loads GET
 * /products/:id/linked only then (the detail shares the same query and has it already) and lists
 * the branches with their stock and «Abrir en <sucursal>». Hidden when the product is not linked.
 */
import { computed, ref } from 'vue'
import { createReusableTemplate, useMediaQuery } from '@vueuse/core'
import type { LinkedBranchProduct } from '../interfaces/product-links.types'
import { useLinkedProducts } from '../composables/useLinkedProducts'
import { useOpenInBranch } from '../composables/useOpenInBranch'
import { linkedBranchesLabel } from '../utils/linkedBranches'
import ProductLinkedBranchesPanel from './ProductLinkedBranchesPanel.vue'

const props = withDefaults(
  defineProps<{
    productId: string
    productName: string
    /** OTHER branches of the group (`linkedBranchCount`). */
    linkedBranchCount: number
    currentBranchName: string
    hereNote?: string | null
    fieldLabel?: ((keys: readonly string[]) => string) | null
    /** Asked before switching (unsaved changes). */
    beforeSwitch?: (() => boolean | Promise<boolean>) | null
    /** From a detail page: the jump replaces the route. */
    replace?: boolean
  }>(),
  { hereNote: null, fieldLabel: null, beforeSwitch: null, replace: false },
)

const open = ref(false)
const isPhone = useMediaQuery('(max-width: 639px)')
const [DefinePanel, ReusePanel] = createReusableTemplate()
const label = computed(() => linkedBranchesLabel(props.linkedBranchCount))
const triggerLabel = computed(() => `${label.value}: ver dónde más está ${props.productName}`)

const linked = useLinkedProducts(() => props.productId, open)
const state = computed(() => (linked.isError.value ? 'error' : linked.data.value ? 'ready' : 'loading'))
const branches = computed(() => linked.data.value?.branches ?? [])

const { openInBranch, switching } = useOpenInBranch()
async function openBranch(branch: LinkedBranchProduct) {
  if (!branch.productId) return
  await openInBranch(
    { tenantId: branch.tenantId, productId: branch.productId },
    {
      // Close first: the switch clears the cache, and an open popover would ask the new branch for
      // this branch's product id.
      beforeSwitch: async () => {
        const go = props.beforeSwitch ? await props.beforeSwitch() : true
        if (go) open.value = false
        return go
      },
      replace: props.replace,
      fromProductId: props.productId,
    },
  )
}
</script>

<template>
  <template v-if="label">
    <DefinePanel>
      <ProductLinkedBranchesPanel
        :state="state"
        :branches="branches"
        :current-branch-name="currentBranchName"
        :here-note="hereNote"
        :field-label="fieldLabel"
        :switching-tenant-id="switching"
        @open="openBranch"
        @retry="linked.refetch()"
      >
        <template v-if="$slots.footer" #footer>
          <slot name="footer" :close="() => (open = false)" />
        </template>
      </ProductLinkedBranchesPanel>
    </DefinePanel>

    <UDrawer
      v-if="isPhone"
      v-model:open="open"
      direction="bottom"
      :title="productName"
      :description="`Vinculado en ${linkedBranchCount + 1} sucursales. Cada una con su stock.`"
      :ui="{ content: 'hf-theme hf-ui', body: 'px-4 pb-4' }"
    >
      <button type="button" class="product-linked-trigger" :aria-label="triggerLabel" data-testid="linked-branches-badge">
        <span class="hf-status-badge" data-tone="info" aria-hidden="true"><span class="hf-status-badge__dot" />{{ label }}</span>
      </button>
      <template #body>
        <ReusePanel />
      </template>
    </UDrawer>

    <UPopover
      v-else
      v-model:open="open"
      :content="{ side: 'bottom', align: 'start' }"
      :ui="{ content: 'hf-theme hf-ui w-[min(26rem,calc(100vw-2rem))] p-4' }"
    >
      <button type="button" class="product-linked-trigger" :aria-label="triggerLabel" data-testid="linked-branches-badge">
        <span class="hf-status-badge" data-tone="info" aria-hidden="true"><span class="hf-status-badge__dot" />{{ label }}</span>
      </button>
      <template #content>
        <div>
          <p class="font-semibold text-[var(--hf-heading)]">{{ productName }}</p>
          <p class="text-[13px] text-[var(--hf-muted)]">Vinculado en {{ linkedBranchCount + 1 }} sucursales. Cada una con su stock.</p>
          <ReusePanel class="mt-1" />
        </div>
      </template>
    </UPopover>
  </template>
</template>

<style scoped>
/* The badge stays 24px; the button around it is the 44px target (system.md «Global»). Above the
 * phone row's stretched name link (mobile-list.css), like the row's lead mark. */
.product-linked-trigger {
  position: relative;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  border-radius: var(--hf-radius-control);
  cursor: pointer;
}

.product-linked-trigger:hover .hf-status-badge {
  background: color-mix(in srgb, var(--hf-active) 14%, var(--hf-surface));
}

.product-linked-trigger:focus-visible {
  outline: 2px solid var(--hf-focus);
  outline-offset: 2px;
}
</style>
