<script setup lang="ts">
/**
 * «Generar guía» (design 05 frame 1–2; handoff 37 §2; risk 1: a label spends provider balance).
 *
 * - Format: Térmica 4×6 / Carta from the provider's `labelFormats` (GET /shipping/providers); the
 *   last choice is remembered per branch (Q9).
 * - Carta Porte (SAT): prefilled from the shipping-origin defaults; the package type only for
 *   Skydropx, where it and the product code are required. T9 (handoff 37 §10): picked from the
 *   catalogs (CartaPortePicker); free text with a notice when the catalog cannot answer.
 * - Insurance data (Envíos Perros, insured orders only): commodity from the provider catalog and the
 *   beneficiary. Whether the order is insured comes from its selection, never from this form.
 *
 * Money rules live in useLabelPurchase: one key per attempt; after an uncertain result the form is
 * locked and only «Reintentar» (same body, same key) is offered; after a definite provider error
 * (L18: 4xx / 502) the form stays editable and «Reintentar» is a new attempt (fresh key); 503
 * provider not connected / credentials refused offer no retry; a cost increase always asks first
 * (store absorbs); a 202 is shown as «Resultado incierto» with the L18 copy, never retried, and
 * «Conciliar» is offered only with the backend `reconcile` action (manager).
 *
 * T9 (handoff 37 §2.1.1): a 202 with `pendingReason: LABEL_PENDING` (Skydropx bought and charged
 * it, the label is generated afterwards) reads «Generando guía en Skydropx…» (info, spinner): same
 * blocking rules (never buy again), no «Conciliar» (it resolves on its own).
 *
 * T8 (EP audit): `CONTACT_PHONE_INVALID` / `LABEL_FIELD_INVALID` name who (cliente / origen) and what;
 * the error offers the place to fix it (the customer's «Datos y direcciones» with update:Customer, or
 * Envíos → Origen with update:ShippingSettings). They are definite like any 4xx: nothing was bought,
 * the next «Comprar guía» is a new attempt. `PROVIDER_ERROR` / `PROVIDER_VALIDATION` show the provider
 * text verbatim under the Spanish summary.
 */
import { computed, inject, ref, watch } from 'vue'
import { routerKey } from 'vue-router'
import { refDebounced } from '@vueuse/core'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { useSafeTenantId } from '@/features/auth/composables/useSafeTenantId'
import { useShippingProviders } from '@/features/shipping/shipping-providers/composables/useShippingProviders'
import { useInsuranceCommodities, COMMODITY_MIN_QUERY } from '@/features/shipping/shipping-providers/composables/useInsuranceCommodities'
import { useShippingOrigin } from '@/features/shipping/shipping-settings/composables/useShippingOrigin'
import { usePosOrderPermissions } from '@/features/shipping/pos-order/composables/usePosOrderPermissions'
import CartaPortePicker from '@/features/shipping/shipping-providers/components/CartaPortePicker.vue'
import { useLabelPurchase, type CostPair, type LabelPurchaseResult } from '../composables/useLabelPurchase'
import { useShipmentDocuments } from '../composables/useShipmentDocuments'
import type { InsuranceBeneficiary, InsuranceCommodity, LabelFormat, PurchaseLabelPayload, Shipment } from '../interfaces/shipments.types'
import { providerLabel, readOrderDetail } from '../utils/orderFormat'
import {
  LABEL_PENDING_MESSAGE,
  labelDataFix,
  labelPendingTitle,
  PURCHASE_UNKNOWN_MESSAGE,
  providerVerbatim,
  purchaseRetryOffer,
} from '../utils/shipmentErrors'
import {
  isLabelPending,
  labelFormatLabel,
  purchaseFormats,
  rememberLabelFormat,
  rememberedLabelFormat,
  shipmentCarrierText,
} from '../utils/shipmentFormat'

interface PurchaseSale {
  id: string
  /** The sale's customer, for «Corregir datos del cliente» after a recipient label data error. */
  customer?: { id?: string | null } | null
  order?: unknown
}

const props = defineProps<{
  open: boolean
  /** `null` while the sale loads (row menu of «Pedidos»). */
  sale: PurchaseSale | null
  /** The caller may re-select the rate (create:Shipment + update:Sale, no active label). */
  canReselect?: boolean
  portalClass?: string
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  'collect-balance': []
  reselect: []
  reconcile: []
  purchased: [shipment: Shipment]
}>()

const FORMAT_HINTS: Record<LabelFormat, string> = {
  thermal_4x6: 'Impresora de etiquetas',
  letter: 'Hoja tamaño carta',
}
const RESELECT_CODES: ReadonlySet<string> = new Set(['PICKUP_REQUIRED_AT_PURCHASE', 'SHIPPING_OPTION_UNAVAILABLE', 'SHIPPING_SELECTION_REQUIRED'])
const SAT_PRODUCT = /^\d{8}$/
const SAT_UNIT = /^[A-Z0-9]{1,3}$/
const PACKAGE_TYPE = /^[A-Z0-9]{1,10}$/

const tenantId = useSafeTenantId()
const saleId = computed(() => props.sale?.id ?? '')
const purchaser = useLabelPurchase(saleId)
const documents = useShipmentDocuments()
const permissions = usePosOrderPermissions()
/** Optional: isolated mounts have no router, and then no fix links are offered. */
const router = inject(routerKey, null)
const { query: providersQuery } = useShippingProviders({ canRead: () => props.open })
const { query: originQuery } = useShippingOrigin(() => tenantId.value, () => props.open)

const order = computed(() => readOrderDetail(props.sale))
const shipping = computed(() => order.value?.shipping ?? null)
const provider = computed(() => shipping.value?.provider ?? null)
const providerName = computed(() => providerLabel(provider.value) ?? 'la paquetería')
const isSkydropx = computed(() => provider.value === 'SKYDROPX')
const insured = computed(
  () => !!shipping.value && (shipping.value.insuranceChargedToCustomer !== null || (shipping.value.insuranceCostCents ?? 0) > 0),
)
const needsInsuranceData = computed(() => insured.value && provider.value === 'ENVIOS_PERROS')

const rateText = computed(() => {
  const s = shipping.value
  if (!s) return undefined
  const service = [s.carrier, s.service].filter(Boolean).join(' ')
  const cost = s.costCents !== null ? `cotizada en ${formatCentsMXN(s.costCents)}` : null
  return [service, providerLabel(s.provider), cost].filter(Boolean).join(' · ') || undefined
})

// ─── Form ─────────────────────────────────────────────────────────────────────

const formats = computed(() => purchaseFormats(provider.value, providersQuery.data.value?.providers))
const format = ref<LabelFormat>('thermal_4x6')
const productCode = ref('')
const unitCode = ref('')
const packageType = ref('')
const cartaPorteTouched = ref(false)
const commoditySearch = ref('')
const commodity = ref<InsuranceCommodity | null>(null)
/**
 * Audit ENVIOS-03: «Tienda (remitente)» needs the origin RFC (`422 INSURANCE_RFC_REQUIRED`). It is
 * preselected only when the origin has one; without it nothing is preselected and choosing it blocks
 * the purchase with a way to capture the RFC. An unreadable origin keeps the old default.
 */
const beneficiary = ref<InsuranceBeneficiary | null>('sender')
const beneficiaryTouched = ref(false)
const originRfcMissing = computed(() => {
  const response = originQuery.data.value
  if (!response) return false
  const rfc = response.configured ? response.origin?.rfc : null
  return !rfc?.trim()
})
function defaultBeneficiary() {
  if (!beneficiaryTouched.value) beneficiary.value = originRfcMissing.value ? null : 'sender'
}
function chooseBeneficiary(option: InsuranceBeneficiary) {
  beneficiaryTouched.value = true
  beneficiary.value = option
}
const senderRfcBlocked = computed(() => beneficiary.value === 'sender' && originRfcMissing.value)

/** T9 (handoff 37 §10): the Carta Porte catalogs need read:Shipment; without it, free text. */
const catalogsEnabled = computed(() => props.open && permissions.canReadShipment.value)

const debouncedSearch = refDebounced(commoditySearch, 300)
const { query: commoditiesQuery } = useInsuranceCommodities(debouncedSearch, () => props.open && needsInsuranceData.value && !commodity.value)
const commodityResults = computed(() =>
  (commoditiesQuery.data.value ?? []).slice(0, 8).map((row) => ({ id: row.id, description: row.description, category: row.category ?? null })),
)
/** Audit ENVIOS-11: an answered search with no rows says so (the catalog only matches its own words). */
const commodityEmptyFor = computed(() => {
  const term = debouncedSearch.value.trim()
  if (term.length < COMMODITY_MIN_QUERY || commoditiesQuery.isFetching?.value || commoditiesQuery.isError?.value) return null
  return commoditiesQuery.data.value && commoditiesQuery.data.value.length === 0 ? term : null
})

type Phase = 'form' | 'cost' | 'done' | 'unknown'
const phase = ref<Phase>('form')
const costInfo = ref<{ quoted: number; current: number; shipping: CostPair | null; insurance: CostPair | null } | null>(null)
const errorMessage = ref<string | null>(null)
const errorCode = ref<string | null>(null)
const errorDetails = ref<Record<string, unknown> | null>(null)
const balanceDue = ref<number | null>(null)
const result = ref<Shipment | null>(null)
const downloadError = ref<string | null>(null)

const locked = computed(() => purchaser.uncertain.value || purchaser.isPending.value)

function pickInitialFormat() {
  const remembered = rememberedLabelFormat(tenantId.value)
  format.value = remembered && formats.value.includes(remembered) ? remembered : (formats.value[0] ?? 'thermal_4x6')
}

function prefillCartaPorte() {
  if (cartaPorteTouched.value || locked.value) return
  const origin = originQuery.data.value?.origin
  productCode.value = origin?.defaultSatProductCode ?? ''
  unitCode.value = origin?.defaultSatUnitCode ?? ''
  packageType.value = origin?.defaultSkydropxPackageType ?? ''
}

function reset() {
  purchaser.reset()
  phase.value = 'form'
  costInfo.value = null
  errorMessage.value = null
  errorCode.value = null
  errorDetails.value = null
  balanceDue.value = null
  result.value = null
  downloadError.value = null
  cartaPorteTouched.value = false
  commoditySearch.value = ''
  commodity.value = null
  beneficiaryTouched.value = false
  defaultBeneficiary()
  pickInitialFormat()
  prefillCartaPorte()
}

watch(
  () => props.open,
  (open) => {
    if (open) reset()
  },
  { immediate: true },
)
watch(() => originQuery.data.value, prefillCartaPorte)
watch(originRfcMissing, defaultBeneficiary)
watch(formats, (list) => {
  if (!list.includes(format.value) && !locked.value) pickInitialFormat()
})

function touchCartaPorte() {
  cartaPorteTouched.value = true
}

const cartaPorteError = computed(() => {
  const product = productCode.value.trim()
  const unit = unitCode.value.trim().toUpperCase()
  const pkg = packageType.value.trim().toUpperCase()
  if (product && !SAT_PRODUCT.test(product)) return 'La clave de producto lleva 8 dígitos.'
  if (unit && !SAT_UNIT.test(unit)) return 'La clave de unidad lleva de 1 a 3 letras o números.'
  if (isSkydropx.value && pkg && !PACKAGE_TYPE.test(pkg)) return 'El tipo de empaque lleva de 1 a 10 letras o números.'
  // An empty field falls back to the origin default on the server, so it is only missing when the
  // origin (read) has no default either; an unreadable origin leaves the check to the backend.
  const origin = originQuery.data.value?.origin
  if (isSkydropx.value && origin !== undefined) {
    const missingProduct = !product && !origin?.defaultSatProductCode
    const missingPackage = !pkg && !origin?.defaultSkydropxPackageType
    if (missingProduct || missingPackage) return 'Skydropx pide la clave de producto y el tipo de empaque.'
  }
  return null
})

/** Audit ENVIOS-22: only claim a prefill when the origin actually has a default. */
const cartaPorteDefaultsNote = computed(() => {
  const origin = originQuery.data.value?.origin
  const hasDefaults = !!(origin?.defaultSatProductCode || origin?.defaultSatUnitCode || (isSkydropx.value && origin?.defaultSkydropxPackageType))
  return hasDefaults
    ? 'Prellenado con los valores por defecto del origen.'
    : 'El origen no tiene claves por defecto: escríbelas aquí o configúralas en Envíos → Origen para no repetirlas.'
})

const insuranceReady = computed(
  () => !needsInsuranceData.value || (commodity.value !== null && beneficiary.value !== null && !senderRfcBlocked.value),
)
/** After a definite error: «Reintentar» (new attempt), or stop (server setup, retry cannot help). */
const retryOffer = computed(() => (errorCode.value && !purchaser.uncertain.value ? purchaseRetryOffer(errorCode.value) : null))
const canSubmit = computed(
  () =>
    !!props.sale &&
    !!shipping.value &&
    phase.value === 'form' &&
    !locked.value &&
    retryOffer.value !== 'stop' &&
    !cartaPorteError.value &&
    insuranceReady.value,
)

function payload(): PurchaseLabelPayload {
  const body: PurchaseLabelPayload = { labelFormat: format.value }
  const cartaPorte: NonNullable<PurchaseLabelPayload['cartaPorte']> = {}
  const product = productCode.value.trim()
  const unit = unitCode.value.trim().toUpperCase()
  const pkg = packageType.value.trim().toUpperCase()
  if (product) cartaPorte.satProductCode = product
  if (unit) cartaPorte.satUnitCode = unit
  if (isSkydropx.value && pkg) cartaPorte.packageType = pkg
  if (Object.keys(cartaPorte).length > 0) body.cartaPorte = cartaPorte
  if (needsInsuranceData.value && commodity.value && beneficiary.value) {
    body.insurance = {
      commodityId: commodity.value.id,
      commodityDescription: commodity.value.description,
      beneficiary: beneficiary.value,
      condition: 'new',
    }
  }
  return body
}

function apply(outcome: LabelPurchaseResult) {
  switch (outcome.kind) {
    case 'pending':
      return
    case 'purchased':
      result.value = outcome.shipment
      phase.value = 'done'
      emit('purchased', outcome.shipment)
      return
    case 'unknown':
      result.value = outcome.shipment
      phase.value = 'unknown'
      return
    case 'cost_changed':
      costInfo.value = { quoted: outcome.quotedCostCents, current: outcome.currentCostCents, shipping: outcome.shipping, insurance: outcome.insurance }
      phase.value = 'cost'
      return
    case 'balance_due':
      phase.value = 'form'
      balanceDue.value = outcome.openDebtCents
      errorCode.value = 'ORDER_BALANCE_DUE'
      errorMessage.value = outcome.message
      return
    case 'error':
      phase.value = 'form'
      errorCode.value = outcome.code
      errorDetails.value = outcome.details
      errorMessage.value = outcome.message
  }
}

function clearError() {
  errorMessage.value = null
  errorCode.value = null
  errorDetails.value = null
  balanceDue.value = null
}

async function submit() {
  if (!canSubmit.value) return
  clearError()
  rememberLabelFormat(tenantId.value, format.value)
  apply(await purchaser.purchase(payload()))
}

async function retry() {
  if (purchaser.isPending.value) return
  clearError()
  apply(await purchaser.retry())
}

async function acceptCost() {
  if (purchaser.isPending.value) return
  clearError()
  apply(await purchaser.confirmCostChange())
}

function close() {
  emit('update:open', false)
}

function collectBalance() {
  emit('collect-balance')
  close()
}

function reselect() {
  emit('reselect')
  close()
}

/** After a 202: hand over to the reconcile dialog (only offered with the backend action). */
function reconcile() {
  emit('reconcile')
  close()
}

/** T9: bought and paid, Skydropx still generating the label (from the 202 or the refreshed sale). */
const labelPending = computed(() => phase.value === 'unknown' && (isLabelPending(result.value) || isLabelPending(order.value?.shipments?.[0])))
const canReconcile = computed(() => phase.value === 'unknown' && !labelPending.value && (order.value?.actions ?? []).includes('reconcile'))

async function download() {
  if (!result.value) return
  downloadError.value = null
  const outcome = await documents.downloadLabel(result.value.id)
  if (!outcome.ok && outcome.code !== 'PENDING') downloadError.value = outcome.message
}

function chooseCommodity(row: InsuranceCommodity) {
  commodity.value = row
}

function clearCommodity() {
  commodity.value = null
}

// ─── T8: where to fix a label data error; the provider text ────────────────────────

const providerDetail = computed(() => (errorCode.value ? providerVerbatim(errorCode.value, errorDetails.value) : null))
const dataFix = computed(() => (errorCode.value ? labelDataFix(errorCode.value, errorDetails.value) : null))
const customerId = computed(() => props.sale?.customer?.id || null)
const offersCustomerFix = computed(() => !!router && dataFix.value === 'customer' && !!customerId.value && permissions.canEditCustomerAddress.value)
const offersOriginFix = computed(() => !!router && dataFix.value === 'origin' && permissions.canEditShippingOrigin?.value === true)

function fixCustomer() {
  if (!router || !customerId.value) return
  close()
  void router.push({ name: 'pos-customer-detail', params: { id: customerId.value }, query: { tab: 'datos' } })
}

function fixOrigin() {
  if (!router) return
  close()
  void router.push({ name: 'sistema-shipping', query: { tab: 'origen' } })
}

const offersReselect = computed(() => !!props.canReselect && !!errorCode.value && RESELECT_CODES.has(errorCode.value))
const resultCarrier = computed(() => (result.value ? shipmentCarrierText(result.value) : null))
const costDifference = computed(() => (costInfo.value ? Math.max(0, costInfo.value.current - costInfo.value.quoted) : 0))
const searching = computed(() => commoditiesQuery.isFetching?.value ?? false)
const commodityError = computed(() => (commoditiesQuery.isError?.value ? 'No pudimos consultar el catálogo de Envíos Perros. Intenta de nuevo.' : null))

const modalUi = computed(() => (props.portalClass ? { content: props.portalClass } : undefined))
</script>

<template>
  <UModal
    :open="open"
    title="Generar guía"
    :description="rateText"
    :dismissible="!purchaser.isPending.value"
    :content="{ class: 'sm:max-w-lg' }"
    :ui="modalUi"
    @update:open="emit('update:open', $event)"
  >
    <template #body>
      <div class="space-y-4" data-testid="label-purchase-dialog">
        <p v-if="!sale" class="text-sm text-(--hf-muted)" data-testid="label-purchase-loading">Cargando pedido…</p>
        <p v-else-if="!shipping" class="text-sm text-(--hf-muted)">Este pedido no tiene tarifa de paquetería.</p>

        <!-- ── Bought ── -->
        <div v-else-if="phase === 'done' && result" class="label-dialog__panel" data-tone="success" data-testid="label-purchase-done">
          <UIcon name="i-lucide-circle-check" class="size-5 shrink-0" aria-hidden="true" />
          <div class="min-w-0 space-y-1">
            <p class="font-semibold text-(--hf-heading)">Guía generada</p>
            <p class="text-sm">
              <span class="font-semibold">{{ resultCarrier?.carrier }}</span>
              <span class="block text-(--hf-muted) hf-figure">{{ resultCarrier?.detail }}</span>
            </p>
            <p class="text-xs text-(--hf-muted)">{{ labelFormatLabel(result.labelFormat) }}</p>
          </div>
        </div>

        <!-- ── Label pending (202 LABEL_PENDING, T9) ── -->
        <div v-else-if="labelPending" class="label-dialog__panel" data-tone="info" data-testid="label-purchase-label-pending" role="status">
          <UIcon name="i-lucide-loader-circle" class="size-5 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          <div class="min-w-0 space-y-1">
            <p class="font-semibold text-(--hf-heading)">{{ labelPendingTitle(result?.provider ?? provider) }}</p>
            <p class="text-sm">{{ LABEL_PENDING_MESSAGE }}</p>
          </div>
        </div>

        <!-- ── Uncertain (202) ── -->
        <div v-else-if="phase === 'unknown'" class="label-dialog__panel" data-tone="danger" data-testid="label-purchase-unknown" role="alert">
          <UIcon name="i-lucide-circle-help" class="size-5 shrink-0" aria-hidden="true" />
          <div class="min-w-0 space-y-1">
            <p class="font-semibold">Resultado incierto: un gerente debe conciliar</p>
            <p class="text-sm">{{ PURCHASE_UNKNOWN_MESSAGE }}</p>
          </div>
        </div>

        <!-- ── Cost increase (Q4) ── -->
        <div v-else-if="phase === 'cost' && costInfo" class="label-dialog__panel" data-tone="warning" data-testid="label-cost-changed" role="alert">
          <UIcon name="i-lucide-trending-up" class="size-5 shrink-0" aria-hidden="true" />
          <div class="min-w-0 flex-1 space-y-2">
            <p class="font-semibold">La tarifa subió</p>
            <p class="text-sm">La tarifa subió de {{ formatCentsMXN(costInfo.quoted) }} a {{ formatCentsMXN(costInfo.current) }}. La diferencia la absorbe la tienda.</p>
            <dl class="label-dialog__sum">
              <!-- Handoff 39 §7: shipping and insurance are compared separately. -->
              <div v-if="costInfo.shipping" data-testid="label-cost-shipping">
                <dt>Envío</dt>
                <dd class="hf-figure">{{ formatCentsMXN(costInfo.shipping.quotedCents) }} → {{ formatCentsMXN(costInfo.shipping.currentCents) }}</dd>
              </div>
              <div v-if="costInfo.insurance" data-testid="label-cost-insurance">
                <dt>Seguro</dt>
                <dd class="hf-figure">{{ formatCentsMXN(costInfo.insurance.quotedCents) }} → {{ formatCentsMXN(costInfo.insurance.currentCents) }}</dd>
              </div>
              <div v-if="shipping.chargeCents !== null">
                <dt>Cobrado al cliente</dt>
                <dd class="hf-figure">{{ formatCentsMXN(shipping.chargeCents) }} (sin cambio)</dd>
              </div>
              <div>
                <dt>Diferencia para la tienda</dt>
                <dd class="hf-figure">{{ formatCentsMXN(costDifference) }}</dd>
              </div>
            </dl>
          </div>
        </div>

        <!-- ── Form ── -->
        <form v-else id="label-purchase-form" class="space-y-4" @submit.prevent="submit">
          <fieldset class="space-y-2">
            <legend class="text-sm font-semibold text-(--hf-heading)">Formato de la guía</legend>
            <div class="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Formato de la guía">
              <button
                v-for="option in formats"
                :key="option"
                type="button"
                role="radio"
                class="label-dialog__choice"
                :aria-checked="format === option"
                :data-selected="format === option ? 'true' : undefined"
                :disabled="locked"
                :data-testid="`label-format-${option}`"
                @click="format = option"
              >
                <span class="font-semibold">{{ labelFormatLabel(option) }}</span>
                <span class="text-xs text-(--hf-muted)">{{ FORMAT_HINTS[option] }}</span>
              </button>
            </div>
            <p class="text-xs text-(--hf-muted)">Se recuerda el último formato usado en esta sucursal.</p>
          </fieldset>

          <fieldset class="space-y-2">
            <legend class="text-sm font-semibold text-(--hf-heading)">Carta Porte (SAT)</legend>
            <div class="grid gap-3 sm:grid-cols-2">
              <UFormField label="Clave de producto" name="carta-porte-product" class="sm:col-span-2">
                <CartaPortePicker
                  id="carta-porte-product"
                  v-model="productCode"
                  kind="product"
                  label="Clave de producto"
                  test-id="carta-porte-product"
                  :enabled="catalogsEnabled"
                  inputmode="numeric"
                  :maxlength="8"
                  :disabled="locked"
                  @update:model-value="touchCartaPorte"
                />
              </UFormField>
              <UFormField label="Clave de unidad" name="carta-porte-unit">
                <CartaPortePicker
                  id="carta-porte-unit"
                  v-model="unitCode"
                  kind="unit"
                  label="Clave de unidad"
                  test-id="carta-porte-unit"
                  :enabled="catalogsEnabled"
                  :maxlength="3"
                  :disabled="locked"
                  @update:model-value="touchCartaPorte"
                />
              </UFormField>
              <UFormField v-if="isSkydropx" label="Tipo de empaque (Skydropx)" name="carta-porte-package">
                <CartaPortePicker
                  id="carta-porte-package"
                  v-model="packageType"
                  kind="packaging"
                  label="Tipo de empaque"
                  test-id="carta-porte-package"
                  :enabled="catalogsEnabled"
                  :maxlength="10"
                  :disabled="locked"
                  @update:model-value="touchCartaPorte"
                />
              </UFormField>
            </div>
            <p class="text-xs text-(--hf-muted)" data-testid="carta-porte-defaults-note">{{ cartaPorteDefaultsNote }}</p>
            <p v-if="cartaPorteError" class="text-xs font-semibold text-(--hf-danger)" data-testid="carta-porte-error">{{ cartaPorteError }}</p>
          </fieldset>

          <fieldset v-if="needsInsuranceData" class="space-y-2" data-testid="insurance-section">
            <legend class="text-sm font-semibold text-(--hf-heading)">Seguro (Envíos Perros)</legend>
            <div v-if="commodity" class="label-dialog__selected" data-testid="insurance-commodity-selected">
              <span class="min-w-0 flex-1">
                <span class="block text-xs text-(--hf-muted)">Tipo de mercancía</span>
                <span class="font-semibold text-(--hf-heading)">{{ commodity.description }}</span>
              </span>
              <UButton color="neutral" variant="ghost" size="sm" :disabled="locked" data-testid="insurance-commodity-change" @click="clearCommodity">
                Cambiar
              </UButton>
            </div>
            <template v-else>
              <UFormField label="Tipo de mercancía" name="insurance-commodity" :help="`Escribe al menos ${COMMODITY_MIN_QUERY} letras (por ejemplo «animales» o «alimento»).`">
                <UInput
                  v-model="commoditySearch"
                  class="w-full"
                  icon="i-lucide-search"
                  :loading="searching"
                  :disabled="locked"
                  autocomplete="off"
                  data-testid="insurance-commodity-search"
                />
              </UFormField>
              <ul v-if="commodityResults.length" class="label-dialog__results" role="listbox" aria-label="Tipos de mercancía">
                <li v-for="row in commodityResults" :key="row.id">
                  <button
                    type="button"
                    role="option"
                    :aria-selected="false"
                    class="label-dialog__result"
                    :data-testid="`insurance-commodity-${row.id}`"
                    @click="chooseCommodity(row)"
                  >
                    <span>{{ row.description }}</span>
                    <span v-if="row.category" class="text-xs text-(--hf-muted)">{{ row.category }}</span>
                  </button>
                </li>
              </ul>
              <p v-if="commodityEmptyFor" class="text-xs text-(--hf-muted)" data-testid="insurance-commodity-empty" role="status">
                Sin resultados para «{{ commodityEmptyFor }}». El catálogo de Envíos Perros usa sus propios nombres: prueba con «animales» o «alimento».
              </p>
              <p v-if="commodityError" class="text-xs font-semibold text-(--hf-danger)">{{ commodityError }}</p>
            </template>

            <div class="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Beneficiario del seguro">
              <button
                v-for="option in (['sender', 'recipient'] as const)"
                :key="option"
                type="button"
                role="radio"
                class="label-dialog__choice"
                :aria-checked="beneficiary === option"
                :data-selected="beneficiary === option ? 'true' : undefined"
                :disabled="locked"
                :data-testid="`insurance-beneficiary-${option}`"
                @click="chooseBeneficiary(option)"
              >
                <span class="font-semibold">{{ option === 'sender' ? 'Tienda (remitente)' : 'Cliente (destinatario)' }}</span>
                <span class="text-xs text-(--hf-muted)">{{ option === 'sender' ? (originRfcMissing ? 'La tienda no tiene RFC' : 'Usa el RFC del origen') : 'Usa el RFC del cliente' }}</span>
              </button>
            </div>
            <p v-if="beneficiary === null" class="text-xs text-(--hf-muted)" data-testid="insurance-beneficiary-hint">
              Elige a nombre de quién va la póliza; necesita su RFC.
            </p>
            <div v-if="senderRfcBlocked" class="flex flex-wrap items-center gap-2" role="alert">
              <p class="text-xs font-semibold text-(--hf-danger)" data-testid="insurance-rfc-missing">
                El seguro a nombre de la tienda necesita el RFC de la tienda. Captúralo en Envíos → Origen o elige «Cliente» si el cliente tiene RFC.
              </p>
              <UButton
                v-if="router && permissions.canEditShippingOrigin?.value === true"
                color="neutral"
                variant="outline"
                size="sm"
                data-testid="insurance-rfc-fix-origin"
                @click="fixOrigin"
              >
                Capturar RFC de la tienda
              </UButton>
            </div>
          </fieldset>

          <p class="text-xs text-(--hf-muted)">
            Se cobra del saldo de {{ providerName }}. Si la tarifa cambió, te avisamos antes de comprar.
          </p>
        </form>

        <div v-if="errorMessage" class="label-dialog__panel" :data-tone="purchaser.uncertain.value ? 'warning' : 'danger'" data-testid="label-purchase-error" role="alert">
          <UIcon name="i-lucide-triangle-alert" class="size-5 shrink-0" aria-hidden="true" />
          <div class="min-w-0 flex-1 space-y-2">
            <p class="text-sm">{{ errorMessage }}</p>
            <p v-if="providerDetail" class="text-xs text-(--hf-muted)" data-testid="label-purchase-provider-text">
              {{ providerName }}: «{{ providerDetail }}»
            </p>
            <div v-if="balanceDue !== null || offersReselect || offersCustomerFix || offersOriginFix" class="flex flex-wrap gap-2">
              <UButton
                v-if="offersCustomerFix"
                size="sm"
                color="neutral"
                variant="outline"
                icon="i-lucide-user-pen"
                class="min-h-11 sm:min-h-0"
                data-testid="label-fix-customer"
                @click="fixCustomer"
              >
                Corregir datos del cliente
              </UButton>
              <UButton
                v-if="offersOriginFix"
                size="sm"
                color="neutral"
                variant="outline"
                icon="i-lucide-map-pin-house"
                class="min-h-11 sm:min-h-0"
                data-testid="label-fix-origin"
                @click="fixOrigin"
              >
                Ir a Envíos → Origen
              </UButton>
              <UButton
                v-if="errorCode === 'ORDER_BALANCE_DUE'"
                size="sm"
                icon="i-lucide-hand-coins"
                class="min-h-11 sm:min-h-0"
                data-testid="label-collect-balance"
                @click="collectBalance"
              >
                Cobrar saldo
              </UButton>
              <UButton
                v-if="offersReselect"
                size="sm"
                color="neutral"
                variant="outline"
                icon="i-lucide-repeat"
                class="min-h-11 sm:min-h-0"
                data-testid="label-reselect"
                @click="reselect"
              >
                Cambiar tarifa
              </UButton>
            </div>
          </div>
        </div>
        <p v-if="downloadError" class="text-sm font-semibold text-(--hf-danger)" role="alert">{{ downloadError }}</p>
      </div>
    </template>

    <template #footer>
      <div class="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <template v-if="phase === 'done'">
          <UButton color="neutral" variant="ghost" class="min-h-11 justify-center sm:min-h-0" data-testid="label-done-close" @click="close">Listo</UButton>
          <UButton
            icon="i-lucide-download"
            class="hf-primary-control min-h-11 justify-center sm:min-h-0"
            :loading="documents.downloading.value === 'label'"
            data-testid="label-download"
            @click="download"
          >
            Descargar guía
          </UButton>
        </template>
        <template v-else-if="phase === 'unknown'">
          <UButton color="neutral" variant="outline" class="min-h-11 justify-center sm:min-h-0" data-testid="label-unknown-close" @click="close">Cerrar</UButton>
          <UButton
            v-if="canReconcile"
            icon="i-lucide-scale"
            class="hf-primary-control min-h-11 justify-center sm:min-h-0"
            data-testid="label-purchase-reconcile"
            @click="reconcile"
          >
            Conciliar con {{ providerName }}
          </UButton>
        </template>
        <template v-else-if="phase === 'cost' && costInfo">
          <UButton
            color="neutral"
            variant="ghost"
            class="min-h-11 justify-center sm:min-h-0"
            :disabled="purchaser.isPending.value"
            data-testid="label-cost-decline"
            @click="close"
          >
            No comprar
          </UButton>
          <UButton
            class="hf-primary-control min-h-11 justify-center sm:min-h-0"
            :disabled="purchaser.isPending.value"
            :loading="purchaser.isPending.value"
            data-testid="label-cost-accept"
            @click="acceptCost"
          >
            Comprar en {{ formatCentsMXN(costInfo.current) }}
          </UButton>
        </template>
        <template v-else>
          <UButton
            color="neutral"
            variant="ghost"
            class="min-h-11 justify-center sm:min-h-0"
            :disabled="purchaser.isPending.value"
            data-testid="label-purchase-cancel"
            @click="close"
          >
            Cancelar
          </UButton>
          <UButton
            v-if="purchaser.uncertain.value"
            icon="i-lucide-rotate-cw"
            class="hf-primary-control min-h-11 justify-center sm:min-h-0"
            :disabled="purchaser.isPending.value"
            :loading="purchaser.isPending.value"
            data-testid="label-purchase-retry"
            @click="retry"
          >
            Reintentar
          </UButton>
          <UButton
            v-else-if="retryOffer !== 'stop'"
            type="submit"
            form="label-purchase-form"
            :icon="retryOffer === 'retry' ? 'i-lucide-rotate-cw' : undefined"
            class="hf-primary-control min-h-11 justify-center sm:min-h-0"
            :disabled="!canSubmit"
            :loading="purchaser.isPending.value"
            data-testid="label-purchase-confirm"
          >
            {{ retryOffer === 'retry' ? 'Reintentar' : 'Comprar guía' }}
          </UButton>
        </template>
      </div>
    </template>
  </UModal>
</template>

<style scoped>
.label-dialog__choice { display: grid; gap: 2px; min-height: 44px; padding: 10px 12px; border: 1px solid var(--hf-border); border-radius: var(--hf-radius-control); background: var(--hf-field); color: var(--hf-ink); font-size: 14px; text-align: left; cursor: pointer; }
.label-dialog__choice:hover:not(:disabled):not([data-selected='true']) { border-color: var(--hf-field-border); }
.label-dialog__choice[data-selected='true'] { border-color: var(--hf-active); background: var(--hf-active-soft); color: var(--hf-active); }
.label-dialog__choice:disabled { cursor: not-allowed; opacity: 0.7; }
.label-dialog__choice:focus-visible, .label-dialog__result:focus-visible { outline: 2px solid var(--hf-focus); outline-offset: 2px; }
.label-dialog__panel { display: flex; gap: 10px; align-items: flex-start; padding: 12px 16px; border: 1px solid var(--hf-border); border-radius: var(--hf-radius-card); background: var(--hf-surface-muted); color: var(--hf-ink); font-size: 14px; }
.label-dialog__panel[data-tone='info'] > :first-child { color: var(--hf-active); }
.label-dialog__panel[data-tone='success'] { border-color: color-mix(in srgb, var(--hf-success) 30%, var(--hf-surface)); background: color-mix(in srgb, var(--hf-success) 12%, var(--hf-surface)); }
.label-dialog__panel[data-tone='success'] > :first-child { color: var(--hf-success); }
.label-dialog__panel[data-tone='warning'] { border-color: color-mix(in srgb, var(--hf-warning) 30%, var(--hf-warning-soft)); background: var(--hf-warning-soft); }
.label-dialog__panel[data-tone='warning'] > :first-child { color: var(--hf-warning); }
.label-dialog__panel[data-tone='danger'] { border-color: var(--hf-danger-border); background: var(--hf-danger-soft); }
.label-dialog__panel[data-tone='danger'] > :first-child, .label-dialog__panel[data-tone='danger'] .font-semibold { color: var(--hf-danger); }
.label-dialog__sum { display: grid; gap: 4px; font-size: 13px; }
.label-dialog__sum > div { display: flex; justify-content: space-between; gap: 12px; }
.label-dialog__sum dt { color: var(--hf-muted); }
.label-dialog__selected { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border: 1px solid var(--hf-border); border-radius: var(--hf-radius-control); background: var(--hf-surface-muted); }
.label-dialog__results { display: grid; gap: 2px; max-height: 14rem; overflow: auto; padding: 4px; border: 1px solid var(--hf-border); border-radius: var(--hf-radius-card); background: var(--hf-surface); }
.label-dialog__result { display: flex; width: 100%; align-items: baseline; justify-content: space-between; gap: 8px; min-height: 40px; padding: 6px 10px; border: 0; border-radius: var(--hf-radius-control); background: transparent; color: var(--hf-ink); font-size: 14px; text-align: left; cursor: pointer; }
.label-dialog__result:hover { background: var(--hf-active-soft); }
</style>
