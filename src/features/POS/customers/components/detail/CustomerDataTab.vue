<script setup lang="ts">
/**
 * «Datos y direcciones» of the customer page (customers-module T4): contact, fiscal data,
 * addresses, price list, «Cliente de confianza» (T5) and comments («Notas»), read-only. «Editar»
 * opens the customer editor, where the trust switch is edited.
 */
import { computed } from 'vue'
import { formatAddress } from '@/core/shared/utils/formatAddress'
import type { CustomerDetail } from '../../interfaces/customer.types'
import { formatCustomerPhone } from '../../utils/customerPhone.utils'
import { FISCAL_REGIMES } from '../../composables/useCustomerForm'
import type { LinkedCustomerBranch, LinkedCustomerField } from '../../interfaces/customer-links.types'
import { differingValueText, type LinkedValueContext } from '../../utils/linkedCustomers'
import CustomerLinkedVariesMarker from '../linked/CustomerLinkedVariesMarker.vue'

const props = withDefaults(
  defineProps<{
    customer: CustomerDetail
    canEdit: boolean
    /** linked-customers T2: the linked branches (GET /customers/:id/linked), for «Varía por sucursal». */
    linkedBranches?: readonly LinkedCustomerBranch[]
    linkedContext?: LinkedValueContext
  }>(),
  { linkedBranches: () => [], linkedContext: () => ({}) },
)
const emit = defineEmits<{ edit: [] }>()

/** «Sucursal Norte: rperez.gomez@hotmail.com» for each linked branch whose value differs (board 03). */
function varies(...keys: LinkedCustomerField[]): string[] {
  return props.linkedBranches.flatMap((branch) => {
    if (branch.access === 'NONE') return []
    const differing = keys.filter((key) => branch.differingFields.includes(key))
    if (!differing.length) return []
    // The name reads whole («Roberto Pérez Gómez»), not just the part that differs.
    if (keys.includes('firstName')) return [`${branch.name}: ${branch.customerName}`]
    const text = differing.map((key) => differingValueText(key, branch.differingValues[key], props.linkedContext)).join(' ')
    return [`${branch.name}: ${text}`]
  })
}

const EMPTY = '—'
const show = (value: string | null | undefined) => value?.trim() || EMPTY

/** CLIENTES-14: «601 - General de Ley Personas Morales», as the editor lists it; unknown codes as is. */
const fiscalRegime = computed(() => {
  const code = props.customer.fiscalRegime?.trim()
  return FISCAL_REGIMES.find((regime) => regime.value === code)?.label ?? show(code)
})
const phone = computed(() => formatCustomerPhone(props.customer.phoneCountryCode, props.customer.phone))
const billingAddress = computed(() => formatAddress({
  street: props.customer.billingStreet,
  exteriorNumber: props.customer.billingExteriorNumber,
  interiorNumber: props.customer.billingInteriorNumber,
  neighborhood: props.customer.billingNeighborhood,
  municipality: props.customer.billingMunicipality,
  city: props.customer.billingCity,
  state: props.customer.billingState,
  zipCode: props.customer.billingZipCode,
}))
const hasFiscal = computed(() => [
  props.customer.businessName,
  props.customer.rfc,
  props.customer.fiscalRegime,
  props.customer.fiscalZipCode,
  billingAddress.value,
].some((value) => !!value?.trim()))
// Handoff 49 §2 (D26): the label leads the line (formatAddress), references and the receiver phone below.
const addresses = computed(() =>
  props.customer.addresses.map((address) => ({
    id: address.id,
    text: formatAddress(address),
    references: address.visualReferences?.trim() || null,
    carrierPhone: address.carrierPhone?.trim() || null,
  })),
)
</script>

<template>
  <div class="grid gap-4" data-testid="customer-tab-datos">
    <section class="customer-section" aria-labelledby="customer-contact-title">
      <div class="customer-section-head">
        <h2 id="customer-contact-title" class="customer-section-title">Contacto</h2>
        <UButton
          v-if="canEdit"
          icon="i-lucide-pencil"
          color="neutral"
          variant="outline"
          data-testid="customer-data-edit"
          @click="emit('edit')"
        >
          Editar
        </UButton>
      </div>
      <dl class="customer-dl">
        <div><dt>Nombre<CustomerLinkedVariesMarker label="Nombre" field="firstName,lastName" :values="varies('firstName', 'lastName')" /></dt><dd>{{ customer.fullName }}</dd></div>
        <div><dt>Teléfono<CustomerLinkedVariesMarker label="Teléfono" field="phone" :values="varies('phone')" /></dt><dd class="hf-figure">{{ phone }}</dd></div>
        <div><dt>Correo electrónico<CustomerLinkedVariesMarker label="Correo electrónico" field="email" :values="varies('email')" /></dt><dd>{{ show(customer.email) }}</dd></div>
        <div><dt>Lista de precios<CustomerLinkedVariesMarker label="Lista de precios" field="globalPriceListId" :values="varies('globalPriceListId')" /></dt><dd>{{ show(customer.globalPriceListName) }}</dd></div>
        <div v-if="typeof customer.isTrusted === 'boolean'" data-testid="customer-data-trusted">
          <dt>Cliente de confianza</dt>
          <dd>{{ customer.isTrusted ? 'Sí' : 'No' }}</dd>
        </div>
      </dl>
    </section>

    <section class="customer-section" aria-labelledby="customer-fiscal-title">
      <h2 id="customer-fiscal-title" class="customer-section-title">Datos fiscales</h2>
      <dl v-if="hasFiscal" class="customer-dl">
        <div><dt>Razón social<CustomerLinkedVariesMarker label="Razón social" field="businessName" :values="varies('businessName')" /></dt><dd>{{ show(customer.businessName) }}</dd></div>
        <div><dt>RFC<CustomerLinkedVariesMarker label="RFC" field="rfc" :values="varies('rfc')" /></dt><dd class="hf-figure">{{ show(customer.rfc) }}</dd></div>
        <div><dt>Régimen fiscal<CustomerLinkedVariesMarker label="Régimen fiscal" field="fiscalRegime" :values="varies('fiscalRegime')" /></dt><dd>{{ fiscalRegime }}</dd></div>
        <div><dt>Código postal fiscal<CustomerLinkedVariesMarker label="Código postal fiscal" field="fiscalZipCode" :values="varies('fiscalZipCode')" /></dt><dd class="hf-figure">{{ show(customer.fiscalZipCode) }}</dd></div>
        <div class="md:col-span-2"><dt>Dirección de facturación<CustomerLinkedVariesMarker label="Dirección de facturación" field="billingAddress" :values="varies('billingAddress')" /></dt><dd>{{ billingAddress || EMPTY }}</dd></div>
      </dl>
      <p v-else class="text-[13px] text-[var(--hf-muted)]">Sin datos fiscales.</p>
    </section>

    <section class="customer-section" aria-labelledby="customer-addresses-title">
      <h2 id="customer-addresses-title" class="customer-section-title">
        Direcciones <span class="hf-figure text-[13px] font-medium text-[var(--hf-muted)]">{{ addresses.length }}</span>
      </h2>
      <ul v-if="addresses.length" class="customer-list">
        <li v-for="address in addresses" :key="address.id" :data-testid="`customer-address-${address.id}`">
          <span>{{ address.text }}</span>
          <span v-if="address.references" class="block text-[13px] text-[var(--hf-muted)]">Referencias: {{ address.references }}</span>
          <span v-if="address.carrierPhone" class="block text-[13px] text-[var(--hf-muted)]">
            Teléfono de quien recibe: <span class="hf-figure">{{ address.carrierPhone }}</span>
          </span>
        </li>
      </ul>
      <p v-else class="text-[13px] text-[var(--hf-muted)]">Sin direcciones guardadas.</p>
    </section>

    <section class="customer-section" aria-labelledby="customer-notes-title">
      <h2 id="customer-notes-title" class="customer-section-title">Notas<CustomerLinkedVariesMarker label="Notas" field="comments" :values="varies('comments')" /></h2>
      <p v-if="customer.comments?.trim()" class="whitespace-pre-line text-sm text-[var(--hf-ink)]">{{ customer.comments }}</p>
      <p v-else class="text-[13px] text-[var(--hf-muted)]">Sin notas.</p>
    </section>
  </div>
</template>
