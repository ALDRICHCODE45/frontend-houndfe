<script setup lang="ts">
/**
 * RequestDetailCancellation — read view of a CANCELLATION approval (handoff 74 §4.1): the sale (with
 * a link to it under `read:Sale`), the customer, what was paid, why, where the refund goes (bank
 * account masked, never the full CLABE) and the refund preview with the expected deductions and the
 * expected net. The preview is computed on read: it can change until someone decides, and only shows
 * while the request is open (a cancelled sale previews $0.00, doc 74 «Diferencias (T2)» #5). Once resolved,
 * what was decided (doc 74 «Diferencias (T2)» #6): the internal note, the customer message of a
 * rejection, and the deductions an approval applied or removed (each with its reason).
 */
import { computed } from 'vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import type { CancellationDecision } from '../../interfaces/chatbot-request.types'
import {
  cancelBlockedText,
  cancellationReasonLabel,
  cancellationResolutionOf,
  creditedOnApproval,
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
const resolution = computed(() => (props.open ? null : cancellationResolutionOf(props.decision)))
// Doc 74 «Diferencias (T4)» 6–7: an approval to store credit was credited (and settled) at once.
const credited = computed(() => !props.open && creditedOnApproval(props.decision))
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

    <section v-if="resolution" data-testid="cancellation-resolution" aria-labelledby="cancellation-resolution-title">
      <h3 id="cancellation-resolution-title" class="rd-subhead">
        {{ resolution.approved ? 'Cancelación aprobada' : 'Cancelación rechazada' }}
      </h3>
      <dl class="rd-kv">
        <template v-if="resolution.note">
          <dt>{{ resolution.approved ? 'Nota interna' : 'Motivo interno' }}</dt>
          <dd data-testid="cancellation-resolution-note">{{ resolution.note }}</dd>
        </template>
        <template v-if="credited">
          <dt>Destino</dt>
          <dd data-testid="cancellation-resolution-destination">Saldo a favor · se abonó al aprobar</dd>
        </template>
        <template v-if="resolution.customerReason">
          <dt>Mensaje al cliente</dt>
          <dd data-testid="cancellation-resolution-customer">{{ resolution.customerReason }}</dd>
        </template>
      </dl>
      <template v-if="resolution.approved">
        <p v-if="resolution.deductions === null && resolution.removed.length === 0" class="rd-sub">
          Se aplicaron las deducciones de la sucursal.
        </p>
        <ul
          v-else
          class="rd-deduction-list"
          aria-label="Deducciones al aprobar"
          data-testid="cancellation-resolution-list"
        >
          <li
            v-for="line in resolution.deductions ?? []"
            :key="line.key"
            class="rd-deduction"
            data-testid="cancellation-resolution-deduction"
          >
            <span class="rd-deduction__label">{{ line.label }}</span>
            <span v-if="line.amount" class="rd-deduction__amount rd-fig" data-testid="cancellation-resolution-amount">
              {{ line.amount }}
            </span>
            <span v-if="line.detail" class="rd-deduction__detail">{{ line.detail }}</span>
          </li>
          <li
            v-for="line in resolution.removed"
            :key="line.key"
            class="rd-deduction"
            data-testid="cancellation-resolution-removed"
          >
            <span class="rd-deduction__label">Quitada: {{ line.label }}</span>
            <span v-if="line.detail" class="rd-deduction__detail">{{ line.detail }}</span>
          </li>
        </ul>
      </template>
    </section>

    <section v-if="open" data-testid="cancellation-expected-refund" aria-labelledby="cancellation-expected-title">
      <h3 id="cancellation-expected-title" class="rd-subhead">Reembolso esperado</h3>
      <DeductionsEditor :gross="gross" :deductions="expected" :editable="false" />
      <p class="rd-sub">Se calcula con la política vigente de la sucursal y puede cambiar hasta que alguien decida.</p>
    </section>
  </div>
</template>
