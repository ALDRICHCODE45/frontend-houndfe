<script setup lang="ts">
/**
 * SupportPreviewCard — «Prueba con un pedido» (design 01 A, frame 1; edge
 * states in 06 frame 3). An editable sample order (net price and quantity per
 * line, shipping cost, zone type) and the result of POST …/preview: support
 * per rule with the winner marked «Gana», rules out of scope greyed out, the
 * cap note, the customer charge, the free-shipping upsell and whether the
 * chatbot would hand the order to a person. The owner sends the requests;
 * this card only edits the sample and reads the result.
 */
import { computed, useId } from 'vue'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import HfMoneyInput from '@/core/shared/components/form/HfMoneyInput.vue'
import HfSegmented from '@/core/shared/components/form/HfSegmented.vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import type { SupportPolicyBody, SupportPreviewResult, SupportZoneType } from '../interfaces/support-policy.types'
import { formatMoneyShort } from '../utils/policyDraft'
import { MAX_SAMPLE_QUANTITY, newSampleLine, previewRows, sampleTotalCents, type SampleDraft } from '../utils/previewSample'

export type PreviewMode = 'draft' | 'active'

const props = withDefaults(defineProps<{
  sample: SampleDraft
  result: SupportPreviewResult | null
  /** The policy being tested (draft or active), to name and explain each rule. */
  policy: SupportPolicyBody | null
  loading: boolean
  error: boolean
  /** A 400 of the preview said in words (a draft field or the sample). */
  errorMessage?: string | null
  /** The draft has invalid values: nothing is sent until they are fixed. */
  blocked: boolean
  /** Offer «Con tus cambios / Versión N vigente» (only while there are unpublished changes). */
  showMode?: boolean
  mode?: PreviewMode
  activeVersion?: number | null
}>(), { errorMessage: null, showMode: false, mode: 'draft', activeVersion: null })

const emit = defineEmits<{ 'update:sample': [sample: SampleDraft]; 'update:mode': [mode: PreviewMode]; retry: [] }>()

const titleId = useId()
const costId = useId()

const zoneItems = [
  { label: 'Paquetería', value: 'CARRIER_ONLY' },
  { label: 'Recargo de reparto', value: 'SURCHARGE' },
  { label: 'Zona sin recargo', value: 'FREE' },
]
const modeItems = computed(() => [
  { label: 'Con tus cambios', value: 'draft' },
  { label: props.activeVersion ? `Versión ${props.activeVersion} vigente` : 'Versión vigente', value: 'active' },
])

const total = computed(() => sampleTotalCents(props.sample))
const rows = computed(() => (props.result ? previewRows(props.result, props.policy, props.sample) : []))
const cappedNote = computed(() => {
  if (props.result?.cappedBy === 'COST') return 'El apoyo se limitó al costo del envío.'
  if (props.result?.cappedBy === 'MAX_PER_ORDER') {
    const cap = props.policy?.maxPerOrderCents
    return cap != null ? `El apoyo se limitó al tope por pedido (${formatMoneyShort(cap)}).` : 'El apoyo se limitó al tope por pedido.'
  }
  return null
})
const upsell = computed(() => {
  const remaining = props.result?.freeShippingRemainingCents
  return remaining != null && remaining > 0 ? `Te faltan ${formatCentsMXN(remaining)} para envío gratis` : null
})
const botLine = computed(() => {
  const bot = props.result?.wouldEscalateBot
  if (!bot) return null
  if (!bot.escalate) return 'El chatbot lo resolvería solo: no supera ningún límite.'
  if (bot.reasonCode === 'SUPPORT_OVER_LIMIT') return 'El chatbot lo pasaría a una persona: el apoyo supera el límite.'
  return 'El chatbot lo pasaría a una persona: el pedido supera el límite.'
})

function update(patch: Partial<SampleDraft>) {
  emit('update:sample', { ...props.sample, lines: props.sample.lines.map((line) => ({ ...line })), ...patch })
}

function updateLine(index: number, patch: Partial<SampleDraft['lines'][number]>) {
  update({ lines: props.sample.lines.map((line, i) => (i === index ? { ...line, ...patch } : { ...line })) })
}

function onQuantity(index: number, value: string | number | null | undefined) {
  const text = String(value ?? '').trim()
  updateLine(index, { quantity: /^\d+$/.test(text) ? Number(text) : null })
}

function addLine() {
  update({ lines: [...props.sample.lines.map((line) => ({ ...line })), newSampleLine()] })
}

function removeLine(index: number) {
  update({ lines: props.sample.lines.filter((_, i) => i !== index).map((line) => ({ ...line })) })
}
</script>

<template>
  <section class="support-preview" :aria-labelledby="titleId" data-testid="support-preview">
    <div class="support-preview__head">
      <UIcon name="i-lucide-flask-conical" class="support-preview__icon" aria-hidden="true" />
      <h3 :id="titleId" class="support-preview__title">Prueba con un pedido</h3>
    </div>

    <HfSegmented
      v-if="showMode"
      :items="modeItems"
      :model-value="mode"
      label="Política a probar"
      data-testid="preview-mode"
      @update:model-value="emit('update:mode', $event as PreviewMode)"
    />

    <div class="support-preview__lines" role="group" aria-label="Artículos del pedido de prueba">
      <div class="support-preview__line support-preview__line--head" aria-hidden="true">
        <span>Precio final por pieza</span>
        <span>Piezas</span>
        <span />
      </div>
      <div v-for="(line, index) in sample.lines" :key="line.id" class="support-preview__line">
        <HfMoneyInput
          :model-value="line.priceCents"
          :aria-label="`Precio final del artículo ${index + 1}`"
          :data-testid="`sample-price-${index}`"
          placeholder="0.00"
          @update:model-value="updateLine(index, { priceCents: $event })"
        />
        <UInput
          :model-value="line.quantity == null ? '' : String(line.quantity)"
          type="text"
          inputmode="numeric"
          autocomplete="off"
          :aria-label="`Piezas del artículo ${index + 1}`"
          :aria-invalid="line.quantity == null || line.quantity > MAX_SAMPLE_QUANTITY ? 'true' : undefined"
          :data-testid="`sample-qty-${index}`"
          class="w-full"
          @update:model-value="onQuantity(index, $event)"
        />
        <UButton
          icon="i-lucide-x"
          color="neutral"
          variant="ghost"
          class="support-preview__remove"
          :aria-label="`Quitar artículo ${index + 1}`"
          :data-testid="`sample-remove-${index}`"
          @click="removeLine(index)"
        />
      </div>
      <UButton
        icon="i-lucide-plus"
        color="neutral"
        variant="link"
        class="support-preview__add"
        data-testid="sample-add-line"
        label="Agregar artículo"
        @click="addLine"
      />
    </div>

    <div class="support-preview__grid">
      <div class="support-preview__field">
        <span class="support-preview__label">Total del pedido</span>
        <span class="support-preview__readonly hf-figure" data-testid="preview-total">{{ formatCentsMXN(total) }}</span>
      </div>
      <div class="support-preview__field">
        <label class="support-preview__label" :for="costId">Costo del envío</label>
        <HfMoneyInput
          :id="costId"
          :model-value="sample.shippingCostCents"
          data-testid="sample-cost"
          @update:model-value="update({ shippingCostCents: $event })"
        />
      </div>
    </div>

    <HfSegmented
      :items="zoneItems"
      :model-value="sample.zoneType"
      label="Tipo de envío"
      @update:model-value="update({ zoneType: $event as SupportZoneType })"
    />

    <p v-if="blocked" class="support-preview__note" role="status" data-testid="preview-blocked">
      <UIcon name="i-lucide-info" aria-hidden="true" />
      <span>Corrige los campos marcados para ver la prueba.</span>
    </p>

    <EmptyState
      v-else-if="error"
      kind="error"
      title="No pudimos calcular la prueba"
      :description="errorMessage ?? 'Tus cambios siguen en el borrador y puedes publicar sin probar. Reintentar es seguro.'"
      action-label="Reintentar"
      @action="emit('retry')"
    />

    <div v-else-if="!result" class="support-preview__skeleton" aria-busy="true">
      <USkeleton class="h-5 w-3/4" />
      <USkeleton class="h-5 w-1/2" />
      <p class="support-preview__note" role="status">
        <UIcon name="i-lucide-clock" aria-hidden="true" />
        <span>Calculando…</span>
      </p>
    </div>

    <template v-else>
      <table class="hf-plain-table support-preview__table" :aria-busy="loading || undefined">
        <thead>
          <tr>
            <th scope="col">Regla</th>
            <th scope="col" class="support-preview__num">Apoyo</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="row in rows"
            :key="row.type"
            data-testid="preview-row"
            :data-applies="String(row.applies)"
            :data-winner="String(row.winner)"
            class="support-preview__row"
          >
            <td>
              <span class="support-preview__rule">{{ row.label }}</span>
              <span v-if="row.winner" class="support-preview__win">
                <UIcon name="i-lucide-check" aria-hidden="true" />Gana
              </span>
              <span v-if="row.why" class="support-preview__why">{{ row.why }}</span>
            </td>
            <td class="support-preview__num hf-figure">{{ formatCentsMXN(row.amountCents) }}</td>
          </tr>
        </tbody>
      </table>

      <dl class="support-preview__sum">
        <div>
          <dt>Costo del envío</dt>
          <dd class="hf-figure">{{ formatCentsMXN(sample.shippingCostCents ?? 0) }}</dd>
        </div>
        <div data-testid="preview-support">
          <dt>Apoyo (el más alto)</dt>
          <dd v-if="result.supportCents > 0" class="hf-figure">−{{ formatCentsMXN(result.supportCents) }}</dd>
          <dd v-else class="support-preview__muted">Sin apoyo</dd>
        </div>
        <div class="support-preview__total" data-testid="preview-charge">
          <dt>Cobro al cliente</dt>
          <dd class="hf-figure">{{ formatCentsMXN(result.customerChargeCents) }}</dd>
        </div>
      </dl>

      <p v-if="cappedNote" class="support-preview__note" data-testid="preview-capped">
        <UIcon name="i-lucide-info" aria-hidden="true" /><span>{{ cappedNote }}</span>
      </p>
      <p v-if="upsell" class="support-preview__upsell" data-testid="preview-upsell">
        <UIcon name="i-lucide-gift" aria-hidden="true" /><span>{{ upsell }}</span>
      </p>
      <p
        v-if="botLine"
        class="support-preview__note"
        :data-tone="result.wouldEscalateBot.escalate ? 'warning' : undefined"
        data-testid="preview-bot"
      >
        <UIcon name="i-lucide-bot" aria-hidden="true" /><span>{{ botLine }}</span>
      </p>
      <p v-if="loading" class="support-preview__note" role="status">
        <UIcon name="i-lucide-clock" aria-hidden="true" /><span>Calculando con tus cambios…</span>
      </p>
    </template>
  </section>
</template>

<style scoped>
.support-preview { display: grid; gap: 14px; min-width: 0; border: 1px solid var(--hf-border); border-radius: var(--hf-radius-card); background: var(--hf-surface); padding: 18px; }
.support-preview__head { display: flex; align-items: center; gap: 8px; }
.support-preview__icon { width: 20px; height: 20px; color: var(--hf-muted); }
.support-preview__title { color: var(--hf-heading); font-size: 16px; font-weight: 600; }
.support-preview__lines { display: grid; gap: 8px; }
.support-preview__line { display: grid; grid-template-columns: minmax(0, 1fr) 72px 44px; align-items: start; gap: 8px; }
.support-preview__line--head { color: var(--hf-muted); font-size: 12px; }
.support-preview__remove { justify-content: center; min-width: 44px; min-height: 44px; }
.support-preview__add { justify-self: start; min-height: 44px; }
.support-preview__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.support-preview__field { display: grid; align-content: start; gap: 6px; min-width: 0; }
.support-preview__label { color: var(--hf-ink); font-size: 13px; font-weight: 500; }
.support-preview__readonly { display: flex; align-items: center; min-height: var(--hf-control-height); border-radius: var(--hf-radius-control); background: var(--hf-page); padding: 0 12px; color: var(--hf-heading); font-weight: 600; }
.support-preview__table { width: 100%; font-size: 13px; }
.support-preview__table th, .support-preview__table td { padding: 8px 10px; text-align: left; vertical-align: top; }
.support-preview__table .support-preview__num { text-align: right; white-space: nowrap; }
.support-preview__rule { color: var(--hf-ink); font-weight: 500; }
.support-preview__row[data-winner='true'] { background: var(--hf-active-soft); }
.support-preview__row[data-winner='true'] .support-preview__rule,
.support-preview__row[data-winner='true'] .support-preview__num { color: var(--hf-heading); font-weight: 600; }
.support-preview__row[data-applies='false'] .support-preview__rule,
.support-preview__row[data-applies='false'] .support-preview__num { color: var(--hf-muted); }
.support-preview__win { display: inline-flex; align-items: center; gap: 2px; margin-left: 6px; border-radius: 6px; background: var(--hf-surface); padding: 0 6px; color: var(--hf-active); font-size: 12px; font-weight: 600; }
.support-preview__why { display: block; margin-top: 2px; color: var(--hf-muted); font-size: 12px; }
.support-preview__sum { display: grid; gap: 6px; font-size: 13px; }
.support-preview__sum > div { display: flex; justify-content: space-between; gap: 12px; color: var(--hf-muted); }
.support-preview__sum dd { color: var(--hf-ink); }
.support-preview__total { margin-top: 4px; border-top: 1px solid var(--hf-border); padding-top: 8px; }
.support-preview__total dt, .support-preview__total dd { color: var(--hf-heading); font-size: 15px; font-weight: 600; }
.support-preview__muted { color: var(--hf-muted); }
.support-preview__note { display: flex; align-items: flex-start; gap: 6px; color: var(--hf-muted); font-size: 12px; }
.support-preview__note :deep(svg), .support-preview__upsell :deep(svg) { flex: none; width: 14px; height: 14px; margin-top: 1px; }
.support-preview__note[data-tone='warning'] { color: var(--hf-warning); font-weight: 600; }
.support-preview__upsell { display: inline-flex; align-items: flex-start; justify-self: start; gap: 6px; border-radius: 6px; background: var(--hf-gold-soft); padding: 6px 10px; color: var(--hf-gold-ink); font-size: 13px; font-weight: 600; }
.support-preview__skeleton { display: grid; gap: 8px; }
</style>
