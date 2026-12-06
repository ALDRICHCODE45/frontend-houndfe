<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { adminRoleQueryKeys } from '@/core/shared/constants/query-keys'
import { rolesApi } from '../api/roles.api'
import { useRolePermissions } from '../composables/useRolePermissions'
import {
  getPermissionDescriptionOrFallback,
  getPermissionLabel,
  getSubjectLabel,
} from '../i18n/permissions'
import type { GroupedPermissions, RoleTableRow } from '../interfaces/role.types'
import {
  HfSelectableRows,
  type HfSelectableRowItem,
} from '@/core/shared/components/selection'
import { GRANT_FORBIDDEN } from '../../shared/utils/rank.utils'
import '../styles/roles-visual.css'

const props = withDefaults(
  defineProps<{
    role: RoleTableRow | null
    loading?: boolean
    /** «Ver roles» without «Editar roles»: see the permissions, change nothing (ROLES-10). */
    readonly?: boolean
    /**
     * Handoff 51 §4e: `action:Subject` codes the current user holds. Others cannot be
     * granted (403 INSUFFICIENT_RANK). `null` = no limit (super admin, or unknown).
     */
    heldPermissionCodes?: readonly string[] | null
    /** Why the role is read-only for you (it has permissions you lack). */
    lockedReason?: string
    /** Handoff 51 §4e (L9): removing permissions is checked against the other holders. */
    holdersNote?: string
  }>(),
  {
    role: null,
    loading: false,
    readonly: false,
    heldPermissionCodes: null,
    lockedReason: '',
    holdersNote: '',
  },
)

const open = defineModel<boolean>('open', { required: true })

const emit = defineEmits<{
  save: [payload: { roleId: string; permissionIds: string[] }]
}>()

const groupedPermissions = ref<GroupedPermissions>({})

const permissionsQuery = useQuery({
  queryKey: adminRoleQueryKeys.permissions(),
  queryFn: () => rolesApi.getPermissionsGrouped(),
  enabled: computed(() => open.value),
})

const {
  search,
  filteredAreas,
  selectedPermissionIds,
  selectedCount,
  totalPermissions,
  isSubjectExpanded,
  toggleSubjectExpanded,
  isPermissionSelected,
  setSelectedPermissions,
  selectAll,
  clearAll,
  expandAll,
} = useRolePermissions(() => groupedPermissions.value)

watch(
  () => permissionsQuery.data.value,
  (value) => {
    if (value) groupedPermissions.value = value
  },
  { immediate: true },
)

watch(
  () => open.value,
  async (isOpen) => {
    if (!isOpen || !props.role) return

    const [roleDetail, permissions] = await Promise.all([
      rolesApi.getById(props.role.id),
      permissionsQuery.refetch(),
    ])

    if (permissions.data) {
      groupedPermissions.value = permissions.data
    }

    const permissionCodeToId = new Map<string, string>()

    Object.entries(groupedPermissions.value).forEach(([subject, permissionsBySubject]) => {
      permissionsBySubject.forEach((permission) => {
        permissionCodeToId.set(`${subject}:${permission.action}`, permission.id)
      })
    })

    const selectedIds = roleDetail.permissions
      .map((permission) => permissionCodeToId.get(`${permission.subject}:${permission.action}`))
      .filter((value): value is string => Boolean(value))

    setSelectedPermissions(selectedIds)
  },
)

const heldSet = computed(() =>
  props.heldPermissionCodes ? new Set(props.heldPermissionCodes) : null,
)
function canGrant(subject: string, action: string) {
  return !heldSet.value || heldSet.value.has(`${action}:${subject}`)
}
const permissionIdToCode = computed(() => {
  const map = new Map<string, string>()
  for (const [subject, permissions] of Object.entries(groupedPermissions.value)) {
    for (const permission of permissions) map.set(permission.id, `${permission.action}:${subject}`)
  }
  return map
})
/** Some listed permission cannot be granted by you: say why once, above the list. */
const hasUngrantable = computed(
  () =>
    !props.readonly &&
    !!heldSet.value &&
    [...permissionIdToCode.value.values()].some((code) => !heldSet.value!.has(code)),
)

/** «Seleccionar todo» adds only what you can grant; nothing already selected is dropped. */
function selectAllGrantable() {
  if (props.readonly) return
  const before = new Set(selectedPermissionIds.value)
  selectAll()
  const held = heldSet.value
  if (!held) return
  setSelectedPermissions(
    [...selectedPermissionIds.value].filter((id) => {
      const code = permissionIdToCode.value.get(id)
      return before.has(id) || (code !== undefined && held.has(code))
    }),
  )
}

function handleSave() {
  if (!props.role || props.readonly) return
  emit('save', {
    roleId: props.role.id,
    permissionIds: Array.from(selectedPermissionIds.value),
  })
}

function handleClose() {
  open.value = false
}

function getCode(subject: string, action: string) {
  return `${subject.toLowerCase()}:${action}`
}

type SubjectPermissions = readonly { id: string; action: string }[]

function toRows(subject: string, permissions: SubjectPermissions): HfSelectableRowItem[] {
  return permissions.map((permission) => {
    const grantable = canGrant(subject, permission.action) || isPermissionSelected(permission.id)
    return {
      value: permission.id,
      label: getPermissionLabel(subject, permission.action),
      description: grantable
        ? getPermissionDescriptionOrFallback(subject, permission.action)
        : GRANT_FORBIDDEN,
      ...(grantable ? {} : { disabled: true }),
    }
  })
}

function permissionAction(permissions: SubjectPermissions, id: string) {
  return permissions.find((permission) => permission.id === id)?.action ?? ''
}

function selectedIn(permissions: SubjectPermissions) {
  return permissions.filter((permission) => isPermissionSelected(permission.id)).map((p) => p.id)
}

/** Replace the selection of the listed (visible) permissions; every other id stays. */
function setSubjectSelection(permissions: SubjectPermissions, ids: string[]) {
  if (props.readonly) return
  const next = new Set(selectedPermissionIds.value)
  for (const permission of permissions) next.delete(permission.id)
  for (const id of ids) next.add(id)
  setSelectedPermissions([...next])
}
</script>

<template>
  <USlideover
    v-model:open="open"
    :title="readonly ? 'Permisos del rol' : 'Asignar permisos'"
    :description="
      readonly
        ? `Lo que puede hacer el rol ${role?.name ?? ''}. Solo lectura.`
        : `Selecciona permisos para el rol ${role?.name ?? ''}`
    "
    side="right"
    inset
    :ui="{ content: '!max-w-2xl hf-theme hf-ui hf-form-overlay roles-form-portal' }"
  >
    <template #body>
      <div class="roles-perm">
        <p v-if="readonly && lockedReason" role="status" class="roles-perm-empty" data-testid="roles-perm-locked">{{ lockedReason }}</p>
        <p v-if="!readonly && holdersNote" class="roles-perm-empty" data-testid="roles-perm-holders">{{ holdersNote }}</p>
        <p v-if="hasUngrantable" class="roles-perm-empty" data-testid="roles-perm-grant-hint">
          {{ GRANT_FORBIDDEN }}: aparecen desactivados.
        </p>
        <UInput
          v-model="search"
          icon="i-lucide-search"
          placeholder="Buscar permisos…"
          aria-label="Buscar permisos"
          class="w-full"
        />

        <!-- Three equal buttons on a phone so «Deseleccionar todo» does not drop to its own line (ROLES-13). -->
        <div class="roles-perm-toolbar">
          <UButton
            label="Expandir todo"
            color="neutral"
            variant="outline"
            size="sm"
            @click="expandAll"
          />
          <UButton
            v-if="!readonly"
            label="Seleccionar todo"
            color="neutral"
            variant="outline"
            size="sm"
            @click="selectAllGrantable"
          />
          <UButton
            v-if="!readonly"
            label="Deseleccionar todo"
            color="neutral"
            variant="ghost"
            size="sm"
            @click="clearAll"
          />
        </div>

        <p v-if="filteredAreas.length === 0" class="roles-perm-empty">
          Ningún permiso coincide con «{{ search }}».
        </p>

        <!-- ROLES-04: modules grouped by area, in the same order as the menu. -->
        <section
          v-for="area in filteredAreas"
          :key="area.id"
          class="roles-perm-area"
          data-testid="roles-perm-area"
          :aria-labelledby="`roles-perm-area-${area.id}`"
        >
          <h3 :id="`roles-perm-area-${area.id}`" class="roles-perm-area__title">{{ area.label }}</h3>
          <div class="roles-perm-subjects">
            <section
              v-for="[subject, permissions] in area.subjects"
              :key="subject"
              class="roles-perm-subject"
            >
              <button
                :id="`roles-perm-head-${subject}`"
                type="button"
                class="roles-perm-subject__head"
                :aria-expanded="isSubjectExpanded(subject)"
                :aria-controls="`roles-perm-body-${subject}`"
                @click="toggleSubjectExpanded(subject)"
              >
                <span class="roles-perm-subject__title">{{ getSubjectLabel(subject) }}</span>
                <span
                  class="roles-perm-subject__count hf-figure"
                  :class="{ 'is-some': selectedIn(permissions).length > 0 }"
                >
                  {{ selectedIn(permissions).length }} de {{ permissions.length }}
                </span>
                <UIcon
                  name="i-lucide-chevron-down"
                  class="roles-perm-subject__chevron"
                  aria-hidden="true"
                />
              </button>

              <div
                v-if="isSubjectExpanded(subject)"
                :id="`roles-perm-body-${subject}`"
                class="roles-perm-subject__body"
              >
                <HfSelectableRows
                  :items="toRows(subject, permissions)"
                  :model-value="selectedIn(permissions)"
                  :label="`Permisos de ${getSubjectLabel(subject)}`"
                  :group-label="`Todos los permisos de ${getSubjectLabel(subject)}`"
                  :count-label="false"
                  :disabled="readonly"
                  @update:model-value="setSubjectSelection(permissions, $event)"
                >
                  <template #option="{ item }">
                    <span class="roles-perm-option__label">{{ item.label }}</span>
                    <span class="hf-selectable-rows__desc">{{ item.description }}</span>
                    <code class="roles-perm-option__code">{{ getCode(subject, permissionAction(permissions, item.value)) }}</code>
                  </template>
                </HfSelectableRows>
              </div>
            </section>
          </div>
        </section>
      </div>
    </template>

    <template #footer>
      <div
        class="flex flex-col sm:flex-row items-start sm:items-center justify-between w-full gap-3"
      >
        <p class="text-sm text-muted">
          {{ selectedCount }} de {{ totalPermissions }} permisos seleccionados
        </p>
        <div class="flex items-center gap-3 w-full sm:w-auto">
          <UButton
            :label="readonly ? 'Cerrar' : 'Cancelar'"
            color="neutral"
            variant="outline"
            class="flex-1 sm:flex-none"
            @click="handleClose"
          />
          <UButton
            v-if="!readonly"
            label="Guardar permisos"
            class="flex-1 sm:flex-none"
            :loading="loading"
            @click="handleSave"
          />
        </div>
      </div>
    </template>
  </USlideover>
</template>

<style scoped>
/* Permissions by subject: one quiet list of disclosure rows; an open subject
 * shows its permissions as selectable rows (HfSelectableRows) with the subject
 * header toggling them all. Colors only from `--hf-*`. */
/* `minmax(0, 1fr)` keeps every track inside the panel: a long subject name or
 * permission code can no longer widen the list past a 390 px screen and hide
 * the marks and the «x de y» counters (ROLES-13). */
.roles-perm,
.roles-perm-area,
.roles-perm-subjects {
  grid-template-columns: minmax(0, 1fr);
}

.roles-perm {
  display: grid;
  gap: 1rem;
}

.roles-perm-area {
  display: grid;
  gap: 0.5rem;
}

.roles-perm-area__title {
  margin: 0;
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--hf-muted);
}

.roles-perm-empty {
  margin: 0;
  font-size: 0.875rem;
  color: var(--hf-muted);
}

.roles-perm-subject {
  min-width: 0;
}

.roles-perm-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

@media (max-width: 480px) {
  .roles-perm-toolbar {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .roles-perm-toolbar :deep(button) {
    justify-content: center;
    white-space: normal;
    text-align: center;
  }
}

.roles-perm-subjects {
  display: grid;
  border: 1px solid var(--hf-border);
  border-radius: var(--hf-radius-card, 12px);
  background: var(--hf-surface);
  overflow: hidden;
}

.roles-perm-subject + .roles-perm-subject {
  border-top: 1px solid var(--hf-border);
}

.roles-perm-subject__head {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  width: 100%;
  min-height: 52px;
  padding: 0.625rem 1rem;
  border: 0;
  background: transparent;
  color: var(--hf-ink);
  text-align: left;
  cursor: pointer;
}

.roles-perm-subject__head:hover {
  background: color-mix(in srgb, var(--hf-surface-muted) 45%, var(--hf-surface));
}

.roles-perm-subject__head:focus-visible {
  outline: 2px solid var(--hf-focus);
  outline-offset: -2px;
}

.roles-perm-subject__title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font-size: 0.9375rem;
  font-weight: 600;
  color: var(--hf-heading);
  overflow-wrap: anywhere;
}

.roles-perm-subject__count {
  flex: none;
  font-size: 0.8125rem;
  color: var(--hf-muted);
}

.roles-perm-subject__count.is-some {
  font-weight: 600;
  color: var(--hf-ink);
}

.roles-perm-subject__chevron {
  flex: none;
  width: 1rem;
  height: 1rem;
  color: var(--hf-muted);
  transition: transform 0.15s;
}

.roles-perm-subject__head[aria-expanded='true'] .roles-perm-subject__chevron {
  transform: rotate(180deg);
}

.roles-perm-subject__body {
  padding: 0 1rem 1rem;
}

.roles-perm-option__label {
  font-size: 0.875rem;
  color: var(--hf-ink);
}

.roles-perm-option__code {
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 0.75rem;
  color: var(--hf-muted);
  overflow-wrap: anywhere;
}

@media (prefers-reduced-motion: reduce) {
  .roles-perm-subject__chevron {
    transition: none;
  }
}
</style>
