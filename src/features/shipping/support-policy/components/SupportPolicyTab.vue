<script setup lang="ts">
/**
 * SupportPolicyTab — the «Apoyo de envío» tab of Envíos with two sub-views
 * (ODD shipping-support-policy T4): «Configuración» (the policy, T2) and
 * «Reporte» (support granted, handoff 40 §8, design 05). The view shows the tab
 * only with read:ShippingSupport, which is all the report needs.
 *
 * The policy stays mounted while the report is open, so an unpublished draft
 * is not lost; its `dirty` keeps the leave guard of the view informed. The
 * report mounts only the first time it is chosen.
 */
import { shallowRef } from 'vue'
import HfSegmented from '@/core/shared/components/form/HfSegmented.vue'
import SupportPolicyPanel from './SupportPolicyPanel.vue'
import SupportReportPanel from './SupportReportPanel.vue'

defineProps<{ tenantId: string; canManage: boolean }>()
const emit = defineEmits<{ dirty: [dirty: boolean] }>()

type SubView = 'config' | 'report'
const SUB_VIEWS = [
  { value: 'config', label: 'Configuración' },
  { value: 'report', label: 'Reporte' },
] as const

const view = shallowRef<SubView>('config')
const reportOpened = shallowRef(false)

function choose(value: string) {
  view.value = value === 'report' ? 'report' : 'config'
  if (view.value === 'report') reportOpened.value = true
}
</script>

<template>
  <div class="support-tab">
    <HfSegmented
      class="support-tab__switch"
      :items="SUB_VIEWS"
      :model-value="view"
      label="Vista de apoyo de envío"
      data-testid="support-subview"
      @update:model-value="choose"
    />
    <div v-show="view === 'config'" class="min-w-0">
      <SupportPolicyPanel :tenant-id="tenantId" :can-manage="canManage" @dirty="emit('dirty', $event)" />
    </div>
    <div v-if="reportOpened" v-show="view === 'report'" class="min-w-0">
      <SupportReportPanel :tenant-id="tenantId" />
    </div>
  </div>
</template>

<style scoped>
.support-tab { display: grid; gap: 16px; min-width: 0; }
.support-tab__switch { width: 100%; max-width: 20rem; }
</style>
