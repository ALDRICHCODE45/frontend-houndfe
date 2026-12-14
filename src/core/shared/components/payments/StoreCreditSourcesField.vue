<script setup lang="ts">
/**
 * StoreCreditSourcesField — «Saldo a favor» taken from one or several linked branches (handoff 76
 * §9.7, linked-customers T3b). One plain row per branch inside the payment entry: this branch first
 * with a neutral «Aquí», its available («Disponible $350.00») and the amount taken there; a branch
 * without balance reads «Sin saldo» and takes nothing. A part above its branch's available says so
 * under the row. Under the rows, what will be charged, part by part, in words («Saldo a favor ·
 * Sucursal Centro $130.00»). Rendered only while the customer carries `linkedStoreCredit`.
 */
import { computed } from 'vue'
import HfMoneyInput from '@/core/shared/components/form/HfMoneyInput.vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { storeCreditPartLabel, type StoreCreditSource } from './linkedStoreCredit'

const props = defineProps<{
  sources: readonly StoreCreditSource[]
  parts: Readonly<Record<string, number>>
  errors: Readonly<Record<string, string>>
  disabled?: boolean
  /** Prefix of the inputs' ids (one sheet may sit beside another). */
  idPrefix: string
}>()

const emit = defineEmits<{ update: [tenantId: string, amountCents: number | null] }>()

const total = computed(() => props.sources.reduce((sum, source) => sum + source.balanceCents, 0))
const chosen = computed(() =>
  props.sources
    .map((source) => ({ tenantId: source.tenantId, amount: props.parts[source.tenantId] ?? 0, name: source.name }))
    .filter((part) => part.amount > 0),
)
</script>

<template>
  <div class="hf-pay-sources" data-testid="store-credit-sources" role="group" :aria-label="`Saldo a favor por sucursal, ${formatCentsMXN(total)} en total`">
    <p class="hf-pay-sources-head">
      Toma de una o varias sucursales · <span class="hf-figure">{{ formatCentsMXN(total) }}</span> en total
    </p>
    <div
      v-for="source in sources"
      :key="source.tenantId"
      class="hf-pay-source"
      data-testid="store-credit-source-row"
      :data-tenant="source.tenantId"
    >
      <div class="hf-pay-source-main">
        <div class="hf-pay-source-name">
          <span>{{ source.name }}</span>
          <span v-if="source.current" class="hf-status-badge" data-tone="neutral">Aquí</span>
        </div>
        <p class="hf-pay-source-available hf-figure">
          {{ source.balanceCents > 0 ? `Disponible ${formatCentsMXN(source.balanceCents)}` : 'Sin saldo' }}
        </p>
      </div>
      <HfMoneyInput
        v-if="source.balanceCents > 0 || (parts[source.tenantId] ?? 0) > 0"
        :id="`${idPrefix}-${source.tenantId}`"
        :data-testid="`store-credit-source-${source.tenantId}`"
        :model-value="parts[source.tenantId] ?? null"
        :aria-label="`Saldo a favor de ${source.name}`"
        :aria-invalid="errors[source.tenantId] ? 'true' : undefined"
        :aria-describedby="errors[source.tenantId] ? `${idPrefix}-${source.tenantId}-error` : undefined"
        :disabled="disabled"
        class="hf-pay-source-input"
        @update:model-value="emit('update', source.tenantId, $event)"
      />
      <p
        v-if="errors[source.tenantId]"
        :id="`${idPrefix}-${source.tenantId}-error`"
        :data-testid="`store-credit-source-error-${source.tenantId}`"
        role="alert"
        class="hf-pay-source-error"
      >
        <UIcon name="i-lucide-circle-alert" class="size-3.5 shrink-0" aria-hidden="true" />
        <span>{{ errors[source.tenantId] }}</span>
      </p>
    </div>
    <ul v-if="chosen.length > 0" class="hf-pay-source-parts" data-testid="store-credit-parts" aria-label="Se cobra así">
      <li v-for="part in chosen" :key="part.tenantId">{{ storeCreditPartLabel(part.name, part.amount) }}</li>
    </ul>
  </div>
</template>
