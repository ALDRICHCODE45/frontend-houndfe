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
 */
import { computed, shallowRef, useId } from 'vue'
import { storeCreditBalanceOf } from '@/core/shared/payments/storeCredit'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import type { CustomerDetail } from '../../interfaces/customer.types'
import { useCustomerStoreCreditAccess, useStoreCreditMovements } from '../../composables/useCustomerStoreCredit'
import CustomerStoreCreditAdjustDialog from './CustomerStoreCreditAdjustDialog.vue'
import CustomerStoreCreditMovements from './CustomerStoreCreditMovements.vue'
import CustomerStoreCreditPayoutDialog from './CustomerStoreCreditPayoutDialog.vue'

const props = defineProps<{ customer: CustomerDetail }>()

const headingId = `${useId()}-heading`
const access = useCustomerStoreCreditAccess()
const balanceCents = computed(() => storeCreditBalanceOf(props.customer))
const movements = useStoreCreditMovements(() => props.customer.id, access.canReadMovements)
const hasActivity = computed(() => balanceCents.value > 0 || movements.hasAny.value)
/** $0 and no movements: only staff who may add store credit see it, as a compact line. */
const compact = computed(() => !hasActivity.value && access.canUpdate.value)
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
          v-if="access.canUpdate.value"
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
          v-if="access.canUpdate.value && balanceCents > 0"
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
