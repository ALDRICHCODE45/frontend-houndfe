<script setup lang="ts">
import { onBeforeUnmount, onMounted, shallowRef } from 'vue'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import { suppliersApi } from '../api/suppliers.api'
import type { SupplierHistoryEntry, SupplierHistoryEvent } from '../interfaces/supplier.types'
// COMPRAS-20: who changed what and when. The parent mounts one per opened supplier, so a reopen reads it again.
const props = defineProps<{ supplierId: string }>()
const HISTORY_LIMIT = 200
const eventLabels: Record<SupplierHistoryEvent, string> = { CREATED: 'Creado', UPDATED: 'Editado', ARCHIVED: 'Archivado', REACTIVATED: 'Reactivado', DELETED: 'Eliminado' }
const fieldLabels: Record<string, string> = { displayName: 'nombre', termsText: 'condiciones', contactName: 'contacto', phone: 'teléfono', email: 'correo', status: 'estado' }
const items = shallowRef<SupplierHistoryEntry[]>([])
const loading = shallowRef(false)
const failed = shallowRef(false)
let controller: AbortController | null = null
async function load() {
  controller?.abort()
  const current = new AbortController()
  controller = current
  loading.value = true
  failed.value = false
  try {
    const history = await suppliersApi.history(props.supplierId, current.signal)
    if (controller === current) items.value = history.items
  } catch {
    if (controller === current && !current.signal.aborted) failed.value = true
  } finally {
    if (controller === current) loading.value = false
  }
}
// Archiving or reactivating already says the status changed; the other fields are listed.
function describeEntry(entry: SupplierHistoryEntry): string {
  const statusEvent = entry.event === 'ARCHIVED' || entry.event === 'REACTIVATED'
  const fields = entry.changedFields.filter(field => !(statusEvent && field === 'status')).map(field => fieldLabels[field] ?? field)
  const who = entry.actor?.displayName ?? 'un usuario que ya no existe'
  return `${eventLabels[entry.event] ?? 'Cambio'}${fields.length && entry.event !== 'CREATED' ? ` (${fields.join(', ')})` : ''} por ${who} el ${formatShortDateTime(entry.occurredAt)}`
}
onMounted(load)
onBeforeUnmount(() => { controller?.abort(); controller = null })
</script>

<template>
  <section data-testid="supplier-history" class="supplier-history" aria-labelledby="supplier-history-title">
    <h3 id="supplier-history-title">Historial</h3>
    <p v-if="loading" role="status" class="supplier-history-muted">Consultando historial…</p>
    <div v-else-if="failed" role="alert" class="supplier-history-error">
      No se pudo consultar el historial.
      <button type="button" class="supplier-history-retry" @click="load">Reintentar</button>
    </div>
    <p v-else-if="!items.length" class="supplier-history-muted">Sin movimientos registrados.</p>
    <template v-else>
      <ol class="supplier-history-list">
        <li v-for="entry in items" :key="entry.version">{{ describeEntry(entry) }}</li>
      </ol>
      <p v-if="items.length >= HISTORY_LIMIT" class="supplier-history-muted">Se muestran los {{ HISTORY_LIMIT }} movimientos más recientes.</p>
    </template>
  </section>
</template>

<style scoped>
.supplier-history { display: grid; gap: 12px; border-top: 1px solid var(--hf-border); padding-top: 20px; margin-top: 24px; overflow-wrap: anywhere; }
.supplier-history h3 { font-size: 14px; font-weight: 600; }
.supplier-history-list { display: grid; gap: 8px; font-size: 14px; }
.supplier-history-muted { color: var(--hf-muted); font-size: 13px; }
.supplier-history-error { color: var(--hf-warning); background: var(--hf-warning-soft); padding: 12px; border-radius: 6px; }
.supplier-history-retry { display: block; margin-top: 12px; min-height: 44px; padding: 8px 12px; border: 1px solid var(--hf-field-border); border-radius: 6px; background: var(--hf-surface); color: var(--hf-ink); font: inherit; }
.supplier-history-retry:focus-visible { outline: 2px solid var(--hf-focus); outline-offset: 2px; }
</style>
