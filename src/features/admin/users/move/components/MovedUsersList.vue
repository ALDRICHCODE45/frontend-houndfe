<script setup lang="ts">
/**
 * S11 (doc 80 §3.5; board 07 «Centro · dónde quedó el rastro»): «Movidos a otra sucursal» —
 * people who left this branch through a move. Each row says where, when and by whom, and opens the
 * read-only history. A server that does not know the filter yet is said in words, never as an error.
 */
import { computed, ref } from 'vue'
import { refDebounced } from '@vueuse/core'
import { useQuery } from '@tanstack/vue-query'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import EntityAvatar from '@/core/shared/components/EntityAvatar.vue'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import { staffMoveApi } from '../api/staffMove.api'
import type { MovedOutUser } from '../interfaces/staff-move.types'
import MovedUserHistory from './MovedUserHistory.vue'

const auth = useAuthStore()
/** Phase 4: the server searches this list only by name and email. */
const search = ref('')
const term = refDebounced(computed(() => {
  const value = search.value.trim()
  return value.length >= 2 ? value : ''
}), 300)
const listQuery = useQuery({
  queryKey: computed(() => ['staff-move', 'moved-out', auth.currentTenantId ?? '', term.value]),
  queryFn: () => staffMoveApi.movedOut(term.value),
  retry: false,
  refetchOnWindowFocus: false,
})

const rows = computed(() => listQuery.data.value?.rows ?? [])
const supported = computed(() => listQuery.data.value?.supported !== false)
const selected = ref<MovedOutUser | null>(null)
const historyOpen = ref(false)

function line(row: MovedOutUser): string {
  return [
    `Movido a ${row.movedToName ?? 'otra sucursal'}`,
    row.movedAt ? formatShortDateTime(row.movedAt) : null,
    row.movedByName ? `por ${row.movedByName}` : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

function openHistory(row: MovedOutUser) {
  selected.value = row
  historyOpen.value = true
}
</script>

<template>
  <div class="flex flex-col gap-3 px-3 py-3 sm:px-4 sm:py-4" data-testid="moved-users-list">
    <div class="flex flex-col gap-1">
      <UInput
        v-model="search"
        type="search"
        icon="i-lucide-search"
        placeholder="Buscar por nombre o correo…"
        aria-describedby="moved-users-search-hint"
        class="w-full sm:max-w-sm"
        size="lg"
      />
      <p id="moved-users-search-hint" class="text-[13px] text-[var(--hf-muted)]">Aquí solo se busca por nombre o correo.</p>
    </div>
    <div v-if="listQuery.isPending.value" class="flex flex-col gap-2" aria-busy="true">
      <span class="sr-only" role="status">Cargando movidos…</span>
      <USkeleton v-for="index in 3" :key="index" class="h-14 w-full rounded-xl" />
    </div>
    <EmptyState
      v-else-if="listQuery.isError.value"
      kind="error"
      title="No se pudo cargar la lista de movidos"
      description="Revisa tu conexión e intenta de nuevo."
      action-label="Reintentar"
      :action-loading="listQuery.isFetching.value"
      @action="listQuery.refetch()"
    />
    <EmptyState
      v-else-if="!supported"
      kind="empty"
      title="Este filtro todavía no está disponible"
      description="Pronto verás aquí a quienes se movieron a otra sucursal. Su historial también llega por la notificación del movimiento."
      data-testid="moved-users-unsupported"
    />
    <EmptyState
      v-else-if="rows.length === 0 && term"
      kind="no-match"
      :title="`Nadie movido coincide con «${term}»`"
      description="Revisa el nombre o el correo."
    />
    <EmptyState
      v-else-if="rows.length === 0"
      kind="empty"
      title="Nadie se ha movido a otra sucursal"
      description="Cuando muevas a alguien con «Sale de …», aparecerá aquí con su historial."
    />
    <ul v-else class="flex flex-col divide-y divide-[var(--hf-border)] rounded-[var(--hf-radius-card)] border border-[var(--hf-border)]">
      <li v-for="row in rows" :key="row.id" class="flex flex-wrap items-center gap-3 px-4 py-3" :data-testid="`moved-user-${row.id}`">
        <EntityAvatar :name="row.name" aria-hidden="true" />
        <div class="min-w-0 flex-1">
          <p class="hf-row-primary">{{ row.name }}</p>
          <p class="hf-row-secondary">{{ line(row) }}</p>
        </div>
        <UButton color="neutral" variant="outline" class="min-h-11 justify-center max-sm:w-full" @click="openHistory(row)">Ver historial</UButton>
      </li>
    </ul>

    <MovedUserHistory v-model:open="historyOpen" :user="selected" />
  </div>
</template>
