<script setup lang="ts">
/**
 * linked-customers T2 (board 03, board 08; handoff 76 §3.2–§3.3; system.md «Linked-branches
 * badge»): «En N sucursales», an info-tone status badge inside a 44px button. It opens a popover
 * (a bottom sheet on phones) that reads GET /customers/:id/linked only then (the page shares the
 * same query and has it already) and offers «Abrir en <sucursal>». Hidden when not linked.
 */
import { computed, ref } from 'vue'
import { createReusableTemplate, useMediaQuery } from '@vueuse/core'
import type { LinkedCustomerBranch } from '../../interfaces/customer-links.types'
import { useLinkedCustomers } from '../../composables/useLinkedCustomers'
import { useOpenCustomerInBranch } from '../../composables/useOpenCustomerInBranch'
import { linkedBranchesLabel } from '../../utils/linkedCustomers'
import CustomerLinkedBranchesPanel from './CustomerLinkedBranchesPanel.vue'

const props = withDefaults(
  defineProps<{
    customerId: string
    customerName: string
    /** OTHER branches of the group (`linkedBranchCount`). */
    linkedBranchCount: number
    currentBranchName: string
    /** Asked before switching (unsaved changes). */
    beforeSwitch?: (() => boolean | Promise<boolean>) | null
    /** «Traer sus datos» in each branch with access. */
    canBring?: boolean
  }>(),
  { beforeSwitch: null, canBring: false },
)

const emit = defineEmits<{ bring: [branch: LinkedCustomerBranch] }>()

const open = ref(false)
const isPhone = useMediaQuery('(max-width: 639px)')
const [DefinePanel, ReusePanel] = createReusableTemplate()
const label = computed(() => linkedBranchesLabel(props.linkedBranchCount))
const triggerLabel = computed(() => `${label.value}: ver dónde más está ${props.customerName}`)
const description = computed(() => `Mismo cliente en ${props.linkedBranchCount + 1} sucursales. Ventas, saldos y crédito son de cada una.`)

const linked = useLinkedCustomers(() => props.customerId, open)
const state = computed(() => (linked.isError.value ? 'error' : linked.data.value ? 'ready' : 'loading'))
const branches = computed(() => linked.data.value?.branches ?? [])

const { openInBranch, switching } = useOpenCustomerInBranch()
async function openBranch(branch: LinkedCustomerBranch) {
  if (!branch.customerId) return
  await openInBranch(
    { tenantId: branch.tenantId, customerId: branch.customerId },
    {
      // Close first: the switch clears the cache, and an open popover would ask the new branch for
      // this branch's customer id.
      beforeSwitch: async () => {
        const go = props.beforeSwitch ? await props.beforeSwitch() : true
        if (go) open.value = false
        return go
      },
      fromCustomerId: props.customerId,
    },
  )
}

function bring(branch: LinkedCustomerBranch) {
  open.value = false
  emit('bring', branch)
}
</script>

<template>
  <template v-if="label">
    <DefinePanel>
      <CustomerLinkedBranchesPanel
        :state="state"
        :branches="branches"
        :current-branch-name="currentBranchName"
        :switching-tenant-id="switching"
        :can-bring="canBring"
        @open="openBranch"
        @bring="bring"
        @retry="linked.refetch()"
      >
        <template v-if="$slots.footer" #footer>
          <slot name="footer" :close="() => (open = false)" />
        </template>
      </CustomerLinkedBranchesPanel>
    </DefinePanel>

    <UDrawer
      v-if="isPhone"
      v-model:open="open"
      direction="bottom"
      :title="customerName"
      :description="description"
      :ui="{ content: 'hf-theme hf-ui', body: 'px-4 pb-4' }"
    >
      <button type="button" class="customer-linked-trigger" :aria-label="triggerLabel" data-testid="customer-linked-badge">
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
      :ui="{ content: 'hf-theme hf-ui w-[min(28rem,calc(100vw-2rem))] p-4' }"
    >
      <button type="button" class="customer-linked-trigger" :aria-label="triggerLabel" data-testid="customer-linked-badge">
        <span class="hf-status-badge" data-tone="info" aria-hidden="true"><span class="hf-status-badge__dot" />{{ label }}</span>
      </button>
      <template #content>
        <div>
          <p class="font-semibold text-[var(--hf-heading)]">{{ customerName }}</p>
          <p class="text-[13px] text-[var(--hf-muted)]">{{ description }}</p>
          <ReusePanel class="mt-1" />
        </div>
      </template>
    </UPopover>
  </template>
</template>

<style scoped>
/* The badge stays 24px; the button around it is the 44px target. Above the phone row's stretched
 * name link (mobile-list.css), like the products badge. */
.customer-linked-trigger {
  position: relative;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  border-radius: var(--hf-radius-control);
  cursor: pointer;
}

.customer-linked-trigger:hover .hf-status-badge {
  background: color-mix(in srgb, var(--hf-active) 14%, var(--hf-surface));
}

.customer-linked-trigger:focus-visible {
  outline: 2px solid var(--hf-focus);
  outline-offset: 2px;
}
</style>
