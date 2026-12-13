<script setup lang="ts">
/**
 * InterBranchMovementList — the movements of «Cuentas entre sucursales» (handoff 76 §9.8), newest first,
 * one list with hairlines: kind, the sentence in the row's direction, its consequence, the sale and
 * customer, who and when, and the signed figure (USE adds to the debt; REVERSAL and SETTLEMENT take it
 * off with «−»). The sale belongs to the selling branch (creditor): it is a link only when that is the
 * session branch; otherwise its folio and branch are said in words (its page lives in that branch).
 */
import { RouterLink } from 'vue-router'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import type { InterBranchMovement } from '../interfaces/interBranch.types'
import { movementDetail, movementFigure, movementKindLabel, movementSentence } from '../utils/interBranchCopy'

defineProps<{
  movements: InterBranchMovement[]
  currentTenantId: string
}>()

const tone = (kind: string) => (kind === 'SETTLEMENT' ? 'success' : kind === 'USE' ? 'info' : 'neutral')
</script>

<template>
  <ul class="divide-y divide-(--hf-border)">
    <li
      v-for="row in movements"
      :key="row.id"
      class="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 px-4 py-3 sm:gap-x-6"
      data-testid="inter-branch-movement"
    >
      <div class="grid min-w-0 gap-1">
        <div class="flex flex-wrap items-center gap-2">
          <span class="hf-status-badge" :data-tone="tone(row.kind)">{{ movementKindLabel(row.kind) }}</span>
        </div>
        <p class="text-sm font-medium text-(--hf-heading) [overflow-wrap:anywhere]">
          <span class="hf-figure">{{ movementSentence(row) }}</span>
        </p>
        <p v-if="movementDetail(row)" class="text-[13px] text-(--hf-ink) [overflow-wrap:anywhere]">{{ movementDetail(row) }}</p>
        <p class="flex flex-wrap items-center gap-x-2 text-[13px] text-(--hf-muted)">
          <template v-if="row.sale">
            <RouterLink
              v-if="row.creditor.tenantId === currentTenantId"
              :to="`/pos/ventas/${encodeURIComponent(row.sale.id)}`"
              class="relative font-medium text-(--hf-action) underline underline-offset-2 after:absolute after:top-1/2 after:left-1/2 after:h-11 after:w-[max(100%,44px)] after:-translate-x-1/2 after:-translate-y-1/2"
            >
              Venta {{ row.sale.folio ?? '' }}
            </RouterLink>
            <span v-else class="font-medium text-(--hf-ink)">Venta {{ row.sale.folio ?? '' }} de {{ row.creditor.name }}</span>
            <span aria-hidden="true">·</span>
          </template>
          <template v-if="row.customer">
            <span>{{ row.customer.name }}</span>
            <span aria-hidden="true">·</span>
          </template>
          <span>{{ row.by ? `por ${row.by.name}` : 'por un usuario eliminado' }}</span>
          <span aria-hidden="true">·</span>
          <time :datetime="row.at" :title="new Date(row.at).toLocaleString('es-MX')">{{ formatShortDateTime(row.at) }}</time>
        </p>
      </div>
      <p class="hf-figure pt-0.5 text-right text-sm font-semibold whitespace-nowrap text-(--hf-heading)" data-testid="inter-branch-movement-figure">
        {{ movementFigure(row) }}
      </p>
    </li>
  </ul>
</template>
