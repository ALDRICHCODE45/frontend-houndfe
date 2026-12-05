<script setup lang="ts">
/**
 * DeliveryZonesPanel — the «Zonas» tab of Envíos (ODD shipping-settings T2,
 * S1/S7): zones list with search, type and active filters; create, edit,
 * reactivate and deactivate with manage:DeliveryZone (read-only otherwise).
 * A save that hits a pending validation opens that validation (L7).
 *
 * Audit ENVIOS-04: the PUT creates OR replaces, so «Nueva zona» first asks
 * `GET /delivery-zones/:zipCode`. When the code already has a zone the user is
 * warned and offered «Editar la zona existente»; replacing it only happens after
 * an explicit «Reemplazar zona». If the check fails nothing is saved.
 */
import { computed, shallowRef } from 'vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { readApiErrorEnvelope } from '@/core/shared/utils/api-error-envelope'
import { deliveryZonesApi } from '../api/deliveryZones.api'
import { useRouter } from 'vue-router'
import ToolbarSelectFilter from '@/core/shared/components/DataTable/ToolbarSelectFilter.vue'
import { ZONE_VALIDATIONS_PATH } from '@/app/navigation/navigation.registry'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { DEFAULT_ZONE_ACTIVE, useDeliveryZones, type ZoneActiveFilter } from '../composables/useDeliveryZones'
import { useSessionLogout } from '../composables/useSessionLogout'
import { useZoneCommands } from '../composables/useZoneCommands'
import type { DeliveryZone, DeliveryZoneType } from '../interfaces/delivery-zone.types'
import { mapZoneWriteError } from '../utils/zoneErrors'
import { buildZoneUpsertBody, draftFromZone, emptyZoneDraft, ZONE_TYPE_LABELS, type ZoneDraft, type ZoneFieldErrors } from '../utils/zoneForm'
import DeliveryZoneForm from './DeliveryZoneForm.vue'
import DeliveryZoneList from './DeliveryZoneList.vue'

const auth = useAuthStore()
const router = useRouter()
const logout = useSessionLogout()
const canManage = computed(() => auth.userCan('manage', 'DeliveryZone'))

const list = useDeliveryZones()
const { search, type, active, pagination, filtered, zones, totalCount, pageCount, isLoading, isFetching, error } = list
const { upsert, deactivate } = useZoneCommands()

const typeItems = [
  { label: 'Todos', value: 'ALL' },
  ...(Object.keys(ZONE_TYPE_LABELS) as DeliveryZoneType[]).map((value) => ({ label: ZONE_TYPE_LABELS[value], value })),
]
const activeItems = [
  { label: 'Activas', value: 'ACTIVE' },
  { label: 'Inactivas', value: 'INACTIVE' },
  { label: 'Todas', value: 'ALL' },
]
const typeFilter = computed({
  get: () => type.value ?? 'ALL',
  set: (value: string) => { type.value = value === 'ALL' ? undefined : (value as DeliveryZoneType) },
})
const activeFilter = computed({
  get: () => active.value,
  set: (value: string) => { active.value = value as ZoneActiveFilter },
})
const activeFilterCount = computed(() => (type.value ? 1 : 0) + (active.value !== DEFAULT_ZONE_ACTIVE ? 1 : 0))

const notice = shallowRef('')

// ── Form ────────────────────────────────────────────────────────────────────
const formOpen = shallowRef(false)
const formKey = shallowRef(0)
const editing = shallowRef<DeliveryZone | null>(null)
const formInitial = shallowRef<ZoneDraft>(emptyZoneDraft())
const serverErrors = shallowRef<ZoneFieldErrors>({})
const serverMessage = shallowRef('')

const formTitle = computed(() => {
  if (!editing.value) return 'Nueva zona'
  return editing.value.isActive ? `Zona ${editing.value.zipCode}` : `Reactivar zona ${editing.value.zipCode}`
})
const submitLabel = computed(() => {
  if (!editing.value) return 'Crear zona'
  return editing.value.isActive ? 'Guardar cambios' : 'Reactivar zona'
})

function openForm(zone: DeliveryZone | null) {
  if (!canManage.value) return
  editing.value = zone
  formInitial.value = zone ? draftFromZone(zone) : emptyZoneDraft()
  serverErrors.value = {}
  serverMessage.value = ''
  notice.value = ''
  formKey.value++
  formOpen.value = true
}

// ── ENVIOS-04: a new zone over an existing postal code ─────────────────────────────
const existing = shallowRef<{ zone: DeliveryZone; draft: ZoneDraft } | null>(null)
const checking = shallowRef(false)
const existingOpen = computed({
  get: () => existing.value !== null,
  set: (open: boolean) => { if (!open && !upsert.isPending.value) existing.value = null },
})
const existingSummary = computed(() => {
  const zone = existing.value?.zone
  if (!zone) return ''
  const place = [zone.neighborhood, zone.municipality].filter(Boolean).join(', ')
  const charge = zone.surchargeCents !== null ? ` ${formatCentsMXN(zone.surchargeCents)}` : ''
  return [place || null, `${ZONE_TYPE_LABELS[zone.type]}${charge}`, zone.isActive ? 'Activa' : 'Inactiva']
    .filter(Boolean)
    .join(' · ')
})

/** The zone already saved for this code, `null` when there is none (404); throws when the check fails. */
async function findExisting(zipCode: string): Promise<DeliveryZone | null> {
  try {
    return await deliveryZonesApi.get(zipCode)
  } catch (err) {
    if (readApiErrorEnvelope(err).status === 404) return null
    throw err
  }
}

async function save(draft: ZoneDraft) {
  serverErrors.value = {}
  serverMessage.value = ''
  if (!editing.value) {
    const zipCode = draft.zipCode.trim()
    checking.value = true
    try {
      const zone = await findExisting(zipCode)
      if (zone) {
        existing.value = { zone, draft }
        return
      }
    } catch (err) {
      if (readApiErrorEnvelope(err).status === 401) return logout()
      serverMessage.value = 'No se pudo comprobar si el código postal ya tiene zona. Intenta de nuevo.'
      return
    } finally {
      checking.value = false
    }
  }
  await write(draft)
}

function editExisting() {
  const zone = existing.value?.zone
  existing.value = null
  if (zone) openForm(zone)
}

async function replaceExisting() {
  const pending = existing.value
  if (!pending) return
  existing.value = null
  await write(pending.draft)
}

async function write(draft: ZoneDraft) {
  serverErrors.value = {}
  serverMessage.value = ''
  const zipCode = draft.zipCode.trim()
  try {
    await upsert.mutateAsync({ zipCode, body: buildZoneUpsertBody(draft) })
    formOpen.value = false
    notice.value = editing.value?.isActive ? `Zona ${zipCode} guardada.` : editing.value ? `Zona ${zipCode} reactivada.` : `Zona ${zipCode} creada.`
  } catch (err) {
    const mapped = mapZoneWriteError(err)
    if (mapped.kind === 'validation-pending') {
      formOpen.value = false
      void router.push({ path: ZONE_VALIDATIONS_PATH, query: { validation: mapped.validationId } })
      return
    }
    if (mapped.kind === 'logout') return logout()
    serverErrors.value = mapped.fieldErrors
    serverMessage.value = mapped.message
  }
}

// ── Deactivate ──────────────────────────────────────────────────────────────
const deactivateTarget = shallowRef<DeliveryZone | null>(null)
const deactivateMessage = shallowRef('')
const deactivateOpen = computed({
  get: () => deactivateTarget.value !== null,
  set: (open: boolean) => { if (!open && !deactivate.isPending.value) deactivateTarget.value = null },
})
function askDeactivate(zone: DeliveryZone) {
  if (!canManage.value) return
  notice.value = ''
  deactivateMessage.value = ''
  deactivateTarget.value = zone
}
async function confirmDeactivate() {
  const target = deactivateTarget.value
  if (!target) return
  try {
    await deactivate.mutateAsync(target.zipCode)
    deactivateTarget.value = null
    notice.value = `Zona ${target.zipCode} desactivada.`
  } catch (err) {
    const mapped = mapZoneWriteError(err)
    if (mapped.kind === 'logout') return logout()
    if (mapped.kind === 'reload') {
      deactivateTarget.value = null
      notice.value = mapped.message
      void list.refetch()
      return
    }
    deactivateMessage.value = mapped.message
  }
}
</script>

<template>
  <section class="delivery-zones" aria-label="Zonas de entrega">
    <p v-if="notice" role="status" class="zone-notice">{{ notice }}</p>
    <UCard :ui="{ body: 'p-0 sm:p-0' }" class="hf-table-surface w-full min-w-0 max-w-full overflow-hidden shadow-sm">
      <div class="hf-table-content w-full min-w-0 px-3 py-3 sm:px-4 sm:py-4">
        <DeliveryZoneList
          v-model:search="search"
          v-model:pagination="pagination"
          :zones="zones"
          :can-manage="canManage"
          :loading="isLoading"
          :fetching="isFetching"
          :error="!!error"
          :filtered="filtered"
          :total-count="totalCount"
          :page-count="pageCount"
          :active-filter-count="activeFilterCount"
          @edit="openForm"
          @deactivate="askDeactivate"
          @create="openForm(null)"
          @refresh="list.refetch()"
          @clear-filters="list.clearFilters()"
        >
          <template #filters>
            <ToolbarSelectFilter v-model="typeFilter" :items="typeItems" label="Tipo" portal-class="hf-theme hf-ui delivery-zones-portal" test-id="zone-type-filter" />
            <ToolbarSelectFilter v-model="activeFilter" :items="activeItems" label="Estado" portal-class="hf-theme hf-ui delivery-zones-portal" test-id="zone-active-filter" />
          </template>
          <template v-if="canManage" #actions>
            <UButton data-testid="zone-create" class="hf-primary-control" icon="i-lucide-plus" @click="openForm(null)">Nueva zona</UButton>
          </template>
        </DeliveryZoneList>
      </div>
    </UCard>

    <USlideover
      v-model:open="formOpen"
      :title="formTitle"
      :dismissible="!upsert.isPending.value"
      :ui="{ content: 'hf-theme hf-ui hf-form-overlay delivery-zones-portal' }"
    >
      <template #body>
        <DeliveryZoneForm
          v-if="formOpen"
          :key="formKey"
          :initial="formInitial"
          :editing="editing !== null"
          :submit-label="submitLabel"
          :saving="upsert.isPending.value || checking"
          :server-errors="serverErrors"
          :server-message="serverMessage"
          @submit="save"
        />
      </template>
    </USlideover>

    <UModal
      v-model:open="existingOpen"
      :title="existing ? `El código postal ${existing.zone.zipCode} ya tiene una zona` : ''"
      :ui="{ content: 'hf-theme hf-ui delivery-zones-portal' }"
    >
      <template #body>
        <div data-testid="zone-exists-warning" class="zone-confirm-text">
          <p><strong>El código postal {{ existing?.zone.zipCode }} ya tiene una zona:</strong> {{ existingSummary }}.</p>
          <p class="zone-confirm-note">Si creas la zona nueva, reemplaza a la existente con los datos que escribiste. Para cambiarla, mejor edítala.</p>
        </div>
      </template>
      <template #footer>
        <div class="zone-confirm-actions">
          <UButton variant="ghost" color="error" data-testid="zone-exists-replace" @click="replaceExisting">Reemplazar zona</UButton>
          <UButton class="hf-primary-control" icon="i-lucide-pencil" data-testid="zone-exists-edit" @click="editExisting">Editar la zona existente</UButton>
        </div>
      </template>
    </UModal>

    <UModal
      v-model:open="deactivateOpen"
      :title="deactivateTarget ? `¿Desactivar la zona ${deactivateTarget.zipCode}?` : ''"
      :dismissible="!deactivate.isPending.value"
      :ui="{ content: 'hf-theme hf-ui delivery-zones-portal' }"
    >
      <template #body>
        <p class="zone-confirm-text">
          La zona {{ deactivateTarget?.zipCode }} deja de usarse: el próximo cliente de este código postal abrirá una validación nueva. Puedes reactivarla después.
        </p>
        <p v-if="deactivateMessage" role="alert" class="zone-confirm-alert">{{ deactivateMessage }}</p>
      </template>
      <template #footer>
        <div class="zone-confirm-actions">
          <UButton variant="outline" color="neutral" :disabled="deactivate.isPending.value" @click="deactivateTarget = null">Cancelar</UButton>
          <UButton color="error" icon="i-lucide-power-off" data-testid="zone-deactivate-confirm" :loading="deactivate.isPending.value" @click="confirmDeactivate">Desactivar</UButton>
        </div>
      </template>
    </UModal>
  </section>
</template>

<style scoped>
.delivery-zones { display: grid; gap: 16px; min-width: 0; color: var(--hf-ink); }
.zone-notice { border-radius: 6px; background: var(--hf-active-soft); color: var(--hf-ink); padding: 12px 16px; }
.zone-confirm-text { color: var(--hf-ink); font-size: 14px; }
.zone-confirm-note { margin-top: 8px; color: var(--hf-muted); font-size: 13px; }
.zone-confirm-alert { margin-top: 12px; border: 1px solid var(--hf-danger-border); border-radius: 6px; background: var(--hf-danger-soft); color: var(--hf-danger); padding: 12px; font-size: 14px; }
.zone-confirm-actions { display: flex; width: 100%; justify-content: flex-end; gap: 8px; }
</style>
