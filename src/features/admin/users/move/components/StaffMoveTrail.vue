<script setup lang="ts">
/**
 * S11 (doc 80 §3.5; board 07 «Usuarios › Diego › Historial»): the moves of a person that touch this
 * branch, newest first, with who, when and why. Read only; a person never moved shows nothing (or
 * the empty sentence when `showEmpty`).
 */
import { computed } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import { staffMoveApi } from '../api/staffMove.api'
import { staffTrailLine } from '../utils/staffMoveTrail.utils'

const props = withDefaults(defineProps<{ userId: string; showEmpty?: boolean }>(), { showEmpty: false })

const auth = useAuthStore()
const movesQuery = useQuery({
  queryKey: computed(() => ['staff-move', 'moves', auth.currentTenantId ?? '', props.userId]),
  queryFn: () => staffMoveApi.moves(props.userId),
  enabled: computed(() => props.userId !== ''),
  retry: false,
  refetchOnWindowFocus: false,
})

const entries = computed(() => (movesQuery.data.value ?? []).map((record) => ({ record, line: staffTrailLine(record) })))
</script>

<template>
  <section v-if="entries.length > 0 || showEmpty" class="flex flex-col gap-2" aria-labelledby="staff-move-trail-title" data-testid="staff-move-trail">
    <h3 id="staff-move-trail-title" class="text-sm font-semibold text-[var(--hf-heading)]">Historial de sucursales</h3>
    <USkeleton v-if="movesQuery.isPending.value && showEmpty" class="h-16 w-full rounded-xl" />
    <p v-else-if="movesQuery.isError.value && showEmpty" class="text-[13px] text-[var(--hf-muted)]">
      No pudimos leer su historial. <button type="button" class="font-semibold text-[var(--hf-action)] underline" @click="movesQuery.refetch()">Reintentar</button>
    </p>
    <p v-else-if="entries.length === 0 && showEmpty" class="text-[13px] text-[var(--hf-muted)]">No hay movimientos entre sucursales.</p>
    <ol v-else class="flex flex-col gap-2">
      <li
        v-for="{ record, line } in entries"
        :key="record.id"
        class="rounded-[var(--hf-radius-card)] bg-[var(--hf-surface-muted)] px-4 py-3 text-sm"
      >
        <p class="font-semibold text-[var(--hf-heading)]">{{ line.title }}</p>
        <p class="text-[var(--hf-ink)]">{{ line.detail }}</p>
        <p v-if="line.reason" class="text-[var(--hf-ink)]">{{ line.reason }}</p>
        <p class="text-[13px] text-[var(--hf-muted)]">
          {{ [record.movedByName ? `por ${record.movedByName}` : null, record.movedAt ? formatShortDateTime(record.movedAt) : null].filter(Boolean).join(' · ') }}
        </p>
      </li>
    </ol>
  </section>
</template>
