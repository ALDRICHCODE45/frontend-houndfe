<script setup lang="ts">
/**
 * RefundBankDetails — where the money goes (handoff 74 §5.1, §5.3, S6). Always the masked label
 * («•••• 7891 · BBVA MEXICO · Juan Pérez López», «Saldo a favor» or «Sin destino»). With
 * `read:RefundBankDetails` and a BANK_TRANSFER destination, «Ver CLABE» asks the parent to reveal
 * it; the full CLABE is a prop the parent drops when the panel closes (never cached), with «Copiar».
 */
import { computed, shallowRef } from 'vue'
import type {
  RefundBankDetails as BankDetails,
  RefundDestination,
} from '@/features/POS/sales/interfaces/pending-refund.types'
import { destinationLabel } from '../utils/refundView'

const props = defineProps<{
  destination: RefundDestination | null
  canReveal: boolean
  revealed: Readonly<BankDetails> | null
  isRevealing: boolean
  error: string | null
}>()

const emit = defineEmits<{ reveal: [] }>()

const label = computed(() => destinationLabel(props.destination))
const showReveal = computed(
  () => props.canReveal && props.destination?.type === 'BANK_TRANSFER' && !props.revealed,
)
const copied = shallowRef(false)

/** The CLABE in groups of 3-3-11-1 for reading aloud; copied without spaces. */
const groupedClabe = computed(() => {
  const clabe = props.revealed?.clabe ?? ''
  return clabe ? `${clabe.slice(0, 3)} ${clabe.slice(3, 6)} ${clabe.slice(6, 17)} ${clabe.slice(17)}` : ''
})

async function copy() {
  if (!props.revealed) return
  try {
    await navigator.clipboard.writeText(props.revealed.clabe)
    copied.value = true
    setTimeout(() => {
      copied.value = false
    }, 2000)
  } catch {
    copied.value = false
  }
}
</script>

<template>
  <section class="refund-detail__block" data-testid="refund-destination" aria-labelledby="refund-destination-title">
    <h3 id="refund-destination-title" class="refund-settle__section">Destino del dinero</h3>
    <p class="refund-detail__destination">
      <UIcon
        :name="destination?.type === 'STORE_CREDIT' ? 'i-lucide-wallet' : 'i-lucide-landmark'"
        class="size-4 shrink-0"
        aria-hidden="true"
      />
      <span>{{ label }}</span>
    </p>

    <div v-if="revealed" class="refund-detail__clabe" data-testid="revealed-clabe">
      <span class="refund-detail__clabe-label">CLABE</span>
      <span class="hf-figure refund-detail__clabe-value">{{ groupedClabe }}</span>
      <span class="refund-detail__clabe-holder">{{ revealed.holderName }}<template v-if="revealed.bankName"> · {{ revealed.bankName }}</template></span>
      <UButton
        type="button"
        color="neutral"
        variant="outline"
        size="sm"
        :icon="copied ? 'i-lucide-check' : 'i-lucide-copy'"
        data-testid="copy-clabe"
        @click="copy"
      >
        {{ copied ? 'Copiada' : 'Copiar' }}
      </UButton>
    </div>

    <UButton
      v-if="showReveal"
      type="button"
      color="neutral"
      variant="outline"
      size="sm"
      icon="i-lucide-eye"
      class="refund-detail__inline-action"
      data-testid="reveal-clabe"
      :loading="isRevealing"
      @click="emit('reveal')"
    >
      Ver CLABE
    </UButton>
    <p v-if="error" class="refund-detail__inline-error" role="alert">{{ error }}</p>
  </section>
</template>
