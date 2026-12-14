<script setup lang="ts">
/**
 * linked-customers T2 (board 01 «¿Traer sus datos de Sucursal Norte?», S4, S7; handoff 76 §5.3):
 * after «Es el mismo» (or from the linked panel), bring the linked customer's data field by field.
 * The prefill writes nothing: this dialog shows what would be filled, what stays, what is not
 * brought, and only the chosen values are saved here (PATCH, plus new addresses and pets).
 * Lo que ya tiene este cliente nunca se cambia sin que la persona elija «Usar …». Never sales,
 * balances, credit or debt.
 */
import { computed, reactive, ref, useId, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import HfSegmented from '@/core/shared/components/form/HfSegmented.vue'
import HfSelectableRows from '@/core/shared/components/selection/HfSelectableRows.vue'
import { formatAddress } from '@/core/shared/utils/formatAddress'
import { customerApi } from '../../api/customer.api'
import { customerLinksApi, linkErrorCode } from '../../api/customer-links.api'
import { petApi } from '../../pets/pet.api'
import type { CustomerDetail } from '../../interfaces/customer.types'
import type { CustomerPrefill } from '../../interfaces/customer-links.types'
import {
  addressAlreadyHere,
  buildPrefillRows,
  prefillAddressPayload,
  prefillPatch,
  prefillPetPayload,
  type PrefillRow,
} from '../../utils/linkedPrefill'
import { joinNames, LINKED_FIELD_LABELS, type LinkedValueContext } from '../../utils/linkedCustomers'

const props = withDefaults(
  defineProps<{
    customerId: string
    tenantId: string
    branchName: string
    /** The linked customer's name there. */
    otherName: string
    context?: LinkedValueContext
  }>(),
  { context: () => ({}) },
)

const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ saved: [] }>()

declare const useToast: () => {
  add: (options: { title: string; description?: string; color?: 'success' | 'error' | 'warning' | 'primary' | 'neutral' }) => void
}
const toast = useToast()
const uid = useId()
const isPhone = useMediaQuery('(max-width: 639px)')

type LoadState = 'loading' | 'ready' | 'forbidden' | 'not-linked' | 'error'
const state = ref<LoadState>('loading')
const here = ref<CustomerDetail | null>(null)
const prefill = ref<CustomerPrefill | null>(null)
const herePetNames = ref<Set<string>>(new Set())
const picked = ref<string[]>([])
const conflictChoice = reactive<Record<string, 'keep' | 'use'>>({})
const saving = ref(false)
const failures = ref<string[]>([])
let session = 0

async function load() {
  const current = ++session
  state.value = 'loading'
  failures.value = []
  try {
    const [detail, data, pets] = await Promise.all([
      customerApi.getById(props.customerId),
      customerLinksApi.prefill(props.customerId, props.tenantId),
      petApi.list(props.customerId, 'ACTIVE').catch(() => []),
    ])
    if (current !== session) return
    here.value = detail
    prefill.value = data
    herePetNames.value = new Set(pets.map((pet) => pet.name.trim().toLowerCase()))
    for (const key of Object.keys(conflictChoice)) delete conflictChoice[key]
    // Additions start chosen; an address or pet already here does not.
    picked.value = [
      ...rows.value.filter((row) => row.kind === 'add').map((row) => `field:${row.key}`),
      ...addressItems.value.filter((item) => !item.disabled).map((item) => item.value),
      ...petItems.value.filter((item) => !item.disabled).map((item) => item.value),
    ]
    state.value = 'ready'
  } catch (error) {
    if (current !== session) return
    const status = (error as { response?: { status?: number } })?.response?.status
    state.value = status === 403 ? 'forbidden' : linkErrorCode(error) === 'CUSTOMER_NOT_LINKED' ? 'not-linked' : 'error'
  }
}

watch(
  open,
  (isOpen) => {
    if (isOpen) void load()
    else session++
  },
  { immediate: true },
)

const rows = computed<PrefillRow[]>(() =>
  prefill.value && here.value ? buildPrefillRows(prefill.value, here.value, props.context) : [],
)
const addRows = computed(() => rows.value.filter((row): row is Extract<PrefillRow, { kind: 'add' }> => row.kind === 'add'))
const conflictRows = computed(() => rows.value.filter((row): row is Extract<PrefillRow, { kind: 'conflict' }> => row.kind === 'conflict'))
const redacted = computed(() => rows.value.some((row) => row.kind === 'redacted'))

const fieldItems = computed(() =>
  addRows.value.map((row) => ({ value: `field:${row.key}`, label: row.label, description: row.there, disabled: false })),
)
const addressItems = computed(() =>
  (prefill.value?.addresses ?? []).map((address) => {
    const already = addressAlreadyHere(address, here.value?.addresses ?? [])
    return {
      value: `address:${address.id}`,
      label: 'Dirección',
      description: already ? `${formatAddress(address)} · Ya la tiene` : formatAddress(address),
      disabled: already,
    }
  }),
)
const petItems = computed(() =>
  (prefill.value?.pets ?? []).map((pet) => {
    const already = herePetNames.value.has(pet.name.trim().toLowerCase())
    const species = pet.species === 'DOG' ? 'perro' : pet.species === 'CAT' ? 'gato' : (pet.speciesOther ?? 'otra especie')
    const detail = [species, pet.breed].filter(Boolean).join(', ')
    return {
      value: `pet:${pet.id}`,
      label: 'Mascota',
      description: `${pet.name} (${detail})${already ? ' · Ya tiene una con ese nombre' : ''}`,
      disabled: already,
    }
  }),
)
const selectable = computed(() => [...fieldItems.value, ...addressItems.value, ...petItems.value])
const usedConflicts = computed(() => conflictRows.value.filter((row) => conflictChoice[row.key] === 'use'))
const count = computed(() => picked.value.length + usedConflicts.value.length)
const offered = computed(() => selectable.value.filter((item) => !item.disabled).length + conflictRows.value.length)
const nothingToBring = computed(() => state.value === 'ready' && offered.value === 0)

const submitLabel = computed(() => (count.value === 0 ? 'Traer datos' : count.value === 1 ? 'Traer 1 dato' : `Traer ${count.value} datos`))
const conflictItems = (row: Extract<PrefillRow, { kind: 'conflict' }>) => [
  { value: 'keep', label: `Dejar «${row.here}»` },
  { value: 'use', label: `Usar «${row.there}»` },
]

async function bring() {
  if (saving.value || count.value === 0 || !prefill.value) return
  saving.value = true
  failures.value = []
  const data = prefill.value
  const fields = [
    ...addRows.value.filter((row) => picked.value.includes(`field:${row.key}`)),
    ...usedConflicts.value,
  ].map((row) => ({ key: row.key, value: row.value }))
  const addresses = data.addresses.filter((address) => picked.value.includes(`address:${address.id}`))
  const pets = data.pets.filter((pet) => picked.value.includes(`pet:${pet.id}`))
  const failed: string[] = []
  let done = 0
  if (fields.length) {
    try {
      await customerApi.update(props.customerId, prefillPatch(fields))
      done += fields.length
    } catch {
      failed.push(`No se guardó: ${joinNames(fields.map((field) => LINKED_FIELD_LABELS[field.key]))}. Revisa que sean válidos aquí.`)
    }
  }
  for (const address of addresses) {
    try {
      await customerApi.createAddress(props.customerId, prefillAddressPayload(address))
      done++
    } catch {
      failed.push(`No se agregó la dirección «${formatAddress(address)}».`)
    }
  }
  for (const pet of pets) {
    try {
      await petApi.create(props.customerId, prefillPetPayload(pet))
      done++
    } catch {
      failed.push(`No se agregó la mascota ${pet.name}.`)
    }
  }
  saving.value = false
  if (done > 0) emit('saved')
  if (failed.length) {
    failures.value = failed
    // What was saved is not offered again.
    void load().then(() => (failures.value = failed))
    return
  }
  toast.add({
    title: done === 1 ? 'Se trajo 1 dato' : `Se trajeron ${done} datos`,
    description: `De ${props.otherName} en ${props.branchName}. Ventas, saldos y crédito no cambiaron.`,
    color: 'success',
  })
  open.value = false
}
</script>

<template>
  <UModal
    v-model:open="open"
    class="hf-dialog"
    :title="`Traer datos de ${branchName}`"
    :description="`${otherName} en ${branchName}. Elige qué traer; lo que ya tiene este cliente no cambia sin que lo elijas.`"
    :dismissible="!saving"
    :content="{ class: 'hf-theme hf-ui sm:max-w-xl' }"
    :ui="{ header: 'shrink-0 pe-14 sm:pe-14' }"
  >
    <template #body>
      <div v-if="state === 'loading'" class="flex flex-col gap-2" aria-busy="true">
        <p class="text-sm text-[var(--hf-muted)]" role="status">Leyendo sus datos en {{ branchName }}…</p>
        <USkeleton v-for="n in 3" :key="n" class="h-12 w-full" />
      </div>
      <EmptyState
        v-else-if="state === 'forbidden'"
        kind="forbidden"
        :title="`No puedes ver los clientes de ${branchName}`"
        description="Puedes seguir vinculado, pero no traer sus datos."
      />
      <EmptyState
        v-else-if="state === 'not-linked'"
        :title="`Ya no está vinculado con ${branchName}`"
        description="Vuelve a abrir el cliente para ver con qué sucursales sigue vinculado."
      />
      <EmptyState
        v-else-if="state === 'error'"
        kind="error"
        title="No se pudieron leer sus datos"
        description="Inténtalo de nuevo en un momento."
        action-label="Reintentar"
        @action="load()"
      />
      <EmptyState
        v-else-if="nothingToBring && !redacted"
        :title="`Nada nuevo en ${branchName}`"
        description="Este cliente ya tiene los mismos datos, direcciones y mascotas."
      />
      <form v-else :id="`${uid}-form`" class="flex flex-col gap-5" data-testid="customer-prefill" @submit.prevent="bring">
        <section v-if="conflictRows.length" class="flex flex-col gap-3">
          <h3 class="text-sm font-semibold text-[var(--hf-heading)]">Ya tiene otro valor</h3>
          <div v-for="row in conflictRows" :key="row.key" class="flex flex-col gap-1.5" data-testid="customer-prefill-conflict" :data-field="row.key">
            <span :id="`${uid}-${row.key}`" class="text-[13px] font-semibold text-[var(--hf-ink)]">{{ row.label }}</span>
            <HfSegmented
              :model-value="conflictChoice[row.key] ?? 'keep'"
              :items="conflictItems(row)"
              :labelledby="`${uid}-${row.key}`"
              :columns="isPhone ? 1 : 2"
              @update:model-value="conflictChoice[row.key] = $event as 'keep' | 'use'"
            />
          </div>
        </section>

        <section v-if="selectable.length" class="flex flex-col gap-2">
          <h3 :id="`${uid}-add`" class="text-sm font-semibold text-[var(--hf-heading)]">Se agrega a este cliente</h3>
          <HfSelectableRows
            v-model="picked"
            :items="selectable"
            :labelledby="`${uid}-add`"
            :count-label="(n: number) => `${n} de ${selectable.filter((item) => !item.disabled).length} se traen`"
          />
        </section>

        <p v-if="redacted" class="flex items-start gap-1.5 text-[13px] text-[var(--hf-muted)]">
          <UIcon name="i-lucide-lock" class="mt-px size-4 shrink-0" aria-hidden="true" />
          Su teléfono no se muestra: no puedes ver teléfonos de clientes en {{ branchName }}.
        </p>
        <p class="flex items-start gap-1.5 text-[13px] text-[var(--hf-muted)]">
          <UIcon name="i-lucide-wallet" class="mt-px size-4 shrink-0" aria-hidden="true" />
          Nunca se traen ventas, saldos, crédito ni deuda: cada sucursal lleva los suyos.
        </p>
        <p v-if="count === 0" :id="`${uid}-none`" class="text-[13px] text-[var(--hf-muted)]" data-testid="customer-prefill-none">
          Elige qué traer: marca un dato o «Usar …» donde ya tiene otro valor.
        </p>
        <div v-if="failures.length" class="flex flex-col gap-1 text-[13px] font-medium text-[var(--hf-danger)]" role="alert">
          <p v-for="line in failures" :key="line" class="flex items-start gap-1.5">
            <UIcon name="i-lucide-circle-alert" class="mt-px size-4 shrink-0" aria-hidden="true" />
            {{ line }}
          </p>
        </div>
      </form>
    </template>

    <template #footer>
      <div class="flex w-full justify-end gap-3">
        <UButton
          :label="state === 'ready' && !(nothingToBring && !redacted) ? 'Cancelar' : 'Cerrar'"
          color="neutral"
          variant="outline"
          class="justify-center"
          :disabled="saving"
          @click="open = false"
        />
        <UButton
          v-if="state === 'ready' && !(nothingToBring && !redacted)"
          :label="submitLabel"
          type="submit"
          :form="`${uid}-form`"
          color="primary"
          icon="i-lucide-download"
          class="hf-primary-control justify-center"
          :loading="saving"
          :disabled="count === 0"
          :aria-describedby="count === 0 ? `${uid}-none` : undefined"
          data-testid="customer-prefill-submit"
        />
      </div>
    </template>
  </UModal>
</template>
