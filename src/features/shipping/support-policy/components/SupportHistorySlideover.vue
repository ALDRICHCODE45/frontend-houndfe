<script setup lang="ts">
/**
 * SupportHistorySlideover — «Historial de versiones» (design 01 A frame 4):
 * newest first, each with its publication date, who published it («Sistema»
 * for the seeded version), the note and the backend's Spanish summary of what
 * changed; the active one is marked «Vigente». Read only while open.
 */
import { computed } from 'vue'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { useSupportPolicyVersions } from '../composables/useSupportPolicyVersions'
import { formatPublishedAt } from '../utils/policyDates'

const props = defineProps<{ tenantId: string }>()
const open = defineModel<boolean>('open', { required: true })

const query = useSupportPolicyVersions(() => props.tenantId, open)
const versions = computed(() => query.data.value ?? [])
const subtitle = computed(() => {
  const count = versions.value.length
  return count ? `${count} ${count === 1 ? 'versión' : 'versiones'} · la más reciente arriba` : ''
})
</script>

<template>
  <USlideover
    v-model:open="open"
    title="Historial de versiones"
    :description="subtitle || 'Quién publicó cada versión y qué cambió'"
    :ui="{ content: 'hf-theme hf-ui sm:max-w-xl' }"
  >
    <template #body>
      <div class="support-history" data-testid="support-history">
        <div v-if="query.isLoading.value" class="support-history__skeleton" aria-busy="true">
          <USkeleton class="h-16 w-full" />
          <USkeleton class="h-16 w-full" />
        </div>
        <EmptyState
          v-else-if="query.isError.value"
          kind="error"
          title="No se pudo cargar el historial"
          action-label="Reintentar"
          :action-loading="query.isFetching.value"
          @action="query.refetch()"
        />
        <ol v-else class="support-history__list" aria-label="Versiones publicadas">
          <li
            v-for="item in versions"
            :key="item.id"
            class="support-history__item"
            :data-active="item.active || undefined"
            data-testid="history-item"
          >
            <div class="support-history__head">
              <span class="support-history__version">v{{ item.version }}</span>
              <StatusBadge v-if="item.active" label="Vigente" tone="success" />
              <span class="support-history__meta">
                {{ formatPublishedAt(item.publishedAt) }} · {{ item.actor?.name ?? 'Sistema' }}
              </span>
            </div>
            <ul class="support-history__changes">
              <li v-for="(change, index) in item.changes" :key="index">{{ change }}</li>
            </ul>
            <p v-if="item.note" class="support-history__note">
              <UIcon name="i-lucide-message-square" aria-hidden="true" /><span>{{ item.note }}</span>
            </p>
          </li>
        </ol>
      </div>
    </template>
  </USlideover>
</template>

<style scoped>
.support-history { display: grid; gap: 12px; }
.support-history__skeleton { display: grid; gap: 12px; }
.support-history__list { display: grid; }
.support-history__item { display: grid; gap: 6px; border-bottom: 1px solid var(--hf-border); padding: 14px 0; }
.support-history__item:last-child { border-bottom: 0; }
.support-history__head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.support-history__version { color: var(--hf-heading); font-size: 14px; font-weight: 600; }
.support-history__meta { color: var(--hf-muted); font-size: 13px; }
.support-history__changes { display: grid; gap: 2px; padding-left: 16px; color: var(--hf-ink); font-size: 13px; list-style: disc; }
.support-history__note { display: flex; align-items: flex-start; gap: 6px; color: var(--hf-muted); font-size: 13px; }
.support-history__note :deep(svg) { flex: none; width: 14px; height: 14px; margin-top: 2px; }
</style>
