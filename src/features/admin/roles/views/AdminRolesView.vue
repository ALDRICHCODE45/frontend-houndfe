<script setup lang="ts">
import { computed, ref } from 'vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { AppDataTable, SortableHeader } from '@/core/shared/components/DataTable'
import ConfirmModal from '@/core/shared/components/ConfirmModal.vue'
import RowActionsMenu, { type RowAction } from '@/core/shared/components/RowActionsMenu.vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import { useServerTable } from '@/core/shared/composables/useServerTable'
import { adminRoleQueryKeys, usersQueryKeys } from '@/core/shared/constants/query-keys'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { rolesApi } from '../api/roles.api'
import { useRoleColumns } from '../composables/useRoleColumns'
import type { RoleFormValues } from '../composables/useRoleForm'
import type { RoleTableRow } from '../interfaces/role.types'
import RoleUpsertSlideover from '../components/RoleUpsertSlideover.vue'
import RolePermissionsSlideover from '../components/RolePermissionsSlideover.vue'
import AdminMobileCard from '../../shared/components/AdminMobileCard.vue'
import { noMatchTitleFor } from '../../shared/utils/list-state.utils'
import { countOf } from '../../shared/utils/plural.utils'
import {
  roleActionError,
  roleDeleteDescription,
  roleHoldersNote,
  roleSaveError,
} from '../utils/role-feedback.utils'
import {
  canGrantAll,
  permissionCode,
  readActorPermissions,
} from '../../shared/utils/rank.utils'
import type { RoleDetail } from '../interfaces/role.types'
import '../styles/roles-visual.css'

// Nuxt UI auto-imports `useToast`.
declare const useToast: () => {
  add: (options: {
    title: string
    description?: string
    color?: 'success' | 'error' | 'warning' | 'primary' | 'neutral'
  }) => void
}
const toast = useToast()

const queryClient = useQueryClient()
const authStore = useAuthStore()
const tenantId = computed(() => authStore.currentTenantId)
const { columns } = useRoleColumns()

const {
  pagination,
  sorting,
  globalFilter,
  columnPinning,
  columnVisibility,
  columnOrder,
  columnSizing,
  density,
  resetLayout,
  data,
  totalCount,
  pageCount,
  isLoading,
  isFetching,
  isError,
  refresh,
  pageSizeOptions,
  showingFrom,
  showingTo,
} = useServerTable<RoleTableRow>({
  queryKey: () => adminRoleQueryKeys.paginated(tenantId.value),
  queryFn: (params) => rolesApi.getPaginated(params),
  defaultPageSize: 10,
  persistKey: 'admin-roles',
  defaultSorting: [{ id: 'name', desc: false }],
})

const rolesErrorMessage = 'No se pudieron cargar los roles'

const isCreateOpen = ref(false)
const isEditOpen = ref(false)
const isPermissionsOpen = ref(false)
const permissionsReadonly = ref(false)
const selectedRole = ref<RoleTableRow | null>(null)
// A failed save keeps the panel open and says why (ADMIN-SISTEMA-04).
const createError = ref<{ name: string | null; form: string | null }>({ name: null, form: null })
const editError = ref<{ name: string | null; form: string | null }>({ name: null, form: null })
const noError = () => ({ name: null, form: null })
const confirmState = ref({
  open: false,
  title: 'Eliminar rol',
  description: '',
  onConfirm: () => {},
})

function openConfirm(title: string, description: string, onConfirm: () => void) {
  confirmState.value = { open: true, title, description, onConfirm }
}

function handleConfirm() {
  confirmState.value.onConfirm()
  confirmState.value.open = false
}

function invalidateRoles() {
  return queryClient.invalidateQueries({ queryKey: adminRoleQueryKeys.paginated(tenantId.value) })
}

function toTableRow(role: RoleDetail): RoleTableRow {
  const now = new Date().toISOString()
  return {
    id: role.id,
    name: role.name,
    description: role.description ?? null,
    isSystem: Boolean(role.isSystem),
    permissionCount: role.permissions?.length ?? 0,
    permissionCodes: (role.permissions ?? []).map(permissionCode),
    userCount: 0,
    createdAt: role.createdAt ?? now,
    updatedAt: role.updatedAt ?? now,
  }
}

function openCreate() {
  createError.value = noError()
  isCreateOpen.value = true
}

const createMutation = useMutation({
  mutationFn: rolesApi.create,
  onSuccess: async (role: RoleDetail) => {
    isCreateOpen.value = false
    createError.value = noError()
    // A role without permissions gives access to nothing: go straight to them (ROLES-12).
    toast.add({ title: 'Rol creado', description: 'Ahora elige qué puede hacer este rol.', color: 'success' })
    selectedRole.value = toTableRow(role)
    permissionsReadonly.value = false
    isPermissionsOpen.value = true
    await invalidateRoles()
  },
  onError: (err: unknown) => {
    createError.value = roleSaveError(err)
  },
})

const editMutation = useMutation({
  mutationFn: (payload: { roleId: string; values: RoleFormValues }) =>
    rolesApi.update(payload.roleId, payload.values),
  onSuccess: async () => {
    isEditOpen.value = false
    selectedRole.value = null
    editError.value = noError()
    toast.add({ title: 'Cambios guardados', color: 'success' })
    await invalidateRoles()
  },
  onError: (err: unknown) => {
    editError.value = roleSaveError(err)
  },
})

const deleteMutation = useMutation({
  mutationFn: rolesApi.remove,
  onSuccess: async () => {
    toast.add({ title: 'Rol eliminado', color: 'success' })
    await invalidateRoles()
  },
  onError: (err: unknown) => {
    toast.add({
      title: 'No se pudo eliminar el rol',
      description: roleActionError(err, 'Intenta de nuevo en un momento.'),
      color: 'error',
    })
  },
})

const permissionsMutation = useMutation({
  mutationFn: (payload: { roleId: string; permissionIds: string[] }) =>
    rolesApi.assignPermissions(payload.roleId, { permissionIds: payload.permissionIds }),
  onSuccess: async () => {
    isPermissionsOpen.value = false
    selectedRole.value = null
    toast.add({ title: 'Permisos guardados', color: 'success' })
    await invalidateRoles()
    // Role permission changes alter who is an assignable driver (ADR-5) and who
    // is an assignable notification recipient. Invalidate both user slots so the
    // delivery-route DriverPicker and RecipientSelect pick up the new permissions
    // immediately (no page refresh needed).
    await queryClient.invalidateQueries({ queryKey: usersQueryKeys.assignableDrivers() })
    await queryClient.invalidateQueries({ queryKey: usersQueryKeys.assignable() })
  },
  onError: (err: unknown) => {
    toast.add({
      title: 'No se guardaron los permisos',
      description: roleActionError(err, 'Intenta de nuevo en un momento.'),
      color: 'error',
    })
  },
})

const isSubmitting = computed(
  () =>
    createMutation.isPending.value ||
    editMutation.isPending.value ||
    deleteMutation.isPending.value ||
    permissionsMutation.isPending.value,
)

const canCreateRole = computed(() => authStore.userCan('create', 'Role'))
const canUpdateRole = computed(() => authStore.userCan('update', 'Role'))
const canDeleteRole = computed(() => authStore.userCan('delete', 'Role'))
// «Ver roles» promises the permissions too (ROLES-10): read-only editor.
const canReadRole = computed(() => authStore.userCan('read', 'Role'))

// Handoff 51 §4e: editing, renaming or deleting a role that holds a permission you
// lack answers 403 INSUFFICIENT_RANK; granting one you lack too. Inferred only when
// both your codes and the role's codes are known.
const ROLE_ABOVE_YOU =
  'Este rol tiene permisos que tú no tienes, así que no puedes cambiarlo ni eliminarlo.'
const actor = computed(() => readActorPermissions(authStore))
/** Codes the editor may grant; `null` = no limit (super admin or unknown). */
const heldPermissionCodes = computed(() =>
  actor.value.isSuperAdmin || !actor.value.codes ? null : [...actor.value.codes],
)
function isRoleAboveYou(role: RoleTableRow | null) {
  return !!role?.permissionCodes && !canGrantAll(role.permissionCodes, actor.value)
}
const permissionsLockedReason = computed(() =>
  permissionsReadonly.value && isRoleAboveYou(selectedRole.value) ? ROLE_ABOVE_YOU : '',
)
// L9: removing permissions, renaming or deleting also needs to outrank every other holder.
// The list has no holder permissions, so only warn (super admins bypass the rule).
const selectedHoldersNote = computed(() =>
  actor.value.isSuperAdmin || !selectedRole.value ? '' : roleHoldersNote(selectedRole.value.userCount),
)
const canChangeRole = (role: RoleTableRow) => canUpdateRole.value && !isRoleAboveYou(role)

function openRow(role: RoleTableRow) {
  if (canChangeRole(role)) openEdit(role)
  else viewPermissions(role)
}

function openEdit(role: RoleTableRow) {
  if (!canChangeRole(role)) return
  selectedRole.value = role
  editError.value = noError()
  isEditOpen.value = true
}

function openPermissions(role: RoleTableRow) {
  if (!canChangeRole(role)) return
  selectedRole.value = role
  permissionsReadonly.value = false
  isPermissionsOpen.value = true
}

function viewPermissions(role: RoleTableRow) {
  if (!canReadRole.value && !canUpdateRole.value) return
  selectedRole.value = role
  permissionsReadonly.value = true
  isPermissionsOpen.value = true
}

async function handleDelete(role: RoleTableRow) {
  if (!canDeleteRole.value || isRoleAboveYou(role)) return

  if (role.isSystem) {
    window.alert('No se puede eliminar un rol del sistema.')
    return
  }

  openConfirm('Eliminar rol', roleDeleteDescription(role), () => {
    void deleteMutation.mutateAsync(role.id).catch(() => {})
  })
}

// Defensive UX: the destructive entry is hidden for system roles. The
// window.alert block in handleDelete stays as the last line of defense, but
// the menu no longer advertises an action the user can never perform.
// A role above you (handoff 51 §4e) only offers «Ver permisos».
function actionsFor(role: RoleTableRow): RowAction[] {
  const above = isRoleAboveYou(role)
  return [
    ...(canUpdateRole.value && !above
      ? [
          { key: 'edit', label: 'Editar', icon: 'i-lucide-pencil' },
          { key: 'permissions', label: 'Permisos', icon: 'i-lucide-shield-check' },
        ]
      : canReadRole.value || canUpdateRole.value
        ? [{ key: 'view-permissions', label: 'Ver permisos', icon: 'i-lucide-shield' }]
        : []),
    ...(canDeleteRole.value && !role.isSystem && !above
      ? [{ key: 'delete', label: 'Eliminar…', icon: 'i-lucide-trash-2', destructive: true }]
      : []),
  ]
}

function handleRowAction(key: string, role: RoleTableRow) {
  if (key === 'edit') openEdit(role)
  else if (key === 'permissions') openPermissions(role)
  else if (key === 'view-permissions') viewPermissions(role)
  else if (key === 'delete') void handleDelete(role)
}

const rowOpen = computed(() =>
  canUpdateRole.value ? openRow : canReadRole.value ? viewPermissions : undefined,
)

const searchTerm = computed(() => globalFilter.value.trim())
const noMatchTitle = computed(() => noMatchTitleFor(searchTerm.value))
const emptyState = computed(() => ({
  title: 'Aún no hay roles',
  description: 'Aquí aparecerán los roles que crees.',
  ...(canCreateRole.value ? { actionLabel: 'Crear rol', actionIcon: 'i-lucide-shield-plus' } : {}),
}))

function clearFilters() {
  globalFilter.value = ''
}
</script>

<template>
  <div class="hf-theme hf-ui roles-visual flex w-full min-w-0 flex-col gap-6 md:px-6 lg:px-10">
    <RoleUpsertSlideover
      v-model:open="isCreateOpen"
      mode="create"
      :loading="isSubmitting"
      :name-error="createError.name"
      :form-error="createError.form"
      @create="(values) => { createError = noError(); createMutation.mutate(values) }"
    />

    <RoleUpsertSlideover
      v-model:open="isEditOpen"
      mode="edit"
      :role="selectedRole"
      :loading="isSubmitting"
      :name-error="editError.name"
      :form-error="editError.form"
      :holders-note="selectedHoldersNote"
      @edit="(values) => { editError = noError(); selectedRole && editMutation.mutate({ roleId: selectedRole.id, values }) }"
    />

    <RolePermissionsSlideover
      v-model:open="isPermissionsOpen"
      :role="selectedRole"
      :loading="isSubmitting"
      :readonly="permissionsReadonly"
      :held-permission-codes="heldPermissionCodes"
      :locked-reason="permissionsLockedReason"
      :holders-note="selectedHoldersNote"
      @save="permissionsMutation.mutate"
    />

    <ConfirmModal
      :open="confirmState.open"
      :title="confirmState.title"
      :description="confirmState.description"
      confirm-label="Eliminar"
      confirm-color="error"
      :loading="deleteMutation.isPending.value"
      :ui="{ content: 'hf-theme hf-ui hf-form-overlay roles-form-portal' }"
      @update:open="confirmState.open = $event"
      @confirm="handleConfirm"
    />

    <header class="hf-page-header">
      <h1 class="hf-page-title">Roles</h1>
    </header>

    <UCard
      :ui="{ body: 'p-0 sm:p-0' }"
      class="hf-table-surface w-full min-w-0 max-w-full overflow-hidden shadow-sm"
    >
      <div class="hf-table-content w-full min-w-0 px-3 py-3 sm:px-4 sm:py-4">
        <AppDataTable
          v-model:sorting="sorting"
          v-model:pagination="pagination"
          v-model:global-filter="globalFilter"
          v-model:column-pinning="columnPinning"
          v-model:column-visibility="columnVisibility"
          v-model:column-order="columnOrder"
          v-model:column-sizing="columnSizing"
          v-model:density="density"
          :persist-layout="true"
          :columns="columns"
          :data="data"
          :loading="isLoading"
          :fetching="isFetching"
          :error="isError"
          :error-message="rolesErrorMessage"
          :empty-state="emptyState"
          :filtered="searchTerm !== ''"
          :no-match-title="noMatchTitle"
          :page-count="pageCount"
          :total-count="totalCount"
          :showing-from="showingFrom"
          :showing-to="showingTo"
          :page-size-options="pageSizeOptions"
          :row-open="rowOpen"
          display-mode="auto"
          mobile-render="cards"
          search-placeholder="Buscar rol..."
          :show-add-button="canCreateRole"
          add-button-text="Crear rol"
          add-button-icon="i-lucide-shield-plus"
          empty="No se encontraron roles"
          class="hf-data-table"
          portal-class="hf-theme hf-ui roles-list-portal"
          pagination-portal-class="hf-theme hf-ui roles-list-portal"
          @add="openCreate"
          @empty-action="openCreate"
          @clear-filters="clearFilters"
          @refresh="refresh"
          @reset-columns="resetLayout"
        >
          <template #name-header="{ column }">
            <SortableHeader :column="column" label="Rol" />
          </template>

          <template #permissionCount-header="{ column }">
            <SortableHeader :column="column" label="Permisos" />
          </template>

          <template #userCount-header="{ column }">
            <SortableHeader :column="column" label="Usuarios" />
          </template>

          <template #createdAt-header="{ column }">
            <SortableHeader :column="column" label="Creación" />
          </template>

          <template #name-cell="{ row }">
            <button
              v-if="canUpdateRole"
              type="button"
              class="hf-row-primary text-left"
              data-testid="role-name"
              @click="openRow(row.original)"
            >
              {{ row.original.name }}
            </button>
            <button
              v-else-if="canReadRole"
              type="button"
              class="hf-row-primary text-left"
              data-testid="role-name"
              @click="viewPermissions(row.original)"
            >
              {{ row.original.name }}
            </button>
            <span v-else class="hf-row-primary" data-testid="role-name">{{
              row.original.name
            }}</span>
            <span v-if="row.original.description" class="hf-row-secondary">{{
              row.original.description
            }}</span>
          </template>

          <template #type-cell="{ row }">
            <StatusBadge
              :label="row.original.isSystem ? 'Sistema' : 'Personalizado'"
              :tone="row.original.isSystem ? 'info' : 'neutral'"
              aria-prefix="Tipo:"
            />
          </template>

          <template #permissionCount-cell="{ row }">
            <span class="hf-figure">{{ row.original.permissionCount }}</span>
          </template>

          <template #userCount-cell="{ row }">
            <span class="hf-figure">{{ row.original.userCount }}</span>
          </template>

          <template #createdAt-cell="{ row }">
            <span class="text-sm text-muted">{{ formatShortDateTime(row.original.createdAt) }}</span>
          </template>

          <template #actions-header><span class="sr-only">Acciones</span></template>

          <template #actions-cell="{ row }">
            <RowActionsMenu
              :actions="actionsFor(row.original)"
              :row-label="row.original.name"
              portal-class="roles-list-portal"
              @select="handleRowAction($event, row.original)"
            />
          </template>

          <template #mobile-card="{ row }">
            <AdminMobileCard
              :item="row"
              :label="row.name"
              :actions="actionsFor(row)"
              :openable="canUpdateRole || canReadRole"
              portal-class="roles-list-portal"
              test-id="role-card"
              @open="(role) => (canUpdateRole ? openRow(role) : viewPermissions(role))"
              @action="handleRowAction"
            >
              <template v-if="row.description" #secondary>{{ row.description }}</template>
              <template #badges>
                <StatusBadge
                  :label="row.isSystem ? 'Sistema' : 'Personalizado'"
                  :tone="row.isSystem ? 'info' : 'neutral'"
                  aria-prefix="Tipo:"
                />
              </template>
              <template #footer>
                <span class="hf-figure">{{ countOf(row.permissionCount, 'permiso', 'permisos') }} · {{ countOf(row.userCount, 'usuario', 'usuarios') }}</span>
                <span>{{ formatShortDateTime(row.createdAt) }}</span>
              </template>
            </AdminMobileCard>
          </template>
        </AppDataTable>
      </div>
    </UCard>
  </div>
</template>
