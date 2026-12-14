<script setup lang="ts">
/**
 * CustomerStoreCreditMovements — the «Saldo a favor» ledger in a slideover (handoff 74 §8.1,
 * read:CustomerStoreCredit). Newest first, one list with hairlines: kind and reason, the sale or
 * refund it came from, the signed amount, the balance after it, who (or «Automático») and when.
 * «Cargar más» follows the opaque cursor. A slideover (not a tab) because it is a detail of one
 * card, like the pets and the collection sheets of the same page.
 */
import { RouterLink } from 'vue-router'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import type { StoreCreditMovement } from '../../interfaces/customer-store-credit.types'
import { movementActor, movementLabel, refundLink, signedAmount } from '../../utils/storeCreditForm'
import { otherBranchSaleText } from '../../utils/sharedCustomerMoney'

defineProps<{
  open: boolean
  customerName: string
  movements: StoreCreditMovement[]
  loading: boolean
  failed: boolean
  hasNextPage: boolean
  loadingMore: boolean
}>()

const emit = defineEmits<{
  'update:open': [open: boolean]
  more: []
  retry: []
}>()
</script>

<template>
  <USlideover
    :open="open"
    :title="`Saldo a favor de ${customerName}`"
    description="Movimientos del saldo, del más nuevo al más antiguo."
    side="right"
    inset
    :ui="{ content: 'hf-theme hf-ui hf-form-overlay clients-form-portal' }"
    @update:open="emit('update:open', $event)"
  >
    <template #body>
      <div class="grid gap-3" data-testid="store-credit-movements">
        <div v-if="loading" class="grid gap-2" aria-busy="true">
          <span class="sr-only" role="status">Cargando movimientos…</span>
          <USkeleton v-for="index in 3" :key="index" class="h-14 w-full !rounded" />
        </div>

        <EmptyState
          v-else-if="failed"
          kind="error"
          title="No se pudieron cargar los movimientos"
          description="Puede ser un problema temporal de conexión."
          action-label="Reintentar"
          @action="emit('retry')"
        />

        <EmptyState
          v-else-if="movements.length === 0"
          title="Sin movimientos"
          description="Aquí aparecen los reembolsos, pagos y ajustes del saldo a favor."
        />

        <ul v-else class="divide-y divide-(--hf-border) rounded-xl border border-(--hf-border)">
          <li
            v-for="movement in movements"
            :key="movement.id"
            class="grid gap-0.5 px-4 py-3"
            data-testid="store-credit-movement"
          >
            <div class="flex items-start justify-between gap-3">
              <p class="min-w-0 text-sm font-semibold text-(--hf-heading)">{{ movementLabel(movement.kind) }}</p>
              <p
                class="hf-figure shrink-0 text-sm font-semibold"
                :class="movement.amountCents < 0 ? 'text-(--hf-ink)' : 'text-(--hf-success)'"
              >
                {{ signedAmount(movement.amountCents) }}
              </p>
            </div>
            <p v-if="movement.reason" class="text-[13px] text-(--hf-ink)">{{ movement.reason }}</p>
            <p class="flex flex-wrap items-center gap-x-2 text-[13px] text-(--hf-muted)">
              <!-- Handoff 76 §9.7: another branch's sale is named in words; its page lives in that branch. -->
              <span
                v-if="otherBranchSaleText(movement.sale)"
                class="font-medium text-(--hf-ink)"
                data-testid="store-credit-movement-branch"
              >{{ otherBranchSaleText(movement.sale) }}</span>
              <RouterLink
                v-else-if="movement.sale"
                :to="`/pos/ventas/${encodeURIComponent(movement.sale.id)}`"
                class="font-medium text-(--hf-action) underline-offset-2 hover:underline"
              >
                {{ movement.sale.folio }}
              </RouterLink>
              <!-- T3b: another branch's refund lives in that branch; no link that would not find it. -->
              <RouterLink
                v-if="movement.refundId && !otherBranchSaleText(movement.sale)"
                :to="refundLink(movement.refundId)"
                class="font-medium text-(--hf-action) underline-offset-2 hover:underline"
              >
                Ver reembolso
              </RouterLink>
              <span class="hf-figure">Saldo: {{ formatCentsMXN(movement.balanceAfterCents) }}</span>
              <span>{{ movementActor(movement) }} · {{ formatShortDateTime(movement.at) }}</span>
            </p>
          </li>
        </ul>

        <UButton
          v-if="hasNextPage && !loading && !failed"
          type="button"
          color="neutral"
          variant="outline"
          label="Cargar más"
          class="min-h-11 justify-center"
          data-testid="store-credit-movements-more"
          :loading="loadingMore"
          @click="emit('more')"
        />
      </div>
    </template>
  </USlideover>
</template>
