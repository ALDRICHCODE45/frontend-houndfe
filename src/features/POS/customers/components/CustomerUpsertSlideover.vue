<script setup lang="ts">
import type { FormErrorEvent, FormSubmitEvent } from '@nuxt/ui'
import { computed, ref, watch } from 'vue'
import {
  customerFormSnapshot,
  customerToFormInput,
  toCreatePayload,
  toUpdatePayload,
  useCustomerForm,
  COUNTRY_CODE_OPTIONS,
  FISCAL_REGIMES,
  MEXICO_STATE_OPTIONS,
  type CustomerFormValues,
} from '../composables/useCustomerForm'
import type {
  CreateCustomerAddressPayload,
  CreateCustomerPayload,
  CustomerAddress,
  CustomerDetail,
  UpdateCustomerPayload,
} from '../interfaces/customer.types'
import RowActionsMenu, { type RowAction } from '@/core/shared/components/RowActionsMenu.vue'
import ConfirmModal from '@/core/shared/components/ConfirmModal.vue'
import { HfSwitchRow } from '@/core/shared/components/selection'
import HfSectionCard from '@/core/shared/components/form/HfSectionCard.vue'
import AddressModal from './AddressModal.vue'
import CustomerPetsSection from './CustomerPetsSection.vue'
import AddressLocationStatus from '@/core/shared/components/AddressLocationStatus.vue'
import { formatAddress } from '@/core/shared/utils/formatAddress'
import CustomerDuplicateMatches from './linked/CustomerDuplicateMatches.vue'
import { useCustomerDuplicateCheck } from '../composables/useCustomerDuplicateCheck'
import type { LinkedDecisionDraft } from '../interfaces/customer-links.types'

const props = withDefaults(
  defineProps<{
    mode: 'create' | 'edit'
    loading?: boolean
    customer?: CustomerDetail | null
    globalPriceLists?: { id: string; name: string }[]
    errors?: Partial<Record<string, string>>
    /**
     * Narrow sale-path opt-in (T7). Consumers that do not pass it keep the
     * accepted Clients presentation byte-for-byte; when present the marker is
     * APPENDED to this wrapper's own portal class, never swapped for it.
     */
    portalClass?: string
    /** Opt-in «Mascotas» tab (edit mode only); the sale path does not pass it. */
    showPets?: boolean
    /**
     * linked-customers T2 (board 01): look for the same phone or email in the user's other
     * branches while typing. Only the customers screens pass it, and only for a user with more
     * than one membership (S1): without it the form is exactly as before and asks nothing.
     */
    linkedChecks?: boolean
    /**
     * linked-customers T4 (L8 M1; handoff 76 §5.2, §8): the answers need update:Customer here.
     * Without it the matches show as information only and nothing is sent after saving.
     */
    linkedAnswers?: boolean
  }>(),
  {
    loading: false,
    customer: null,
    globalPriceLists: () => [],
    errors: () => ({}),
    portalClass: undefined,
    showPets: false,
    linkedChecks: false,
    linkedAnswers: false,
  },
)

/**
 * The shared Clients defaults are rebuilt here so the opt-in can only append.
 * `clients-form-portal` stays the owner of the Clients theme; the venta sheet
 * forwards one extra marker and this file adds nothing else.
 */
const FORM_PORTAL_BASE = 'hf-theme hf-ui hf-form-overlay clients-form-portal'
const SELECT_PORTAL_BASE = 'hf-theme hf-ui clients-form-portal'

/**
 * Keyboard focus on the tab panel draws the shared ring (design-system: 2px --hf-focus,
 * offset 2px). `outline-solid` is explicit: Nuxt's `focus:outline-none` sets the style var to none.
 */
const TAB_PANEL_CLASS =
  'rounded-(--hf-radius-card) focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--hf-focus)'

const contentClass = computed(() =>
  props.portalClass ? `${FORM_PORTAL_BASE} ${props.portalClass}` : FORM_PORTAL_BASE,
)

const selectContentClass = computed(() =>
  props.portalClass ? `${SELECT_PORTAL_BASE} ${props.portalClass}` : SELECT_PORTAL_BASE,
)

const open = defineModel<boolean>('open', { required: true })

const emit = defineEmits<{
  /** `linked`: the answers to the duplicate check, sent once the customer exists (handoff 76 §5.2). */
  create: [payload: CreateCustomerPayload, linked?: LinkedDecisionDraft[]]
  edit: [payload: UpdateCustomerPayload, linked?: LinkedDecisionDraft[]]
  close: []
  'create-address': [
    customerId: string,
    payload: CreateCustomerAddressPayload,
    acknowledge?: (saved: boolean) => void,
  ]
  'update-address': [
    customerId: string,
    addressId: string,
    payload: CreateCustomerAddressPayload,
    acknowledge?: (saved: boolean) => void,
  ]
  'remove-address': [customerId: string, addressId: string]
}>()

const { schema, state, resetForm, setState } = useCustomerForm()

// ── linked-customers T2: same phone or email in another branch (board 01) ──
const duplicateCheck = useCustomerDuplicateCheck({
  enabled: () => props.linkedChecks && open.value,
  values: () => ({ phoneCountryCode: state.phoneCountryCode, phone: state.phone, email: state.email }),
  customerId: () => (props.mode === 'edit' ? (props.customer?.id ?? null) : null),
  baseline: () => {
    if (props.mode !== 'edit' || !props.customer) return null
    const saved = customerToFormInput(props.customer)
    return { phoneCountryCode: saved.phoneCountryCode, phone: saved.phone, email: saved.email }
  },
})
const duplicateMatches = duplicateCheck.matches
/** Phone matches (also by email) under the phone; email-only ones under the email. */
const phoneMatches = computed(() => duplicateMatches.value.filter((match) => match.matchedBy.includes('PHONE')))
const emailMatches = computed(() => duplicateMatches.value.filter((match) => !match.matchedBy.includes('PHONE')))
const sameCount = computed(() => duplicateCheck.decisions.value.filter((decision) => decision.answer === 'SAME').length)
const linkedSummary = computed(() => {
  const total = duplicateMatches.value.length
  if (!props.linkedChecks || total === 0) return ''
  if (!props.linkedAnswers) {
    return `${total === 1 ? '1 coincidencia' : `${total} coincidencias`} en otras sucursales. Puedes ${props.mode === 'create' ? 'crear' : 'guardar'} igual; no se vincula nada.`
  }
  // A hidden match without a token is never sent (L8 L4): it does not count as «queda en Posibles duplicados».
  const undecided = duplicateMatches.value.filter((match) => !duplicateCheck.choiceOf(match) && (match.customerId || match.matchToken)).length
  const verb = props.mode === 'create' ? 'creas' : 'guardas'
  if (undecided > 0) {
    const count = undecided === 1 ? '1 coincidencia' : `${undecided} coincidencias`
    return `${count} en otras sucursales sin decidir. Si ${verb} así, ${undecided === 1 ? 'queda' : 'quedan'} en Posibles duplicados.`
  }
  const linked = sameCount.value
  return linked > 0
    ? `Al ${props.mode === 'create' ? 'crear' : 'guardar'}: se vincula con ${linked === 1 ? '1 cliente' : `${linked} clientes`} de otra sucursal. Ventas, saldos y crédito siguen separados.`
    : `Decidido. Al ${props.mode === 'create' ? 'crear' : 'guardar'} se guardan tus respuestas.`
})
/**
 * What is sent after saving: each answer, and «Decidir después» for the ones left open (board 01:
 * «Si creas así, quedan en Posibles duplicados»), except a pair already pending.
 */
function linkedDrafts(): LinkedDecisionDraft[] {
  if (!props.linkedChecks || !props.linkedAnswers) return []
  return duplicateMatches.value.flatMap((match) => {
    // L8 L4: a hidden match without a token cannot be named in §5.2: skipped (the panel says so).
    if (!match.customerId && !match.matchToken) return []
    const answer = duplicateCheck.choiceOf(match)
    if (answer) return [{ match, answer }]
    return match.decision === 'PENDING' ? [] : [{ match, answer: 'LATER' as const }]
  })
}
const submitLabel = computed(() => {
  if (props.mode === 'create') return sameCount.value > 0 ? 'Crear y vincular' : 'Crear cliente'
  return sameCount.value > 0 ? 'Guardar y vincular' : 'Guardar cambios'
})

// ── Tabs ───────────────────────────────────────────────────
const activeTab = ref('basic')

const petsTabVisible = computed(() => props.showPets && props.mode === 'edit' && !!props.customer)

/**
 * `activePetsCount` of `GET /customers/:id` (handoff 27 §4.1), read loosely so the tab works whether
 * or not the detail type declares it yet; the section reports the live count after each write.
 */
const liveActivePets = ref<number | null>(null)
const detailActivePets = computed(() => {
  const count = (props.customer as { activePetsCount?: unknown } | null)?.activePetsCount
  return typeof count === 'number' ? count : null
})
const activePets = computed(() => liveActivePets.value ?? detailActivePets.value)

const tabs = computed(() => [
  { label: 'Datos básicos', value: 'basic' },
  { label: 'Datos de facturación', value: 'billing' },
  ...(petsTabVisible.value
    ? [
        {
          label: activePets.value === null ? 'Mascotas' : `Mascotas (${activePets.value})`,
          value: 'pets',
        },
      ]
    : []),
])

// ── Address modal ──────────────────────────────────────────
const isAddressModalOpen = ref(false)
const editingAddress = ref<CustomerAddress | null>(null)
const editingAddressIndex = ref<number | null>(null)
const addressOwnerId = ref<string | null>(null)
const addressSaving = ref(false)
const addressError = ref('')
let editorSession = 0

function closeAddressEditor() {
  editorSession++
  isAddressModalOpen.value = false
  editingAddress.value = null
  editingAddressIndex.value = null
  addressOwnerId.value = null
  addressSaving.value = false
  addressError.value = ''
}

// The saved address waiting for the «Quitar dirección» confirmation (CLIENTES-04).
const addressToRemove = ref<CustomerAddress | null>(null)

// Pending addresses (create mode only)
const pendingAddresses = ref<CreateCustomerAddressPayload[]>([])

const formId = computed(() =>
  props.mode === 'create' ? 'create-customer-form' : 'edit-customer-form',
)

const title = computed(() => (props.mode === 'create' ? 'Nuevo cliente' : 'Editar cliente'))

const description = computed(() =>
  props.mode === 'create' ? 'Completa los datos del cliente.' : 'Actualiza los datos del cliente.',
)

// Edit saves only enable once the form differs from the loaded customer. The
// baseline follows the latest customer prop, so a same-customer refresh keeps
// the draft dirty against the refreshed values.
const isDirty = computed(
  () =>
    !!props.customer &&
    customerFormSnapshot(state) !== customerFormSnapshot(customerToFormInput(props.customer)),
)

const submitDisabled = computed(() => props.mode === 'edit' && !isDirty.value)

const priceListItems = computed(() =>
  props.globalPriceLists.map((pl) => ({ label: pl.name, value: pl.id })),
)

watch(
  [() => props.mode, () => props.customer?.id, open],
  ([mode, customerId, isOpen]) => {
    closeAddressEditor()
    if (!isOpen) return

    activeTab.value = 'basic'
    duplicateCheck.reset()
    pendingAddresses.value = []
    addressToRemove.value = null
    liveActivePets.value = null

    if (mode === 'edit' && props.customer && customerId) {
      setState(customerToFormInput(props.customer))
      return
    }

    resetForm()
  },
  { immediate: true },
)

watch(
  () => open.value,
  (isOpen, wasOpen) => {
    if (wasOpen && !isOpen) {
      emit('close')
    }
  },
)

function openAddressModal() {
  closeAddressEditor()
  addressOwnerId.value = props.mode === 'edit' ? (props.customer?.id ?? null) : null
  isAddressModalOpen.value = true
}

function handleAddressSave(payload: CreateCustomerAddressPayload) {
  if (!isAddressModalOpen.value || addressSaving.value) return
  const ownerId = addressOwnerId.value
  if (props.mode === 'edit' && (!ownerId || ownerId !== props.customer?.id || !open.value)) return
  if (props.mode === 'create') {
    if (editingAddressIndex.value !== null) {
      pendingAddresses.value[editingAddressIndex.value] = payload
    } else {
      pendingAddresses.value.push(payload)
    }
    closeAddressEditor()
  } else if (props.mode === 'edit' && ownerId) {
    addressSaving.value = true
    addressError.value = ''
    const session = editorSession
    const acknowledge = (saved: boolean) => {
      if (
        session !== editorSession ||
        !isAddressModalOpen.value ||
        ownerId !== props.customer?.id ||
        !open.value
      )
        return
      addressSaving.value = false
      if (saved) closeAddressEditor()
      else
        addressError.value = 'No se pudo guardar la dirección. Revisa los datos e intenta de nuevo.'
    }
    if (editingAddress.value?.id) {
      emit('update-address', ownerId, editingAddress.value.id, payload, acknowledge)
    } else {
      emit('create-address', ownerId, payload, acknowledge)
    }
  }
}

function removePendingAddress(index: number) {
  pendingAddresses.value.splice(index, 1)
}

function editExistingAddress(address: CustomerAddress) {
  closeAddressEditor()
  if (!open.value || props.mode !== 'edit' || props.customer?.id !== address.customerId) return
  addressOwnerId.value = address.customerId
  editingAddress.value = address
  editingAddressIndex.value = null
  isAddressModalOpen.value = true
}

const ADDRESS_ACTIONS: RowAction[] = [
  { key: 'edit', label: 'Editar', icon: 'i-lucide-pencil' },
  { key: 'remove', label: 'Quitar dirección', icon: 'i-lucide-trash-2', destructive: true },
]

function handleAddressAction(key: string, address: CustomerAddress) {
  if (key === 'edit') editExistingAddress(address)
  else if (key === 'remove') addressToRemove.value = address
}

// Audit CLIENTES-04: «Quitar dirección» deletes on the spot (DELETE, not undone by «Cancelar»), so
// it asks first (`addressToRemove` is declared with the address editor state).
const removeConfirmDescription = computed(() =>
  addressToRemove.value
    ? `Se quitará «${formatAddress(addressToRemove.value)}» de este cliente en este momento. No se puede deshacer.`
    : '',
)

function confirmRemoveAddress() {
  const address = addressToRemove.value
  addressToRemove.value = null
  if (address) removeExistingAddress(address)
}

function setRemoveConfirmOpen(value: boolean) {
  if (!value) addressToRemove.value = null
}

function removeExistingAddress(address: CustomerAddress) {
  if (props.customer) {
    emit('remove-address', props.customer.id, address.id)
  }
}

function onSubmit(event: FormSubmitEvent<CustomerFormValues>) {
  const linked = linkedDrafts()
  if (props.mode === 'create') {
    const payload = toCreatePayload(event.data, pendingAddresses.value)
    if (linked.length) emit('create', payload, linked)
    else emit('create', payload)
    return
  }

  if (submitDisabled.value) return
  const payload = toUpdatePayload(event.data)
  if (linked.length) emit('edit', payload, linked)
  else emit('edit', payload)
}

/** Fields of «Datos de facturación»; every other schema field lives on «Datos básicos». */
const BILLING_FIELDS = new Set([
  'businessName',
  'fiscalZipCode',
  'rfc',
  'fiscalRegime',
  'billingStreet',
  'billingExteriorNumber',
  'billingInteriorNumber',
  'billingZipCode',
  'billingNeighborhood',
  'billingMunicipality',
  'billingCity',
  'billingState',
])

/** CLIENTES-02: a failed submit shows the tab of the first invalid field, with its message. */
function onFormError(event: FormErrorEvent) {
  const first = event.errors[0]?.name
  if (!first) return
  const target = BILLING_FIELDS.has(first) ? 'billing' : 'basic'
  if (activeTab.value !== target) activeTab.value = target
}

function handleAddressOpenChange(value: boolean) {
  if (!value) closeAddressEditor()
}

function handleCancel() {
  closeAddressEditor()
  resetForm()
  open.value = false
}
</script>

<template>
  <USlideover
    v-model:open="open"
    :title="title"
    :description="description"
    side="right"
    inset
    :ui="{ content: contentClass }"
    @after-leave="resetForm"
  >
    <template #body>
      <!-- The tab panel is a Tab stop (Reka TabsContent, tabindex 0): it shows the
           shared 2px --hf-focus ring instead of an invisible stop (T8 D9). -->
      <!-- CLIENTES-02: one form around every tab, so the footer button submits from any tab and
           billing fields show their own validation errors. -->
      <UForm
        :id="formId"
        :schema="schema"
        :state="state"
        class="w-full min-w-0"
        @submit="onSubmit"
        @error="onFormError"
      >
      <UTabs
        v-model="activeTab"
        :items="tabs"
        class="customer-tabs w-full min-w-0"
        variant="link"
        :ui="{ content: TAB_PANEL_CLASS }"
      >
        <template #content="{ item }">
          <!-- ── Tab: Datos básicos ─────────────────────────── -->
          <div v-if="item.value === 'basic'" class="pt-4">
            <div class="flex flex-col gap-4">
              <!-- T6c: every field lives in a shared section card (one surface
                   per group, 16px/600 heading); no loose fields beside tinted boxes. -->
              <HfSectionCard title="Contacto" class="sales-pos-customer-form-section">
                <div class="flex flex-col gap-4">
                  <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <UFormField label="Nombre" name="firstName" :error="errors.firstName" required>
                      <UInput v-model="state.firstName" class="w-full" size="lg" placeholder="Ej: Juan" />
                    </UFormField>

                    <UFormField label="Apellido" name="lastName" :error="errors.lastName">
                      <UInput v-model="state.lastName" class="w-full" size="lg" placeholder="Ej: Pérez" />
                    </UFormField>
                  </div>

                  <!-- Teléfono: código de país + número -->
                  <div>
                    <label class="sales-pos-customer-form-label mb-1.5 block text-sm font-medium text-(--hf-ink)">Teléfono</label>
                    <div class="sales-pos-customer-form-phone flex gap-2">
                      <USelect
                        v-model="state.phoneCountryCode"
                        :items="COUNTRY_CODE_OPTIONS"
                        size="lg"
                        aria-label="Código de país"
                        class="sales-pos-customer-form-country w-32 shrink-0"
                        :ui="{ content: selectContentClass }"
                      />
                      <UFormField name="phone" :error="errors.phone" class="sales-pos-customer-form-phone-number min-w-0 flex-1">
                        <UInput
                          v-model="state.phone"
                          class="w-full"
                          size="lg"
                          placeholder="55 1234 5678"
                          inputmode="tel"
                          aria-label="Teléfono"
                        />
                      </UFormField>
                    </div>
                    <template v-if="linkedChecks">
                      <p
                        v-if="duplicateCheck.status.value === 'checking' && duplicateCheck.trigger.value === 'phone'"
                        class="customer-dup-note"
                        role="status"
                        data-testid="customer-duplicate-checking"
                      >
                        <UIcon name="i-lucide-loader-circle" class="customer-dup-note__icon animate-spin motion-reduce:animate-none" aria-hidden="true" />
                        Buscando este teléfono en tus otras sucursales…
                      </p>
                      <p
                        v-else-if="duplicateCheck.status.value === 'failed' && duplicateCheck.trigger.value === 'phone'"
                        class="customer-dup-note"
                        role="status"
                        data-testid="customer-duplicate-failed"
                      >
                        <UIcon name="i-lucide-wifi-off" class="customer-dup-note__icon" aria-hidden="true" />
                        <span>
                          <b>No pudimos revisar otras sucursales; puedes {{ mode === 'create' ? 'crear' : 'guardar' }} igual.</b>
                          <button type="button" class="customer-dup-note__retry" @click="duplicateCheck.retry()">Reintentar</button>
                        </span>
                      </p>
                      <CustomerDuplicateMatches
                        field="phone"
                        :mode="mode"
                        :matches="phoneMatches"
                        :choice-of="duplicateCheck.choiceOf"
                        :can-answer="linkedAnswers"
                        @choose="duplicateCheck.choose"
                      />
                    </template>
                  </div>

                  <UFormField label="Correo electrónico" name="email" :error="errors.email">
                    <UInput
                      v-model="state.email"
                      class="w-full"
                      size="lg"
                      placeholder="juan@ejemplo.com"
                      type="email"
                    />
                    <template v-if="linkedChecks">
                      <p
                        v-if="duplicateCheck.status.value === 'checking' && duplicateCheck.trigger.value === 'email'"
                        class="customer-dup-note"
                        role="status"
                        data-testid="customer-duplicate-checking"
                      >
                        <UIcon name="i-lucide-loader-circle" class="customer-dup-note__icon animate-spin motion-reduce:animate-none" aria-hidden="true" />
                        Buscando este correo en tus otras sucursales…
                      </p>
                      <p
                        v-else-if="duplicateCheck.status.value === 'failed' && duplicateCheck.trigger.value === 'email'"
                        class="customer-dup-note"
                        role="status"
                        data-testid="customer-duplicate-failed"
                      >
                        <UIcon name="i-lucide-wifi-off" class="customer-dup-note__icon" aria-hidden="true" />
                        <span>
                          <b>No pudimos revisar otras sucursales; puedes {{ mode === 'create' ? 'crear' : 'guardar' }} igual.</b>
                          <button type="button" class="customer-dup-note__retry" @click="duplicateCheck.retry()">Reintentar</button>
                        </span>
                      </p>
                      <CustomerDuplicateMatches
                        field="email"
                        :mode="mode"
                        :matches="emailMatches"
                        :choice-of="duplicateCheck.choiceOf"
                        :can-answer="linkedAnswers"
                        @choose="duplicateCheck.choose"
                      />
                    </template>
                  </UFormField>
                </div>
              </HfSectionCard>

              <!-- The switch row and the field it reveals share one bordered group
                   (the promotions «monto mínimo» pattern), never flush on the card edge. -->
              <HfSectionCard title="Precios" class="sales-pos-customer-form-section">
                <div
                  class="clients-form-switch-group overflow-hidden rounded-(--hf-radius-card) border border-(--hf-border)"
                >
                  <HfSwitchRow
                    v-model="state.assignPriceList"
                    label="Asignar una lista de precios al cliente"
                    test-id="customer-assign-price-list"
                  />
                  <div v-if="state.assignPriceList" class="clients-form-switch-group__body px-4 pb-4 pt-1">
                    <UFormField
                      label="Lista de precios"
                      name="globalPriceListId"
                      :error="errors.globalPriceListId"
                    >
                      <USelect
                        v-model="state.globalPriceListId"
                        :items="priceListItems"
                        placeholder="Seleccionar lista de precios"
                        class="w-full"
                        size="lg"
                        :ui="{ content: selectContentClass }"
                      />
                    </UFormField>
                  </div>
                </div>
              </HfSectionCard>

              <!-- «Cliente de confianza» (handoff 32 §4): edit only, and only when the loaded customer
                   carries `isTrusted`; PATCH sends it as a strict boolean, POST never. -->
              <HfSectionCard
                v-if="mode === 'edit' && state.isTrusted !== null"
                title="Confianza"
                class="sales-pos-customer-form-section"
              >
                <div class="clients-form-switch-group overflow-hidden rounded-(--hf-radius-card) border border-(--hf-border)">
                  <HfSwitchRow
                    :model-value="state.isTrusted === true"
                    label="Cliente de confianza"
                    description="Se marca como «De confianza» en su ficha."
                    test-id="customer-is-trusted"
                    @update:model-value="state.isTrusted = $event"
                  />
                </div>
              </HfSectionCard>

              <HfSectionCard title="Direcciones" class="sales-pos-customer-form-section">
                <!-- Pending addresses list (create mode): one bordered list, a row each -->
                <div
                  v-if="mode === 'create' && pendingAddresses.length > 0"
                  class="clients-form-address-list mb-3 overflow-hidden rounded-(--hf-radius-card) border border-(--hf-border) divide-y divide-(--hf-border)"
                >
                  <div
                    v-for="(addr, idx) in pendingAddresses"
                    :key="idx"
                    class="sales-pos-customer-form-address-row flex min-h-14 items-center justify-between gap-3 py-2 pl-4 pr-1"
                  >
                    <div class="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span
                        class="sales-pos-customer-form-address-text truncate text-sm text-(--hf-ink)"
                        :title="formatAddress(addr)"
                      >{{ formatAddress(addr) }}</span>
                      <AddressLocationStatus :address="addr" />
                    </div>
                    <UButton
                      icon="i-lucide-trash-2"
                      class="sales-pos-customer-form-icon-action min-h-(--hf-control-height) min-w-(--hf-control-height) justify-center"
                      color="error"
                      variant="ghost"
                      type="button"
                      :aria-label="`Quitar dirección: ${formatAddress(addr)}`"
                      @click="removePendingAddress(idx)"
                    />
                  </div>
                </div>

                <!-- Existing addresses list (edit mode) -->
                <div
                  v-if="mode === 'edit' && customer?.addresses && customer.addresses.length > 0"
                  class="clients-form-address-list mb-3 overflow-hidden rounded-(--hf-radius-card) border border-(--hf-border) divide-y divide-(--hf-border)"
                >
                  <div
                    v-for="addr in customer.addresses"
                    :key="addr.id"
                    :data-testid="`address-row-${addr.id}`"
                    class="sales-pos-customer-form-address-row flex min-h-14 items-center justify-between gap-3 py-2 pl-4 pr-1"
                  >
                    <div class="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span
                        class="sales-pos-customer-form-address-text truncate text-sm text-(--hf-ink)"
                        :title="formatAddress(addr)"
                      >{{ formatAddress(addr) }}</span>
                      <AddressLocationStatus :address="addr" />
                    </div>
                    <RowActionsMenu
                      :actions="ADDRESS_ACTIONS"
                      :row-label="formatAddress(addr)"
                      portal-class="clients-form-portal"
                      @select="handleAddressAction($event, addr)"
                    />
                  </div>
                </div>

                <p
                  v-if="mode === 'edit'"
                  data-testid="customer-addresses-saved-at-once"
                  class="mb-3 text-sm text-(--hf-muted)"
                >
                  Las direcciones se guardan al momento, sin esperar a «Guardar cambios».
                </p>

                <p
                  v-if="
                    mode === 'create' ? pendingAddresses.length === 0 : !customer?.addresses?.length
                  "
                  class="sales-pos-customer-form-empty mb-3 text-sm text-(--hf-muted)"
                >
                  Sin direcciones añadidas
                </p>

                <UButton
                  label="Añadir dirección"
                  icon="i-lucide-plus"
                  class="sales-pos-customer-form-action sales-pos-customer-form-add-address min-h-(--hf-control-height)"
                  color="neutral"
                  variant="outline"
                  type="button"
                  @click="openAddressModal"
                />
              </HfSectionCard>

              <HfSectionCard title="Notas" class="sales-pos-customer-form-section">
                <UFormField label="Comentarios" name="comments" :error="errors.comments">
                  <UTextarea
                    v-model="state.comments"
                    class="w-full"
                    :rows="3"
                    placeholder="Notas adicionales sobre el cliente"
                  />
                </UFormField>
              </HfSectionCard>
            </div>
          </div>

          <!-- ── Tab: Mascotas (handoff 27) ─────────────────── -->
          <div v-else-if="item.value === 'pets' && customer" class="flex flex-col gap-4 pt-4">
            <HfSectionCard title="Mascotas" class="sales-pos-customer-form-section">
              <CustomerPetsSection
                :customer-id="customer.id"
                :active-pets-count="detailActivePets"
                @update:active-count="liveActivePets = $event"
              />
            </HfSectionCard>
          </div>

          <!-- ── Tab: Datos de facturación ────────────────── -->
          <div v-else-if="item.value === 'billing'" class="flex flex-col gap-4 pt-4">
            <HfSectionCard title="Datos fiscales" class="sales-pos-customer-form-section">
              <div class="flex flex-col gap-4">
                <UFormField label="Razón social" name="businessName" :error="errors.businessName">
                  <UInput
                    v-model="state.businessName"
                    class="w-full"
                    size="lg"
                    placeholder="Ej: ACME S.A. de C.V."
                  />
                </UFormField>

                <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <UFormField
                    label="Código postal fiscal"
                    name="fiscalZipCode"
                    :error="errors.fiscalZipCode"
                  >
                    <UInput
                      v-model="state.fiscalZipCode"
                      class="w-full"
                      size="lg"
                      inputmode="numeric"
                      placeholder="Ej: 03100"
                    />
                  </UFormField>

                  <UFormField label="R.F.C." name="rfc" :error="errors.rfc">
                    <UInput
                      v-model="state.rfc"
                      class="w-full"
                      size="lg"
                      placeholder="Ej: XAXX010101000"
                    />
                  </UFormField>
                </div>

                <UFormField label="Régimen fiscal" name="fiscalRegime" :error="errors.fiscalRegime">
                  <USelect
                    v-model="state.fiscalRegime"
                    :items="FISCAL_REGIMES"
                    placeholder="Seleccionar régimen fiscal"
                    class="w-full"
                    size="lg"
                    :ui="{ content: selectContentClass }"
                  />
                </UFormField>
              </div>
            </HfSectionCard>

            <HfSectionCard title="Dirección de facturación" class="sales-pos-customer-form-section">
              <!-- Dirección de facturación (toggle) -->
              <button
                type="button"
                class="clients-form-link sales-pos-customer-form-link flex min-h-(--hf-control-height) items-center gap-1 rounded-(--hf-radius-control) text-sm font-medium text-(--hf-action) hover:underline"
                :aria-expanded="state.showBillingAddress"
                @click="state.showBillingAddress = !state.showBillingAddress"
              >
                <UIcon
                  :name="
                    state.showBillingAddress ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'
                  "
                  class="size-4"
                  aria-hidden="true"
                />
                {{
                  state.showBillingAddress
                    ? 'Ocultar dirección de facturación'
                    : 'Mostrar dirección de facturación'
                }}
              </button>

              <div v-if="state.showBillingAddress" class="mt-4 flex flex-col gap-4">
                <UFormField label="Calle" name="billingStreet" :error="errors.billingStreet">
                  <UInput
                    v-model="state.billingStreet"
                    class="w-full"
                    size="lg"
                    placeholder="Ej: Av. Insurgentes Sur"
                  />
                </UFormField>

                <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <UFormField
                    label="Número exterior"
                    name="billingExteriorNumber"
                    :error="errors.billingExteriorNumber"
                  >
                    <UInput
                      v-model="state.billingExteriorNumber"
                      class="w-full"
                      size="lg"
                      placeholder="Ej: 1234"
                    />
                  </UFormField>

                  <UFormField
                    label="Número interior"
                    name="billingInteriorNumber"
                    :error="errors.billingInteriorNumber"
                  >
                    <UInput
                      v-model="state.billingInteriorNumber"
                      class="w-full"
                      size="lg"
                      placeholder="Ej: 4B"
                    />
                  </UFormField>
                </div>

                <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <UFormField
                    label="Código postal"
                    name="billingZipCode"
                    :error="errors.billingZipCode"
                  >
                    <UInput
                      v-model="state.billingZipCode"
                      class="w-full"
                      size="lg"
                      inputmode="numeric"
                      placeholder="Ej: 03100"
                    />
                  </UFormField>

                  <UFormField
                    label="Colonia"
                    name="billingNeighborhood"
                    :error="errors.billingNeighborhood"
                  >
                    <UInput
                      v-model="state.billingNeighborhood"
                      class="w-full"
                      size="lg"
                      placeholder="Ej: Del Valle"
                    />
                  </UFormField>
                </div>

                <UFormField
                  label="Municipio / Delegación"
                  name="billingMunicipality"
                  :error="errors.billingMunicipality"
                >
                  <UInput
                    v-model="state.billingMunicipality"
                    class="w-full"
                    size="lg"
                    placeholder="Ej: Benito Juárez"
                  />
                </UFormField>

                <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <UFormField label="Ciudad" name="billingCity" :error="errors.billingCity">
                    <UInput
                      v-model="state.billingCity"
                      class="w-full"
                      size="lg"
                      placeholder="Ej: Ciudad de México"
                    />
                  </UFormField>

                  <UFormField label="Estado" name="billingState" :error="errors.billingState">
                    <USelect
                      v-model="state.billingState"
                      :items="MEXICO_STATE_OPTIONS"
                      placeholder="Seleccionar"
                      class="w-full"
                      size="lg"
                      :ui="{ content: selectContentClass }"
                    />
                  </UFormField>
                </div>
              </div>
            </HfSectionCard>
          </div>
        </template>
      </UTabs>
      </UForm>
    </template>

    <template #footer>
      <!-- With the sentence the buttons keep the place they have without it (no jump while typing). -->
      <div
        class="sales-pos-customer-form-footer flex gap-3"
        :class="linkedSummary ? 'customer-dup-footer flex-wrap justify-start' : 'justify-end'"
      >
        <!-- linked-customers T2: what happens with the matches, said before saving (board 01 footer).
             Only with matches, so a single-branch user keeps the buttons-only footer. -->
        <p v-if="linkedSummary" class="customer-dup-summary" aria-live="polite" data-testid="customer-duplicate-summary">
          <UIcon :name="sameCount > 0 ? 'i-lucide-link' : 'i-lucide-users'" class="customer-dup-note__icon" aria-hidden="true" />
          <span>{{ linkedSummary }}</span>
        </p>
        <UButton
          label="Cancelar"
          class="sales-pos-customer-form-action"
          color="neutral"
          variant="outline"
          @click="handleCancel"
        />
        <UButton
          :label="submitLabel"
          :loading="loading"
          :disabled="submitDisabled"
          type="submit"
          :form="formId"
          color="primary"
          class="hf-primary-control sales-pos-customer-form-action sales-pos-customer-form-submit"
        />
      </div>
    </template>
  </USlideover>

  <ConfirmModal
    :open="addressToRemove !== null"
    title="Quitar dirección"
    :description="removeConfirmDescription"
    confirm-label="Quitar dirección"
    confirm-color="error"
    :ui="{ content: FORM_PORTAL_BASE }"
    @update:open="setRemoveConfirmOpen"
    @confirm="confirmRemoveAddress"
  />

  <!-- Address Modal -->
  <AddressModal
    :open="isAddressModalOpen"
    :address="editingAddress"
    :loading="loading || addressSaving"
    :error="addressError"
    :portal-class="portalClass"
    allow-busy-cancellation
    @update:open="handleAddressOpenChange"
    @save="handleAddressSave"
    @close="closeAddressEditor"
  />
</template>

<style scoped>
/* linked-customers T2 (board 01, board 08 states): the checking / failed line under a field, and the
 * footer sentence. 13px, 14px icon on the first line (system.md «Inline notice with icon»). */
.customer-dup-note {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin-top: 8px;
  font-size: 13px;
  color: var(--hf-muted);
}

.customer-dup-note b {
  font-weight: 600;
  color: var(--hf-ink);
}

.customer-dup-note__icon {
  margin-top: 2px;
  width: 14px;
  height: 14px;
  flex-shrink: 0;
}

.customer-dup-note__retry {
  position: relative;
  margin-left: 6px;
  color: var(--hf-action);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}

.customer-dup-note__retry::after {
  content: '';
  position: absolute;
  left: 50%;
  top: 50%;
  width: max(100%, 44px);
  height: 44px;
  transform: translate(-50%, -50%);
}

.customer-dup-note__retry:focus-visible {
  outline: 2px solid var(--hf-focus);
  outline-offset: 2px;
}

.customer-dup-summary {
  display: flex;
  flex-basis: 100%;
  align-items: flex-start;
  gap: 8px;
  font-size: 13px;
  color: var(--hf-ink);
}

.customer-dup-summary .customer-dup-note__icon {
  color: var(--hf-active);
}

/* With the sentence the footer is no longer buttons-only, so the shared phone rule (equal 44px
 * columns) is applied here. */
@media (max-width: 639px) {
  .customer-dup-footer {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 8px;
    width: 100%;
  }

  .customer-dup-footer > .customer-dup-summary {
    grid-column: 1 / -1;
  }

  .customer-dup-footer > :deep(button) {
    justify-content: center;
    min-height: 44px;
  }
}

.customer-tabs :deep([role='tablist']) {
  display: grid;
  grid-auto-columns: minmax(0, 1fr);
  grid-auto-flow: column;
  width: 100%;
}

.customer-tabs :deep([role='tab']) {
  width: 100%;
  justify-content: center;
}
</style>
