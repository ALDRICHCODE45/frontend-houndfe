<script setup lang="ts">
/**
 * CustomerStoreCreditCard — «Saldo a favor» on the customer page, next to «Crédito» (handoff 74 §7,
 * §8.1–§8.3, §10; bot-cancellations-refunds T6).
 *
 * The balance comes with the customer, so anyone who reads the customer sees it. At $0 with no
 * movements (the first movements page is read only with read:CustomerStoreCredit) the card is a
 * compact line «Saldo a favor: $0.00» with «Ajustar saldo» for whoever has update:CustomerStoreCredit
 * (live check T4 D1, owner S3: staff may add store credit), and nothing for anyone else. The owner
 * decided the balance never expires, so there is no date of any kind.
 * Actions, permissions never roles: «Ver movimientos» (read:CustomerStoreCredit), «Ajustar saldo»
 * and «Pasar a transferencia» (update:CustomerStoreCredit; the payout needs a balance).
 *
 * Linked customers T3a (handoff 76 §9.7): with `linkedStoreCredit` («Saldo a favor compartido» on and a
 * real link group) the card shows the total usable here and one row per branch (this one «Aquí»).
 * Adjustments and payouts keep acting on this branch's balance only (§9.9). Without the block the card
 * is exactly as before.
 */
import { computed, shallowRef, useId } from 'vue'
import { storeCreditBalanceOf } from '@/core/shared/payments/storeCredit'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import type { CustomerDetail } from '../../interfaces/customer.types'
import { linkedStoreCreditView } from '../../utils/sharedCustomerMoney'
import { useCustomerStoreCreditAccess, useStoreCreditMovements } from '../../composables/useCustomerStoreCredit'
import CustomerStoreCreditAdjustDialog from './CustomerStoreCreditAdjustDialog.vue'
import CustomerStoreCreditMovements from './CustomerStoreCreditMovements.vue'
import CustomerStoreCreditPayoutDialog from './CustomerStoreCreditPayoutDialog.vue'

// move-user-customer T4 (backend 95b46574): `readOnly` on the archived origin of a move (writes → 409).
const props = withDefaults(defineProps<{ customer: CustomerDetail; readOnly?: boolean }>(), { readOnly: false })

const headingId = `${useId()}-heading`
const access = useCustomerStoreCreditAccess()
const balanceCents = computed(() => storeCreditBalanceOf(props.customer))
const movements = useStoreCreditMovements(() => props.customer.id, access.canReadMovements)
const linked = computed(() => (props.customer.linkedStoreCredit ? linkedStoreCreditView(props.customer.linkedStoreCredit) : null))
const linkedTotalCents = computed(() => props.customer.linkedStoreCredit?.totalAvailableCents ?? 0)
const hasActivity = computed(() => balanceCents.value > 0 || linkedTotalCents.value > 0 || movements.hasAny.value)
/** $0 and no movements: only staff who may add store credit see it, as a compact line. */
/** Writes (adjust, payout): update:CustomerStoreCredit and not a moved customer. */
const canWrite = computed(() => access.canUpdate.value && !props.readOnly)
const compact = computed(() => !hasActivity.value && canWrite.value)
const visible = computed(() => hasActivity.value || compact.value)

const movementsOpen = shallowRef(false)
const adjustOpen = shallowRef(false)
const payoutOpen = shallowRef(false)
</script>

<template>
  <section
    v-if="visible"
    class="space-y-3 rounded-xl border border-(--hf-border) bg-(--hf-surface) px-4 py-3"
    :aria-labelledby="headingId"
    data-testid="customer-store-credit"
  >
    <div v-if="compact" class="flex flex-wrap items-center justify-between gap-2">
      <h2 :id="headingId" class="text-sm font-semibold text-(--hf-heading)" data-testid="customer-store-credit-compact">
        Saldo a favor: <span class="hf-figure">{{ formatCentsMXN(balanceCents) }}</span>
      </h2>
      <UButton
        type="button"
        color="neutral"
        variant="outline"
        icon="i-lucide-sliders-horizontal"
        label="Ajustar saldo"
        class="min-h-11"
        data-testid="customer-store-credit-adjust"
        @click="adjustOpen = true"
      />
    </div>
    <template v-else-if="linked">
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div class="grid min-w-0 gap-1">
          <h2 :id="headingId" class="text-[15px] font-semibold text-(--hf-heading)">Saldo a favor</h2>
          <p class="flex items-center gap-1.5 text-[13px] text-(--hf-muted)">
            <UIcon name="i-lucide-link" class="size-3.5 shrink-0" aria-hidden="true" />
            Total en las sucursales vinculadas
          </p>
          <p class="hf-figure text-base font-semibold text-(--hf-heading)" data-testid="customer-store-credit-balance">
            {{ linked.total }}
          </p>
        </div>
        <div class="flex flex-wrap gap-2">
          <UButton
            v-if="access.canReadMovements.value"
            type="button"
            color="neutral"
            variant="outline"
            icon="i-lucide-history"
            label="Ver movimientos"
            class="min-h-11"
            data-testid="customer-store-credit-movements"
            @click="movementsOpen = true"
          />
          <UButton
            v-if="canWrite"
            type="button"
            color="neutral"
            variant="outline"
            icon="i-lucide-sliders-horizontal"
            label="Ajustar saldo"
            class="min-h-11"
            data-testid="customer-store-credit-adjust"
            @click="adjustOpen = true"
          />
          <UButton
            v-if="canWrite && balanceCents > 0"
            type="button"
            color="neutral"
            variant="outline"
            icon="i-lucide-landmark"
            label="Pasar a transferencia"
            class="min-h-11"
            data-testid="customer-store-credit-payout"
            @click="payoutOpen = true"
          />
        </div>
      </div>
      <ul
        class="w-full max-w-xl divide-y divide-(--hf-border) rounded-xl border border-(--hf-border)"
        aria-label="Saldo a favor por sucursal"
        data-testid="customer-store-credit-branches"
      >
        <li
          v-for="row in linked.rows"
          :key="row.tenantId"
          class="flex min-h-11 items-center justify-between gap-3 px-3 py-2 text-[13px]"
          data-testid="customer-store-credit-branch"
        >
          <span class="flex min-w-0 items-center gap-2">
            <span class="min-w-0 font-medium text-(--hf-ink) [overflow-wrap:anywhere]">{{ row.name }}</span>
            <span v-if="row.here" class="hf-status-badge shrink-0" data-tone="neutral">Aquí</span>
          </span>
          <span class="hf-figure shrink-0 font-semibold text-(--hf-heading)">{{ row.amount }}</span>
        </li>
      </ul>
      <p class="text-[13px] text-(--hf-muted)">
        Se puede usar completo al cobrar en el punto de venta de esta sucursal. En pedidos de WhatsApp solo se usa
        el saldo de esta sucursal.
      </p>
      <p v-if="canWrite" class="text-[13px] text-(--hf-muted)">
        Ajustar y pasar a transferencia cambian solo el saldo de esta sucursal.
      </p>
    </template>
    <div v-else class="flex flex-wrap items-start justify-between gap-2">
      <div class="grid min-w-0 gap-1">
        <h2 :id="headingId" class="text-[15px] font-semibold text-(--hf-heading)">Saldo a favor</h2>
        <p class="hf-figure text-sm font-semibold text-(--hf-ink)" data-testid="customer-store-credit-balance">
          {{ formatCentsMXN(balanceCents) }}
        </p>
        <p class="text-[13px] text-(--hf-muted)">Se usa como forma de pago en el POS y en pedidos de WhatsApp.</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <UButton
          v-if="access.canReadMovements.value"
          type="button"
          color="neutral"
          variant="outline"
          icon="i-lucide-history"
          label="Ver movimientos"
          class="min-h-11"
          data-testid="customer-store-credit-movements"
          @click="movementsOpen = true"
        />
        <UButton
          v-if="canWrite"
          type="button"
          color="neutral"
          variant="outline"
          icon="i-lucide-sliders-horizontal"
          label="Ajustar saldo"
          class="min-h-11"
          data-testid="customer-store-credit-adjust"
          @click="adjustOpen = true"
        />
        <UButton
          v-if="canWrite && balanceCents > 0"
          type="button"
          color="neutral"
          variant="outline"
          icon="i-lucide-landmark"
          label="Pasar a transferencia"
          class="min-h-11"
          data-testid="customer-store-credit-payout"
          @click="payoutOpen = true"
        />
      </div>
    </div>

    <CustomerStoreCreditMovements
      v-if="access.canReadMovements.value"
      v-model:open="movementsOpen"
      :customer-name="customer.fullName"
      :movements="movements.movements.value"
      :loading="movements.isLoading.value"
      :failed="movements.isError.value"
      :has-next-page="movements.hasNextPage.value"
      :loading-more="movements.isFetchingNextPage.value"
      @more="movements.fetchNextPage()"
      @retry="movements.reload()"
    />
    <CustomerStoreCreditAdjustDialog
      v-if="adjustOpen"
      v-model:open="adjustOpen"
      :customer-id="customer.id"
      :balance-cents="balanceCents"
    />
    <CustomerStoreCreditPayoutDialog
      v-if="payoutOpen"
      v-model:open="payoutOpen"
      :customer-id="customer.id"
      :balance-cents="balanceCents"
    />
  </section>
</template>
