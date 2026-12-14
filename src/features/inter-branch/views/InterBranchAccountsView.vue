<script setup lang="ts">
/**
 * InterBranchAccountsView — «Cuentas entre sucursales» (`/pos/cuentas-entre-sucursales`, handoff 76 §9.8,
 * linked-customers T3a). Lives in the POS menu next to «Reembolsos pendientes»: both are money owed that
 * comes from sales, read by whoever reconciles the branches' cash.
 *
 * - «Saldos»: one row per pair that owes something, in the server's direction («Sucursal Centro le debe
 *   $200.00 a Sucursal Norte»: the branch whose store credit was used owes the branch that sold), largest
 *   first, with «Ver movimientos» (filters the list to that pair) and «Registrar liquidación…».
 * - «Movimientos»: newest first, cursor paging («Cargar más»).
 * Empty, loading and error states for both; a note when «Saldo a favor compartido» is off.
 */
import { computed, ref, shallowRef } from 'vue'
import { RouterLink } from 'vue-router'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { useLinkedMoneySettings } from '@/features/system/linked-customers-settings/composables/useLinkedMoneySettings'
import InterBranchMovementList from '../components/InterBranchMovementList.vue'
import InterBranchSettlementDialog from '../components/InterBranchSettlementDialog.vue'
import { useInterBranchAccounts } from '../composables/useInterBranchAccounts'
import type { InterBranchBalance, InterBranchSettlementResult } from '../interfaces/interBranch.types'
import { BALANCES_PERMISSION_LABEL, pairKey, settledSentence } from '../utils/interBranchCopy'

const accounts = useInterBranchAccounts()
const settings = useLinkedMoneySettings()

const storeCreditOff = computed(() => settings.settings.value?.sharedStoreCredit === false)

const settling = shallowRef<InterBranchBalance | null>(null)
const settleOpen = computed({
  get: () => settling.value !== null,
  set: (open: boolean) => {
    if (!open) settling.value = null
  },
})
const settledText = ref<string | null>(null)

function onSettled(balance: InterBranchBalance, amountCents: number, result: InterBranchSettlementResult) {
  settledText.value = settledSentence(balance, amountCents, result.netCents)
  // L13-F3: without a readable net the list is the source of what is left.
  if (result.netCents === null) void accounts.reloadBalances()
}

function showPair(balance: InterBranchBalance) {
  accounts.setPair({ a: balance.debtor, b: balance.creditor })
}
const pairLabel = computed(() => (accounts.pair.value ? `${accounts.pair.value.a.name} y ${accounts.pair.value.b.name}` : ''))
</script>

<template>
  <div class="hf-theme hf-ui mx-auto flex w-full max-w-4xl min-w-0 flex-col gap-6 md:px-6" data-testid="inter-branch-view">
    <header class="hf-page-header">
      <h1 class="hf-page-title">Cuentas entre sucursales</h1>
      <p class="hf-page-subtitle">
        Lo que una sucursal le debe a otra cuando un cliente vinculado usa en una el saldo a favor que tiene en la otra.
      </p>
    </header>

    <EmptyState
      v-if="!accounts.canRead.value"
      kind="forbidden"
      title="No tienes acceso a las cuentas entre sucursales"
      :description="`Pide a quien administra tu rol el permiso «${BALANCES_PERMISSION_LABEL}».`"
    />

    <template v-else>
      <p
        v-if="storeCreditOff"
        class="flex items-start gap-2 text-[13px] text-(--hf-muted)"
        data-testid="inter-branch-setting-note"
      >
        <UIcon name="i-lucide-info" class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>
          El saldo a favor compartido está apagado: no se suman usos nuevos entre sucursales.
          <RouterLink to="/sistema/clientes-vinculados" class="font-semibold text-(--hf-action) underline underline-offset-2">
            Ver el ajuste
          </RouterLink>
        </span>
      </p>

      <section class="grid gap-3" aria-labelledby="inter-branch-balances-title" data-testid="inter-branch-balances">
        <h2 id="inter-branch-balances-title" class="text-base font-semibold text-(--hf-heading)">Saldos</h2>

        <div v-if="accounts.balancesLoading.value" class="grid gap-2" aria-busy="true">
          <span class="sr-only" role="status">Cargando los saldos…</span>
          <USkeleton v-for="index in 2" :key="index" class="h-16 w-full !rounded-xl" />
        </div>

        <EmptyState
          v-else-if="accounts.balancesError.value"
          kind="error"
          title="No se pudieron cargar los saldos"
          description="Revisa tu conexión e intenta de nuevo."
          action-label="Reintentar"
          @action="accounts.reloadBalances()"
        />

        <EmptyState
          v-else-if="accounts.balances.value.length === 0"
          title="Ninguna sucursal le debe a otra"
          description="Aquí aparece lo que una sucursal le debe a otra cuando un cliente usa en una el saldo a favor de la otra."
        />

        <ul v-else class="hf-table-surface divide-y divide-(--hf-border)">
          <li
            v-for="balance in accounts.balances.value"
            :key="pairKey(balance)"
            class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-3"
            data-testid="inter-branch-balance"
          >
            <p class="min-w-0 flex-1 basis-64 text-[15px] font-semibold text-(--hf-heading) [overflow-wrap:anywhere]">
              <span class="hf-figure" data-testid="inter-branch-balance-sentence">
                {{ balance.debtor.name }} le debe <span class="whitespace-nowrap">{{ formatCentsMXN(balance.netCents) }}</span> a {{ balance.creditor.name }}
              </span>
            </p>
            <div class="grid w-full gap-2 sm:flex sm:w-auto">
              <UButton
                type="button"
                color="neutral"
                variant="outline"
                icon="i-lucide-list"
                label="Ver movimientos"
                class="min-h-11 justify-center"
                data-testid="inter-branch-balance-movements"
                @click="showPair(balance)"
              />
              <UButton
                v-if="accounts.canSettlePair(balance.debtor.tenantId, balance.creditor.tenantId)"
                type="button"
                color="neutral"
                variant="outline"
                icon="i-lucide-handshake"
                label="Registrar liquidación…"
                class="min-h-11 justify-center"
                data-testid="inter-branch-balance-settle"
                @click="settledText = null; settling = balance"
              />
            </div>
          </li>
        </ul>

        <p
          v-if="settledText"
          class="flex items-start gap-1.5 text-[13px] font-medium text-(--hf-success)"
          role="status"
          data-testid="inter-branch-settled"
        >
          <UIcon name="i-lucide-circle-check" class="mt-px size-4 shrink-0" aria-hidden="true" />
          <span>{{ settledText }}</span>
        </p>
      </section>

      <section class="grid gap-3" aria-labelledby="inter-branch-movements-title" data-testid="inter-branch-movements">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 id="inter-branch-movements-title" class="text-base font-semibold text-(--hf-heading)">Movimientos</h2>
          <p
            v-if="accounts.pair.value"
            class="flex flex-wrap items-center gap-2 text-[13px] text-(--hf-ink)"
            data-testid="inter-branch-pair-filter"
          >
            <span>Solo entre {{ pairLabel }}</span>
            <UButton
              type="button"
              color="neutral"
              variant="ghost"
              icon="i-lucide-x"
              label="Ver todos"
              class="min-h-11"
              @click="accounts.setPair(null)"
            />
          </p>
        </div>

        <div v-if="accounts.movementsLoading.value" class="grid gap-2" aria-busy="true">
          <span class="sr-only" role="status">Cargando movimientos…</span>
          <USkeleton v-for="index in 3" :key="index" class="h-20 w-full !rounded-xl" />
        </div>

        <EmptyState
          v-else-if="accounts.movementsError.value"
          kind="error"
          title="No se pudieron cargar los movimientos"
          description="Revisa tu conexión e intenta de nuevo."
          action-label="Reintentar"
          action-test-id="inter-branch-movements-retry"
          @action="accounts.reloadMovements()"
        />

        <EmptyState
          v-else-if="accounts.movements.value.length === 0 && !accounts.hasMoreMovements.value"
          title="Sin movimientos"
          :description="accounts.pair.value
            ? `Todavía no hay movimientos entre ${pairLabel}.`
            : 'Aquí aparece cada uso de saldo a favor entre sucursales, su cancelación y cada liquidación.'"
        />

        <div v-else class="hf-table-surface">
          <InterBranchMovementList :movements="accounts.movements.value" :current-tenant-id="accounts.currentTenantId.value" />
        </div>

        <UButton
          v-if="accounts.hasMoreMovements.value && !accounts.movementsLoading.value && !accounts.movementsError.value"
          type="button"
          color="neutral"
          variant="outline"
          label="Cargar más"
          class="min-h-11 justify-center"
          data-testid="inter-branch-movements-more"
          :loading="accounts.loadingMoreMovements.value"
          @click="accounts.moreMovements()"
        />
      </section>
    </template>

    <InterBranchSettlementDialog
      v-if="settling"
      v-model:open="settleOpen"
      :balance="settling"
      :saving="accounts.settling.value"
      :settle="accounts.settle"
      @settled="(amount, result) => settling && onSettled(settling, amount, result)"
    />
  </div>
</template>
