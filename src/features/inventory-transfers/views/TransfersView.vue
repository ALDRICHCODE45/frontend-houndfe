<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { confirmLeave, useLeaveGuard } from '@/core/shared/composables/useLeaveGuard'
import ToolbarSelectFilter from '@/core/shared/components/DataTable/ToolbarSelectFilter.vue'
import { useStaleTransferCount, useTransferSettings, useTransfers } from '../composables/useTransfers'
import { useTransferCommands } from '../composables/useTransferCommands'
import type { BranchTransfer, TransferRole, TransferSettings, TransferStatus } from '../interfaces/transfer.types'
import { statusItems } from '../utils/transfer-presentation'
import { daysText, plural, transfersText } from '../utils/plural'
import { transferCommandMessage } from '../utils/transfer-errors'
import TransferList from '../components/TransferList.vue'
import TransferPanel from '../components/TransferPanel.vue'
import TransferSettingsForm from '../components/TransferSettingsForm.vue'
import '@/features/procurement/purchase-orders/styles/purchase-orders-visual.css'
import '../styles/transfers.css'

// Handoff 71 §11 and design 01 «Bandeja»: tabs Enviados / Por recibir / Todos, a status filter and «Atorados en
// «Enviado»». Tab, filters and the open transfer live in the URL so notifications and the kardex can link here.
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const context = computed(() => {
  const canReadSettings = auth.userCan('read', 'BranchTransferSettings')
  return {
    userId: auth.user?.id ?? '', tenantId: auth.currentTenantId ?? '', ready: auth.authPhase === 'authenticated' && auth.permissionsLoaded,
    canRead: auth.userCan('read', 'BranchTransfer'), canCreate: auth.userCan('create', 'BranchTransfer'), canSend: auth.userCan('send', 'BranchTransfer'),
    canCancel: auth.userCan('cancel', 'BranchTransfer'), canReceive: auth.userCan('receive', 'BranchTransfer'), canResolve: auth.userCan('resolve', 'BranchTransfer'),
    canReadProduct: auth.userCan('read', 'Product'), canReadSettings, canUpdateSettings: canReadSettings && auth.userCan('update', 'BranchTransferSettings'),
  }
})
const ROLES: TransferRole[] = ['sent', 'incoming', 'all']
const STATUSES = statusItems.map(item => item.value)
const queryText = (key: string) => typeof route.query[key] === 'string' ? route.query[key] as string : ''
const role = computed<TransferRole>(() => ROLES.includes(queryText('vista') as TransferRole) ? queryText('vista') as TransferRole : 'all')
const status = computed<TransferStatus | undefined>(() => STATUSES.includes(queryText('estado') as TransferStatus) ? queryText('estado') as TransferStatus : undefined)
const stale = computed(() => queryText('atorados') === '1')
function setQuery(patch: Record<string, string | undefined>) {
  const next: Record<string, string> = {}
  for (const [key, value] of Object.entries({ ...route.query, ...patch })) if (typeof value === 'string' && value) next[key] = value
  void router.push({ query: next })
}

const list = useTransfers(context, () => ({ role: role.value, status: status.value, stale: stale.value }))
const { items, total, counts, hasNext, hasPrevious, isLoading, isFetching, error } = list
const staleQuery = useStaleTransferCount(context, role)
const staleCount = staleQuery.count
const settingsQuery = useTransferSettings(() => ({ ...context.value, canRead: context.value.canReadSettings }))
const settings = settingsQuery.settings
const now = shallowRef(new Date())

const tabs: { value: TransferRole; label: string }[] = [{ value: 'sent', label: 'Enviados' }, { value: 'incoming', label: 'Por recibir' }, { value: 'all', label: 'Todos' }]
// §3.4: counts ignore filters and pagination, so every tab shows its total; without them only the active one.
function tabCount(value: TransferRole): number | null {
  const current = counts.value
  if (current) return value === 'sent' ? current.sent : value === 'incoming' ? current.incoming : current.sent + current.incoming
  return value === role.value && total.value ? total.value : null
}
function pickTab(value: TransferRole) { setQuery({ vista: value === 'all' ? undefined : value, atorados: stale.value ? '1' : undefined }) }
function onTabsKey(event: KeyboardEvent) {
  const index = tabs.findIndex(tab => tab.value === role.value)
  const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
  if (!step) return
  event.preventDefault()
  const next = tabs[(index + step + tabs.length) % tabs.length]!
  pickTab(next.value)
  void Promise.resolve().then(() => (document.getElementById(`transfer-tab-${next.value}`) as HTMLElement | null)?.focus())
}
const statusFilter = computed({
  get: () => status.value ?? 'ALL',
  set: (value: string) => setQuery({ estado: value === 'ALL' ? undefined : value }),
})
const statusFilterItems = [{ label: 'Todos', value: 'ALL' }, ...statusItems]
function toggleStale() { setQuery({ atorados: stale.value ? undefined : '1' }) }
const filtered = computed(() => Boolean(status.value) || stale.value)
function clearFilters() { setQuery({ estado: undefined, atorados: undefined }) }

// The warning strip says what to do, for the branch that looks (design 01).
const staleText = computed(() => {
  const count = staleCount.value
  // §3.4: staleDays comes with the list (read:BranchTransfer); the settings are the fallback for an older backend.
  const value = list.staleDays.value ?? staleQuery.staleDays.value ?? settings.value?.staleDays ?? null
  const days = value !== null ? `más de ${daysText(value)}` : 'varios días'
  const head = `${transfersText(count)} ${plural(count, 'lleva', 'llevan')} ${days} en «Enviado».`
  const advice = role.value === 'incoming'
    ? 'Si ya llegaron, recíbelos para que el stock aparezca aquí.'
    : role.value === 'sent' ? 'Pide a la sucursal que los reciba, o cancela el envío para regresar el stock.'
      : 'Recibe los que ya llegaron; los que enviaste puedes cancelarlos para regresar el stock.'
  return { head, advice }
})
const emptyCopy = computed(() => {
  if (role.value === 'incoming') return { title: 'No tienes traspasos por recibir', description: 'Cuando otra sucursal te envíe mercancía, aparece aquí y te llega el aviso «Traspaso por recibir».' }
  if (role.value === 'sent') return { title: 'Esta sucursal no ha enviado traspasos', description: 'Arma un traspaso para mandar mercancía a otra sucursal. El stock sale hasta que lo envías.' }
  return { title: 'Aún no hay traspasos', description: 'Lo que envías y lo que te envían otras sucursales aparece aquí.' }
})

// The open transfer: ?traspaso=<id>, or «nuevo» for a new draft.
const selected = computed(() => queryText('traspaso') || null)
// Verify H1: a new draft that gets its id keeps the same panel mounted (its send must not be aborted mid-flight), so
// the adopted id keeps the key the panel had as «nuevo».
const adopted = shallowRef<string | null>(null)
const panelKey = computed(() => selected.value !== null && selected.value === adopted.value ? 'nuevo' : selected.value ?? '')
const panelId = computed(() => selected.value === 'nuevo' ? null : selected.value)
const panelLocked = shallowRef(false)
const panelDirty = shallowRef(false)
const panelOpen = computed({ get: () => selected.value !== null, set: value => { if (!value) void closePanel() } })
function openTransfer(transfer: Pick<BranchTransfer, 'id'>) { now.value = new Date(); setQuery({ traspaso: transfer.id }) }
function createTransfer() { setQuery({ traspaso: 'nuevo' }) }
async function closePanel() {
  if (panelLocked.value || (panelDirty.value && !(await confirmLeave()))) return
  panelDirty.value = false
  adopted.value = null
  setQuery({ traspaso: undefined })
}
function onCreated(id: string) { adopted.value = id; void router.replace({ query: { ...route.query, traspaso: id } }) }
function onClosed() { panelDirty.value = false; panelLocked.value = false; adopted.value = null; setQuery({ traspaso: undefined }) }
// Verify M2: a branch or session change closes the open transfer and the settings of the previous branch.
watch(() => [context.value.userId, context.value.tenantId], () => {
  panelDirty.value = false
  panelLocked.value = false
  settingsDirty.value = false
  settingsOpenState.value = false
  if (selected.value !== null) onClosed()
})

// Settings slideover: read with read:, saved with update:BranchTransferSettings.
const settingsCommands = useTransferCommands(() => ({ ...context.value, canCreate: false, canSend: false, canCancel: false, canReceive: false, canResolve: false }))
const settingsOpenState = shallowRef(false)
const settingsDirty = shallowRef(false)
const settingsNotice = shallowRef('')
const settingsMessage = computed(() => transferCommandMessage(settingsCommands.error.value, settingsCommands.hasUncertainResult.value, 'settings'))
const settingsLocked = computed(() => settingsCommands.isPending.value || settingsCommands.hasUncertainResult.value)
const settingsOpen = computed({ get: () => settingsOpenState.value, set: value => { if (value) settingsOpenState.value = true; else void closeSettings() } })
function openSettings() { settingsNotice.value = ''; settingsCommands.clearFeedback(); settingsOpenState.value = true }
async function closeSettings() {
  if (settingsLocked.value || (settingsDirty.value && !(await confirmLeave()))) return
  settingsDirty.value = false
  settingsOpenState.value = false
}
async function saveSettings(input: TransferSettings) {
  const outcome = await settingsCommands.updateSettings(input)
  if (outcome.status === 'applied') { settingsDirty.value = false; settingsNotice.value = 'Configuración guardada.'; void settingsQuery.refresh() }
  else if (outcome.status === 'rejected') void settingsQuery.refresh()
}
async function retrySettings() {
  const outcome = await settingsCommands.retry()
  if (outcome.status === 'applied') { settingsDirty.value = false; settingsNotice.value = 'Configuración guardada.' }
}
const subtitle = computed(() => role.value === 'incoming'
  ? 'Mercancía entre tus sucursales. Lo que te envían aparece en «Por recibir».'
  : 'Mercancía entre tus sucursales. Lo que envías sale de tu stock al enviarlo.')
useLeaveGuard(() => panelLocked.value || panelDirty.value || settingsDirty.value)
</script>

<template>
  <div class="hf-theme hf-ui purchase-orders-page tr-page md:px-10">
    <div class="tr-page-header">
      <header class="hf-page-header">
        <h1 class="hf-page-title">Traspasos</h1>
        <p class="hf-page-subtitle">{{ subtitle }}</p>
      </header>
    </div>
    <p v-if="!context.ready || !context.canRead" role="status">No tienes acceso a los traspasos de esta sucursal.</p>
    <template v-else>
      <div class="hf-views tr-tabs">
        <div role="tablist" aria-label="Traspasos" class="hf-views__tabs" @keydown="onTabsKey">
          <button v-for="tab in tabs" :id="`transfer-tab-${tab.value}`" :key="tab.value" type="button" role="tab" class="hf-views__tab" :data-testid="`transfer-tab-${tab.value}`"
            :aria-selected="tab.value === role ? 'true' : 'false'" :tabindex="tab.value === role ? 0 : -1" aria-controls="transfer-list" @click="pickTab(tab.value)">
            <span class="hf-views__name">{{ tab.label }}</span>
            <span v-if="tabCount(tab.value) !== null" class="hf-views__count">{{ tabCount(tab.value) }}</span>
          </button>
        </div>
      </div>
      <UCard id="transfer-list" role="tabpanel" :aria-labelledby="`transfer-tab-${role}`" :ui="{ body: 'p-0 sm:p-0' }" class="hf-table-surface w-full min-w-0 max-w-full overflow-hidden shadow-sm">
        <div class="hf-table-content w-full min-w-0 px-3 py-3 sm:px-4 sm:py-4">
          <TransferList :items="items" :loading="isLoading" :fetching="isFetching" :error="!!error" :filtered="filtered" :can-create="context.canCreate"
            :empty-title="emptyCopy.title" :empty-description="emptyCopy.description" :now="now"
            @refresh="list.refresh" @open="openTransfer" @create="createTransfer" @clear-filters="clearFilters">
            <template #filters>
              <button type="button" data-testid="transfer-stale-filter" class="tr-stale-chip" :aria-pressed="stale ? 'true' : 'false'" @click="toggleStale">
                <UIcon :name="stale ? 'i-lucide-check' : 'i-lucide-clock'" aria-hidden="true" />Atorados en «Enviado» · {{ staleCount }}
              </button>
              <ToolbarSelectFilter v-model="statusFilter" :items="statusFilterItems" label="Estado" portal-class="hf-theme hf-ui purchase-orders-portal" test-id="transfer-status-filter" />
            </template>
            <template #actions>
              <UButton v-if="context.canReadSettings" data-testid="open-transfer-settings" type="button" color="neutral" variant="outline" icon="i-lucide-sliders-horizontal" @click="openSettings">Configuración</UButton>
              <UButton v-if="context.canCreate" data-testid="new-transfer" class="hf-primary-control" icon="i-lucide-plus" @click="createTransfer">Nuevo traspaso</UButton>
            </template>
            <template v-if="staleCount > 0" #above>
              <p data-testid="transfer-stale-strip" class="tr-stale-strip" role="status"><UIcon name="i-lucide-triangle-alert" aria-hidden="true" /><span><strong>{{ staleText.head }}</strong> {{ staleText.advice }}</span></p>
            </template>
          </TransferList>
          <div v-if="hasNext || hasPrevious" class="tr-pager" aria-label="Páginas de traspasos">
            <span>{{ transfersText(total) }} · más recientes primero</span>
            <span class="tr-pager-actions">
              <UButton type="button" color="neutral" variant="outline" :disabled="!hasPrevious || isFetching" @click="list.back">Anterior</UButton>
              <UButton type="button" color="neutral" variant="outline" :disabled="!hasNext || isFetching" @click="list.next">Siguiente</UButton>
            </span>
          </div>
        </div>
      </UCard>
    </template>
    <USlideover v-model:open="panelOpen" :title="panelId ? 'Traspaso' : 'Nuevo traspaso'" description="Armar, enviar, recibir o resolver un traspaso entre sucursales." :dismissible="!panelLocked"
      :ui="{ content: 'hf-theme hf-ui hf-form-overlay purchase-orders-portal max-w-6xl' }">
      <template #content>
        <TransferPanel v-if="selected !== null" :key="panelKey" :transfer-id="panelId" :context="context" @close="closePanel" @closed="onClosed" @created="onCreated"
          @locked="panelLocked = $event" @dirty="panelDirty = $event" />
      </template>
    </USlideover>
    <USlideover v-model:open="settingsOpen" title="Configuración de traspasos" description="Folio, días para atorado y qué pasa al recibir en esta sucursal." :dismissible="!settingsLocked"
      :ui="{ content: 'hf-theme hf-ui hf-form-overlay purchase-orders-portal max-w-2xl' }">
      <template #body>
        <p v-if="settingsNotice" role="status" class="order-notice">{{ settingsNotice }}</p>
        <div v-if="settingsMessage" role="alert" class="order-warning">{{ settingsMessage }}<UButton v-if="settingsCommands.hasUncertainResult.value" type="button" color="neutral" variant="outline" :disabled="settingsCommands.isPending.value" @click="retrySettings">Reintentar</UButton></div>
        <p v-if="!settings" role="status">Consultando configuración…</p>
        <TransferSettingsForm v-else :key="settings.version" :settings="settings" :can-update="context.canUpdateSettings" :branch-name="auth.currentTenant?.name ?? ''" :disabled="settingsLocked"
          @save="saveSettings" @dirty="settingsDirty = $event" @discard="closeSettings" />
      </template>
    </USlideover>
  </div>
</template>
