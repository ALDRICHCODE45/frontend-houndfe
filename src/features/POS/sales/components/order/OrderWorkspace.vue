<script setup lang="ts">
/**
 * OrderWorkspace — «Pasar a pedido», direction B (design/pos-orders-shipping/
 * 02-espacio-de-pedido.html): the catalog area becomes the order workspace.
 * Left decides how and where (method, address, package, rate); the summary
 * on the right says how much. Every server call goes through the controller
 * (usePosOrder); this component only draws it.
 *
 * Props: order (controller), draft, canAdjustCharge (update:ShippingCharge),
 * canReadShipment (read:Shipment, colonia list), canEditCustomerAddress
 * (update:Customer, colonia correction).
 *
 * Slice 3 (handoff 36 §3, §5): who the carrier notifies (`order.contact`, owner
 * Q3; emits `open-shipping-origin` when the store email is missing), the branch
 * of a store pickup (`order.pickupLocation`) and a reopened order's server
 * selection shown without a quote (`order.restored`).
 *
 * Board 07 frame 1 / board 08 frame 3 (T4k-B): no outer card — a header on the
 * page («← Volver a la venta», «Pedido de …», «… · se guarda solo») and the body
 * in separate cards: «Entrega» (three method cards in one row with operational
 * data), address + package in ONE card, and «Tarifa» (Servicio | Entrega |
 * Precio, ✓ on the chosen rate). Every button has an icon and a label.
 */
import { lineUnitCount } from '../../utils/bulkLine.utils'
import { computed, nextTick, ref, watch } from 'vue'
import type { CalendarDate } from '@internationalized/date'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { calendarPartsToDateString, parseMexicoCityCalendarDate } from '@/core/shared/utils/mexicoCityCalendar'
import { etaText, longDate, pickupAddressText, todayIso } from '@/features/shipping/pos-order/utils/posOrderFormat'
import { providerName } from '@/features/shipping/shipping-providers/utils/providerStatus'
import type { PosOrderController } from '@/features/shipping/pos-order/composables/usePosOrder'
import type { DeliveryMethod, PackageDimensions } from '@/features/shipping/pos-order/interfaces/pos-order.types'
import type { Sale } from '../../interfaces/sale.types'
import OrderAddressBlock from './OrderAddressBlock.vue'
import OrderDeliveryMethods, { type OrderDeliveryMethodItem } from './OrderDeliveryMethods.vue'
import OrderPackageBlock from './OrderPackageBlock.vue'
import OrderQuoteProblem from './OrderQuoteProblem.vue'
import OrderRateTable from './OrderRateTable.vue'
import OrderUnavailableProviders from './OrderUnavailableProviders.vue'
import '../../styles/sales-pos-order.css'

const props = defineProps<{
  order: PosOrderController
  draft: Sale
  canAdjustCharge: boolean
  canReadShipment: boolean
  canEditCustomerAddress: boolean
}>()

const emit = defineEmits<{ 'open-shipping-origin': [] }>()

const customerName = computed(() => {
  const customer = props.draft.customer
  return customer ? [customer.firstName, customer.lastName ?? ''].join(' ').trim() : ''
})
/** Board 07: «Pedido de Bruno Hernández» (just «Pedido» without a customer). */
const title = computed(() => (customerName.value ? `Pedido de ${customerName.value}` : 'Pedido'))
const units = computed(() => props.draft.items.reduce((sum, item) => sum + lineUnitCount(item), 0))
/** «productos / unidades» everywhere (ODD pos-sale-ux-redesign S10, audit «artículos»). */
const countText = computed(() => {
  const n = props.draft.items.length
  return `${n} ${n === 1 ? 'producto' : 'productos'} · ${units.value} ${units.value === 1 ? 'unidad' : 'unidades'}`
})

const METHOD_TEXT: Record<DeliveryMethod, { label: string; icon: string }> = {
  CARRIER: { label: 'Paquetería', icon: 'i-lucide-package' },
  OWN_ROUTE: { label: 'Reparto propio', icon: 'i-lucide-route' },
  STORE_PICKUP: { label: 'Recoger en tienda', icon: 'i-lucide-store' },
}

/** The POS quotes with these providers (same pair as «Cotizando con …»); a quote names the ones that answered. */
const PROVIDER_ORDER = ['SKYDROPX', 'ENVIOS_PERROS']

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`
}

const carrierProviders = computed(() => {
  const answered = [...new Set((props.order.quote?.options ?? []).map((o) => o.provider))]
  const rank = (code: string) => {
    const index = PROVIDER_ORDER.indexOf(code)
    return index < 0 ? PROVIDER_ORDER.length : index
  }
  const codes = answered.length ? answered.sort((a, b) => rank(a) - rank(b)) : PROVIDER_ORDER
  return joinNames(codes.map((code) => providerName(code)))
})

/** «1–5 días» across the quoted options (one value when they all agree); null before a quote. */
const etaRange = computed(() => {
  const days = (props.order.quote?.options ?? []).map((o) => o.etaDays).filter((d): d is number => d != null)
  if (!days.length) return null
  const min = Math.min(...days)
  const max = Math.max(...days)
  return min === max ? etaText(min) : `${min}–${max} días`
})

/** The cheapest charge the customer could pay among the options the POS can buy. */
const cheapestCharge = computed(() => {
  const charges = (props.order.quote?.options ?? [])
    .filter((o) => !o.pickup?.requiredAtPurchase)
    .map((o) => o.customerChargeCents)
  return charges.length ? Math.min(...charges) : null
})

const routeZone = computed(() => props.order.fulfillment?.destination?.neighborhood ?? props.draft.shippingAddress?.neighborhood ?? null)

/** Operational data per method (board 07 frame 1; the shorter phone line from board 08 frame 3). */
const methodData = computed<Record<DeliveryMethod, { description: string; narrow?: string }>>(() => {
  const eta = etaRange.value
  const cheapest = cheapestCharge.value
  const route = props.order.ownRoute
  const routeCharge = route ? (route.customerChargeCents === 0 ? 'sin costo' : formatCentsMXN(route.customerChargeCents)) : null
  const branch = props.order.pickupLocation?.name?.trim() || 'En la tienda'
  return {
    CARRIER: {
      description: [carrierProviders.value, eta].filter(Boolean).join(' · '),
      narrow: eta && cheapest != null ? `${eta} · desde ${formatCentsMXN(cheapest)}` : undefined,
    },
    OWN_ROUTE: { description: [routeZone.value ? `Zona ${routeZone.value}` : 'Reparto de la tienda', routeCharge].filter(Boolean).join(' · ') },
    STORE_PICKUP: { description: `${branch} · sin costo` },
  }
})

const methodItems = computed<OrderDeliveryMethodItem[]>(() =>
  (['CARRIER', 'OWN_ROUTE', 'STORE_PICKUP'] as const).map((method) => {
    const allowed = props.order.isMethodAllowed(method)
    const data = methodData.value[method]
    return {
      value: method,
      label: METHOD_TEXT[method].label,
      icon: METHOD_TEXT[method].icon,
      description: allowed ? data.description : props.order.methodBlockedReason(method) ?? 'No disponible',
      narrowDescription: allowed ? data.narrow : undefined,
      disabled: !allowed || props.order.methodPending,
    }
  }),
)

function chooseMethod(value: DeliveryMethod) {
  void props.order.setMethod(value)
}

const isDelivery = computed(() => props.order.method === 'CARRIER' || props.order.method === 'OWN_ROUTE')
const hasFulfillment = computed(() => !!props.order.fulfillment && props.order.fulfillment.deliveryMethod === props.order.method)
const quote = computed(() => props.order.quote)
const options = computed(() => quote.value?.options ?? [])
const providerCount = computed(() => new Set(options.value.map((o) => o.provider)).size)
/** Providers that answered without rates or could not quote (each provider once). */
const unavailableCount = computed(() => new Set((quote.value?.unavailableProviders ?? []).map((u) => u.provider)).size)
const optionsSummary = computed(() => {
  const n = options.value.length
  const p = providerCount.value
  const u = unavailableCount.value
  if (n === 0) return u ? `${u} ${u === 1 ? 'proveedor' : 'proveedores'} sin tarifas` : 'Sin tarifas'
  const rates = `${n} ${n === 1 ? 'opción' : 'opciones'} de ${p} ${p === 1 ? 'proveedor' : 'proveedores'}`
  return u ? `${rates} · ${u} sin tarifas` : rates
})
const quotedTime = computed(() => {
  const at = props.order.quotedAt
  if (!at) return null
  return new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(at))
})
const firstQuoting = computed(() => props.order.quoteStatus === 'loading' && !quote.value)
const packageProblem = computed(() =>
  props.order.quoteError?.code === 'PACKAGING_DATA_MISSING' || props.order.quoteError?.code === 'NO_SHIPPING_BOX_FITS',
)

// ENVIOS-02: own route blocked by packaging data — a manager may capture the package (the quote
// route takes the same override for every method).
const ownRoutePackageNeeded = computed(
  () => props.order.method === 'OWN_ROUTE' && props.canAdjustCharge && (packageProblem.value || !!props.order.packageOverride),
)
const packageBlock = ref<{ startEdit: () => void } | null>(null)
async function openPackageForm() {
  await nextTick()
  packageBlock.value?.startEdit()
}

function onOverride(dimensions: PackageDimensions, reason: string) {
  props.order.setPackageOverride(dimensions, reason)
}

// Store pickup: informative «Recoger antes de» (handoff 35 §2 `pickupBy`).
const pickupBy = ref(props.order.pickupBy ?? '')
watch(
  () => props.order.pickupBy,
  (value) => {
    pickupBy.value = value ?? ''
  },
)
const minPickup = todayIso()

const contact = computed(() => (props.order.method === 'CARRIER' ? props.order.contact : null))
const restoredOption = computed(() => (props.order.restored ? props.order.selectedOption : null))
const pickupAddress = computed(() => pickupAddressText(props.order.pickupLocation?.address))
const pickupHours = computed(() => props.order.pickupLocation?.hours?.summary?.trim() || null)

function commitPickupBy() {
  if ((pickupBy.value || null) === (props.order.pickupBy ?? null)) return
  void props.order.setPickupBy(pickupBy.value || null)
}

/** `YYYY-MM-DD` ↔ the system date field (no JS Date, so no zone shift). */
function toCalendar(value: string): CalendarDate | undefined {
  return parseMexicoCityCalendarDate(value) ?? undefined
}

/** A complete day commits at once (as the native `change` did); a cleared or partial field commits on blur. */
function pickupByPicked(value: unknown) {
  pickupBy.value = calendarPartsToDateString(value) ?? ''
  if (pickupBy.value) commitPickupBy()
}
</script>

<template>
  <section class="sales-pos-order sales-pos-order-workspace" aria-labelledby="order-workspace-title" data-testid="order-workspace">
    <header class="sales-pos-order__header">
      <UButton
        data-testid="order-exit"
        class="sales-pos-order__exit"
        color="neutral"
        variant="outline"
        size="sm"
        icon="i-lucide-arrow-left"
        aria-label="Volver a la venta"
        :loading="order.exitPending"
        @click="order.exit()"
      >
        <span class="sales-pos-order__exit-long">Volver a la venta</span>
        <span class="sales-pos-order__exit-short" aria-hidden="true">Venta</span>
      </UButton>
      <div class="sales-pos-order__heading">
        <h2 id="order-workspace-title" class="sales-pos-order__title">{{ title }}</h2>
        <p class="sales-pos-order__subtitle" data-testid="order-workspace-subtitle">{{ countText }} · se guarda solo</p>
      </div>
    </header>

    <div class="sales-pos-order__body">
      <p
        v-if="order.exitError"
        class="sales-pos-order__notice"
        data-tone="danger"
        role="alert"
        data-testid="order-exit-error"
      >
        <UIcon name="i-lucide-triangle-alert" class="sales-pos-order__notice-icon" aria-hidden="true" />
        <span>{{ order.exitError }}</span>
      </p>

      <!-- Entrega: three cards in one row (stacked on a phone-wide column) -->
      <section class="sales-pos-order__card" aria-labelledby="order-method-title">
        <div class="sales-pos-order__section-head">
          <h3 id="order-method-title" class="sales-pos-order__section-title">Entrega</h3>
          <span v-if="order.methodPending" class="sales-pos-order__aside">Guardando…</span>
        </div>
        <OrderDeliveryMethods
          :items="methodItems"
          :model-value="order.method"
          labelledby="order-method-title"
          @update:model-value="chooseMethod"
        />
        <p
          v-if="order.methodError"
          class="sales-pos-order__notice"
          data-tone="danger"
          role="alert"
          data-testid="order-method-error"
        >
          <UIcon name="i-lucide-triangle-alert" class="sales-pos-order__notice-icon" aria-hidden="true" />
          <span>{{ order.methodError }}</span>
        </p>
        <p v-if="!order.method && !order.methodPending" class="sales-pos-order__muted">
          Elige cómo se entrega el pedido.
        </p>
      </section>

      <!-- Dirección y paquete in one card (paquetería / reparto propio) -->
      <section
        v-if="isDelivery && hasFulfillment"
        class="sales-pos-order__card sales-pos-order__card--tight"
        aria-label="Dirección y paquete"
        data-testid="order-address-package"
      >
        <OrderAddressBlock
          :order="order"
          :draft="draft"
          :can-read-shipment="canReadShipment"
          :can-edit-customer-address="canEditCustomerAddress"
        />
        <!-- Owner Q3: the label carries the customer email, else the store email. -->
        <div v-if="contact" class="sales-pos-order__contact" data-testid="order-contact">
          <p v-if="!contact.usesStoreEmail && contact.customerEmail" class="sales-pos-order__inline-notice">
            <UIcon name="i-lucide-mail" class="sales-pos-order__inline-notice-icon" aria-hidden="true" />
            <span>La paquetería avisará a {{ contact.customerEmail }}.</span>
          </p>
          <p
            v-else-if="contact.usesStoreEmail && contact.storeEmailConfigured"
            class="sales-pos-order__inline-notice"
            role="status"
          >
            <UIcon name="i-lucide-info" class="sales-pos-order__inline-notice-icon" aria-hidden="true" />
            <span>El cliente no tiene correo; la paquetería avisará al correo de la tienda.</span>
          </p>
          <div v-else-if="contact.usesStoreEmail" class="sales-pos-order__notice" data-tone="warning" role="alert">
            <UIcon name="i-lucide-triangle-alert" class="sales-pos-order__notice-icon" aria-hidden="true" />
            <span class="min-w-0 flex-1">
              El cliente no tiene correo y falta el correo de la tienda en Envíos → Origen: sin él no se podrá generar la guía.
            </span>
            <UButton
              data-testid="order-contact-origin"
              color="neutral"
              variant="outline"
              size="sm"
              icon="i-lucide-settings"
              label="Ir a Envíos → Origen"
              @click="emit('open-shipping-origin')"
            />
          </div>
        </div>
        <template v-if="order.method === 'CARRIER' || ownRoutePackageNeeded">
          <hr class="sales-pos-order__divider" />
          <OrderPackageBlock
            ref="packageBlock"
            :pkg="quote?.package ?? null"
            :override="order.packageOverride"
            :can-override="canAdjustCharge"
            :needs-override="packageProblem"
            @override="onOverride"
            @clear="order.clearPackageOverride()"
          />
        </template>
      </section>

      <div
        v-if="isDelivery && hasFulfillment && order.requoteLimitMessage"
        class="sales-pos-order__notice"
        data-tone="warning"
        role="alert"
        data-testid="order-requote-limit"
      >
        <UIcon name="i-lucide-triangle-alert" class="sales-pos-order__notice-icon" aria-hidden="true" />
        <span class="min-w-0 flex-1">{{ order.requoteLimitMessage }}</span>
        <UButton
          data-testid="order-requote-limit-retry"
          color="neutral"
          variant="outline"
          size="sm"
          icon="i-lucide-refresh-cw"
          label="Volver a cotizar"
          :disabled="order.quoteStatus === 'loading'"
          @click="order.requote()"
        />
      </div>

      <!-- Tarifa (paquetería): Servicio | Entrega | Precio -->
      <section
        v-if="order.method === 'CARRIER' && hasFulfillment"
        class="sales-pos-order__card sales-pos-order__card--flush"
        aria-labelledby="order-rates-heading"
      >
        <div class="sales-pos-order__card-head" data-testid="order-rates-title">
          <h3 id="order-rates-heading" class="sales-pos-order__section-title sales-pos-order__card-title">
            Tarifa
            <span v-if="quote && !order.isQuoteUpdating" class="sales-pos-order__card-meta">
              · {{ optionsSummary }}<template v-if="quotedTime"> · cotizado {{ quotedTime }}</template>
            </span>
          </h3>
          <span v-if="order.isQuoteUpdating" class="sales-pos-order__aside" aria-live="polite">Actualizando…</span>
          <UButton
            data-testid="order-requote"
            class="sales-pos-order__requote"
            color="neutral"
            variant="outline"
            size="sm"
            icon="i-lucide-refresh-cw"
            label="Volver a cotizar"
            :disabled="order.quoteStatus === 'loading'"
            @click="order.requote()"
          />
        </div>

        <!-- Handoff 48 §6 (ENVIOS-02): the quote priced the own route but skipped the carriers; say why. -->
        <p
          v-if="order.carrierBlockedMessage"
          class="sales-pos-order__muted sales-pos-order__card-pad"
          role="status"
          data-testid="order-carrier-blocked"
        >{{ order.carrierBlockedMessage }}</p>

        <div
          v-if="firstQuoting"
          class="sales-pos-order-skeleton"
          aria-busy="true"
          data-testid="order-quoting"
        >
          <p class="sales-pos-order__muted" aria-live="polite">
            Cotizando con Skydropx y Envíos Perros… «Cobrar pedido» espera la tarifa.
          </p>
          <USkeleton v-for="i in 3" :key="i" class="h-10 w-full" />
        </div>

        <div v-else-if="order.quoteStatus === 'error' && order.quoteError" class="sales-pos-order__card-pad">
          <OrderQuoteProblem
            :error="order.quoteError"
            :message="order.quoteErrorMessage ?? ''"
            :can-override-package="canAdjustCharge"
            @retry="order.requote()"
            @change-package="openPackageForm"
          />
        </div>

        <!-- Reopened order: the rate the server holds, without quoting again (a new
             quote would reset a manager adjustment). «Volver a cotizar» changes it. -->
        <div v-else-if="restoredOption" class="sales-pos-order-sum sales-pos-order__card-pad" data-testid="order-restored-rate">
          <div class="sales-pos-order-sum__row" data-kind="strong">
            <span>{{ restoredOption.carrier }} · {{ restoredOption.service }}</span>
            <span>{{ formatCentsMXN(restoredOption.customerChargeCents) }}</span>
          </div>
          <p class="sales-pos-order__muted">
            {{ providerName(restoredOption.provider) }} · {{ etaText(restoredOption.etaDays) }}. Tarifa elegida
            antes; para cambiarla, vuelve a cotizar.
          </p>
        </div>

        <template v-else-if="quote">
          <p
            v-if="options.length === 0 && quote.unavailableProviders.length === 0 && !order.carrierBlockedMessage"
            class="sales-pos-order__muted sales-pos-order__card-pad"
          >
            Ninguna paquetería ofreció tarifa para esta dirección.
          </p>
          <p v-if="options.length > 0 && !order.isQuoteUpdating" class="sr-only" aria-live="polite">{{ optionsSummary }}</p>
          <OrderRateTable
            :options="options"
            :selected-id="order.selectedOptionId"
            :updating="order.isQuoteUpdating"
            :disabled="order.isQuoteUpdating"
            :show-insurance="order.declaredValueCents != null"
            @select="order.selectOption($event)"
          >
            <OrderUnavailableProviders
              :providers="quote.unavailableProviders"
              :can-correct="canEditCustomerAddress"
              :busy="order.addressPending"
              @suggest="order.correctNeighborhood($event)"
            />
          </OrderRateTable>
          <p
            v-if="order.selectionError"
            class="sales-pos-order__error sales-pos-order__card-pad"
            role="alert"
            data-testid="order-selection-error"
          >
            {{ order.selectionError }}
          </p>
        </template>
      </section>

      <!-- Reparto propio -->
      <section
        v-if="order.method === 'OWN_ROUTE' && hasFulfillment"
        class="sales-pos-order__card"
        aria-labelledby="order-route-title"
      >
        <h3 id="order-route-title" class="sales-pos-order__section-title">Cargo del reparto</h3>
        <USkeleton v-if="firstQuoting" class="h-16 w-full" />
        <OrderQuoteProblem
          v-else-if="order.quoteStatus === 'error' && order.quoteError"
          :error="order.quoteError"
          :message="order.quoteErrorMessage ?? ''"
          :can-override-package="canAdjustCharge"
          @retry="order.requote()"
          @change-package="openPackageForm"
        />
        <div v-else-if="order.ownRoute" class="sales-pos-order-sum" data-testid="order-own-route">
          <div class="sales-pos-order-sum__row">
            <span>Cargo de la zona</span><span>{{ formatCentsMXN(order.ownRoute.costCents) }}</span>
          </div>
          <div v-if="order.ownRoute.creditCents > 0" class="sales-pos-order-sum__row" data-kind="credit">
            <span>Apoyo de envío</span><span>−{{ formatCentsMXN(order.ownRoute.creditCents) }}</span>
          </div>
          <div class="sales-pos-order-sum__row" data-kind="strong">
            <span>Cobro de envío al cliente</span><span>{{ formatCentsMXN(order.ownRoute.customerChargeCents) }}</span>
          </div>
          <p class="sales-pos-order__muted">Puede quedar saldo: se cobra al entregar, como hoy en Entregas.</p>
        </div>
        <p v-else-if="quote" class="sales-pos-order__notice" data-tone="warning" role="status">
          <UIcon name="i-lucide-triangle-alert" class="sales-pos-order__notice-icon" aria-hidden="true" />
          <span>Esta dirección no tiene reparto propio. Elige paquetería o recoger en tienda.</span>
        </p>
      </section>

      <!-- Recoger en tienda -->
      <section
        v-if="order.method === 'STORE_PICKUP' && hasFulfillment"
        class="sales-pos-order__card"
        aria-labelledby="order-pickup-title"
      >
        <h3 id="order-pickup-title" class="sales-pos-order__section-title">Recoger en tienda</h3>
        <div v-if="order.pickupLocation" class="sales-pos-order__line" data-testid="order-pickup-location">
          <UIcon name="i-lucide-store" class="sales-pos-order__line-icon" aria-hidden="true" />
          <div class="min-w-0 flex-1">
            <p v-if="order.pickupLocation.name" class="sales-pos-order__strong">{{ order.pickupLocation.name }}</p>
            <p v-if="pickupAddress">{{ pickupAddress }}</p>
            <p v-if="pickupHours" class="sales-pos-order__muted">{{ pickupHours }}</p>
          </div>
        </div>
        <p class="sales-pos-order__muted">No se pide dirección. El pedido se aparta para el cliente.</p>
        <label class="sales-pos-order__field max-w-xs" for="order-pickup-by">
          Recoger antes de (opcional)
          <UInputDate
            id="order-pickup-by"
            :model-value="toCalendar(pickupBy)"
            :min-value="toCalendar(minPickup)"
            class="w-full"
            :ui="{ base: 'min-h-11' }"
            data-testid="order-pickup-by"
            @update:model-value="pickupByPicked"
            @blur="commitPickupBy"
          />
        </label>
        <p class="sales-pos-order__muted">
          <template v-if="order.pickupBy">Fecha informativa: {{ longDate(order.pickupBy) }}. </template>
          Si pasa la fecha, el pedido aparece en «Recoger vencidos»; no se cancela solo.
        </p>
      </section>
    </div>
  </section>
</template>
