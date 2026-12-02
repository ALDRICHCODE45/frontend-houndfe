<script setup lang="ts">
/**
 * ShippingOriginForm — the pickup address for carriers (handoff §6): section
 * cards, a calm save bar. Client rules run on Guardar; backend field errors
 * arrive through `serverErrors` (S6). Every PUT replaces the address.
 *
 * ODD pos-orders-shipping T2 (design 06, S9, S10): «Contacto» (name, phone,
 * email, RFC) and «Carta Porte · valores por defecto». The colonia comes from
 * the Sepomex list of the zip code when the user may look it up
 * (`canLookupColonias` = read:Shipment); otherwise, or when the list is not
 * available, it stays free text as before.
 */
import { computed, reactive, shallowRef, watch } from 'vue'
import ColoniaPicker from '@/core/shared/components/ColoniaPicker.vue'
import HfFieldGrid from '@/core/shared/components/form/HfFieldGrid.vue'
import HfFormField from '@/core/shared/components/form/HfFormField.vue'
import HfSaveBar from '@/core/shared/components/form/HfSaveBar.vue'
import HfSectionCard from '@/core/shared/components/form/HfSectionCard.vue'
import { useShippingLocations } from '@/features/shipping/shipping-providers/composables/useShippingLocations'
import {
  validateOriginDraft,
  type OriginDraft,
  type OriginErrors,
  type OriginField,
} from '../utils/shippingOriginForm'

const props = defineProps<{
  initial: OriginDraft
  /** A new origin (configured false) counts every filled field as a change. */
  creating: boolean
  saving?: boolean
  savedAt?: string | null
  serverErrors?: OriginErrors
  message?: string | null
  /** read:Shipment: look up the colonias of the zip code (GET /shipping/locations). */
  canLookupColonias?: boolean
}>()

const emit = defineEmits<{ save: [draft: OriginDraft]; dirty: [dirty: boolean]; discard: [] }>()

const draft = reactive<OriginDraft>({ ...props.initial })
const clientErrors = shallowRef<OriginErrors>({})
const errors = computed<OriginErrors>(() => ({ ...clientErrors.value, ...props.serverErrors }))

const locations = useShippingLocations(() => draft.postalCode, () => props.canLookupColonias === true)

interface FieldSpec {
  field: OriginField
  label: string
  autocomplete: string
  inputmode?: 'numeric' | 'tel' | 'email'
  type?: 'email'
  required?: boolean
  full?: boolean
  help?: string
  maxlength?: number
  uppercase?: boolean
}

const SECTIONS: ReadonlyArray<{ key: string; title: string; description?: string; fields: ReadonlyArray<FieldSpec> }> = [
  {
    key: 'address',
    title: 'Dirección de recolección',
    fields: [
      { field: 'addressLine1', label: 'Calle y número', autocomplete: 'address-line1', required: true, full: true },
      { field: 'addressLine2', label: 'Interior o referencia (opcional)', autocomplete: 'address-line2', full: true },
      { field: 'postalCode', label: 'Código postal', autocomplete: 'postal-code', inputmode: 'numeric', required: true, maxlength: 5 },
      { field: 'neighborhood', label: 'Colonia', autocomplete: 'off', required: true },
      { field: 'municipality', label: 'Alcaldía o municipio', autocomplete: 'address-level2', required: true },
      { field: 'state', label: 'Estado', autocomplete: 'address-level1', required: true },
    ],
  },
  {
    key: 'contact',
    title: 'Contacto',
    fields: [
      { field: 'contactName', label: 'Nombre de contacto (opcional)', autocomplete: 'name', maxlength: 120 },
      {
        field: 'contactPhone',
        label: 'Teléfono de contacto',
        autocomplete: 'tel',
        inputmode: 'tel',
        required: true,
        help: 'La paquetería llama a este número para recoger.',
      },
      {
        field: 'contactEmail',
        label: 'Correo de contacto (opcional)',
        autocomplete: 'email',
        inputmode: 'email',
        type: 'email',
        maxlength: 254,
        help: 'Va en las guías y se usa cuando el cliente no tiene correo.',
      },
      { field: 'rfc', label: 'RFC (opcional)', autocomplete: 'off', maxlength: 13, uppercase: true, help: 'Para la Carta Porte.' },
    ],
  },
  {
    key: 'carta-porte',
    title: 'Carta Porte · valores por defecto',
    description: 'Se prellenan al generar cada guía; ahí se pueden cambiar.',
    fields: [
      {
        field: 'defaultSatProductCode',
        label: 'Clave de producto SAT (opcional)',
        autocomplete: 'off',
        inputmode: 'numeric',
        maxlength: 8,
        help: '8 dígitos, por ejemplo 10121800.',
      },
      {
        field: 'defaultSatUnitCode',
        label: 'Clave de unidad SAT (opcional)',
        autocomplete: 'off',
        maxlength: 3,
        uppercase: true,
        help: 'Por ejemplo H87 (pieza).',
      },
      {
        field: 'defaultSkydropxPackageType',
        label: 'Tipo de empaque Skydropx (opcional)',
        autocomplete: 'off',
        maxlength: 10,
        uppercase: true,
        help: 'Clave de empaque de Skydropx, por ejemplo 4G.',
      },
    ],
  },
]

const ALL_FIELDS = Object.keys(props.initial) as OriginField[]

const dirtyCount = computed(
  () => ALL_FIELDS.filter((field) => draft[field] !== props.initial[field]).length + (props.creating ? 1 : 0),
)
watch(() => dirtyCount.value > 0, (dirty) => emit('dirty', dirty), { immediate: true })

const id = (field: OriginField) => `origin-${field}`

function save() {
  if (props.saving) return
  clientErrors.value = validateOriginDraft(draft)
  if (Object.keys(clientErrors.value).length > 0) return
  emit('save', { ...draft })
}

function discard() {
  Object.assign(draft, props.initial)
  clientErrors.value = {}
  emit('discard')
}
</script>

<template>
  <form class="origin-form" novalidate @submit.prevent="save">
    <HfSectionCard
      v-for="section in SECTIONS"
      :key="section.key"
      :title="section.title"
      :heading-level="3"
    >
      <p v-if="section.description" class="origin-form__section-note">{{ section.description }}</p>
      <HfFieldGrid>
        <HfFormField
          v-for="item in section.fields"
          :key="item.field"
          :span="item.full ? 'full' : undefined"
          :label="item.label"
          :for="id(item.field)"
          :help="item.help"
          :error="errors[item.field]"
          :required="item.required"
          required-label="Obligatorio"
        >
          <ColoniaPicker
            v-if="item.field === 'neighborhood'"
            :id="id(item.field)"
            v-model="draft.neighborhood"
            name="neighborhood"
            :zip-code="draft.postalCode"
            :status="locations.status.value"
            :neighborhoods="locations.neighborhoods.value"
            :disabled="saving"
            :invalid="!!errors.neighborhood"
            :describedby="`${id(item.field)}-message`"
            @retry="locations.query.refetch()"
          />
          <UInput
            v-else
            :id="id(item.field)"
            v-model="draft[item.field]"
            :name="item.field"
            class="w-full"
            :class="{ 'hf-figure': item.inputmode === 'numeric' || item.inputmode === 'tel', 'origin-form__upper': item.uppercase }"
            :type="item.type"
            :autocomplete="item.autocomplete"
            :inputmode="item.inputmode"
            :maxlength="item.maxlength"
            :disabled="saving"
            :aria-describedby="`${id(item.field)}-message`"
            :aria-invalid="errors[item.field] ? 'true' : 'false'"
            :color="errors[item.field] ? 'error' : undefined"
          />
        </HfFormField>
      </HfFieldGrid>
    </HfSectionCard>
    <HfSaveBar
      :dirty-count="dirtyCount"
      :saving="saving"
      :saved-at="savedAt ?? null"
      :error="message ?? null"
      :save-label="creating ? 'Guardar origen' : 'Guardar'"
      @save="save"
      @discard="discard"
    />
  </form>
</template>

<style scoped>
.origin-form { display: grid; gap: 16px; min-width: 0; }
.origin-form__section-note { margin: -4px 0 12px; color: var(--hf-muted); font-size: 13px; }
/* RFC and SAT/Skydropx keys are uppercase on the wire; show them as they will be saved. */
.origin-form__upper :deep(input) { text-transform: uppercase; }
</style>
