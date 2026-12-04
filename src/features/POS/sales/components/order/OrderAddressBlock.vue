<script setup lang="ts">
/**
 * Destination of the order (handoff 35 §2). The first method call lets the
 * backend pick the default (the draft's address, else the customer's oldest);
 * «Cambiar» opens in place the customer's addresses (picking one sets it on the
 * order) and, with `update:Customer`, a colonia correction with the Sepomex
 * list of the zip code (ColoniaPicker + GET /shipping/locations).
 *
 * Board 07 (T4k-B): street in heading ink, area muted, «✎ Cambiar dirección»
 * as an outline icon + label button (a 44px pencil on a phone-wide column,
 * board 08 frame 3; the label stays its accessible name). No text-only buttons.
 */
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import ColoniaPicker from '@/core/shared/components/ColoniaPicker.vue'
import { HfRadioCards, type HfRadioCardItem } from '@/core/shared/components/selection'
import { customerQueryKeys } from '@/core/shared/constants/query-keys'
import { formatAddress } from '@/core/shared/utils/formatAddress'
import { useSafeTenantId } from '@/features/auth/composables/useSafeTenantId'
import { customerApi } from '@/features/POS/customers/api/customer.api'
import type { UpdateCustomerAddressPayload } from '@/features/POS/customers/interfaces/customer.types'
import { useShippingLocations } from '@/features/shipping/shipping-providers/composables/useShippingLocations'
import type { PosOrderController } from '@/features/shipping/pos-order/composables/usePosOrder'
import type { Sale } from '../../interfaces/sale.types'

const props = defineProps<{
  order: PosOrderController
  draft: Sale
  canReadShipment: boolean
  canEditCustomerAddress: boolean
}>()

const tenantId = useSafeTenantId()
const root = ref<HTMLElement | null>(null)
const queryClient = useQueryClient()
const open = ref(false)
const correcting = ref(false)

const customerId = computed(() => props.draft.customer?.id ?? '')
const addressesQuery = useQuery({
  queryKey: computed(() => customerQueryKeys.addresses(tenantId.value, customerId.value)),
  queryFn: () => customerApi.getAddresses(customerId.value),
  enabled: computed(() => open.value && !!customerId.value),
})

const currentId = computed(() => props.order.fulfillment?.shippingAddressId ?? props.draft.shippingAddress?.id ?? null)

/** The draft copy of the address when it is the one on the order, else the destination only. */
const address = computed(() => {
  const copy = props.draft.shippingAddress
  if (copy && (!currentId.value || copy.id === currentId.value)) return copy
  return null
})

const destination = computed(() => props.order.fulfillment?.destination ?? null)

const streetLine = computed(() => {
  const a = address.value
  if (!a) return null
  const parts = [a.street, a.exteriorNumber ? `#${a.exteriorNumber}` : null, a.interiorNumber ? `Int. ${a.interiorNumber}` : null]
  return parts.filter(Boolean).join(' ')
})

const areaLine = computed(() => {
  const source = destination.value ?? address.value
  if (!source) return null
  const parts = [
    source.neighborhood ? `Col. ${source.neighborhood}` : null,
    source.municipality,
    source.state,
    source.zipCode ? `CP ${source.zipCode}` : null,
  ]
  return parts.filter(Boolean).join(', ')
})

const addressItems = computed<HfRadioCardItem[]>(() =>
  (addressesQuery.data.value ?? []).map((a) => ({ value: a.id, label: formatAddress(a) || 'Dirección sin datos' })),
)

/** Closes the panel and gives the focus back to «Cambiar dirección» (Cerrar, Esc, a saved choice). */
async function closePanel() {
  open.value = false
  correcting.value = false
  await nextTick()
  root.value?.querySelector<HTMLElement>('[data-testid="order-address-change"]')?.focus()
}

/** Esc closes the panel unless an inner control (the colonia list) already used it. */
function onPanelEscape(event: KeyboardEvent) {
  if (event.defaultPrevented) return
  event.stopPropagation()
  void closePanel()
}

async function pick(addressId: string) {
  await props.order.setAddress(addressId)
  if (!props.order.addressError) await closePanel()
}

// ── Colonia correction ─────────────────────────────────────────────────────
const fix = reactive({ zipCode: '', neighborhood: '' })
const locations = useShippingLocations(() => fix.zipCode, () => props.canReadShipment && correcting.value)
const fixError = ref<string | null>(null)

function startCorrection() {
  fix.zipCode = destination.value?.zipCode ?? address.value?.zipCode ?? ''
  fix.neighborhood = destination.value?.neighborhood ?? address.value?.neighborhood ?? ''
  fixError.value = null
  correcting.value = true
}

watch(
  () => fix.zipCode,
  (next, previous) => {
    if (previous !== undefined && next !== previous) fix.neighborhood = ''
  },
)

async function saveCorrection() {
  const zipCode = fix.zipCode.trim()
  const neighborhood = fix.neighborhood.trim()
  if (!/^\d{5}$/.test(zipCode) || !neighborhood) {
    fixError.value = 'Escribe el código postal (5 dígitos) y elige la colonia.'
    return
  }
  const found = locations.query.data.value
  const patch: UpdateCustomerAddressPayload = { zipCode, neighborhood }
  if (found?.zipCode === zipCode) {
    if (found.state) patch.state = found.state
    if (found.municipality) patch.municipality = found.municipality
  }
  await props.order.correctAddress(patch)
  if (props.order.addressError) return
  await closePanel()
  void queryClient.invalidateQueries({ queryKey: customerQueryKeys.addresses(tenantId.value, customerId.value) })
}
</script>

<template>
  <div ref="root" class="grid gap-3" data-testid="order-address">
    <div class="sales-pos-order__line">
      <UIcon name="i-lucide-map-pin" class="sales-pos-order__line-icon" aria-hidden="true" />
      <div class="min-w-0 flex-1">
        <p v-if="streetLine" class="sales-pos-order__strong">{{ streetLine }}</p>
        <p v-if="areaLine" class="sales-pos-order__muted">{{ areaLine }}</p>
        <p v-if="!streetLine && !areaLine" class="sales-pos-order__muted">
          La dirección se toma del cliente al elegir paquetería o reparto propio.
        </p>
      </div>
      <UButton
        v-if="!open"
        data-testid="order-address-change"
        class="sales-pos-order__icon-btn"
        color="neutral"
        variant="outline"
        size="sm"
        icon="i-lucide-pencil"
        :disabled="order.addressPending"
        @click="open = true"
      >
        <span class="sales-pos-order__icon-btn-label">Cambiar dirección</span>
      </UButton>
    </div>

    <p v-if="order.addressError" class="sales-pos-order__error" role="alert" data-testid="order-address-error">
      {{ order.addressError }}
    </p>

    <div v-if="open" class="sales-pos-order__form" data-testid="order-address-panel" @keydown.esc="onPanelEscape">
      <p class="sales-pos-order__section-title">Dirección de envío</p>
      <USkeleton v-if="addressesQuery.isPending.value && !!customerId" class="h-12 w-full" />
      <p v-else-if="addressesQuery.isError.value" class="sales-pos-order__error">
        No se pudieron cargar las direcciones del cliente.
      </p>
      <p v-else-if="addressItems.length === 0" class="sales-pos-order__muted">
        El cliente no tiene direcciones. Agrégale una desde «Cambiar cliente».
      </p>
      <HfRadioCards
        v-else
        :items="addressItems"
        :model-value="currentId"
        label="Direcciones del cliente"
        :disabled="order.addressPending"
        @update:model-value="pick"
      />

      <template v-if="canEditCustomerAddress && currentId">
        <UButton
          v-if="!correcting"
          data-testid="order-address-correct"
          class="justify-self-start"
          color="neutral"
          variant="outline"
          size="sm"
          icon="i-lucide-map-pin-pen"
          label="Corregir colonia de esta dirección"
          @click="startCorrection"
        />
        <div v-else class="grid gap-3">
          <div class="sales-pos-order__grid">
            <label class="sales-pos-order__field" for="order-fix-zip">
              Código postal
              <UInput
                id="order-fix-zip"
                v-model="fix.zipCode"
                data-testid="order-fix-zip"
                inputmode="numeric"
                maxlength="5"
                autocomplete="off"
              />
            </label>
            <div class="sales-pos-order__field">
              <span id="order-fix-colonia-label">Colonia</span>
              <ColoniaPicker
                id="order-fix-colonia"
                v-model="fix.neighborhood"
                :zip-code="fix.zipCode"
                :status="locations.status.value"
                :neighborhoods="locations.neighborhoods.value"
                @retry="locations.query.refetch()"
              />
            </div>
          </div>
          <p v-if="fixError" class="sales-pos-order__error" role="alert">{{ fixError }}</p>
          <p class="sales-pos-order__muted">Se guarda en la dirección del cliente y se vuelve a cotizar.</p>
          <div class="sales-pos-order__actions">
            <UButton color="neutral" variant="outline" icon="i-lucide-x" label="Cancelar" @click="correcting = false" />
            <UButton
              data-testid="order-fix-save"
              icon="i-lucide-check"
              label="Usar dirección y cotizar"
              :loading="order.addressPending"
              @click="saveCorrection"
            />
          </div>
        </div>
      </template>

      <div class="sales-pos-order__actions">
        <UButton
          color="neutral"
          variant="outline"
          icon="i-lucide-x"
          label="Cerrar"
          data-testid="order-address-close"
          @click="closePanel"
        />
      </div>
    </div>
  </div>
</template>
