<script setup lang="ts">
/**
 * ShippingOriginPanel — the Origen tab (handoff §6). Loading, error, not
 * configured («Configurar origen» for editors) and the address: a form for
 * update:ShippingSettings, a description list otherwise (S6).
 *
 * ODD pos-orders-shipping T2 (S10, owner Q3): contact, RFC and Carta Porte
 * defaults; a notice when the origin has no contact email (labels need it
 * when the customer has none). `canReadShipment` lets the form look up the
 * Sepomex colonias of the zip code.
 *
 * Audit S3: readers see the saved branch pin on a read-only map (shared AddressMapPicker).
 */
import { computed, shallowRef, watch } from 'vue'
import { useToast } from '@nuxt/ui/composables/useToast'
import AddressMapPicker, { pinToGeoPoint } from '@/core/shared/components/AddressMapPicker.vue'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import { useShippingOrigin } from '../composables/useShippingOrigin'
import {
  draftToOriginBody,
  mapOriginError,
  originToDraft,
  type OriginDraft,
  type OriginErrors,
} from '../utils/shippingOriginForm'
import ShippingOriginForm from './ShippingOriginForm.vue'

const props = defineProps<{ tenantId: string; canUpdate: boolean; canReadShipment?: boolean }>()
const emit = defineEmits<{ dirty: [dirty: boolean] }>()

const toast = useToast()
const { query, save } = useShippingOrigin(() => props.tenantId, () => true)

const configuring = shallowRef(false)
const formKey = shallowRef(0)
const serverErrors = shallowRef<OriginErrors>({})
const message = shallowRef<string | null>(null)
const dirty = shallowRef(false)
watch(dirty, (value) => emit('dirty', value), { immediate: true })

const response = computed(() => query.data.value)
const origin = computed(() => (response.value?.configured ? response.value.origin : null))
const showForm = computed(() => props.canUpdate && (origin.value !== null || configuring.value))
const initial = computed(() => originToDraft(origin.value))
const savedPin = computed(() => (origin.value ? pinToGeoPoint(origin.value) : null))
const emailMissing = computed(() => origin.value !== null && !origin.value.contactEmail?.trim())

const readRows = computed(() => {
  const value = origin.value
  if (!value) return []
  return [
    { label: 'Calle y número', value: value.addressLine1, wide: true },
    ...(value.addressLine2 ? [{ label: 'Interior o referencia', value: value.addressLine2, wide: true }] : []),
    { label: 'Colonia', value: value.neighborhood },
    { label: 'Alcaldía o municipio', value: value.municipality },
    { label: 'Estado', value: value.state },
    { label: 'Código postal', value: value.postalCode },
    { label: 'Teléfono de contacto', value: value.contactPhone },
    ...optionalRows([
      ['Nombre de contacto', value.contactName],
      ['Correo de contacto', value.contactEmail],
      ['RFC', value.rfc],
      ['Clave de producto SAT', value.defaultSatProductCode],
      ['Clave de unidad SAT', value.defaultSatUnitCode],
      ['Tipo de empaque Skydropx', value.defaultSkydropxPackageType],
    ]),
  ]
})

function optionalRows(rows: Array<[string, string | null | undefined]>) {
  return rows.filter(([, value]) => !!value?.trim()).map(([label, value]) => ({ label, value: value as string, wide: false }))
}

function configure() {
  configuring.value = true
  formKey.value++
}

async function onSave(draft: OriginDraft) {
  serverErrors.value = {}
  message.value = null
  try {
    await save.mutateAsync(draftToOriginBody(draft, initial.value))
    configuring.value = false
    dirty.value = false
    formKey.value++
    toast.add({ title: 'Origen guardado', color: 'success' })
  } catch (err) {
    const mapped = mapOriginError(err)
    serverErrors.value = mapped.fields
    message.value = mapped.message
  }
}

function onDiscard() {
  serverErrors.value = {}
  message.value = null
  if (!origin.value) configuring.value = false
}
</script>

<template>
  <section class="shipping-panel" aria-labelledby="shipping-origin-title">
    <div class="shipping-panel__head">
      <h2 id="shipping-origin-title" class="shipping-panel__title">Origen de envíos</h2>
    </div>

    <p v-if="emailMissing" class="origin-notice" role="status" data-testid="origin-email-missing">
      <UIcon name="i-lucide-triangle-alert" class="origin-notice__icon" aria-hidden="true" />
      <span><strong>Falta el correo de contacto del origen</strong> · Se usa en las guías cuando el cliente no tiene correo.</span>
    </p>

    <div v-if="query.isLoading.value" data-testid="origin-loading" class="shipping-panel__skeleton" aria-busy="true">
      <USkeleton class="h-5 w-48" />
      <USkeleton class="h-11 w-full" />
      <USkeleton class="h-11 w-full" />
      <USkeleton class="h-11 w-2/3" />
    </div>

    <EmptyState
      v-else-if="query.isError.value"
      kind="error"
      title="No se pudo cargar el origen"
      action-label="Reintentar"
      action-test-id="origin-retry"
      :action-loading="query.isFetching.value"
      @action="query.refetch()"
    />

    <ShippingOriginForm
      v-else-if="showForm"
      :key="formKey"
      :initial="initial"
      :creating="origin === null"
      :saving="save.isPending.value"
      :saved-at="origin?.updatedAt ?? null"
      :server-errors="serverErrors"
      :message="message"
      :can-lookup-colonias="canReadShipment === true"
      @save="onSave"
      @discard="onDiscard"
      @dirty="dirty = $event"
    />

    <EmptyState
      v-else-if="!origin"
      title="Aún no hay origen de envíos"
      description="Es la dirección donde la paquetería recoge los pedidos."
      :action-label="canUpdate ? 'Configurar origen' : undefined"
      action-test-id="origin-configure"
      action-variant="solid"
      @action="configure"
    />

    <div v-else class="shipping-panel__surface">
      <dl class="origin-read">
        <div v-for="row in readRows" :key="row.label" class="origin-read__row" :class="{ 'origin-read__row--wide': row.wide }">
          <dt>{{ row.label }}</dt>
          <dd>{{ row.value }}</dd>
        </div>
      </dl>
      <div v-if="savedPin" class="origin-read__map" data-testid="origin-location">
        <p class="origin-read__map-label">Ubicación en el mapa</p>
        <AddressMapPicker :model-value="savedPin" mode="read" />
      </div>
    </div>
  </section>
</template>

<style scoped>
.shipping-panel { display: grid; gap: 16px; min-width: 0; }
.shipping-panel__head { display: flex; align-items: center; min-height: 44px; }
.shipping-panel__title { color: var(--hf-heading); font-size: 16px; font-weight: 600; }
.shipping-panel__skeleton, .shipping-panel__surface { display: grid; gap: 12px; border: 1px solid var(--hf-border); border-radius: 12px; background: var(--hf-surface); padding: 24px; }
.origin-read { display: grid; gap: 16px; }
/* Inline notice with icon (design/system.md): warning ink, icon on the first line. */
.origin-notice { display: flex; align-items: flex-start; gap: 8px; border-radius: 12px; background: var(--hf-warning-soft); padding: 12px 16px; color: var(--hf-ink); font-size: 13px; }
.origin-notice strong { color: var(--hf-warning); font-weight: 600; }
.origin-notice__icon { flex: none; width: 14px; height: 14px; margin-top: 2px; color: var(--hf-warning); }
.origin-read__map { display: grid; gap: 6px; }
.origin-read__map-label { color: var(--hf-muted); font-size: 13px; }
.origin-read__row { display: grid; gap: 2px; min-width: 0; }
.origin-read dt { color: var(--hf-muted); font-size: 13px; }
.origin-read dd { overflow-wrap: anywhere; color: var(--hf-ink); font-size: 14px; }
@media (min-width: 768px) {
  .origin-read { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .origin-read__row--wide { grid-column: 1 / -1; }
}
@media (max-width: 767px) {
  .shipping-panel__skeleton, .shipping-panel__surface { padding: 16px; }
}
</style>
