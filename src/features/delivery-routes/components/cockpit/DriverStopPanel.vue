/** DriverStopPanel — S3 (REQ-DCK-002/003; REQ-DRC-106). Stop-mode drawer body: props { stop; mapReady; canCollect?; canSkip? } · emits collect / skip only from those gated buttons (handoff 48: D24 «Cobrar», D25 «No entregada»; the overlay computes the gates) · no internal header/title/close/delivery action. Never owns server state or overlays. Shows the balance to collect and the customer phone (tel: only when unmasked — read:CustomerPhone). */
<script setup lang="ts">
import { computed } from 'vue'
import AddressMapPicker, { pinToGeoPoint } from '@/core/shared/components/AddressMapPicker.vue'
import SaleAddressSourceNotice from '@/core/shared/components/SaleAddressSourceNotice.vue'
import { formatAddress } from '@/core/shared/utils/formatAddress'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import {
  canOpenExternalMap, canCopyAddress, canOpenEmail,
  openExternalMap, copyAddressToClipboard, openEmail,
  type QuickActionResult,
} from '../../utils/cockpit/driverCockpitQuickActions'
import type { DeliveryRouteStop } from '../../interfaces/delivery-route.types'
import { DELIVERY_ROUTE_COPY } from '../../copy'
import { formatRouteMoment } from '../../utils/delivery-route-list.utils'

declare const useToast: () => { add: (o: { title: string; color?: string }) => void }

const props = withDefaults(defineProps<{
  stop: DeliveryRouteStop
  mapReady: boolean
  canCollect?: boolean
  canSkip?: boolean
}>(), { canCollect: false, canSkip: false })
const emit = defineEmits<{ collect: [event: MouseEvent]; skip: [event: MouseEvent] }>()

// Handoff 48 §3.1 (D24): the balance to collect (null when the sale is not readable).
const panelCopy = DELIVERY_ROUTE_COPY.cockpit.stopPanel
const balance = computed(() => props.stop.balance ?? null)
const balanceLabel = computed(() => {
  if (!balance.value) return ''
  return balance.value.debtCents > 0
    ? panelCopy.balanceDue.replace('{amount}', formatCentsMXN(balance.value.debtCents))
    : panelCopy.balancePaid
})
// The customer phone: full E.164 with read:CustomerPhone (callable), masked «55 **** 5678» without.
const customerPhone = computed(() => props.stop.customer?.phone?.trim() ?? '')
const customerPhoneCallable = computed(
  () => !customerPhone.value.includes('*') && customerPhone.value.replace(/\D/g, '').length >= 7,
)
const customerPhoneHref = computed(() => `tel:${customerPhone.value.replace(/[^\d+]/g, '')}`)
const skippedReason = computed(() => (props.stop.status === 'SKIPPED' ? props.stop.skippedReason?.trim() ?? '' : ''))
// Handoff 58: «No entregada 10:20» — skippedAt, or completedAt for skips recorded before the field.
const skippedTitle = computed(() => {
  const time = formatRouteMoment(props.stop.skippedAt ?? props.stop.completedAt, new Date())
  return time ? `${panelCopy.skippedTitle} ${time}` : panelCopy.skippedTitle
})

const coords = computed(() => ({
  latitude: props.stop.shippingAddress?.latitude ?? null,
  longitude: props.stop.shippingAddress?.longitude ?? null,
}))
const formattedAddress = computed(() => props.stop.shippingAddress ? formatAddress(props.stop.shippingAddress) : '')
const hasAddress = computed(() => formattedAddress.value.trim().length > 0)
const mapPin = computed(() => props.mapReady ? pinToGeoPoint(coords.value) : null)
const showMap = computed(() => mapPin.value !== null)
// Only once the map would be shown: before mapReady the panel is still opening.
const showNoLocation = computed(
  () => props.mapReady && hasAddress.value && pinToGeoPoint(coords.value) === null,
)

const customerEmail = computed(() => props.stop.customer?.email?.trim() ?? '')
const folioLabel = computed<string | null>(() => { const f = props.stop.saleFolio?.trim() ?? '' ; return f.length > 0 ? f : null })

const canMap = computed(() => canOpenExternalMap({ address: formattedAddress.value, ...coords.value }))
const canCopy = computed(() => canCopyAddress(formattedAddress.value))
const canMail = computed(() => canOpenEmail(customerEmail.value))
// Audit ENVIOS-05 / D24: the phone of the person who receives (address snapshot), as a tel: link.
const phoneDigits = computed(() => (props.stop.shippingAddress?.carrierPhone ?? '').replace(/[^\d+]/g, ''))
const canCall = computed(() => phoneDigits.value.replace(/\D/g, '').length >= 7)
const anyQuickActionVisible = computed(() => canMap.value || canCopy.value || canMail.value || canCall.value)

const QUICK_BTN_CLASS = 'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md border border-default bg-default px-4 py-2 text-sm font-medium text-default hover:bg-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'

type QuickActionId = 'map' | 'copy' | 'email'
interface VisibleQuickAction { id: QuickActionId; testId: string; label: string; icon: string; run: () => void | Promise<void> }

const visibleQuickActions = computed<VisibleQuickAction[]>(() => {
  const qa = DELIVERY_ROUTE_COPY.cockpit.quickActions
  const actions: VisibleQuickAction[] = []
  if (canMap.value) actions.push({ id: 'map', testId: 'stop-panel-quick-map', label: qa.map, icon: 'i-lucide-map', run: () => runMap() })
  if (canCopy.value) actions.push({ id: 'copy', testId: 'stop-panel-quick-copy', label: qa.copyAddress, icon: 'i-lucide-copy', run: () => runCopy() })
  if (canMail.value) actions.push({ id: 'email', testId: 'stop-panel-quick-email', label: qa.email, icon: 'i-lucide-mail', run: () => runEmail() })
  return actions
})

function settled(id: QuickActionId, result: QuickActionResult): void {
  const qa = DELIVERY_ROUTE_COPY.cockpit.quickActions
  const successKey = (`success${id[0]!.toUpperCase()}${id.slice(1)}`) as 'successMap' | 'successCopy' | 'successEmail'
  useToast().add({ title: result.ok ? qa[successKey] : result.message, color: result.ok ? 'success' : 'error' })
}
function runMap() { settled('map', openExternalMap({ address: formattedAddress.value, ...coords.value })) }
async function runCopy() { settled('copy', await copyAddressToClipboard(formattedAddress.value)) }
function runEmail() { settled('email', openEmail(customerEmail.value)) }
</script>

<template>
  <article data-testid="stop-panel-root" class="flex flex-col gap-4 px-4 py-4 min-w-0">
    <!-- The drawer title already says "Parada N — customer"; the body adds the folio only. -->
    <span v-if="folioLabel" class="hf-figure text-xs text-muted" data-testid="stop-panel-folio">{{ folioLabel }}</span>

    <!-- Handoff 48 (D24): what to collect at the door. -->
    <p
      v-if="balance"
      data-testid="stop-panel-balance"
      :class="['hf-figure text-base font-semibold', balance.debtCents > 0 ? 'text-(--hf-warning)' : 'text-(--hf-success)']"
    >{{ balanceLabel }}</p>

    <!-- Handoff 48 (D25): the stop was not delivered, and why. -->
    <div v-if="stop.status === 'SKIPPED'" data-testid="stop-panel-skipped" class="flex flex-col gap-0.5 rounded-md border border-default p-3 text-sm">
      <span class="font-semibold text-(--hf-warning)">{{ skippedTitle }}</span>
      <span v-if="skippedReason" class="break-words text-default">{{ DELIVERY_ROUTE_COPY.timeline.reasonLabel.replace('{reason}', skippedReason) }}</span>
    </div>

    <p v-if="hasAddress" class="w-full min-w-0 max-w-full whitespace-normal break-words text-sm text-default" data-testid="stop-panel-address">{{ formattedAddress }}</p>
    <!-- The address above stays the sale's snapshot; this only says the customer's copy moved on. -->
    <SaleAddressSourceNotice v-if="hasAddress" :address="stop.shippingAddress" />

    <AddressMapPicker v-if="showMap" mode="read" :model-value="mapPin" :popup-text="formattedAddress" />
    <!-- items-start: when the line wraps on mobile the icon stays on the first line, like the notice above. -->
    <p v-if="showNoLocation" class="flex items-start gap-1.5 text-xs text-muted" data-testid="stop-panel-no-location">
      <UIcon name="i-lucide-map-pin-off" class="mt-px size-3.5 shrink-0" aria-hidden="true" />Sin ubicación guardada: la navegación busca la dirección escrita.
    </p>

    <p v-if="customerPhone" class="flex flex-wrap items-center gap-x-2 text-sm text-default">
      <span class="text-muted">{{ panelCopy.customerPhone }}:</span>
      <a
        v-if="customerPhoneCallable"
        :href="customerPhoneHref"
        data-testid="stop-panel-customer-phone-call"
        :aria-label="`${panelCopy.callCustomer} ${customerPhone}`"
        class="inline-flex min-h-11 items-center gap-1 font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      ><UIcon name="i-lucide-phone" class="size-4" aria-hidden="true" />{{ customerPhone }}</a>
      <span v-else data-testid="stop-panel-customer-phone" class="hf-figure">{{ customerPhone }}</span>
    </p>

    <div v-if="anyQuickActionVisible" data-testid="stop-panel-quick-actions" class="flex flex-wrap items-center gap-2">
      <button v-for="action in visibleQuickActions" :key="action.id" type="button" :data-testid="action.testId" :aria-label="action.label" :class="QUICK_BTN_CLASS"
        @click="action.run()">
        <UIcon :name="action.icon" class="size-5" aria-hidden="true" />{{ action.label }}
      </button>
      <a v-if="canCall" :href="`tel:${phoneDigits}`" data-testid="stop-panel-quick-call" :aria-label="`${DELIVERY_ROUTE_COPY.cockpit.quickActions.call} ${phoneDigits}`" :class="QUICK_BTN_CLASS">
        <UIcon name="i-lucide-phone" class="size-5" aria-hidden="true" />{{ DELIVERY_ROUTE_COPY.cockpit.quickActions.call }}
      </a>
    </div>

    <!-- Handoff 48: the driver's stop actions; the overlay decides when they apply. -->
    <div v-if="canCollect || canSkip" data-testid="stop-panel-actions" class="flex flex-wrap items-center gap-2">
      <button v-if="canCollect" type="button" data-testid="stop-panel-collect" :class="QUICK_BTN_CLASS" @click="emit('collect', $event)">
        <UIcon name="i-lucide-wallet" class="size-5" aria-hidden="true" />{{ panelCopy.collect }}
      </button>
      <button v-if="canSkip" type="button" data-testid="stop-panel-skip" :class="QUICK_BTN_CLASS" @click="emit('skip', $event)">
        <UIcon name="i-lucide-circle-x" class="size-5" aria-hidden="true" />{{ panelCopy.skip }}
      </button>
    </div>
  </article>
</template>