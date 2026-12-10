<script setup lang="ts">
/**
 * RequestDetailDecision — read view of the per-subtype decision data (RESTOCK, EXPIRATION,
 * DELIVERY_ZONE with its impact, TRANSFER_RECEIPT with the file preview, SHIPPING_CHARGE with the
 * cart, destination, cost and what the policy would give, CANCELLATION with the sale, destination and
 * refund preview — `cancellation/RequestDetailCancellation.vue`). Read side only: the
 * resolve forms are unit 4. Every field is optional on purpose: a snapshot the server left
 * incomplete, a shape a later unit adds, or a hostile URL must never crash or inject the page.
 */
import { computed, ref, useId } from 'vue'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import ReceiptSaleSummaryModal from './ReceiptSaleSummaryModal.vue'
import RequestDetailCancellation from './cancellation/RequestDetailCancellation.vue'
import type { ChatbotRequestDetail, ShippingChargeDecision } from '../interfaces/chatbot-request.types'
import {
  customerChargeText,
  formatMoney,
  previewStatusLabel,
  resolutionActionLabel,
  zoneImpactText,
} from '../utils/detail-format'
import { useReceiptFile } from '../composables/useReceiptFile'
import {
  extractedDestination,
  extractedOrigin,
  extractedReading,
  isDestinationMismatch,
  isMismatchFlagged,
  shippingDestinationParts,
  shippingItemLines,
  shippingReasonLabel,
  shippingZoneTypeLabel,
} from '../utils/decision-summary'
import { formatWhen, subtypeLabel } from '../utils/requestLabels'

const props = defineProps<{
  request: ChatbotRequestDetail
  timeZone?: string
  now?: Date
}>()

const headingId = useId()
const when = (iso: string | null | undefined) =>
  formatWhen(iso ?? null, { timeZone: props.timeZone, now: props.now })

const decision = computed(() => props.request.decision)
const isOpen = computed(
  () => props.request.status === 'NEW' || props.request.status === 'IN_PROGRESS',
)

const restock = computed(() => (decision.value?.subtype === 'RESTOCK' ? decision.value : null))
const expiration = computed(() =>
  decision.value?.subtype === 'EXPIRATION' ? decision.value : null,
)
const zone = computed(() => (decision.value?.subtype === 'DELIVERY_ZONE' ? decision.value : null))
const receipt = computed(() =>
  decision.value?.subtype === 'TRANSFER_RECEIPT' ? decision.value : null,
)
const shipping = computed(() =>
  decision.value?.subtype === 'SHIPPING_CHARGE' ? decision.value : null,
)
const cancellation = computed(() =>
  decision.value?.subtype === 'CANCELLATION' ? decision.value : null,
)
const known = computed(
  () =>
    !!(restock.value || expiration.value || zone.value || receipt.value || shipping.value || cancellation.value),
)

const title = computed(() => {
  const subtype = decision.value?.subtype
  return subtype && known.value ? `${subtypeLabel(subtype)}: datos de la solicitud` : 'Datos de la solicitud'
})

const shippingItems = computed(() => shippingItemLines(shipping.value?.items))
const shippingDestination = computed(() => {
  const parts = shippingDestinationParts(shipping.value?.destination)
  if (parts.savedAddress) return 'Dirección guardada del cliente'
  const place = parts.place.join(', ')
  return [parts.zip, place || null].filter(Boolean).join(' · ') || '—'
})
const shippingSupport = computed(() => {
  const s = shipping.value
  if (!s) return '—'
  const version = typeof s.supportPolicyVersion === 'number' ? ` · política v${s.supportPolicyVersion}` : ''
  return `${formatMoney(s.computedSupportCents)}${version}`
})
/** PENDING only: «Responder antes de mañana 10:30 · quedan 23 h» (the customer waits in WhatsApp). */
const shippingDeadline = computed(() => {
  const urgency = shipping.value?.urgency
  if (!isOpen.value || !urgency || typeof urgency !== 'object') return null
  const at = when(urgency.deadlineAt)
  const left = typeof urgency.hoursLeft === 'number' ? `quedan ${Math.max(0, Math.floor(urgency.hoursLeft))} h` : null
  return [at ? `Responder antes de ${at}` : null, left].filter(Boolean).join(' · ') || null
})

const place = computed(() => {
  const z = zone.value
  const parts = [z?.neighborhood, z?.municipality, z?.state].filter(
    (p): p is string => !!p && p.trim().length > 0,
  )
  return parts.length ? parts.join(', ') : '—'
})

const impact = computed(() =>
  isOpen.value && props.request.zoneImpact ? zoneImpactText(props.request.zoneImpact) : null,
)

const file = computed(() => receipt.value?.file ?? null)
const receiptFile = useReceiptFile(
  () => (file.value?.mimeType?.startsWith('image/') ? file.value.previewUrl : null),
  () => file.value?.originalUrl,
)
const previewUrl = receiptFile.previewUrl
const zoomOpen = ref(false)
const extracted = computed(() => extractedReading(receipt.value?.extracted))
const extractedTo = computed(() => extractedDestination(receipt.value?.extracted))
const extractedFrom = computed(() => extractedOrigin(receipt.value?.extracted))
const hasExtracted = computed(() => !!(extracted.value || extractedTo.value || extractedFrom.value))
const saleOpen = ref(false)
const auth = useAuthStore()
const canReadSale = computed(() => auth.userCan('read', 'Sale') && !!receipt.value?.saleId)
const showOriginal = computed(() => receiptFile.canRead.value && receiptFile.hasOriginal.value)
const previewMessage = computed(() => {
  const f = file.value
  if (!f) return 'El archivo ya se eliminó'
  if (
    !receiptFile.canRead.value &&
    (receiptFile.hasPreview.value || receiptFile.hasOriginal.value)
  ) {
    return 'No tienes permiso para ver el comprobante.'
  }
  if (receiptFile.previewLoading.value) return 'Cargando la vista previa…'
  if (receiptFile.previewError.value) return receiptFile.previewError.value
  return f.previewStatus === 'READY'
    ? 'Vista previa no disponible'
    : previewStatusLabel(f.previewStatus)
})
const fileMeta = computed(() => {
  const f = file.value
  if (!f) return null
  const kb =
    typeof f.sizeBytes === 'number' ? `${Math.max(1, Math.round(f.sizeBytes / 1024))} KB` : null
  return [f.mimeType, kb].filter(Boolean).join(' · ') || null
})

/**
 * The shipping `resolution` in either shape: handoff 42 §4 (`outcome`, `quote.customerChargeCents`,
 * `resolvedBy.name`) or the inbox shape the live backend sends on the request detail (`action`,
 * `customerChargeCents`, `resolvedBy.displayName`).
 */
const shippingResolution = computed(() => {
  const r = shipping.value?.resolution as
    | (NonNullable<ShippingChargeDecision['resolution']> & {
        action?: string
        customerChargeCents?: number
        resolvedBy?: { name?: string; displayName?: string } | null
      })
    | null
    | undefined
  if (!r || typeof r !== 'object') return null
  const approved = r.outcome === 'APPROVED' || r.action === 'APPROVE_SHIPPING_CHARGE'
  const rejected = r.outcome === 'REJECTED' || r.action === 'REJECT_SHIPPING_CHARGE'
  const charge = approved ? customerChargeText(r.quote?.customerChargeCents ?? r.customerChargeCents) : null
  const action = approved
    ? `${resolutionActionLabel('APPROVE_SHIPPING_CHARGE')}${charge ? `: ${charge}` : ''}`
    : rejected
      ? resolutionActionLabel('REJECT_SHIPPING_CHARGE')
      : 'Resuelta'
  const rawBy = r.resolvedBy?.name ?? r.resolvedBy?.displayName
  const by = typeof rawBy === 'string' && rawBy.trim() ? rawBy.trim() : null
  return [action, by ? `por ${by}` : null, when(r.resolvedAt)].filter(Boolean).join(' · ')
})

const resolution = computed(() => {
  if (shipping.value) return shippingResolution.value
  const r = decision.value?.resolution
  if (!r || !('action' in r)) return null
  const by = r.resolvedBy?.displayName
  return [
    resolutionActionLabel(r.action) ?? 'Resuelta',
    by ? `por ${by}` : null,
    when(r.resolvedAt),
  ]
    .filter(Boolean)
    .join(' · ')
})
</script>

<template>
  <section
    v-if="decision"
    class="rd-panel"
    :aria-labelledby="headingId"
    data-testid="request-decision"
  >
    <h2 :id="headingId">{{ title }}</h2>

    <dl v-if="restock" class="rd-kv">
      <dt>Producto</dt>
      <dd>
        <b>{{ restock.snapshot?.productName ?? '—' }}</b>
        <template v-if="restock.snapshot?.sku"> · {{ restock.snapshot.sku }}</template>
      </dd>
      <dt>Sucursal</dt>
      <dd>{{ restock.snapshot?.branchName ?? '—' }}</dd>
      <dt>Cantidad pedida</dt>
      <dd>
        <span class="rd-fig">{{ restock.snapshot?.requestedQuantity ?? '—' }}</span>
      </dd>
      <dt>Existencias al pedir</dt>
      <dd>
        <span class="rd-fig">{{ restock.snapshot?.observedStockAtRequest ?? '—' }}</span>
        <template v-if="when(restock.snapshot?.stockObservedAt)">
          · visto {{ when(restock.snapshot?.stockObservedAt) }}</template
        >
      </dd>
    </dl>

    <dl v-else-if="expiration" class="rd-kv">
      <dt>Producto</dt>
      <dd>
        <b>{{ expiration.snapshot?.productName ?? '—' }}</b>
      </dd>
      <dt>Variante</dt>
      <dd data-testid="decision-variant">{{ expiration.snapshot?.variantName ?? '—' }}</dd>
      <dt>Sucursal</dt>
      <dd>{{ expiration.snapshot?.branchName ?? '—' }}</dd>
    </dl>

    <template v-else-if="zone">
      <dl class="rd-kv">
        <dt>Código postal</dt>
        <dd>
          <b class="rd-fig">{{ zone.zipCode ?? '—' }}</b>
        </dd>
        <dt>Colonia</dt>
        <dd data-testid="decision-place">{{ place }}</dd>
        <dt>Clientes que preguntaron</dt>
        <dd>
          <span class="rd-fig">{{ zone.requesterCount ?? '—' }}</span> (incluye resueltas y
          canceladas)
        </dd>
      </dl>
      <div v-if="impact" class="rd-alert rd-alert--warn" role="note" data-testid="zone-impact">
        <UIcon name="i-lucide-users" aria-hidden="true" />
        <div>
          <strong>{{ impact }}</strong>
          La decisión aplica a todos los clientes que preguntaron por el código postal
          {{ zone.zipCode }}.
        </div>
      </div>
    </template>

    <template v-else-if="receipt">
      <dl class="rd-kv">
        <dt>Venta</dt>
        <dd>
          <b class="rd-fig">{{ receipt.saleFolio ?? '—' }}</b> · total
          {{ formatMoney(receipt.saleTotalCents) }}
          <button
            v-if="canReadSale"
            type="button"
            class="rd-link rd-sale-open"
            data-testid="receipt-sale-open"
            @click="saleOpen = true"
          >
            Ver venta
          </button>
        </dd>
        <dt>Pagado / debe</dt>
        <dd>
          {{ formatMoney(receipt.salePaidCents) }} / <b>{{ formatMoney(receipt.saleDebtCents) }}</b>
        </dd>
        <dt>Declarado por el cliente</dt>
        <dd>
          <template v-if="receipt.declaredAmountProvided">{{
            formatMoney(receipt.declaredAmountCents)
          }}</template>
          <template v-else>No indicó monto</template>
          <template v-if="receipt.declaredDate"> · {{ receipt.declaredDate }}</template>
          <template v-if="receipt.declaredReference">
            · ref. {{ receipt.declaredReference }}</template
          >
        </dd>
        <template v-if="hasExtracted">
          <dt>Detectado en la imagen</dt>
          <dd data-testid="receipt-extracted">
            <span
              v-if="extracted"
              class="rd-extracted-line"
              data-testid="receipt-extracted-reading"
              >{{ extracted }}</span
            >
            <span
              v-if="extractedTo"
              class="rd-extracted-line"
              data-testid="receipt-extracted-destination"
              >{{ extractedTo }}</span
            >
            <span
              v-if="extractedFrom"
              class="rd-extracted-line"
              data-testid="receipt-extracted-origin"
              >{{ extractedFrom }}</span
            >
            <span class="rd-sub rd-auto-note">
              <UIcon name="i-lucide-scan-text" aria-hidden="true" />
              Lectura automática del bot
            </span>
          </dd>
        </template>
      </dl>
      <p
        v-if="isMismatchFlagged(receipt.mismatch)"
        class="rd-tag rd-tag--warn"
        data-testid="receipt-mismatch"
      >
        <UIcon name="i-lucide-triangle-alert" aria-hidden="true" />
        El monto no coincide
      </p>
      <p
        v-if="isDestinationMismatch(receipt.destinationCheck)"
        class="rd-tag rd-tag--warn"
        data-testid="receipt-destination-mismatch"
      >
        <UIcon name="i-lucide-triangle-alert" aria-hidden="true" />
        El destinatario no coincide con la cuenta del negocio
      </p>
      <div class="rd-file" data-testid="receipt-preview">
        <button
          v-if="previewUrl"
          type="button"
          class="rd-file__zoom"
          data-testid="receipt-zoom"
          aria-label="Ampliar comprobante"
          @click="zoomOpen = true"
        >
          <img
            class="rd-file__img"
            :src="previewUrl"
            alt="Comprobante enviado por el cliente"
            loading="lazy"
          />
          <span class="rd-file__zoom-hint" aria-hidden="true">
            <UIcon name="i-lucide-zoom-in" />
          </span>
        </button>
        <p v-else class="rd-file__note">
          <UIcon name="i-lucide-image" aria-hidden="true" />
          {{ previewMessage }}
        </p>
        <p v-if="fileMeta" class="rd-sub">{{ fileMeta }}</p>
        <button
          v-if="showOriginal"
          type="button"
          class="rd-link"
          data-testid="receipt-original"
          :disabled="receiptFile.opening.value"
          :aria-busy="receiptFile.opening.value || undefined"
          @click="receiptFile.openOriginal"
        >
          Abrir original
        </button>
        <p
          v-if="receiptFile.originalError.value"
          class="rd-sub"
          role="alert"
          data-testid="receipt-original-error"
        >
          {{ receiptFile.originalError.value }}
        </p>
      </div>
      <UModal
        v-model:open="zoomOpen"
        title="Comprobante ampliado"
        description="Comprobante de transferencia enviado por el cliente"
        :ui="{ content: 'max-w-3xl' }"
      >
        <template #body>
          <img
            v-if="previewUrl"
            data-testid="receipt-zoom-image"
            class="mx-auto block max-h-[80vh] w-auto max-w-full rounded-md object-contain"
            :src="previewUrl"
            alt="Comprobante enviado por el cliente"
          />
        </template>
      </UModal>
      <ReceiptSaleSummaryModal
        v-if="canReadSale"
        v-model:open="saleOpen"
        :sale-id="receipt.saleId"
        :folio="receipt.saleFolio"
      />
    </template>

    <template v-else-if="shipping">
      <dl class="rd-kv">
        <dt>Motivo</dt>
        <dd data-testid="shipping-reason">{{ shippingReasonLabel(shipping.reasonCode) ?? '—' }}</dd>
        <dt>Total del pedido</dt>
        <dd>
          <span class="rd-fig" data-testid="shipping-order-total">{{ formatMoney(shipping.expectedTotalCents) }}</span>
        </dd>
        <dt>Productos</dt>
        <dd data-testid="shipping-items">
          <template v-if="shippingItems.length">
            <span v-for="(line, index) in shippingItems" :key="index" class="rd-extracted-line">{{ line }}</span>
          </template>
          <template v-else>—</template>
        </dd>
        <dt>Destino</dt>
        <dd data-testid="shipping-destination">{{ shippingDestination }}</dd>
        <dt>Tipo de entrega</dt>
        <dd data-testid="shipping-zone-type">{{ shippingZoneTypeLabel(shipping.zoneType) ?? '—' }}</dd>
        <dt>Costo del envío</dt>
        <dd>
          <span class="rd-fig" data-testid="shipping-cost">{{ formatMoney(shipping.costCents) }}</span>
        </dd>
        <dt>Apoyo de la política</dt>
        <dd data-testid="shipping-support">{{ shippingSupport }}</dd>
        <dt>Pagaría el cliente</dt>
        <dd>
          <b class="rd-fig" data-testid="shipping-charge">{{ shipping.computedChargeCents === 0 ? 'Envío gratis' : formatMoney(shipping.computedChargeCents) }}</b>
        </dd>
      </dl>
      <p class="rd-sub">Montos de cuando preguntó el bot: al aprobar se vuelve a cotizar el envío.</p>
      <div v-if="shippingDeadline" class="rd-alert rd-alert--warn" role="note">
        <UIcon name="i-lucide-clock" aria-hidden="true" />
        <div data-testid="shipping-deadline">
          <strong>{{ shippingDeadline }}</strong>
          El cliente espera la respuesta en WhatsApp.
        </div>
      </div>
    </template>

    <RequestDetailCancellation
      v-else-if="cancellation"
      :decision="cancellation"
      :customer-name="request.customer?.displayName ?? null"
      :open="isOpen"
    />

    <p v-else class="rd-sub">Esta solicitud trae datos que esta versión no sabe mostrar.</p>

    <p v-if="resolution" class="rd-resolution" data-testid="decision-resolution">
      <UIcon name="i-lucide-circle-check" aria-hidden="true" />
      {{ resolution }}
    </p>
  </section>
</template>
