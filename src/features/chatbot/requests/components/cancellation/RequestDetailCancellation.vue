<script setup lang="ts">
/**
 * RequestDetailCancellation — read view of a CANCELLATION approval (handoff 74 §4.1): the sale (with
 * a link to it under `read:Sale`), the customer, what was paid, why, where the refund goes (bank
 * account masked, never the full CLABE) and the refund preview with the expected deductions and the
 * expected net. The preview is computed on read: it can change until someone decides.
 */
import { computed } from 'vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import type { CancellationDecision } from '../../interfaces/chatbot-request.types'
import {
  cancelBlockedText,
  cancellationReasonLabel,
  expectedDeductionsOf,
  refundDestinationLabel,
  refundGrossOf,
} from '../../utils/cancellation'
import DeductionsEditor from '@/core/shared/components/refunds/DeductionsEditor.vue'

const props = defineProps<{
  decision: CancellationDecision
  customerName: string | null
  /** The request is still open (the preview and the block notice only matter then). */
  open: boolean
}>()

const auth = useAuthStore()
const saleTo = computed(() =>
  auth.userCan('read', 'Sale') && props.decision.saleId
    ? { name: 'pos-sale-detail', params: { id: props.decision.saleId } }
    : null,
)
const money = (cents: unknown) =>
  typeof cents === 'number' && Number.isFinite(cents) ? formatCentsMXN(cents) : '—'
const gross = computed(() => refundGrossOf(props.decision))
const expected = computed(() => expectedDeductionsOf(props.decision))
const destination = computed(() => refundDestinationLabel(props.decision.refundPreview?.destination))
const blocked = computed(() => props.open && props.decision.cancellable === false)
</script>

<template>
  <div data-testid="cancellation-decision">
    <dl class="rd-kv">
      <dt>Venta</dt>
      <dd data-testid="cancellation-sale">
        <b class="rd-fig">{{ decision.saleFolio ?? '—' }}</b> · total {{ money(decision.saleTotalCents) }}
        <RouterLink v-if="saleTo" :to="saleTo" class="rd-link rd-sale-open" data-testid="cancellation-sale-link">
          Ver venta
        </RouterLink>
      </dd>
      <dt>Cliente</dt>
      <dd data-testid="cancellation-customer">{{ customerName ?? 'Sin nombre' }}</dd>
      <dt>Pagado</dt>
      <dd>
        <b class="rd-fig" data-testid="cancellation-paid">{{ money(decision.salePaidCents) }}</b>
      </dd>
      <dt>Motivo</dt>
      <dd data-testid="cancellation-reason">{{ cancellationReasonLabel(decision.reason) }}</dd>
      <dt>Destino del reembolso</dt>
      <dd data-testid="cancellation-destination">{{ destination }}</dd>
    </dl>

    <div v-if="blocked" class="rd-alert rd-alert--warn" role="note" data-testid="cancellation-not-cancellable">
      <UIcon name="i-lucide-triangle-alert" aria-hidden="true" />
      <div>{{ cancelBlockedText(decision.cancelBlockReason) }}</div>
    </div>

    <h3 class="rd-subhead">Reembolso esperado</h3>
    <DeductionsEditor :gross="gross" :deductions="expected" :editable="false" />
    <p v-if="open" class="rd-sub">Se calcula con la política vigente de la sucursal y puede cambiar hasta que alguien decida.</p>
  </div>
</template>
