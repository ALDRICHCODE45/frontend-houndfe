<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { computed, reactive, shallowRef, watch } from 'vue'
import { z } from 'zod'
import { isValidZipCode, MEXICO_STATE_OPTIONS, ZIP_CODE_MESSAGE } from '../composables/useCustomerForm'
import AddressMapPicker, { pinToGeoPoint } from '@/core/shared/components/AddressMapPicker.vue'
import type { GeoPoint } from '@/core/shared/maps/map-provider'
import type { CustomerAddress, CreateCustomerAddressPayload } from '../interfaces/customer.types'

const addressSchema = z
  .object({
    street: z
      .string({ required_error: 'La calle es obligatoria' })
      .trim()
      .min(1, 'La calle es obligatoria')
      .max(200, 'Máximo 200 caracteres'),
    exteriorNumber: z.string().trim().max(30, 'Máximo 30 caracteres'),
    interiorNumber: z.string().trim().max(30, 'Máximo 30 caracteres'),
    // Audit CLIENTES-03: delivery zones are looked up by a 5-digit postal code.
    zipCode: z.string().trim().refine(isValidZipCode, ZIP_CODE_MESSAGE),
    neighborhood: z.string().trim().max(100, 'Máximo 100 caracteres'),
    municipality: z.string().trim().max(100, 'Máximo 100 caracteres'),
    city: z.string().trim().max(100, 'Máximo 100 caracteres'),
    state: z.string().trim(),
    // Handoff 49 §2 (D26): the server limits; saved trimmed, blank → null.
    label: z.string().trim().max(100, 'Máximo 100 caracteres'),
    visualReferences: z.string().trim().max(500, 'Máximo 500 caracteres'),
    carrierPhone: z.string().trim().max(20, 'Máximo 20 caracteres'),
    latitude: z.number().finite().min(-90).max(90).nullable().optional(),
    longitude: z.number().finite().min(-180).max(180).nullable().optional(),
  })
  .refine(
    ({ latitude, longitude }) =>
      (latitude === undefined && longitude === undefined) ||
      (latitude === null && longitude === null) ||
      (typeof latitude === 'number' && typeof longitude === 'number'),
    { message: 'La ubicación requiere latitud y longitud válidas', path: ['latitude'] },
  )

type AddressFormValues = z.infer<typeof addressSchema>

const props = withDefaults(
  defineProps<{
    open: boolean
    address?: CustomerAddress | null
    loading?: boolean
    error?: string
    allowBusyCancellation?: boolean
    /**
     * Narrow sale-path opt-in (T7). Absent for every current consumer, which
     * leaves the accepted Clients modal theme untouched; when present the
     * marker is APPENDED to this modal's own content class.
     */
    portalClass?: string
  }>(),
  {
    address: null,
    loading: false,
    error: '',
    allowBusyCancellation: false,
    portalClass: undefined,
  },
)

/**
 * The shared Clients defaults are rebuilt here so the opt-in can only append:
 * `clients-form-portal` remains the owner of the Clients theme, and the venta
 * sheet forwards one extra marker through `AssignCustomerSlideover` /
 * `CustomerUpsertSlideover`.
 */
const MODAL_CONTENT_BASE = 'sm:max-w-lg hf-theme hf-ui hf-form-overlay clients-form-portal'
const SELECT_CONTENT_BASE = 'hf-theme hf-ui clients-form-portal'

const modalContentClass = computed(() =>
  props.portalClass ? `${MODAL_CONTENT_BASE} ${props.portalClass}` : MODAL_CONTENT_BASE,
)

const selectContentClass = computed(() =>
  props.portalClass ? `${SELECT_CONTENT_BASE} ${props.portalClass}` : SELECT_CONTENT_BASE,
)

const emit = defineEmits<{
  'update:open': [value: boolean]
  save: [payload: CreateCustomerAddressPayload]
  close: []
}>()

const formState = reactive<AddressFormValues>({
  street: '',
  exteriorNumber: '',
  interiorNumber: '',
  zipCode: '',
  neighborhood: '',
  municipality: '',
  city: '',
  state: '',
  label: '',
  visualReferences: '',
  carrierPhone: '',
  latitude: null,
  longitude: null,
})

// The picker's v-model contract is a `GeoPoint | null`. Map the form coords to
// a point for the picker (and back on emit) so the picker never sees
// `undefined`. `0,0` is a legal pin (design §4.3 REFACTOR).
const pinEdited = shallowRef(false)
const pin = computed<GeoPoint | null>({
  get: () => pinToGeoPoint(formState),
  set: (point) => {
    pinEdited.value = true
    formState.latitude = point?.lat ?? null
    formState.longitude = point?.lng ?? null
  },
})

function resetState() {
  Object.assign(formState, {
    street: '',
    exteriorNumber: '',
    interiorNumber: '',
    zipCode: '',
    neighborhood: '',
    municipality: '',
    city: '',
    state: '',
    label: '',
    visualReferences: '',
    carrierPhone: '',
    latitude: null,
    longitude: null,
  })
}

watch(
  () => [props.open, props.address] as const,
  ([isOpen, address]) => {
    if (!isOpen) return
    pinEdited.value = false

    if (address) {
      Object.assign(formState, {
        street: address.street,
        exteriorNumber: address.exteriorNumber ?? '',
        interiorNumber: address.interiorNumber ?? '',
        zipCode: address.zipCode ?? '',
        neighborhood: address.neighborhood ?? '',
        municipality: address.municipality ?? '',
        city: address.city ?? '',
        state: address.state ?? '',
        label: address.label ?? '',
        visualReferences: address.visualReferences ?? '',
        carrierPhone: address.carrierPhone ?? '',
        latitude: address.latitude,
        longitude: address.longitude,
      })
      return
    }

    resetState()
  },
  { immediate: true },
)

type DeliveryNoteField = 'label' | 'visualReferences' | 'carrierPhone'
const DELIVERY_NOTE_FIELDS: DeliveryNoteField[] = ['label', 'visualReferences', 'carrierPhone']

/**
 * D26 fields of the payload: a trimmed value when filled; when blank, `null` only to clear a value the
 * saved address had (PATCH: absent = unchanged), otherwise omitted.
 */
function deliveryNotes(data: AddressFormValues): Partial<Record<DeliveryNoteField, string | null>> {
  const notes: Partial<Record<DeliveryNoteField, string | null>> = {}
  for (const field of DELIVERY_NOTE_FIELDS) {
    const value = data[field].trim()
    if (value) notes[field] = value
    else if (props.address?.[field]?.trim()) notes[field] = null
  }
  return notes
}

function handleSubmit(event: FormSubmitEvent<AddressFormValues>) {
  if (props.loading) return
  if (!addressSchema.safeParse(event.data).success) return
  const { latitude, longitude } = event.data
  const hasFullPin = typeof latitude === 'number' && typeof longitude === 'number'
  const hadSavedPin =
    typeof props.address?.latitude === 'number' && typeof props.address?.longitude === 'number'
  // PATCH omission preserves the saved pair; only picker actions replace/clear it.
  const coordinates =
    props.address && !pinEdited.value
      ? {}
      : hasFullPin
        ? { latitude, longitude }
        : hadSavedPin && pinEdited.value
          ? { latitude: null, longitude: null }
          : {}

  const payload: CreateCustomerAddressPayload = {
    street: event.data.street,
    ...(event.data.exteriorNumber ? { exteriorNumber: event.data.exteriorNumber } : {}),
    ...(event.data.interiorNumber ? { interiorNumber: event.data.interiorNumber } : {}),
    ...(event.data.zipCode ? { zipCode: event.data.zipCode } : {}),
    ...(event.data.neighborhood ? { neighborhood: event.data.neighborhood } : {}),
    ...(event.data.municipality ? { municipality: event.data.municipality } : {}),
    ...(event.data.city ? { city: event.data.city } : {}),
    ...(event.data.state ? { state: event.data.state } : {}),
    ...deliveryNotes(event.data),
    ...coordinates,
  }
  emit('save', payload)
}

const canDismiss = computed(() => !props.loading || props.allowBusyCancellation)

function handleOpenChange(value: boolean) {
  if (!value && !canDismiss.value) return
  emit('update:open', value)
}

function handleClose() {
  if (!canDismiss.value) return
  emit('update:open', false)
  emit('close')
}
</script>

<template>
  <UModal
    :open="open"
    :title="address ? 'Editar dirección' : 'Añadir dirección'"
    description="Completa los datos de la dirección. La ubicación en el mapa es opcional."
    :content="{
      class: modalContentClass,
    }"
    :dismissible="canDismiss"
    :close="canDismiss"
    @update:open="handleOpenChange"
  >
    <template #body>
      <UForm
        id="address-modal-form"
        :schema="addressSchema"
        :state="formState"
        class="sales-pos-customer-form-body space-y-4"
        @submit="handleSubmit"
      >
        <UFormField label="Calle" name="street" required>
          <UInput
            v-model="formState.street"
            class="w-full"
            size="lg"
            placeholder="Ej: Av. Insurgentes Sur"
            :disabled="loading"
          />
        </UFormField>

        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <UFormField label="Número exterior" name="exteriorNumber">
            <UInput
              v-model="formState.exteriorNumber"
              class="w-full"
              size="lg"
              placeholder="Ej: 123"
              :disabled="loading"
            />
          </UFormField>

          <UFormField label="Número interior" name="interiorNumber">
            <UInput
              v-model="formState.interiorNumber"
              class="w-full"
              size="lg"
              placeholder="Ej: 4B"
              :disabled="loading"
            />
          </UFormField>
        </div>

        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <UFormField label="Código postal" name="zipCode">
            <UInput
              v-model="formState.zipCode"
              class="w-full"
              size="lg"
              inputmode="numeric"
              placeholder="Ej: 03100"
              :disabled="loading"
            />
          </UFormField>

          <UFormField label="Colonia" name="neighborhood">
            <UInput
              v-model="formState.neighborhood"
              class="w-full"
              size="lg"
              placeholder="Ej: Del Valle"
              :disabled="loading"
            />
          </UFormField>
        </div>

        <UFormField label="Municipio / Delegación" name="municipality">
          <UInput
            v-model="formState.municipality"
            class="w-full"
            size="lg"
            placeholder="Ej: Benito Juárez"
            :disabled="loading"
          />
        </UFormField>

        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <UFormField label="Ciudad" name="city">
            <UInput
              v-model="formState.city"
              class="w-full"
              size="lg"
              placeholder="Ej: Ciudad de México"
              :disabled="loading"
            />
          </UFormField>

          <UFormField label="Estado" name="state">
            <USelect
              v-model="formState.state"
              :items="MEXICO_STATE_OPTIONS"
              placeholder="Seleccionar"
              class="w-full"
              size="lg"
              :disabled="loading"
              :ui="{ content: selectContentClass }"
            />
          </UFormField>
        </div>

        <UFormField label="Etiqueta" name="label" hint="Opcional">
          <UInput
            v-model="formState.label"
            class="w-full"
            size="lg"
            placeholder="Ej: Casa, Trabajo"
            :disabled="loading"
          />
        </UFormField>

        <UFormField label="Referencias" name="visualReferences" hint="Opcional">
          <UTextarea
            v-model="formState.visualReferences"
            class="w-full"
            :rows="2"
            placeholder="Ej: Portón verde, entre Juárez y Madero"
            :disabled="loading"
          />
        </UFormField>

        <UFormField label="Teléfono de quien recibe" name="carrierPhone" hint="Opcional">
          <UInput
            v-model="formState.carrierPhone"
            class="w-full"
            size="lg"
            type="tel"
            inputmode="tel"
            placeholder="Ej: 55 1234 9901"
            :disabled="loading"
          />
        </UFormField>

        <!-- Map pin (optional). NEVER gates address validation; the address
             is valid with or without coordinates (design §4.5 / REQ-AMP-005). -->
        <div class="sales-pos-customer-form-map space-y-2">
          <p class="sales-pos-customer-form-map-title text-sm font-medium">
            Ubicación en el mapa (opcional)
          </p>
          <AddressMapPicker v-model="pin" mode="write" />
        </div>
      </UForm>
    </template>

    <template #footer>
      <div class="sales-pos-customer-form-footer flex w-full flex-col gap-3">
        <p v-if="error" role="alert" class="text-sm text-error">{{ error }}</p>
        <div class="sales-pos-customer-form-actions flex justify-end gap-3">
          <UButton
            label="Cancelar"
            class="sales-pos-customer-form-action"
            color="neutral"
            variant="outline"
            :disabled="!canDismiss"
            @click="handleClose"
          />
          <UButton
            :label="address ? 'Guardar cambios' : 'Añadir dirección'"
            color="primary"
            class="hf-primary-control sales-pos-customer-form-action sales-pos-customer-form-submit"
            type="submit"
            form="address-modal-form"
            :loading="loading"
          />
        </div>
      </div>
    </template>
  </UModal>
</template>
