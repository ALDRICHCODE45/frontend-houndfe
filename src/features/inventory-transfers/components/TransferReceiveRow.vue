<script setup lang="ts">
import { computed } from 'vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import HfRadioCards from '@/core/shared/components/selection/HfRadioCards.vue'
import type { OrderProductReadContext } from '@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts'
import ReceiptQuantityStepper from '@/features/procurement/receipts/components/ReceiptQuantityStepper.vue'
import type { DestinationMode } from '../interfaces/transfer.types'
import { dayText, matchReason, warningText } from '../utils/transfer-presentation'
import { quantityText } from '@/features/POS/products/utils/bulk'
import { arrivesNothing, needsDestination, noteMissing, pickScaleMismatch, receivedOf, rowAmountText, rowName, rowResult, scaleMismatch as hasScaleMismatch, withChoice, type PickedProduct, type ReceiveRow } from '../utils/transfer-receive'
import { lotsText, missingText, plural, theseText } from '../utils/plural'
import TransferProductPick from './TransferProductPick.vue'

// One line of the receive checklist (design 01): Enviado · Llega ahora · Resultado · Se guarda en, with where it goes,
// the surplus note, the shortage and the lots behind ▾ (a card on a phone, design 04). The parent decides when it opens.
const props = defineProps<{ row: ReceiveRow; index: number; context: OrderProductReadContext; mobile: boolean; expanded: boolean; disabled?: boolean; sourceName: string; destinationName: string; copyPrices: boolean | null }>()
const emit = defineEmits<{ 'update:row': [row: ReceiveRow]; toggle: [] }>()
const name = computed(() => rowName(props.row))
const uid = computed(() => `receive-line-${props.row.lineId}`)
const result = computed(() => rowResult(props.row))
const flagged = computed(() => result.value.kind !== 'complete' || needsDestination(props.row))
const received = computed(() => receivedOf(props.row))
function setQuantity(value: string) { emit('update:row', { ...props.row, quantity: value }) }
function setNote(event: Event) { emit('update:row', { ...props.row, note: (event.target as HTMLInputElement).value }) }
function choose(value: string) { if (value === 'MATCH' || value === 'COPY' || value === 'PICK') emit('update:row', withChoice(props.row, value as DestinationMode)) }
function setPick(pick: PickedProduct | null) { emit('update:row', { ...props.row, pick, touched: true }) }
// Handoff 73 §10.2: a bulk line reads every figure in kg (server text or the shared helper).
const unit = computed(() => props.row.bulk?.unit ?? null)
const amount = (value: number) => rowAmountText(props.row, value)
const sentText = computed(() => amount(props.row.sent))
const sentOf = computed(() => unit.value ? `de ${sentText.value} enviados` : `de ${props.row.sent} ${plural(props.row.sent, 'enviada', 'enviadas')}`)
const lotAmount = (lot: ReceiveRow['lots'][number]) => props.row.bulk ? quantityText({ value: lot.quantity, display: lot.quantityDisplay, scale: props.row.bulk.scale, unit: props.row.bulk.unit }) : String(lot.quantity)
const scaleMismatch = computed(() => hasScaleMismatch(props.row))
const diffText = computed(() => unit.value ? amount(result.value.diff) : '')

const proposalName = computed(() => [props.row.proposal.productName, props.row.proposal.variantName].filter(Boolean).join(' · '))
const destination = computed(() => {
  const row = props.row
  if (arrivesNothing(row)) return { title: 'No llegó: queda como faltante', why: '', icon: 'i-lucide-package-x', warning: false }
  if (row.choice === 'MATCH' && row.proposal.productId) return scaleMismatch.value
    ? { title: proposalName.value, why: 'Otra unidad: elige otro producto', icon: 'i-lucide-triangle-alert', warning: true }
    : { title: proposalName.value, why: matchReason(row.proposal.matchedBy, row.proposal.linkedFromFolio), icon: row.proposal.matchedBy === 'LINK' ? 'i-lucide-link' : 'i-lucide-check', warning: false }
  // §10.2: never «Crear copia» or the proposed product when the server would refuse them: only another product works.
  if (scaleMismatch.value && row.choice !== 'PICK') return { title: proposalName.value, why: 'Otra unidad: elige otro producto', icon: 'i-lucide-triangle-alert', warning: true }
  if (row.choice === 'COPY') return { title: `Crear copia en ${props.destinationName}`, why: `Con los datos de ${props.sourceName}`, icon: 'i-lucide-copy', warning: false }
  if (row.choice === 'PICK' && row.pick && pickScaleMismatch(row)) return { title: [row.pick.name, row.pick.variantName].filter(Boolean).join(' · '), why: 'Otra unidad: elige otro producto', icon: 'i-lucide-triangle-alert', warning: true }
  if (row.choice === 'PICK' && row.pick) return { title: [row.pick.name, row.pick.variantName].filter(Boolean).join(' · '), why: row.pick.hasVariants && !row.pick.variantId ? 'Elige la variante' : 'Elegido por ti · se recordará', icon: 'i-lucide-hand', warning: row.pick.hasVariants && !row.pick.variantId }
  if (row.choice === 'PICK') return { title: 'Otro producto', why: 'Busca dónde se guarda', icon: 'i-lucide-triangle-alert', warning: true }
  return { title: `No existe en ${props.destinationName}`, why: 'Elige dónde se guarda', icon: 'i-lucide-triangle-alert', warning: true }
})
const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1)
const choices = computed(() => scaleMismatch.value ? [
  { value: 'PICK', label: 'Elegir otro producto', description: `${proposalName.value} se maneja con otra unidad aquí: elige uno ${unit.value ? `que se venda a granel (${unit.value})` : 'que se venda por pieza'}.` },
] : [
  ...(props.row.proposal.productId ? [{ value: 'MATCH', label: 'Usar el que ya tienes', description: `${proposalName.value} · ${lowerFirst(matchReason(props.row.proposal.matchedBy, props.row.proposal.linkedFromFolio))}` }] : []),
  { value: 'COPY', label: 'Crear copia', description: `Mismo nombre, SKU, código y variantes de ${props.sourceName}${props.copyPrices === false ? ', sin sus precios' : props.copyPrices ? ', con sus precios' : ''}. Empieza con ${unit.value ? amount(received.value ?? props.row.sent) : theseText(received.value ?? props.row.sent)}.` },
  { value: 'PICK', label: 'Elegir otro producto', description: 'Si aquí lo tienes con otro nombre o código.' },
])
const lots = computed(() => props.row.lots)
const toggleLabel = computed(() => `${props.expanded ? 'Ocultar' : 'Ver'} detalle de ${name.value}`)
</script>

<template>
  <component :is="mobile ? 'li' : 'div'" :id="uid" data-testid="receive-row" :data-line="row.lineId" :class="mobile ? { 'is-flagged': flagged } : 'tr-line'" :role="mobile ? undefined : 'rowgroup'" :aria-label="mobile ? undefined : `Renglón ${index + 1}: ${name}`">
    <template v-if="mobile">
      <div class="tr-card-top">
        <div class="min-w-0">
          <p class="rc-name">{{ name }}</p>
          <p class="rc-sub">{{ row.sku ? `${row.sku} · ` : '' }}Enviado <b class="hf-figure">{{ sentText }}</b><template v-if="lots.length"> · {{ lotsText(lots.length) }}</template></p>
        </div>
        <StatusBadge data-testid="row-result" :label="result.label" :tone="result.tone" aria-prefix="Resultado:" />
      </div>
      <div class="rc-card-control">
        <ReceiptQuantityStepper :model-value="row.quantity" :name="name" :min="0" :pending="row.sent" :pending-label="sentText" :unit="unit" reference-label="enviado" :disabled="disabled" :invalid="result.kind === 'invalid'" large @update:model-value="setQuantity" />
        <span class="rc-sub">{{ sentOf }}</span>
      </div>
      <p v-if="arrivesNothing(row)" data-testid="row-destination" class="tr-why"><UIcon :name="destination.icon" aria-hidden="true" />{{ destination.title }}</p>
      <!-- Audit M12: where it goes, then why, on their own lines (no orphan «· Vinculado en T2»). -->
      <div v-else data-testid="row-destination" class="tr-dest-mobile">
        <span>Se guarda en <b>{{ destination.title }}</b></span>
        <span class="tr-why" :class="{ 'is-warning': destination.warning }"><UIcon :name="destination.icon" aria-hidden="true" />{{ destination.why }}</span>
      </div>
      <button type="button" data-testid="row-toggle" class="rc-more" :aria-expanded="expanded" :aria-controls="`${uid}-detail`" :aria-label="toggleLabel" @click="emit('toggle')">
        {{ expanded ? 'Ocultar detalle' : 'Cambiar dónde se guarda o ver lotes' }}<UIcon :name="expanded ? 'i-lucide-chevron-up' : 'i-lucide-chevron-right'" aria-hidden="true" />
      </button>
    </template>
    <div v-else class="tr-row is-receive" :class="{ 'is-flagged': flagged }" role="row">
      <div role="cell" class="rc-cell">
        <span class="rc-name">{{ name }}</span>
        <span class="rc-sub">
          <span v-if="row.sku">{{ row.sku }}</span>
          <span v-if="row.variantName" class="rc-tag">Variante {{ row.variantName }}</span>
          <span v-if="lots.length" class="rc-tag"><UIcon name="i-lucide-tag" aria-hidden="true" />{{ lotsText(lots.length) }}</span>
        </span>
      </div>
      <div role="cell" class="rc-cell rc-num"><span class="rc-fig hf-figure">{{ sentText }}</span></div>
      <div role="cell" class="rc-cell rc-center">
        <ReceiptQuantityStepper :model-value="row.quantity" :name="name" :min="0" :pending="row.sent" :pending-label="sentText" :unit="unit" reference-label="enviado" :disabled="disabled" :invalid="result.kind === 'invalid'" @update:model-value="setQuantity" />
      </div>
      <div role="cell" class="rc-cell">
        <StatusBadge data-testid="row-result" :label="result.label" :tone="result.tone" aria-prefix="Resultado:" />
        <span v-if="result.kind === 'short' || result.kind === 'missing'" class="tr-note">{{ sourceName }} decide qué pasa</span>
      </div>
      <div role="cell" class="rc-cell">
        <div data-testid="row-destination" class="tr-dest">
          <b :title="destination.title">{{ destination.title }}</b>
          <span v-if="destination.why" class="tr-why" :class="{ 'is-warning': destination.warning }"><UIcon :name="destination.icon" aria-hidden="true" />{{ destination.why }}</span>
        </div>
      </div>
      <div role="cell" class="rc-cell rc-center">
        <button type="button" data-testid="row-toggle" class="rc-expand" :aria-expanded="expanded" :aria-controls="`${uid}-detail`" :aria-label="toggleLabel" @click="emit('toggle')"><UIcon name="i-lucide-chevron-down" aria-hidden="true" /></button>
      </div>
    </div>
    <div v-if="expanded" :id="`${uid}-detail`" :data-testid="`receive-detail-${row.lineId}`" :class="mobile ? 'tr-detail' : 'rc-detail-row'" :role="mobile ? undefined : 'row'">
      <div :role="mobile ? undefined : 'cell'" :class="mobile ? undefined : ['tr-detail', { 'is-attention': flagged || row.warnings.length > 0 }]">
        <template v-if="!arrivesNothing(row)">
        <p class="tr-detail-title" :class="{ 'is-warning': needsDestination(row) }">
          <UIcon v-if="needsDestination(row)" name="i-lucide-triangle-alert" aria-hidden="true" />Se guarda en<template v-if="!row.proposal.productId"> · este producto no existe en {{ destinationName }}</template>
        </p>
        <!-- Audit M9/B11: three columns on a wide row, and no «Seleccionado» word next to the round mark. -->
        <HfRadioCards class="tr-choices" :items="choices" :model-value="row.choice" :label="`Dónde se guarda ${name}`" selected-label="" :disabled="disabled" @update:model-value="choose" />
        <TransferProductPick v-if="row.choice === 'PICK'" :model-value="row.pick" :context="context" :name="name" :disabled="disabled" @update:model-value="setPick" />
        <p class="tr-notice"><UIcon name="i-lucide-link" aria-hidden="true" />Lo que elijas se recuerda: el próximo traspaso de este producto se guarda igual sin preguntarte.</p>
        </template>
        <template v-if="result.kind === 'over'">
          <p class="tr-detail-title is-warning"><UIcon name="i-lucide-triangle-alert" aria-hidden="true" /><template v-if="unit">Llegan {{ diffText }} más de lo enviado. Escribe por qué.</template><template v-else>{{ plural(result.diff, 'Llega', 'Llegan') }} {{ result.diff }} más de lo enviado. Escribe por qué.</template></p>
          <label class="order-field"><span class="tr-label">Nota del sobrante <span class="tr-hint">(obligatoria)</span></span>
            <input data-testid="surplus-note" type="text" maxlength="500" :value="row.note" placeholder="Ej. Venía un bulto extra en la tarima" :aria-invalid="noteMissing(row) ? 'true' : undefined" :disabled="disabled" @input="setNote" />
          </label>
          <p class="tr-notice">{{ unit ? `Los ${diffText} de más entran` : plural(result.diff, 'La pieza de más entra', 'Las piezas de más entran') }} sin lote.</p>
        </template>
        <p v-if="result.kind === 'short' || result.kind === 'missing'" class="tr-notice is-warning">
          <UIcon name="i-lucide-triangle-alert" aria-hidden="true" /><template v-if="unit && arrivesNothing(row)">No llegó nada: faltan {{ diffText }}. No se guarda en ningún producto y el traspaso queda «Recibido con diferencias» hasta que {{ sourceName }} decida si los devuelve a su stock o los da de baja.</template>
          <template v-else-if="unit">Faltan {{ diffText }}. Se guarda lo que llegó y el traspaso queda «Recibido con diferencias» hasta que {{ sourceName }} decida si los devuelve a su stock o los da de baja.</template>
          <template v-else-if="arrivesNothing(row)">No llegó nada: {{ missingText(result.diff).charAt(0).toLowerCase() + missingText(result.diff).slice(1) }}. No se guarda en ningún producto y el traspaso queda «Recibido con diferencias» hasta que {{ sourceName }} decida si {{ plural(result.diff, 'la devuelve', 'las devuelve') }} a su stock o {{ plural(result.diff, 'la da', 'las da') }} de baja.</template>
          <template v-else>{{ missingText(result.diff) }}. Se guarda lo que llegó y el traspaso queda «Recibido con diferencias» hasta que {{ sourceName }} decida si {{ plural(result.diff, 'la devuelve', 'las devuelve') }} a su stock o {{ plural(result.diff, 'la da', 'las da') }} de baja.</template>
        </p>
        <template v-if="lots.length">
          <p class="tr-detail-title"><UIcon name="i-lucide-tag" aria-hidden="true" />Lotes que salieron de {{ sourceName }}</p>
          <div class="tr-lots" role="table" :aria-label="`Lotes de ${name}`">
            <span class="is-head" role="columnheader">Lote</span><span class="is-head" role="columnheader">Caducidad</span><span class="is-head is-num" role="columnheader">Enviado</span>
            <template v-for="lot in lots" :key="lot.lotNumber"><span class="hf-figure">{{ lot.lotNumber }}</span><span>{{ dayText(lot.expirationDate) }}</span><span class="is-num hf-figure">{{ lotAmount(lot) }}</span></template>
          </div>
          <p class="tr-notice">Lo que llega llena los lotes en este orden; lo que falte es lo último.</p>
        </template>
        <p v-for="warning in row.warnings" :key="warning" class="tr-notice is-warning"><UIcon name="i-lucide-triangle-alert" aria-hidden="true" />{{ warningText(warning) }}</p>
      </div>
    </div>
  </component>
</template>
