<script setup lang="ts">
/**
 * Cash registers list + create / activate.
 *
 * Presentational: the parent owns the query and the commands. Loading, error,
 * empty and access states are explicit; "Abrir caja" is offered only for an
 * active register and only when the identity may open sessions. A register that
 * cannot be opened has no name button and no whole-row click.
 */
import { computed, ref, useTemplateRef, watch } from 'vue'
import ConfirmModal from '@/core/shared/components/ConfirmModal.vue'
import AppDataTable from '@/core/shared/components/DataTable/AppDataTable.vue'
import RowActionsMenu, { type RowAction } from '@/core/shared/components/RowActionsMenu.vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { useClickableRow } from '@/core/shared/composables/useClickableRow'
import { useTablePreferences } from '@/core/shared/composables/useTablePreferences'
import type { TableColumn } from '@/core/shared/types/table.types'
import type { CashRegister } from '../interfaces/cash.types'

const props = withDefaults(
  defineProps<{
    registers: CashRegister[]
    selectedRegisterId?: string | null
    loading?: boolean
    error?: boolean
    canCreate?: boolean
    canUpdate?: boolean
    canOpen?: boolean
    creating?: boolean
    updating?: boolean
    /** The last refused create/rename/activate, e.g. a duplicate name (CAJA-04). */
    errorMessage?: string | null
  }>(),
  {
    selectedRegisterId: null,
    loading: false,
    error: false,
    canCreate: false,
    canUpdate: false,
    canOpen: false,
    creating: false,
    updating: false,
    errorMessage: null,
  },
)

const emit = defineEmits<{
  select: [registerId: string]
  create: [name: string]
  update: [id: string, payload: { name?: string; isActive?: boolean }]
  refresh: []
}>()

const columns: TableColumn<CashRegister, unknown>[] = [
  { id: 'name', header: 'Caja', enableSorting: false },
  { id: 'status', header: 'Estado', enableSorting: false },
  {
    id: 'actions',
    header: 'Acciones',
    enableSorting: false,
    meta: { class: { th: 'w-16', td: 'w-16 text-right' } },
  },
]

// Column layout saved per user in this browser (order, pins, widths, visibility, density).
const layout = useTablePreferences({
  persistKey: 'pos-cash-registers',
  columnIds: columns.map((column) => column.id ?? ''),
})
const { columnOrder, columnPinning, columnSizing, columnVisibility, density } = layout

const root = useTemplateRef<HTMLElement>('root')
const newName = ref('')
const formError = ref<string | null>(null)

const data = computed(() => [...props.registers])
const emptyState = computed(() => ({
  title: 'Aún no hay cajas',
  description: 'Crea la primera para operar.',
  ...(props.canCreate ? { actionLabel: 'Crear caja' } : {}),
}))

const isSelected = (register: CashRegister) => props.selectedRegisterId === register.id
const isOpenable = (register: CashRegister) => props.canOpen && register.isActive
const statusOf = (register: CashRegister) => ({
  label: register.isActive ? 'Activa' : 'Inactiva',
  tone: register.isActive ? ('success' as const) : ('neutral' as const),
})

function actionsFor(register: CashRegister): RowAction[] {
  return [
    ...(isOpenable(register) && !isSelected(register)
      ? [{ key: 'open', label: 'Abrir caja', icon: 'i-lucide-door-open' }]
      : []),
    ...(props.canUpdate
      ? [
          {
            key: 'rename',
            label: 'Cambiar nombre',
            icon: 'i-lucide-pencil',
            disabled: props.updating,
          },
          {
            key: 'toggle',
            label: register.isActive ? 'Desactivar' : 'Activar',
            icon: register.isActive ? 'i-lucide-power-off' : 'i-lucide-power',
            disabled: props.updating,
          },
        ]
      : []),
  ]
}

function open(register: CashRegister) {
  if (isOpenable(register) && !isSelected(register)) emit('select', register.id)
}

/** CAJA-24: deactivating is confirmed; activating is harmless and immediate. */
const deactivating = ref<CashRegister | null>(null)
const deactivateOpen = computed({
  get: () => deactivating.value !== null,
  set: (value: boolean) => {
    if (!value) deactivating.value = null
  },
})

function confirmDeactivate() {
  const register = deactivating.value
  deactivating.value = null
  if (register) emit('update', register.id, { isActive: false })
}

/** CAJA-24: rename in place (the API accepts `name` on update). */
const renaming = ref<CashRegister | null>(null)
const renameValue = ref('')
const renameError = ref<string | null>(null)

function startRename(register: CashRegister) {
  renaming.value = register
  renameValue.value = register.name
  renameError.value = null
}

function submitRename() {
  const register = renaming.value
  if (!register) return
  const name = renameValue.value.trim()
  if (!name) {
    renameError.value = 'Ingresa un nombre para la caja.'
    return
  }
  renameError.value = null
  if (name !== register.name) emit('update', register.id, { name })
  pendingRename.value = name !== register.name
  if (!pendingRename.value) renaming.value = null
}

function onAction(key: string, register: CashRegister) {
  if (key === 'open') open(register)
  else if (key === 'rename') startRename(register)
  else if (key === 'toggle') {
    if (register.isActive) deactivating.value = register
    else emit('update', register.id, { isActive: true })
  }
}

/**
 * CAJA-04: the name stays until the command settles without an error (the error
 * lands a few microtasks after `creating` drops, hence the macrotask).
 */
const pendingCreate = ref(false)
const pendingRename = ref(false)
watch(
  () => props.creating,
  (now, before) => {
    if (!before || now || !pendingCreate.value) return
    setTimeout(() => {
      pendingCreate.value = false
      if (!props.errorMessage) newName.value = ''
    }, 0)
  },
)
watch(
  () => props.updating,
  (now, before) => {
    if (!before || now || !pendingRename.value) return
    setTimeout(() => {
      pendingRename.value = false
      if (!props.errorMessage) renaming.value = null
    }, 0)
  },
)

function focusCreate() {
  root.value?.querySelector<HTMLInputElement>('[data-testid="cash-register-name-input"]')?.focus()
}

function submitCreate() {
  const name = newName.value.trim()
  if (!name) {
    formError.value = 'Ingresa un nombre para la caja.'
    return
  }
  formError.value = null
  pendingCreate.value = true
  emit('create', name)
}

const { rowProps } = useClickableRow<CashRegister>(open, { focusable: false })
</script>

<template>
  <section ref="root" class="cash-list-section" data-testid="cash-registers-panel">
    <header class="cash-list-header">
      <h2 class="cash-list-title">Cajas</h2>
    </header>

    <form
      v-if="canCreate"
      class="flex flex-wrap items-end gap-2"
      data-testid="cash-register-create-form"
      @submit.prevent="submitCreate"
    >
      <UFormField label="Nombre de la nueva caja" class="min-w-56 flex-1">
        <UInput
          v-model="newName"
          class="w-full"
          placeholder="Caja principal"
          data-testid="cash-register-name-input"
        />
      </UFormField>
      <UButton
        type="submit"
        color="neutral"
        variant="outline"
        class="min-h-11"
        :loading="creating"
        data-testid="cash-register-create-submit"
      >
        Crear caja
      </UButton>
      <p v-if="formError" class="w-full text-xs text-error" data-testid="cash-register-form-error">
        {{ formError }}
      </p>
      <p
        v-if="errorMessage && !renaming"
        class="w-full text-xs text-error"
        role="alert"
        data-testid="cash-register-command-error"
      >
        {{ errorMessage }}
      </p>
    </form>

    <form
      v-if="renaming"
      class="flex flex-wrap items-end gap-2"
      data-testid="cash-register-rename-form"
      @submit.prevent="submitRename"
    >
      <UFormField :label="`Nuevo nombre de ${renaming.name}`" class="min-w-56 flex-1">
        <UInput
          v-model="renameValue"
          class="w-full"
          data-testid="cash-register-rename-input"
        />
      </UFormField>
      <UButton
        type="submit"
        class="min-h-11"
        :loading="updating"
        data-testid="cash-register-rename-submit"
      >
        Guardar nombre
      </UButton>
      <UButton
        type="button"
        color="neutral"
        variant="ghost"
        class="min-h-11"
        @click="renaming = null"
      >
        Cancelar
      </UButton>
      <p
        v-if="renameError || errorMessage"
        class="w-full text-xs text-error"
        role="alert"
        data-testid="cash-register-rename-error"
      >
        {{ renameError ?? errorMessage }}
      </p>
    </form>

    <ConfirmModal
      v-model:open="deactivateOpen"
      :title="deactivating ? `¿Desactivar ${deactivating.name}?` : 'Desactivar caja'"
      description="Ya no se podrá abrir un turno en esta caja hasta que la actives de nuevo. Sus sesiones y cortes se conservan."
      confirm-label="Desactivar caja"
      confirm-color="error"
      @confirm="confirmDeactivate"
    />

    <AppDataTable
      v-model:column-order="columnOrder"
      v-model:column-pinning="columnPinning"
      v-model:column-sizing="columnSizing"
      v-model:column-visibility="columnVisibility"
      v-model:density="density"
      :persist-layout="true"
      :show-toolbar="false"
      :columns="columns"
      :data="data"
      :loading="loading"
      :error="error"
      error-message="No se pudieron cargar las cajas"
      :empty-state="emptyState"
      :row-open="canOpen ? open : undefined"
      display-mode="auto"
      mobile-render="cards"
      class="hf-data-table cash-table-surface"
      @refresh="emit('refresh')"
      @empty-action="focusCreate"
      @reset-columns="layout.reset"
    >
      <template #name-cell="{ row }">
        <button
          v-if="isOpenable(row.original)"
          type="button"
          class="hf-row-primary cash-row-link"
          :data-testid="`cash-register-open-${row.original.id}`"
          @click="open(row.original)"
        >
          {{ row.original.name }}
        </button>
        <span v-else class="hf-row-primary cash-row-link" data-testid="cash-register-name">{{
          row.original.name
        }}</span>
        <span v-if="isSelected(row.original)" class="hf-row-secondary">Seleccionada</span>
      </template>
      <template #status-cell="{ row }">
        <StatusBadge
          v-bind="statusOf(row.original)"
          :data-testid="`cash-register-status-${row.original.id}`"
        />
      </template>
      <template #actions-header><span class="sr-only">Acciones</span></template>
      <template #actions-cell="{ row }">
        <RowActionsMenu
          :actions="actionsFor(row.original)"
          :row-label="row.original.name"
          @select="onAction($event, row.original)"
        />
      </template>

      <template #mobile-card="{ row }">
        <article v-bind="rowProps(row)" class="cash-card">
          <div class="cash-card-heading">
            <div class="cash-card-title">
              <button
                v-if="isOpenable(row)"
                type="button"
                class="hf-row-primary cash-row-link"
                :data-testid="`cash-register-open-${row.id}`"
                @click="open(row)"
              >
                {{ row.name }}
              </button>
              <span v-else class="hf-row-primary cash-row-link" data-testid="cash-register-name">{{
                row.name
              }}</span>
              <span v-if="isSelected(row)" class="hf-row-secondary">Seleccionada</span>
            </div>
            <RowActionsMenu
              class="cash-card-menu"
              :actions="actionsFor(row)"
              :row-label="row.name"
              @select="onAction($event, row)"
            />
          </div>
          <div class="cash-card-meta">
            <StatusBadge
              v-bind="statusOf(row)"
              :data-testid="`cash-register-status-${row.id}`"
            />
          </div>
        </article>
      </template>
    </AppDataTable>
  </section>
</template>
