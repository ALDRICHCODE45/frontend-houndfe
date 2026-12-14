<script setup lang="ts">
/**
 * ODD move-sale T2 (S3; doc 79 §3, §6, §11; boards 02-b and 04 «Dinero y caja»): each payment and
 * where it lands in the destination. Cash goes to the cash of the person's OWN open till there
 * (L5: only their tills are listed; none → blocked, «Abre tu caja en …»). Each card or transfer
 * payment picks a destination method, the suggested one preselected, with the note that the deposit
 * arrived where it was charged (owner decision 2026-12-14). Moving cash changes the expected cash of
 * both tills (§6), and the sentence says so.
 */
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { computed } from 'vue'
import { HfRadioCards, type HfRadioCardItem } from '@/core/shared/components/selection'
import { formatCentsMXN } from '../../utils/currency.utils'
import { formatPaymentMethod } from '../../utils/salePaymentMethod.utils'
import { branchShortName, cashNotice, cashPaymentSplits, cashSplitText, originClosedText } from '../../utils/saleMove.utils'
import type { SaleMovePayment, SaleMovePreview } from '../../interfaces/sale-move.types'

const props = defineProps<{
  /** T3: a 409 CONFLICT said this part changed since the preview the person reviewed. */
  changed?: boolean
  preview: SaleMovePreview
  methods: Readonly<Record<string, string>>
  tillId: string | null
  originName: string | null
  rechecking: boolean
}>()

const emit = defineEmits<{
  method: [paymentId: string, paymentMethodId: string]
  till: [cashSessionId: string]
  recheck: []
}>()

const short = computed(() => branchShortName(props.preview.targetName))
const full = computed(() => props.preview.targetName ?? 'la otra sucursal')
const originShort = computed(() => branchShortName(props.originName))
const chosenTill = computed(() => props.preview.targetTills.find((till) => till.cashSessionId === props.tillId) ?? null)
// Phase 2 (doc 79 §11): a closed or counting origin cut cannot be moved yet (409 ORIGIN_TILL_CLOSED_NOT_YET_SUPPORTED).
const notice = computed(() =>
  props.preview.originTill?.status === 'CLOSED'
    ? { tone: 'warning' as const, text: originClosedText(props.preview, props.originName) }
    : cashNotice(props.preview, { originName: props.originName, tillName: chosenTill.value?.registerName ?? null }),
)
// L7-L1: per cash payment, the tendered amount, the change and what moves.
const splits = computed(() => cashPaymentSplits(props.preview))
const movedAmount = (payment: SaleMovePayment) => splits.value.get(payment.paymentId)?.movedCents ?? payment.amountCents
function splitText(payment: SaleMovePayment): string | null {
  const split = splits.value.get(payment.paymentId)
  return split ? cashSplitText(split) : null
}

const tillItems = computed<HfRadioCardItem[]>(() =>
  props.preview.targetTills.map((till) => ({
    value: till.cashSessionId,
    label: till.registerName,
    description: till.openedBy ? `Abierta por ${till.openedBy}` : 'Abierta',
  })),
)

function originLine(payment: SaleMovePayment): string {
  const parts: string[] = []
  if (payment.originMethodName && payment.method !== 'CASH') parts.push(payment.originMethodName)
  const till = props.preview.originTill
  // §6: a closed cut is never reopened; the exit is a correction after that cut.
  if (till)
    parts.push(
      till.status === 'CLOSED'
        ? `Corte de ${till.registerName} de ${originShort.value} ya cerrado`
        : `Sale del registro de ${till.registerName} de ${originShort.value}`,
    )
  return parts.join(' · ')
}

function methodItems(payment: SaleMovePayment) {
  return (payment.targetMethodOptions ?? []).map((option) => ({
    label: option.suggested ? `${option.name} · sugerido` : option.name,
    value: option.paymentMethodId,
  }))
}

function chosenIsSuggested(payment: SaleMovePayment): boolean {
  const chosen = props.methods[payment.paymentId]
  return (payment.targetMethodOptions ?? []).some((option) => option.paymentMethodId === chosen && option.suggested)
}
</script>

<template>
  <section id="sale-move-money" class="sale-move-sec" aria-labelledby="sale-move-money-title" data-testid="sale-move-money">
    <div class="sale-move-sech">
      <span class="sale-move-secnum" aria-hidden="true">4</span>
      <h3 id="sale-move-money-title">Dinero y caja</h3>
      <StatusBadge v-if="changed" label="Cambió" tone="warning" aria-prefix="Sección:" data-testid="sale-move-changed" />
      <span class="sale-move-count hf-figure"><b>{{ formatCentsMXN(preview.totals.totalCents) }}</b></span>
    </div>
    <p class="sale-move-d">Los pagos se registran en {{ full }} con los mismos montos.</p>

    <div class="sale-move-pays" role="table" :aria-label="`Pagos y a dónde van en ${short}`">
      <div class="sale-move-payh" role="row">
        <span role="columnheader">Pago</span>
        <span role="columnheader" class="sale-move-r">Se mueve</span>
        <span role="columnheader">En {{ full }}</span>
      </div>
      <div v-for="payment in preview.payments" :id="`sale-move-pay-${payment.paymentId}`" :key="payment.paymentId" class="sale-move-pay" role="row">
        <span role="cell">
          <span class="sale-move-nm">{{ formatPaymentMethod(payment.method) }}</span>
          <span v-if="splitText(payment)" class="sale-move-sub hf-figure" :data-testid="`sale-move-cash-split-${payment.paymentId}`">{{ splitText(payment) }}</span>
          <span v-if="originLine(payment)" class="sale-move-sub">{{ originLine(payment) }}</span>
        </span>
        <span role="cell" class="sale-move-amt">{{ formatCentsMXN(movedAmount(payment)) }}</span>
        <span role="cell" class="sale-move-pay-to">
          <template v-if="payment.targetMethodOptions === null">
            <span>Efectivo de {{ chosenTill ? `tu ${chosenTill.registerName}` : 'tu caja' }} de {{ short }}</span>
          </template>
          <template v-else-if="payment.targetMethodOptions.length === 0">
            <span class="sale-move-hint--warn">
              <UIcon name="i-lucide-triangle-alert" class="size-3.5" aria-hidden="true" />
              <span>{{ short }} no tiene un método para {{ formatPaymentMethod(payment.method) }} (o no puedes ver su catálogo). Pide que lo den de alta; luego «Revisar de nuevo».</span>
            </span>
          </template>
          <template v-else>
            <USelect
              :model-value="methods[payment.paymentId]"
              :items="methodItems(payment)"
              placeholder="Elige un método"
              :aria-label="`Método en ${short} para ${formatPaymentMethod(payment.method)} de ${formatCentsMXN(payment.amountCents)}`"
              class="w-full"
              :data-testid="`sale-move-method-${payment.paymentId}`"
              :ui="{ content: 'hf-theme hf-ui' }"
              @update:model-value="emit('method', payment.paymentId, String($event))"
            />
            <span class="sale-move-sub">
              {{ chosenIsSuggested(payment) ? 'Sugerido por nombre y tipo. Puedes cambiarlo.' : 'Elegido por ti.' }}
              El depósito llegó a la cuenta de donde se cobró.
            </span>
          </template>
        </span>
      </div>
    </div>

    <div id="sale-move-till" class="flex flex-col gap-2">
      <span id="sale-move-till-label" class="sale-move-label">Tu caja de {{ short }} donde entra el dinero</span>
      <div v-if="preview.targetTills.length === 0" class="sale-move-notice" data-tone="warning" role="status">
        <UIcon name="i-lucide-lock" class="size-4" aria-hidden="true" />
        <span>
          <b>Abre tu caja en {{ full }} para mover esta venta</b>
          Solo puedes registrar el dinero en una caja abierta tuya. Ábrela en {{ full }} y luego presiona «Revisar de nuevo».
          <span class="sale-move-notice-actions">
            <UButton
              color="neutral"
              variant="outline"
              icon="i-lucide-refresh-cw"
              class="min-h-11"
              :loading="rechecking"
              data-testid="sale-move-till-recheck"
              @click="emit('recheck')"
            >
              Revisar de nuevo
            </UButton>
          </span>
        </span>
      </div>
      <HfRadioCards
        v-else
        :items="tillItems"
        :model-value="tillId"
        labelledby="sale-move-till-label"
        selected-label=""
        @update:model-value="emit('till', $event)"
      />
      <p v-if="preview.targetTills.length > 0" class="sale-move-hint">Solo aparecen tus cajas abiertas en {{ short }}.</p>
    </div>

    <div v-if="notice" class="sale-move-notice" :data-tone="notice.tone" role="note" data-testid="sale-move-cash-notice">
      <UIcon :name="notice.tone === 'warning' ? 'i-lucide-banknote' : 'i-lucide-info'" class="size-4" aria-hidden="true" />
      <span>{{ notice.text }}</span>
    </div>
  </section>
</template>
