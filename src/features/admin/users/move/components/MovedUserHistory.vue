<script setup lang="ts">
/**
 * S11 (doc 80 §3.5): a person moved out of this branch, read only (`readOnly: true`): where they
 * went, and the trail. Nothing here edits; editing from the origin keeps answering «not a member».
 */
import { computed } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import { staffMoveApi } from '../api/staffMove.api'
import type { MovedOutUser } from '../interfaces/staff-move.types'
import StaffMoveTrail from './StaffMoveTrail.vue'

const props = defineProps<{ user: MovedOutUser | null }>()
const open = defineModel<boolean>('open', { required: true })

const userId = computed(() => props.user?.id ?? '')
const detailQuery = useQuery({
  queryKey: computed(() => ['staff-move', 'moved-detail', userId.value]),
  queryFn: () => staffMoveApi.movedDetail(userId.value),
  enabled: computed(() => open.value && userId.value !== ''),
  retry: false,
  refetchOnWindowFocus: false,
})

const where = computed(() => detailQuery.data.value?.movedToName ?? props.user?.movedToName ?? 'otra sucursal')
const when = computed(() => detailQuery.data.value?.movedAt ?? props.user?.movedAt ?? null)
const who = computed(() => detailQuery.data.value?.movedByName ?? props.user?.movedByName ?? null)
</script>

<template>
  <USlideover
    v-model:open="open"
    side="right"
    inset
    :title="user?.name ?? 'Historial'"
    :description="user?.email ?? undefined"
    :ui="{ content: 'hf-theme hf-ui hf-form-overlay users-form-portal' }"
  >
    <template #body>
      <div v-if="user" class="flex flex-col gap-4" data-testid="moved-user-history">
        <div class="flex items-start gap-3 rounded-[var(--hf-radius-card)] bg-[var(--hf-surface-muted)] px-4 py-3 text-sm" role="status">
          <UIcon name="i-lucide-arrow-right-left" class="mt-0.5 size-4 shrink-0 text-[var(--hf-muted)]" aria-hidden="true" />
          <div class="min-w-0">
            <p class="font-semibold text-[var(--hf-heading)]">Movido a {{ where }}</p>
            <p v-if="when || who" class="text-[var(--hf-ink)]">{{ [who ? `por ${who}` : null, when ? formatShortDateTime(when) : null].filter(Boolean).join(' · ') }}</p>
            <p class="text-[13px] text-[var(--hf-muted)]">Solo lectura: ya no es miembro de esta sucursal. Sus ventas y cortes de antes siguen a su nombre.</p>
          </div>
        </div>
        <StaffMoveTrail :user-id="user.id" show-empty />
      </div>
    </template>
  </USlideover>
</template>
